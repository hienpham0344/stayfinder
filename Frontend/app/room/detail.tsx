import { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, View } from 'react-native';
import { LiveStayDetailScreen } from '../../components/live/LiveCatalog';
import { MissingStay } from '../../components/ui/MissingStay';
import { COLORS } from '../../constants/tokens';
import { apiEnabled } from '../../services/api';

export default function LiveDetailRoute() {
  const [ready, setReady] = useState(Platform.OS !== 'web');
  useEffect(() => setReady(true), []);
  if (!ready) return <View style={{ flex: 1, justifyContent: 'center' }}><ActivityIndicator color={COLORS.primary} /></View>;
  return apiEnabled ? <LiveStayDetailScreen /> : <MissingStay message="Chỗ ở này cần kết nối với StayFinder." />;
}
