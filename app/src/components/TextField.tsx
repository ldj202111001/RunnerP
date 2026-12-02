import { useState } from 'react';
import { StyleSheet, TextInput, type TextInputProps } from 'react-native';

import { colors, radius, spacing } from '@/theme';

// 회색 면 입력칸. 포커스하면 포인트 색 테두리
export function TextField({ style, ...rest }: TextInputProps) {
  const [focused, setFocused] = useState(false);
  return (
    <TextInput
      {...rest}
      style={[styles.input, focused && styles.focused, style]}
      placeholderTextColor={colors.subtle}
      onFocus={(e) => {
        setFocused(true);
        rest.onFocus?.(e);
      }}
      onBlur={(e) => {
        setFocused(false);
        rest.onBlur?.(e);
      }}
    />
  );
}

const styles = StyleSheet.create({
  input: {
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1.5,
    borderColor: colors.surfaceAlt,
    borderRadius: radius.md,
    paddingHorizontal: spacing.lg,
    minHeight: 54,
    fontSize: 17,
    color: colors.text,
  },
  focused: { borderColor: colors.primary, backgroundColor: colors.surface },
});
