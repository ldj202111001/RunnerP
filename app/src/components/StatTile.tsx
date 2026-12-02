import { StyleSheet, Text, View } from 'react-native';

import { colors, spacing, type } from '@/theme';

interface Props {
  label: string;
  value: string;
  unit?: string;
}

// 이름(위, 회색) + 값(아래, 크게)으로 된 지표 칸 (덩어리 안 2열 격자에 씁니다)
export function StatTile({ label, value, unit }: Props) {
  return (
    <View style={styles.tile}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.valueRow}>
        <Text style={styles.value} numberOfLines={1} adjustsFontSizeToFit>
          {value}
        </Text>
        {unit ? <Text style={styles.unit}>{unit}</Text> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  tile: { width: '50%', paddingVertical: spacing.md, paddingRight: spacing.sm },
  label: { ...type.caption, color: colors.muted },
  valueRow: { flexDirection: 'row', alignItems: 'baseline', gap: 3, marginTop: 4 },
  value: { ...type.stat, color: colors.text, flexShrink: 1 },
  unit: { ...type.bodyStrong, color: colors.muted },
});
