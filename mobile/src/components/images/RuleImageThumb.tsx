import React from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import { ImageOff } from 'lucide-react-native';
import type { RuleImage } from '../../domain/types';
import { useAppTheme } from '../../theme/ThemeProvider';
import { useRuleImageUri } from './useRuleImageUri';

interface Props {
  image: RuleImage;
  size: number;
  onPress?: () => void;
  accessibilityLabel: string;
}

/** A square thumbnail of a rule image (cropped), with loading / missing states. */
export function RuleImageThumb({
  image,
  size,
  onPress,
  accessibilityLabel,
}: Props) {
  const { colors } = useAppTheme();
  const state = useRuleImageUri(image.id);
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'imagebutton' : 'image'}
      accessibilityLabel={accessibilityLabel}
      style={({ pressed }) => [
        styles.thumb,
        {
          width: size,
          height: size,
          borderColor: colors.border,
          backgroundColor: colors.background,
        },
        pressed && styles.pressed,
      ]}
    >
      {state.status === 'ready' ? (
        <Image source={{ uri: state.uri }} style={styles.image} />
      ) : (
        <View style={styles.center}>
          {state.status === 'loading' ? (
            <ActivityIndicator color={colors.textSecondary} />
          ) : (
            <ImageOff size={22} color={colors.textSecondary} />
          )}
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  thumb: {
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  image: { width: '100%', height: '100%' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.6 },
});
