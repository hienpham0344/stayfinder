import React, { useEffect, useRef, useState } from 'react';
import { Animated, Platform, View, StyleSheet, Modal, Pressable, ScrollView, KeyboardAvoidingView } from 'react-native';
import { AppText as Text } from './AppText';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { COLORS, RADII, TYPOGRAPHY } from '../../constants/tokens';
import { OVERLAY_MOTION, useOverlayMotion } from './useOverlayMotion';
import { useUserWindowDimensions } from './useUserWindowDimensions';

interface BottomSheetWrapperProps {
  visible: boolean; onClose: () => void; title?: string; children: React.ReactNode;
  variant?: 'searchCriteria' | 'searchFilters' | 'searchDestination' | 'searchDates' | 'searchGuests';
}
export function BottomSheetWrapper({ visible, onClose, title, children, variant }: BottomSheetWrapperProps) {
  const insets = useSafeAreaInsets();
  const { height } = useUserWindowDimensions();
  const [activeVariant, setActiveVariant] = useState(variant);
  const [overlayVisible, setOverlayVisible] = useState(visible);
  const lastContent = useRef(children);
  const lastTitle = useRef(title);
  if (visible && activeVariant === variant) { lastContent.current = children; lastTitle.current = title; }
  const targetHeight = activeVariant === 'searchDates' ? 640 : activeVariant === 'searchDestination' ? 566 : activeVariant === 'searchFilters' ? 650 : 480;
  const sheetHeight = Math.min(targetHeight + insets.bottom, height - insets.top - 24);
  const motion = useOverlayMotion(overlayVisible, { distance: sheetHeight });
  useEffect(() => {
    if (!visible) { setOverlayVisible(false); return; }
    if (activeVariant === variant || !motion.presented) {
      setActiveVariant(variant); setOverlayVisible(true); return;
    }
    setOverlayVisible(false);
    const timer = setTimeout(() => {
      setActiveVariant(variant); setOverlayVisible(true);
    }, motion.reduced ? 0 : OVERLAY_MOTION.exit);
    return () => clearTimeout(timer);
  }, [visible, variant, activeVariant, motion.presented, motion.reduced]);
  return <Modal visible={motion.presented} transparent animationType="none" onRequestClose={onClose}>
    <KeyboardAvoidingView enabled={Platform.OS !== 'web'} behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1, justifyContent: 'flex-end' }}>
      <Animated.View style={[StyleSheet.absoluteFill, motion.backdropStyle]}><Pressable accessibilityRole="button" accessibilityLabel="Đóng bảng chọn" onPress={onClose} style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.3)' }]} /></Animated.View>
      <Animated.View key={activeVariant} testID="bottom-sheet-panel" accessibilityViewIsModal style={[styles.sheetContainer, { maxHeight: sheetHeight, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 0 }, motion.panelStyle]}>
        <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Đóng bảng chọn" style={{ minHeight: 48, alignItems: 'center', justifyContent: 'flex-start' }}><View style={styles.dragHandle} /></Pressable>
        {lastTitle.current && <View style={styles.header}><Text accessibilityRole="header" style={styles.title}>{lastTitle.current}</Text><Pressable hitSlop={10} onPress={onClose} accessibilityRole="button" accessibilityLabel="Đóng bảng chọn"><Ionicons name="close" size={24} color={COLORS.dark} /></Pressable></View>}
        <ScrollView style={{ flexGrow: 0, flexShrink: 1 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: Math.max(16, insets.bottom) }}>{lastContent.current}</ScrollView>
      </Animated.View>
    </KeyboardAvoidingView>
  </Modal>;
}

const styles = StyleSheet.create({
  sheetContainer: {
    width: '100%',
    maxWidth: Platform.OS === 'web' ? 600 : undefined,
    alignSelf: 'center',
    backgroundColor: COLORS.bgSurface,
    borderTopLeftRadius: RADII.xl,
    borderTopRightRadius: RADII.xl,
    paddingTop: 8,
    paddingHorizontal: 20,
    paddingBottom: 32,
    maxHeight: '85%',
  },
  dragHandle: {
    width: 36,
    height: 4,
    borderRadius: RADII.full,
    backgroundColor: COLORS.borderDark,
    alignSelf: 'center',
    marginBottom: 12,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderLight,
    marginBottom: 16,
  },
  title: {
    fontFamily: TYPOGRAPHY.fontFamily,
    fontSize: TYPOGRAPHY.sizes.lg,
    fontWeight: '700',
    color: COLORS.dark,
  },
});
