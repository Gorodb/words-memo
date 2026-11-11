import { Controller, Get, Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from './auth/auth.module.ts';
import { typeOrmOptions } from './database/typeorm.options.ts';
import { DictionariesModule } from './dictionaries/dictionaries.module.ts';
import { EventsModule } from './events/events.module.ts';
import { ImagesModule } from './images/images.module.ts';
import { LibraryModule } from './library/library.module.ts';
import { SharesModule } from './shares/shares.module.ts';
import { SyncModule } from './sync/sync.module.ts';

@Controller('health')
class HealthController {
  @Get()
  health(): { ok: true } {
    return { ok: true };
  }
}

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) =>
        typeOrmOptions(config.getOrThrow<string>('DATABASE_URL')),
    }),
    AuthModule,
    EventsModule,
    SyncModule,
    SharesModule,
    ImagesModule,
    DictionariesModule,
    LibraryModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
