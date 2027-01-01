import React, { forwardRef, useId } from 'react';
import { View, StyleSheet, type TextInput as NativeTextInput, type TextInputProps, type ViewStyle } from 'react-native';
import { AppText as Text } from './AppText';
import { AppTextInput as TextInput } from './AppTextInput';
import { COLORS, RADII, TYPOGRAPHY } from '../../constants/tokens';

interface InputProps extends TextInputProps {
  label?: string;
  error?: string;
  helperText?: string;
  theme?: 'dark' | 'light';
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
  containerStyle?: ViewStyle;
}

export const Input = forwardRef<React.ElementRef<typeof NativeTextInput>, InputProps>(function Input({
  label,
  error,
  helperText,
  theme = 'dark',
  leftIcon,
  rightIcon,
  containerStyle,
  style,
  ...props
}, ref) {
  const labelId = useId();
  const hintId = useId();
  const hint = error || helperText;
  const light = theme === 'light';
  return (
    <View style={[styles.wrapper, containerStyle]}>
      {label && <Text nativeID={labelId} style={[styles.label, light && styles.lightText]}>{label}</Text>}
      <View style={[styles.inputContainer, light && styles.lightContainer, props.multiline && styles.multilineContainer, !!error && styles.inputError, !!error && light && styles.lightErrorBorder]}>
        {leftIcon && <View style={styles.iconContainer}>{leftIcon}</View>}
        <TextInput
          ref={ref}
          accessibilityLabel={props.accessibilityLabel ?? label}
          accessibilityLabelledBy={label ? labelId : undefined}
          aria-describedby={hint ? hintId : undefined}
          aria-invalid={!!error}
          placeholderTextColor={light ? '#8B9299' : COLORS.textPlaceholder}
          style={[styles.input, light && styles.lightText, props.multiline && styles.multilineInput, style]}
          {...props}
        />
        {rightIcon && <View style={styles.iconContainer}>{rightIcon}</View>}
      </View>
      {hint && <Text nativeID={hintId} accessibilityRole={error ? 'alert' : undefined} accessibilityLiveRegion="polite"
        style={[styles.helperText, light && styles.lightHelper, !!error && styles.errorText, !!error && light && styles.lightError]}>{hint}</Text>}
    </View>
  );
});

const styles = StyleSheet.create({
  wrapper: {
    width: '100%',
    marginBottom: 12,
  },
  label: {
    fontFamily: TYPOGRAPHY.families.semibold,
    fontSize: TYPOGRAPHY.sizes.base,
    lineHeight: TYPOGRAPHY.lineHeights.base,
    color: COLORS.dark,
    marginBottom: 6,
  },
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.bgSurface,
    borderWidth: 1,
    borderColor: COLORS.borderControl,
    borderRadius: RADII.md,
    paddingHorizontal: 14,
    minHeight: 50,
    gap: 8,
  },
  inputError: {
    borderColor: COLORS.validation,
  },
  iconContainer: { flexShrink: 0 },
  multilineContainer: { alignItems: 'flex-start' },
  multilineInput: { minHeight: 96, textAlignVertical: 'top' },
  input: {
    flex: 1,
    minWidth: 0,
    minHeight: 48,
    paddingHorizontal: 0,
    paddingVertical: 12,
    textAlignVertical: 'center',
    fontFamily: TYPOGRAPHY.families.regular,
    fontSize: TYPOGRAPHY.sizes.md,
    lineHeight: TYPOGRAPHY.lineHeights.md,
    color: COLORS.dark,
  },
  errorText: {
    fontFamily: TYPOGRAPHY.families.regular,
    fontSize: TYPOGRAPHY.sizes.xs,
    lineHeight: TYPOGRAPHY.lineHeights.xs,
    color: COLORS.validation,
    marginTop: 4,
  },
  helperText: { color: COLORS.textSecondary, fontSize: 12, lineHeight: 18, marginTop: 4 },
  lightText: { color: '#111827' },
  lightContainer: { backgroundColor: '#FFFEFC', borderColor: '#DEDAD4', minHeight: 56, borderRadius: 12 },
  lightError: { color: '#B91C1C' },
  lightErrorBorder: { borderColor: '#B91C1C' },
  lightHelper: { color: '#4B5563' },
});
