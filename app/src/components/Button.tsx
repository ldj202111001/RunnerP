import { ActivityIndicator, Pressable, StyleSheet, Text, type StyleProp, type ViewStyle } from 'react-native';

import { colors, radius, type } from '@/theme';

// primary: 꽉 찬 포인트 색 · secondary: 회색 면 · ghost: 글자만 · danger: 글자만 빨강
type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
type Size = 'lg' | 'md';

interface Props {
  label: string;
  onPress: () => void;
  variant?: Variant;
  size?: Size;
  loading?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}

const palette: Record<Variant, { bg: string; pressed: string; fg: string }> = {
  primary: { bg: colors.primary, pressed: colors.primaryPressed, fg: '#fff' },
  secondary: { bg: colors.pressed, pressed: colors.border, fg: colors.textSecondary },
  ghost: { bg: 'transparent', pressed: colors.pressed, fg: colors.textSecondary },
  danger: { bg: 'transparent', pressed: colors.dangerSoft, fg: colors.danger },
};

export function Button({ label, onPress, variant = 'primary', size = 'lg', loading, disabled, style }: Props) {
  const p = palette[variant];
  const inactive = disabled || loading;
  return (
    <Pressable
      onPress={onPress}
      disabled={inactive}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!inactive, busy: !!loading }}
      style={({ pressed }) => [
        styles.base,
        size === 'md' && styles.md,
        { backgroundColor: pressed ? p.pressed : p.bg },
        inactive && styles.dimmed,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={p.fg} size="small" />
      ) : (
        <Text style={[styles.label, size === 'md' && styles.labelMd, { color: p.fg }]} numberOfLines={1}>
          {label}
        </Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: { minHeight: 56, paddingHorizontal: 20, borderRadius: radius.lg, alignItems: 'center', justifyContent: 'center' },
  md: { minHeight: 44, borderRadius: radius.md, paddingHorizontal: 16 },
  dimmed: { opacity: 0.4 },
  label: { fontSize: 17, fontWeight: '600', letterSpacing: -0.2 },
  labelMd: { ...type.bodyStrong },
});
