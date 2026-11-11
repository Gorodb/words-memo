import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  Gesture,
  GestureDetector,
  GestureHandlerRootView,
} from 'react-native-gesture-handler';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withDecay,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChevronLeft, ChevronRight, ImageOff, X } from 'lucide-react-native';
import type { RuleImage } from '../../domain/types';
import {
  clamp,
  clampOffset,
  DOUBLE_TAP_SCALE,
  fitSize,
  MAX_SCALE,
  MIN_SCALE,
  zoomOffset,
  type Size,
} from '../../features/images/zoom';
import { IconButton } from '../IconButton';
import { useRuleImageUri } from './useRuleImageUri';

interface Props {
  images: RuleImage[];
  /** The image shown first; null = closed. */
  index: number | null;
  onClose: () => void;
}

const WHITE = '#FFFFFF';
/** A swipe this far (share of the width) at scale 1 goes to the next image. */
const SWIPE_SHARE = 0.25;
const SWIPE_VELOCITY = 800;
/** A downward drag this far at scale 1 closes the viewer. */
const DISMISS_DISTANCE = 120;
const DISMISS_VELOCITY = 1000;
const ZOOMED = 1.01;

/**
 * Full-screen image viewer: pinch to zoom (around the fingers), drag to pan
 * when zoomed, double tap to zoom in / back. At normal size, swipe sideways
 * for the other images and down to close.
 *
 * An RN Modal, so it covers bottom sheets too. It needs its own
 * GestureHandlerRootView (a modal is a separate native root).
 */
export function ImageViewer({ images, index, onClose }: Props) {
  const insets = useSafeAreaInsets();
  const [current, setCurrent] = useState(index ?? 0);
  const [viewer, setViewer] = useState<Size | null>(null);

  useEffect(() => {
    if (index !== null) {
      setCurrent(index);
    }
  }, [index]);

  const image = images[current];
  const count = images.length;
  const go = (step: number) =>
    setCurrent(i => clamp(i + step, 0, Math.max(0, count - 1)));

  return (
    <Modal
      visible={index !== null && !!image}
      animationType="fade"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onClose}
      supportedOrientations={['portrait', 'landscape']}
    >
      <StatusBar barStyle="light-content" />
      <GestureHandlerRootView style={styles.root}>
        <View
          style={styles.stage}
          onLayout={e => {
            const { width, height } = e.nativeEvent.layout;
            setViewer({ width, height });
          }}
        >
          {image && viewer ? (
            <ZoomableImage
              // A new image starts unzoomed.
              key={image.id}
              image={image}
              viewer={viewer}
              onSwipe={step =>
                current + step >= 0 && current + step < count && go(step)
              }
              onClose={onClose}
            />
          ) : null}
        </View>

        <View
          pointerEvents="box-none"
          style={[styles.topBar, { paddingTop: insets.top + 8 }]}
        >
          <Text style={styles.counter}>
            {count > 1 ? `${current + 1} / ${count}` : ''}
          </Text>
          <IconButton
            icon={X}
            color={WHITE}
            size={28}
            accessibilityLabel="Close image"
            onPress={onClose}
          />
        </View>

        {count > 1 ? (
          <>
            {current > 0 ? (
              <View style={[styles.side, styles.left]}>
                <IconButton
                  icon={ChevronLeft}
                  color={WHITE}
                  size={32}
                  accessibilityLabel="Previous image"
                  onPress={() => go(-1)}
                />
              </View>
            ) : null}
            {current < count - 1 ? (
              <View style={[styles.side, styles.right]}>
                <IconButton
                  icon={ChevronRight}
                  color={WHITE}
                  size={32}
                  accessibilityLabel="Next image"
                  onPress={() => go(1)}
                />
              </View>
            ) : null}
          </>
        ) : null}
      </GestureHandlerRootView>
    </Modal>
  );
}

