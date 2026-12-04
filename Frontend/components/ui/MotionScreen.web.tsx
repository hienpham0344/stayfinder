import { useEffect, useRef } from 'react';
import { View, type ViewInstance } from 'react-native';
import type { MotionProps } from './motionTypes';

export function MotionScreen({ children, style, testID }: MotionProps) {
  const ref = useRef<ViewInstance>(null);
  useEffect(() => {
    const element = ref.current as unknown as HTMLElement | null;
    if (!element || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    element.dataset.screenMotion = 'enter';
    const finish = (event: AnimationEvent) => {
      if (event.target === element) delete element.dataset.screenMotion;
    };
    element.addEventListener('animationend', finish);
    element.addEventListener('animationcancel', finish);
    return () => {
      delete element.dataset.screenMotion;
      element.removeEventListener('animationend', finish);
      element.removeEventListener('animationcancel', finish);
    };
  }, []);
  return <View ref={ref} testID={testID} style={style}>{children}</View>;
}
