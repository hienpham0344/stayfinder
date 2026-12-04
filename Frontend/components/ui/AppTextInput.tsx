import React, { forwardRef, useContext } from 'react';
import { StyleSheet, TextInput as NativeTextInput, type TextInputProps } from 'react-native';
import { TYPOGRAPHY } from '../../constants/tokens';
import { FontAvailability, resolveTextStyle } from './AppText';

export const AppTextInput = forwardRef<React.ElementRef<typeof NativeTextInput>, TextInputProps>(function AppTextInput({ style, multiline, ...props }, ref) {
  const fontsAvailable = useContext(FontAvailability);
  return <NativeTextInput ref={ref} multiline={multiline} underlineColorAndroid="transparent" {...props}
    style={resolveTextStyle({ fontFamily: TYPOGRAPHY.families.regular, fontSize: 16, lineHeight: 24,
      minHeight: 48, textAlignVertical: multiline ? 'top' : 'center', ...StyleSheet.flatten(style) }, fontsAvailable)} />;
});
