import { useEffect, useRef } from 'react';
import { Animated, Easing } from 'react-native';
import { useReducedMotion } from './useReducedMotion';
import type { MotionProps } from './motionTypes';
import { MOTION } from '../../constants/tokens';

export function MotionView({ children, style, delay = 0, duration = MOTION.reveal, preset = 'rise', testID }: MotionProps) {
  const reduced = useReducedMotion();
  const progress = useRef(new Animated.Value(reduced ? 1 : 0)).current;
  useEffect(() => {
    if (reduced) { progress.setValue(1); return; }
    const animation = Animated.timing(progress, { toValue: 1, delay, duration, easing: Easing.bezier(0.22, 1, 0.36, 1), useNativeDriver: true, isInteraction: false });
    animation.start();
    return () => animation.stop();
  }, [delay, duration, progress, reduced]);
  const opacity = progress.interpolate({ inputRange: [0, 1], outputRange: [0.82, 1] });
  const transform = preset === 'scale'
    ? [{ scale: progress.interpolate({ inputRange: [0, 1], outputRange: [0.99, 1] }) }]
    : [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [preset === 'rise' ? 6 : 0, 0] }) }];
  return <Animated.View testID={testID} style={[style, { opacity, transform }]}>{children}</Animated.View>;
}
