import { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Easing } from 'react-native';
import Svg, { G, Line, Path, Rect } from 'react-native-svg';
import { tokens } from '@a-z-talkie/shared';

type Props = {
  size?: number;
  decorative?: boolean;
};

const AnimatedRect = Animated.createAnimatedComponent(Rect);
const AnimatedLine = Animated.createAnimatedComponent(Line);
const AnimatedG = Animated.createAnimatedComponent(G);

/** Animated A-Z Talkie bubble mark used as the brand loading spinner. */
export function TalkieSpinner({ size = 96, decorative = false }: Props) {
  const height = Math.round((size * 100) / 120);
  const [wave] = useState(() => new Animated.Value(0));
  const [spark] = useState(() => new Animated.Value(0));
  const [breathe] = useState(() => new Animated.Value(0));
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    let mounted = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((v) => {
      if (mounted) setReduceMotion(v);
    });
    const sub = AccessibilityInfo.addEventListener(
      'reduceMotionChanged',
      setReduceMotion,
    );
    return () => {
      mounted = false;
      sub.remove();
    };
  }, []);

  useEffect(() => {
    const duration = reduceMotion ? 3000 : 1000;
    const waveLoop = Animated.loop(
      Animated.timing(wave, {
        toValue: 1,
        duration,
        easing: Easing.inOut(Easing.ease),
        useNativeDriver: false,
      }),
    );
    const sparkLoop = Animated.loop(
      Animated.timing(spark, {
        toValue: 1,
        duration: reduceMotion ? 3000 : 1200,
        easing: Easing.inOut(Easing.ease),
        useNativeDriver: false,
      }),
    );
    const breatheLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(breathe, {
          toValue: 1,
          duration: reduceMotion ? 1500 : 1000,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: false,
        }),
        Animated.timing(breathe, {
          toValue: 0,
          duration: reduceMotion ? 1500 : 1000,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: false,
        }),
      ]),
    );
    waveLoop.start();
    sparkLoop.start();
    breatheLoop.start();
    return () => {
      waveLoop.stop();
      sparkLoop.stop();
      breatheLoop.stop();
    };
  }, [breathe, reduceMotion, spark, wave]);

  const barScale = (phase: number) =>
    wave.interpolate({
      inputRange: [0, 0.5, 1],
      outputRange: phase % 2 === 0 ? [0.35, 1, 0.35] : [1, 0.35, 1],
    });

  const sparkOpacity = (shift: number) =>
    spark.interpolate({
      inputRange: [0, 0.4, 1],
      outputRange: [0.2 + shift * 0.05, 1, 0.2],
    });

  const bubbleScale = breathe.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 1.03],
  });

  return (
    <Svg
      width={size}
      height={height}
      viewBox="0 0 120 100"
      accessibilityRole={decorative ? undefined : 'image'}
      accessibilityLabel={decorative ? undefined : 'Loading'}
      accessible={!decorative}
    >
      <G fill={tokens.spinnerBack}>
        <Rect x="26" y="22" width="78" height="56" rx="28" />
        <Path
          d="M86 70 L99 86 L99 64 Z"
          stroke={tokens.spinnerBack}
          strokeWidth="3"
          strokeLinejoin="round"
        />
      </G>

      <AnimatedG
        fill={tokens.spinnerMain}
        originX={51}
        originY={45}
        scale={bubbleScale}
      >
        <Rect x="8" y="16" width="86" height="58" rx="29" />
        <Path
          d="M22 66 L18 88 L46 72 Z"
          stroke={tokens.spinnerMain}
          strokeWidth="3"
          strokeLinejoin="round"
        />
      </AnimatedG>

      {(
        [
          { x: 28.5, y: 40, h: 10, d: 0 },
          { x: 38.5, y: 35, h: 20, d: 1 },
          { x: 48.5, y: 29, h: 32, d: 2 },
          { x: 58.5, y: 35, h: 20, d: 3 },
          { x: 68.5, y: 40, h: 10, d: 4 },
        ] as const
      ).map((bar) => (
        <AnimatedRect
          key={bar.x}
          x={bar.x}
          y={bar.y}
          width={5}
          height={bar.h}
          rx={2.5}
          fill={tokens.spinnerBar}
          originX={bar.x + 2.5}
          originY={bar.y + bar.h / 2}
          scaleY={barScale(bar.d)}
        />
      ))}

      <AnimatedLine
        x1="88"
        y1="12"
        x2="91"
        y2="3"
        stroke={tokens.success}
        strokeWidth="4.5"
        strokeLinecap="round"
        opacity={sparkOpacity(0)}
      />
      <AnimatedLine
        x1="97"
        y1="17"
        x2="105"
        y2="9"
        stroke={tokens.success}
        strokeWidth="4.5"
        strokeLinecap="round"
        opacity={sparkOpacity(1)}
      />
      <AnimatedLine
        x1="101"
        y1="25"
        x2="111"
        y2="21"
        stroke={tokens.success}
        strokeWidth="4.5"
        strokeLinecap="round"
        opacity={sparkOpacity(2)}
      />
    </Svg>
  );
}
