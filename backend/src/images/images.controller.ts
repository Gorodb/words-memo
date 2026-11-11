import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { AuthGuard, CurrentUser } from '../auth/auth.guard.ts';
import type { User } from '../users/user.entity.ts';
import { checkImageId, ImageDataError, parseImageUpload } from './image-data.ts';
import { ImageErrorCode, ImagesService } from './images.service.ts';

const MAX_IDS = 2000;

function badImage(e: unknown): never {
  if (e instanceof ImageDataError) {
    throw new BadRequestException({ code: ImageErrorCode.badImage, message: e.message });
  }
  throw e;
}

/**
 * The bytes of rule images. Rules list their images by id (synced like any
 * other field); clients upload each image once and download it by id.
 */
@Controller('images')
@UseGuards(AuthGuard)
export class ImagesController {
  constructor(private readonly images: ImagesService) {}

  /** Body: `{data: <base64 JPEG>}` (≤ 8 MB; the apps send at most Full HD). 204. 400 BAD_IMAGE. */
  @Put(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async upload(
    @CurrentUser() user: User,
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<void> {
    let image: ReturnType<typeof parseImageUpload>;
    try {
      checkImageId(id);
      image = parseImageUpload(body);
    } catch (e) {
      badImage(e);
    }
    await this.images.put(user.id, id, image);
  }

  /** Body: `{ids}`. 200 `{missing}`: the ids the server doesn't have. */
  @Post('missing')
  @HttpCode(HttpStatus.OK)
  async missing(
    @CurrentUser() user: User,
    @Body() body: unknown,
  ): Promise<{ missing: string[] }> {
    const ids = (body as { ids?: unknown } | null)?.ids;
    if (!Array.isArray(ids) || ids.length > MAX_IDS) {
      badImage(new ImageDataError(`Expected {ids} with at most ${MAX_IDS} ids`));
    }
    try {
      ids.forEach(checkImageId);
    } catch (e) {
      badImage(e);
    }
    return { missing: await this.images.missing(user.id, ids as string[]) };
  }

  /** The image itself. 404 IMAGE_NOT_FOUND. */
  @Get(':id')
  async download(
    @CurrentUser() user: User,
    @Param('id') id: string,
    @Res() res: Response,
  ): Promise<void> {
    const image = await this.images.get(user.id, id);
    res.setHeader('Content-Type', image.mime);
    res.setHeader('Content-Length', String(image.data.length));
    res.setHeader('X-Content-Type-Options', 'nosniff');
    // An id always names the same bytes; the global no-store is for data.
    res.setHeader('Cache-Control', 'private, max-age=31536000, immutable');
    res.removeHeader('Expires');
    res.end(image.data);
  }
}
