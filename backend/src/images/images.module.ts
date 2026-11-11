import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '../auth/auth.module.ts';
import { ImagesController } from './images.controller.ts';
import { ImagesService } from './images.service.ts';
import { RuleImage } from './rule-image.entity.ts';

@Module({
  imports: [AuthModule, TypeOrmModule.forFeature([RuleImage])],
  controllers: [ImagesController],
  providers: [ImagesService],
  exports: [ImagesService],
})
export class ImagesModule {}
