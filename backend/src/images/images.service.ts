import {
  Injectable,
  Logger,
  NotFoundException,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository, type EntityManager } from 'typeorm';
import { RuleImage } from './rule-image.entity.ts';

export const ImageErrorCode = {
  notFound: 'IMAGE_NOT_FOUND',
  badImage: 'BAD_IMAGE',
} as const;

/** Unreferenced images are deleted this often (and once on start). */
const CLEANUP_INTERVAL_MS = 24 * 60 * 60 * 1000;
/**
 * Images are uploaded right after the rule that lists them is synced; until
 * then (or while a phone is offline in between) no rule refers to them.
 */
const ORPHAN_GRACE = '7 days';

@Injectable()
export class ImagesService
  implements OnApplicationBootstrap, OnApplicationShutdown
{
  private readonly logger = new Logger(ImagesService.name);
  private cleanupTimer: ReturnType<typeof setInterval> | null = null;

  constructor(
    @InjectRepository(RuleImage)
    private readonly images: Repository<RuleImage>,
  ) {}

  /** Stores (or replaces) an image. Ids are unique per user. */
  async put(
    userId: string,
    id: string,
    image: { data: Buffer; mime: string },
    manager: EntityManager = this.images.manager,
  ): Promise<void> {
    await manager
      .getRepository(RuleImage)
      .upsert({ userId, id, ...image }, { conflictPaths: ['userId', 'id'] });
  }

  async get(userId: string, id: string): Promise<RuleImage> {
    const image = await this.images.findOneBy({ userId, id });
    if (!image) {
      throw new NotFoundException({
        code: ImageErrorCode.notFound,
        message: 'This image is not on the server (yet)',
      });
    }
    return image;
  }

  /** Bytes of several images (backup export); missing ones are left out. */
  async many(
    userId: string,
    ids: string[],
  ): Promise<Map<string, { data: Buffer; mime: string }>> {
    if (ids.length === 0) {
      return new Map();
    }
    const rows = await this.images.find({ where: { userId, id: In(ids) } });
    return new Map(rows.map(r => [r.id, { data: r.data, mime: r.mime }]));
  }

  /** Which of `ids` the server doesn't have (the app uploads those). */
  async missing(userId: string, ids: string[]): Promise<string[]> {
    if (ids.length === 0) {
      return [];
    }
    const rows = await this.images.find({
      select: { id: true },
      where: { userId, id: In(ids) },
    });
    const present = new Set(rows.map(r => r.id));
    return [...new Set(ids)].filter(id => !present.has(id));
  }

  /** Deletes images that no live rule of their user lists any more. */
  async deleteUnreferenced(): Promise<number> {
    const [, affected] = (await this.images.query(
      `DELETE FROM "rule_images" i
       WHERE i."created_at" < now() - interval '${ORPHAN_GRACE}'
         AND NOT EXISTS (
           SELECT 1 FROM "rules" r
           WHERE r."user_id" = i."user_id" AND r."deleted" = false
             AND r."images" @> jsonb_build_array(jsonb_build_object('id', i."id"))
         )`,
    )) as [unknown, number];
    return affected ?? 0;
  }

  onApplicationBootstrap(): void {
    void this.cleanup();
    this.cleanupTimer = setInterval(
      () => void this.cleanup(),
      CLEANUP_INTERVAL_MS,
    );
    this.cleanupTimer.unref();
  }

  onApplicationShutdown(): void {
    if (this.cleanupTimer) {
      clearInterval(this.cleanupTimer);
      this.cleanupTimer = null;
    }
  }

  private async cleanup(): Promise<void> {
    try {
      const deleted = await this.deleteUnreferenced();
      if (deleted) {
        this.logger.log(`Deleted ${deleted} unused rule images`);
      }
    } catch (e) {
      this.logger.error(
        'Could not delete unused rule images',
        e instanceof Error ? e.stack : String(e),
      );
    }
  }
}
