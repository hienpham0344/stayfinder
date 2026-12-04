import { useEffect, useState } from 'react';
import { Platform, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { screenLayout } from '../../utils/screenLayout';

const WEB_REFERENCE = { width: 390, height: 844, fontScale: 1, scale: 1 };

export function useScreenLayout() {
  const { width, height, fontScale, scale } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [web, setWeb] = useState(WEB_REFERENCE);
  useEffect(() => {
    if (Platform.OS === 'web' && width > 0 && height > 0) {
      setWeb((prev) =>
        prev.width === width && prev.height === height && prev.fontScale === fontScale && prev.scale === scale
          ? prev
          : { width, height, fontScale, scale },
      );
    }
  }, [width, height, fontScale, scale]);
  const dimensions = Platform.OS === 'web' ? web : { width, height, fontScale, scale };
  return screenLayout(dimensions.width, dimensions.height, dimensions.fontScale, insets);
}
