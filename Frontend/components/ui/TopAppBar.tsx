import React from 'react';
import { View, StyleSheet, TouchableOpacity } from 'react-native';
import { AppText as Text } from './AppText';
import { useRouter } from 'expo-router';
import { Se121SharedAsset } from './Se121SharedAssets';
import Ionicons from '@expo/vector-icons/Ionicons';
import { COLORS, SIZES, SPACING, TYPOGRAPHY } from '../../constants/tokens';

interface TopAppBarProps {
  title: string;
  showBack?: boolean;
  onBackPress?: () => void;
  rightAction?: React.ReactNode;
}

export const TopAppBar: React.FC<TopAppBarProps> = ({
  title,
  showBack = true,
  onBackPress,
  rightAction,
}) => {
  const router = useRouter();

  const handleBack = () => {
    if (onBackPress) {
      onBackPress();
    } else if (router.canGoBack()) {
      router.back();
    } else {
      router.dismissTo('/');
    }
  };

  return (
    <View style={styles.container}>
      {showBack ? (
        <TouchableOpacity style={styles.backButton} onPress={handleBack} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel="Quay lại">
          <Se121SharedAsset source={require('../../assets/figma/shared/135-9-imgContainer.svg')} width={16} nativeFallback={<Ionicons name="arrow-back" size={16} color={COLORS.primary} />} />
        </TouchableOpacity>
      ) : (
        <View style={styles.placeholder} />
      )}

      <Text style={styles.title} >
        {title}
      </Text>

      {rightAction ? (
        <View style={styles.rightAction}>{rightAction}</View>
      ) : (
        <View style={styles.placeholder} />
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    minHeight: SIZES.appBar,
    paddingVertical: 4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.lg,
    backgroundColor: COLORS.bgMain,
  },
  backButton: {
    width: SIZES.iconButton,
    height: SIZES.iconButton,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    minWidth: 0,

    fontFamily: TYPOGRAPHY.families.bold,
    fontSize: TYPOGRAPHY.sizes.lg,
    lineHeight: TYPOGRAPHY.lineHeights.lg,
    letterSpacing: -0.24,
    color: COLORS.primary,
    textAlign: 'center',
    flex: 1,
  },
  rightAction: {
    width: SIZES.iconButton,
    alignItems: 'flex-end',
  },
  placeholder: {
    width: SIZES.iconButton,
  },
});
