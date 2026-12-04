import { UserUiGallery } from '../components/gallery/UserUiGallery';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform, View } from 'react-native';
import { COLORS } from '../constants/tokens';

const DevDiagnostics = __DEV__
  ? (require('../components/gallery/UiDiagnostics') as typeof import('../components/gallery/UiDiagnostics')).UiDiagnostics
  : null;

export default function UiGalleryRoute() {
  const { diagnostics } = useLocalSearchParams<{ diagnostics?: string }>();
  const [ready, setReady] = useState(Platform.OS !== 'web');
  useEffect(() => { setReady(true); }, []);
  if (!DevDiagnostics) return <UserUiGallery />;
  // Static web HTML has no query string; keep the first client render identical.
  if (!ready) return <View style={{ flex: 1, backgroundColor: COLORS.bgMain }} />;
  return diagnostics === '1' ? <DevDiagnostics /> : <UserUiGallery />;
}
