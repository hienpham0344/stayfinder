import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { AppText as Text } from '../ui/AppText';
import { formatVnd } from '../live/LiveUi';
import { stayApi, type CatalogOption, type ManagementPropertyDetail, type ManagementRoom } from '../../services/api';
import { TYPOGRAPHY } from '../../constants/tokens';

export function AdminPropertyInspection({ propertyId, token }: { propertyId: string; token: string }) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [detail, setDetail] = useState<ManagementPropertyDetail | null>(null);
  const [rooms, setRooms] = useState<ManagementRoom[]>([]);
  const [featuresMap, setFeaturesMap] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!open || detail) return;
    let active = true;
    setLoading(true);
    setError('');
    void Promise.all([
      stayApi.adminAccommodationDetail(propertyId, token),
      stayApi.adminAccommodationRooms(propertyId, token, 0),
      stayApi.catalogMetadata().catch(() => ({ types: [] as CatalogOption[], features: [] as CatalogOption[] })),
    ])
      .then(([propDetail, roomPage, meta]) => {
        if (!active) return;
        setDetail(propDetail);
        setRooms(roomPage.content);
        const map: Record<string, string> = {};
        for (const f of meta.features) map[f.id] = f.name;
        setFeaturesMap(map);
      })
      .catch((failure) => {
        if (active) setError(failure instanceof Error ? failure.message : 'Không thể tải chi tiết cơ sở lưu trú.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [open, detail, propertyId, token]);

  return (
    <View style={s.wrap}>
      <Pressable
        accessibilityRole="button"
        onPress={() => setOpen((prev) => !prev)}
        style={s.toggleBtn}
      >
        <Text style={s.toggleText}>
          {open ? 'Ẩn chi tiết cơ sở & bảng giá phòng ▲' : 'Xem ảnh, tiện ích, tọa độ & danh sách phòng ▼'}
        </Text>
      </Pressable>

      {open && (
        <View style={s.panel}>
          {loading && (
            <View style={s.row}>
              <ActivityIndicator color="#4648D4" />
              <Text style={s.meta}>Đang tải hồ sơ chi tiết và phòng…</Text>
            </View>
          )}
          {!!error && (
            <View style={s.row}>
              <Text style={s.err}>{error}</Text>
              <Pressable accessibilityRole="button" style={s.retryBtn} onPress={() => setDetail(null)}>
                <Text style={s.toggleText}>Thử lại</Text>
              </Pressable>
            </View>
          )}
          {detail && (
            <>
              <Text style={s.sectionTitle}>Thông tin địa điểm & tọa độ</Text>
              <Text style={s.meta}>Địa chỉ: {detail.accommodation.address}</Text>
              <Text style={s.meta}>
                Tọa độ GPS:{' '}
                {detail.accommodation.latitude != null && detail.accommodation.longitude != null
                  ? `${detail.accommodation.latitude}, ${detail.accommodation.longitude}`
                  : 'Chưa khai báo'}
                {' · '}Giá cơ sở: {formatVnd(detail.accommodation.basePrice)}/đêm
              </Text>
              {detail.accommodation.description ? (
                <Text style={s.body}>{detail.accommodation.description}</Text>
              ) : null}

              <Text style={s.sectionTitle}>Hình ảnh đăng ký ({detail.imageUrls.length})</Text>
              {detail.imageUrls.length === 0 ? (
                <Text style={s.meta}>Chưa đính kèm hình ảnh nào.</Text>
              ) : (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.photoRow}>
                  {detail.imageUrls.map((url, idx) => (
                    <View key={`${url}-${idx}`} style={s.photoCard}>
                      <Image source={{ uri: url }} style={s.photo} resizeMode="cover" />
                      <Text numberOfLines={1} style={s.photoUrl}>{url}</Text>
                    </View>
                  ))}
                </ScrollView>
              )}

              <Text style={s.sectionTitle}>Tiện ích ({detail.featureIds.length})</Text>
              <Text style={s.meta}>
                {detail.featureIds.length === 0
                  ? 'Chưa chọn tiện ích.'
                  : detail.featureIds.map((id) => featuresMap[id] ?? id).join(' · ')}
              </Text>

              <Text style={s.sectionTitle}>Danh sách hạng phòng ({rooms.length})</Text>
              {rooms.length === 0 ? (
                <Text style={s.meta}>Cơ sở này chưa tạo hạng phòng nào.</Text>
              ) : (
                <View style={s.roomList}>
                  {rooms.map((room) => (
                    <View key={room.id} style={s.roomRow}>
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={s.roomName}>{room.name}</Text>
                        <Text style={s.meta}>
                          Sức chứa {room.capacity} khách · Trạng thái {room.status}
                          {room.description ? ` · ${room.description}` : ''}
                        </Text>
                      </View>
                      <Text style={s.roomPrice}>{formatVnd(room.price)}/đêm</Text>
                    </View>
                  ))}
                </View>
              )}
            </>
          )}
        </View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { gap: 8 },
  toggleBtn: { minHeight: 44, alignSelf: 'flex-start', paddingHorizontal: 12, borderRadius: 8, borderWidth: 1, borderColor: '#C7D2FE', backgroundColor: '#EEF2FF', justifyContent: 'center' },
  toggleText: { color: '#4648D4', fontFamily: TYPOGRAPHY.families.semibold, fontSize: 13 },
  panel: { padding: 12, borderRadius: 10, backgroundColor: '#F8FAFC', borderWidth: 1, borderColor: '#E2E8F0', gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' },
  retryBtn: { minHeight: 44, paddingHorizontal: 10, justifyContent: 'center' },
  sectionTitle: { color: '#111827', fontFamily: TYPOGRAPHY.families.semibold, fontSize: 13, marginTop: 4 },
  meta: { color: '#475569', fontFamily: TYPOGRAPHY.families.regular, fontSize: 13 },
  body: { color: '#1E293B', fontFamily: TYPOGRAPHY.families.regular, fontSize: 13, lineHeight: 19 },
  err: { color: '#B91C1C', fontFamily: TYPOGRAPHY.families.medium, fontSize: 13 },
  photoRow: { gap: 10, paddingVertical: 4 },
  photoCard: { width: 148, gap: 4 },
  photo: { width: 148, height: 96, borderRadius: 8, backgroundColor: '#E2E8F0' },
  photoUrl: { color: '#64748B', fontSize: 11 },
  roomList: { gap: 6 },
  roomRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: 8, borderRadius: 8, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0' },
  roomName: { color: '#0F172A', fontFamily: TYPOGRAPHY.families.semibold, fontSize: 13 },
  roomPrice: { color: '#4648D4', fontFamily: TYPOGRAPHY.families.bold, fontSize: 13 },
});
