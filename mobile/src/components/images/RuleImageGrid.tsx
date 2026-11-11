import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type { RuleImage } from '../../domain/types';
import { ImageViewer } from './ImageViewer';
import { RuleImageThumb } from './RuleImageThumb';

export const THUMB_SIZE = 96;

/** A rule's images as thumbnails; tapping one opens the zoomable viewer. */
export function RuleImageGrid({ images }: { images: RuleImage[] }) {
  const [open, setOpen] = useState<number | null>(null);
  if (images.length === 0) {
    return null;
  }
  return (
    <View style={styles.grid}>
      {images.map((image, i) => (
        <RuleImageThumb
          key={image.id}
          image={image}
          size={THUMB_SIZE}
          accessibilityLabel={`Open image ${i + 1} of ${images.length}`}
          onPress={() => setOpen(i)}
        />
      ))}
      <ImageViewer images={images} index={open} onClose={() => setOpen(null)} />
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
});
