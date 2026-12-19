import { useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { boxToPixels, tokens, type RegionBox } from '@a-z-talkie/shared';
import { Icon } from '../ui/Icon';
import { formatCount } from '../lib/formatLocale';
import { latinFont, uiFont } from '../ui/type';

export type SceneLineVisual = {
  box?: RegionBox | null;
  label?: string;
  active?: boolean;
  revealed?: boolean;
  index?: number;
};

/** 4:3 scene: active ring + pointer + short label; revealed = numbered dots. */
export function ScenePicture({
  src,
  pointerFrom,
  lines,
}: {
  src?: string | null;
  pointerFrom?: { x: number; y: number } | null;
  lines: SceneLineVisual[];
}) {
  const { t } = useTranslation();
  const [size, setSize] = useState({ width: 0, height: 0 });
  const active = lines.find((l) => l.active);
  const hasActiveBox = Boolean(active?.box);
  const { width, height } = size;

  let pointer: {
    left: number;
    top: number;
    width: number;
    angle: number;
  } | null = null;
  if (hasActiveBox && active?.box && pointerFrom && width > 0) {
    const px = boxToPixels(active.box, width, height);
    const x1 = pointerFrom.x * width;
    const y1 = pointerFrom.y * height;
    const x2 = px.left + px.width / 2;
    const y2 = px.top + px.height / 2;
    const dx = x2 - x1;
    const dy = y2 - y1;
    pointer = {
      left: x1,
      top: y1,
      width: Math.sqrt(dx * dx + dy * dy),
      angle: (Math.atan2(dy, dx) * 180) / Math.PI,
    };
  }

  return (
    <View
      style={styles.root}
      onLayout={(e) => {
        const { width: w, height: h } = e.nativeEvent.layout;
        if (w > 0 && h > 0) setSize({ width: w, height: h });
      }}
    >
      {src ? (
        <Image source={{ uri: src }} style={StyleSheet.absoluteFill} resizeMode="stretch" />
      ) : (
        <View style={styles.missing}>
          <Text style={[styles.missingText, uiFont()]}>{t('micro.imagePreparing')}</Text>
        </View>
      )}

      {hasActiveBox ? <View style={styles.dim} pointerEvents="none" /> : null}

      {pointer ? (
        <View
          pointerEvents="none"
          style={[
            styles.pointer,
            {
              left: pointer.left,
              top: pointer.top,
              width: pointer.width,
              transform: [{ rotate: `${pointer.angle}deg` }],
            },
          ]}
        />
      ) : null}

      {width > 0
        ? lines.map((line, i) => {
            if (!line.box) return null;
            const isActive = Boolean(line.active);
            const isRevealed = Boolean(line.revealed);
            if (!isActive && !isRevealed) return null;
            const n = line.index ?? i + 1;
            const px = boxToPixels(line.box, width, height);
            const cx = px.left + px.width / 2;
            const cy = px.top + px.height / 2;

            if (isRevealed && !isActive) {
              return (
                <View
                  key={i}
                  pointerEvents="none"
                  style={[styles.dot, { left: cx - 10, top: cy - 10 }]}
                >
                  <Text style={[styles.dotText, uiFont('bold')]}>
                    {formatCount(n)}
                  </Text>
                </View>
              );
            }

            const label = line.label?.trim() ?? '';
            return (
              <View
                key={i}
                pointerEvents="none"
                style={[styles.activeWrap, { left: cx, top: cy }]}
              >
                {label ? (
                  <View style={styles.labelPill}>
                    <Text style={[styles.labelText, latinFont]}>{label}</Text>
                    <Icon name="touch_app" size={14} color={tokens.paper} />
                  </View>
                ) : null}
                <View style={styles.ringOuter}>
                  <View style={styles.ringInner}>
                    <Text style={[styles.ringNum, uiFont('bold')]}>
                      {formatCount(n)}
                    </Text>
                  </View>
                </View>
              </View>
            );
          })
        : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    width: '100%',
    aspectRatio: 4 / 3,
    overflow: 'hidden',
    backgroundColor: tokens.paper,
  },
  missing: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.nested,
  },
  missingText: { color: tokens.inkMuted, fontSize: 14 },
  dim: {
    ...StyleSheet.absoluteFill,
    backgroundColor: tokens.overlayScrim,
  },
  pointer: {
    position: 'absolute',
    height: 2,
    backgroundColor: tokens.primary,
    transformOrigin: 'left center',
  },
  dot: {
    position: 'absolute',
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: tokens.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dotText: { color: tokens.paper, fontSize: 9 },
  activeWrap: {
    position: 'absolute',
    alignItems: 'center',
    transform: [{ translateX: -28 }, { translateY: -36 }],
  },
  labelPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: tokens.primary,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 4,
    marginBottom: 4,
  },
  labelText: { color: tokens.paper, fontSize: 12, fontWeight: '700' },
  ringOuter: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: tokens.paper,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ringInner: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: tokens.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ringNum: { color: tokens.paper, fontSize: 14 },
});
