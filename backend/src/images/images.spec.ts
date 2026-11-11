import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { parseSyncRequest, SyncFormatError } from '../sync/protocol.ts';
import {
  checkImageId,
  ImageDataError,
  MAX_IMAGE_BYTES,
  parseImageUpload,
  sniffImageType,
} from './image-data.ts';

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10]);
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]);
const WEBP = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBPVP8 ')]);

const rule = {
  id: 'r1',
  setId: 's1',
  languageCode: 'de',
  title: 'Dativ',
  text: 'mit + Dativ',
  createdAt: 1,
  updatedAt: 2,
};

describe('image uploads', () => {
  test('the type comes from the bytes', () => {
    assert.equal(sniffImageType(JPEG), 'image/jpeg');
    assert.equal(sniffImageType(PNG), 'image/png');
    assert.equal(sniffImageType(WEBP), 'image/webp');
    assert.equal(sniffImageType(Buffer.from('GIF89a')), 'image/gif');
    assert.equal(sniffImageType(Buffer.from('<svg xmlns=')), null);
  });

  test('parses base64 and rejects other files or huge ones', () => {
    assert.deepEqual(parseImageUpload({ data: JPEG.toString('base64') }), {
      data: JPEG,
      mime: 'image/jpeg',
    });
    assert.throws(() => parseImageUpload({}), ImageDataError);
    // Only JPEG: the apps convert everything else before upload.
    for (const other of [PNG, WEBP, Buffer.from('GIF89a'), Buffer.from('<svg/>')]) {
      assert.throws(() => parseImageUpload({ data: other.toString('base64') }), ImageDataError);
    }
    const huge = Buffer.concat([JPEG, Buffer.alloc(MAX_IMAGE_BYTES)]);
    assert.throws(() => parseImageUpload({ data: huge.toString('base64') }), ImageDataError);
  });

  test('ids are app ids', () => {
    assert.equal(checkImageId('mh3k2-a_9'), 'mh3k2-a_9');
    assert.throws(() => checkImageId('../x'), ImageDataError);
    assert.throws(() => checkImageId(''), ImageDataError);
  });
});

describe('rule images in sync records', () => {
  test('missing images = none; only known fields are kept', () => {
    const request = parseSyncRequest({
      changes: {
        rules: {
          upserts: [
            rule,
            { ...rule, id: 'r2', images: [{ id: 'i1', width: 10, height: 20, x: 1 }] },
          ],
        },
      },
    });
    assert.deepEqual(request.changes.rules.upserts, [
      { ...rule, images: [] },
      { ...rule, id: 'r2', images: [{ id: 'i1', width: 10, height: 20 }] },
    ]);
  });

  test('rejects bad image lists', () => {
    for (const images of [
      'x',
      [{ id: '../x', width: 1, height: 1 }],
      [{ id: 'i1', width: -1, height: 1 }],
      Array.from({ length: 21 }, (_, i) => ({ id: `i${i}`, width: 1, height: 1 })),
    ]) {
      assert.throws(
        () => parseSyncRequest({ changes: { rules: { upserts: [{ ...rule, images }] } } }),
        SyncFormatError,
      );
    }
  });
});
