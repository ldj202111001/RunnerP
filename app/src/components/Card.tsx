import type { ReactNode } from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { colors, radius, spacing, type } from '@/theme';

interface Props {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}

// 회색 바탕 위의 흰 덩어리. 테두리·그림자 없이 바탕색 차이만으로 구분합니다.
export function Card({ children, style }: Props) {
  return <View style={[styles.card, style]}>{children}</View>;
}

// 덩어리 위에 붙는 제목 (예: "1km 구간")
export function SectionTitle({ title, right }: { title: string; right?: ReactNode }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {right}
    </View>
  );
}

// 덩어리 안의 "이름 ······ 값" 한 줄
export function InfoRow({ label, value, strong }: { label: string; value: ReactNode; strong?: boolean }) {
  return (
    <View style={styles.infoRow}>
      <Text style={styles.infoLabel}>{label}</Text>
      {typeof value === 'string' ? (
        <Text style={[styles.infoValue, strong && styles.infoStrong]} numberOfLines={1}>
          {value}
        </Text>
      ) : (
        value
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    padding: spacing.xl,
  },
  section: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.xxl,
    marginBottom: spacing.md,
    paddingHorizontal: spacing.xs,
  },
  sectionTitle: { ...type.h3, color: colors.text },
  infoRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.lg, minHeight: 28 },
  infoLabel: { ...type.body, color: colors.muted },
  infoValue: { ...type.bodyStrong, color: colors.text, fontVariant: ['tabular-nums'], flexShrink: 1, textAlign: 'right' },
  infoStrong: { color: colors.primary, fontSize: 17, fontWeight: '700' },
});
