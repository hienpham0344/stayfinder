import { View } from 'react-native';
import type { MotionProps } from './motionTypes';

export function MotionScreen({ children, style, testID }: MotionProps) {
  // The native stack owns the transition, including interactive back gestures.
  return <View testID={testID} style={style}>{children}</View>;
}