function ZoomableImage({
  image,
  viewer,
  onSwipe,
  onClose,
}: {
  image: RuleImage;
  viewer: Size;
  onSwipe: (step: number) => void;
  onClose: () => void;
}) {
  const state = useRuleImageUri(image.id);
  const [natural, setNatural] = useState<Size>({
    width: image.width,
    height: image.height,
  });
  const fitted = fitSize(viewer, natural);

  const scale = useSharedValue(1);
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  /** Swipe / dismiss drag at scale 1 (not part of the zoom offset). */
  const dragX = useSharedValue(0);
  const dragY = useSharedValue(0);
  const start = useSharedValue({ scale: 1, x: 0, y: 0, fx: 0, fy: 0 });

  const settle = (toScale: number, toX: number, toY: number) => {
    'worklet';
    const s = clamp(toScale, MIN_SCALE, MAX_SCALE);
    const o = clampOffset({ x: toX, y: toY }, s, fitted, viewer);
    scale.value = withTiming(s);
    x.value = withTiming(o.x);
    y.value = withTiming(o.y);
  };

  const pinch = Gesture.Pinch()
    .onStart(e => {
      start.value = {
        scale: scale.value,
        x: x.value,
        y: y.value,
        fx: e.focalX - viewer.width / 2,
        fy: e.focalY - viewer.height / 2,
      };
    })
    .onUpdate(e => {
      const s0 = start.value;
      // A little past the limits while pinching; settles back on release.
      const s = clamp(s0.scale * e.scale, MIN_SCALE * 0.7, MAX_SCALE * 1.3);
      const o = zoomOffset(
        { x: s0.x, y: s0.y },
        s0.scale,
        s,
        { x: s0.fx, y: s0.fy },
        { x: e.focalX - viewer.width / 2, y: e.focalY - viewer.height / 2 },
      );
      scale.value = s;
      x.value = o.x;
      y.value = o.y;
    })
    .onEnd(() => {
      settle(scale.value, x.value, y.value);
    });

  const pan = Gesture.Pan()
    .maxPointers(1)
    .onStart(() => {
      start.value = { ...start.value, x: x.value, y: y.value };
    })
    .onUpdate(e => {
      if (scale.value > ZOOMED) {
        const o = clampOffset(
          { x: start.value.x + e.translationX, y: start.value.y + e.translationY },
          scale.value,
          fitted,
          viewer,
        );
        x.value = o.x;
        y.value = o.y;
      } else if (Math.abs(e.translationX) > Math.abs(e.translationY)) {
        dragX.value = e.translationX;
        dragY.value = 0;
      } else {
        dragX.value = 0;
        dragY.value = Math.max(0, e.translationY);
      }
    })
    .onEnd(e => {
      if (scale.value > ZOOMED) {
        // Keep gliding after a fling, within the image.
        const s = scale.value;
        const maxX = Math.max(0, (fitted.width * s - viewer.width) / 2);
        const maxY = Math.max(0, (fitted.height * s - viewer.height) / 2);
        x.value = withDecay({ velocity: e.velocityX, clamp: [-maxX, maxX] });
        y.value = withDecay({ velocity: e.velocityY, clamp: [-maxY, maxY] });
        return;
      }
      const swiped =
        Math.abs(dragX.value) > viewer.width * SWIPE_SHARE ||
        Math.abs(e.velocityX) > SWIPE_VELOCITY;
      if (dragX.value !== 0 && swiped) {
        scheduleOnRN(onSwipe, dragX.value < 0 ? 1 : -1);
      } else if (
        dragY.value > DISMISS_DISTANCE ||
        (dragY.value > 0 && e.velocityY > DISMISS_VELOCITY)
      ) {
        scheduleOnRN(onClose);
        return;
      }
      dragX.value = withTiming(0);
      dragY.value = withTiming(0);
    });

  const doubleTap = Gesture.Tap()
    .numberOfTaps(2)
    .onEnd(e => {
      if (scale.value > ZOOMED) {
        settle(MIN_SCALE, 0, 0);
        return;
      }
      const focal = {
        x: e.x - viewer.width / 2,
        y: e.y - viewer.height / 2,
      };
      const o = zoomOffset({ x: 0, y: 0 }, 1, DOUBLE_TAP_SCALE, focal, focal);
      settle(DOUBLE_TAP_SCALE, o.x, o.y);
    });

  const gesture = Gesture.Simultaneous(pinch, pan, doubleTap);

  const imageStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: x.value + dragX.value },
      { translateY: y.value + dragY.value },
      { scale: scale.value },
    ],
    opacity: 1 - Math.min(dragY.value / (DISMISS_DISTANCE * 4), 0.5),
  }));

  return (
    <GestureDetector gesture={gesture}>
      <View style={styles.stage} accessibilityLabel="Image, pinch to zoom">
        {state.status === 'ready' ? (
          <Animated.View style={imageStyle}>
            <Image
              source={{ uri: state.uri }}
              resizeMode="contain"
              style={{ width: fitted.width, height: fitted.height }}
              onLoad={e => {
                const { width, height } = e.nativeEvent.source;
                if (width > 0 && height > 0) {
                  setNatural({ width, height });
                }
              }}
            />
          </Animated.View>
        ) : state.status === 'loading' ? (
          <ActivityIndicator color={WHITE} size="large" />
        ) : (
          <View style={styles.missing}>
            <ImageOff color={WHITE} size={40} />
            <Text style={styles.missingText}>
              This image isn't on this phone yet. It downloads after the next
              sync.
            </Text>
          </View>
        )}
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000000' },
  stage: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  topBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    backgroundColor: 'rgba(0,0,0,0.35)',
    paddingBottom: 8,
  },
  counter: { color: WHITE, fontSize: 16, fontWeight: '600' },
  side: {
    position: 'absolute',
    top: '50%',
    marginTop: -24,
    borderRadius: 24,
    backgroundColor: 'rgba(0,0,0,0.35)',
  },
  left: { left: 8 },
  right: { right: 8 },
  missing: { alignItems: 'center', gap: 12, paddingHorizontal: 32 },
  missingText: { color: WHITE, fontSize: 15, textAlign: 'center' },
});
