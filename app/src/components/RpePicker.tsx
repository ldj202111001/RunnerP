// 체감 강도(RPE) 1–10 고르기. 고르기 전엔 회색, 고르면 그 RPE가 해당하는 존 색 (1–2 Z1 … 9–10 Z5)

import { Pressable, StyleSheet, Text, View } from 'react-native';

import { zoneOfRpe } from '@/engine/zones';
import { colors, radius, spacing, type, zoneColors } from '@/theme';

export const RPE_LABELS: Record<number, string> = {
  1: '아주 쉬움 · 걷는 듯한 느낌',
  2: '쉬움 · 노래도 부를 수 있음',
  3: '편함 · 대화가 자연스러움',
  4: '편함 · 대화는 되지만 숨이 조금 참',
  5: '약간 힘듦 · 짧은 문장만 말할 수 있음',
  6: '힘듦 · 말하기가 불편함',
  7: '힘들지만 버틸 만함 · 몇 단어만',
  8: '매우 힘듦 · 말하기 어려움',
  9: '거의 한계 · 오래 못 버팀',
  10: '최대 · 더는 못 뛰겠음',
};

interface Props {
  value: number | null;
  onChange: (rpe: number) => void;
  disabled?: boolean;
}

export function RpePicker({ value, onChange, disabled }: Props) {
  const rows = [
    [1, 2, 3, 4, 5],
    [6, 7, 8, 9, 10],
  ];
  return (
    <View style={styles.root}>
      {rows.map((row) => (
        <View key={row[0]} style={styles.row}>
          {row.map((n) => {
            const c = zoneColors[zoneOfRpe(n)];
            const selected = value === n;
            return (
              <Pressable
                key={n}
                disabled={disabled}
                onPress={() => onChange(n)}
                accessibilityRole="radio"
                accessibilityState={{ selected, disabled }}
                accessibilityLabel={`RPE ${n}, ${RPE_LABELS[n]}`}
                style={({ pressed }) => [
                  styles.cell,
                  { backgroundColor: selected ? c.fg : colors.surfaceAlt },
                  pressed && !selected && styles.pressed,
                ]}
              >
                <Text style={[styles.num, { color: selected ? '#fff' : colors.textSecondary }]}>{n}</Text>
              </Pressable>
            );
          })}
        </View>
      ))}
      <Text style={[styles.desc, value == null && styles.descEmpty]}>
        {value == null ? '1 아주 쉬움 – 10 최대' : `${value} · ${RPE_LABELS[value]}`}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: spacing.sm },
  row: { flexDirection: 'row', gap: spacing.sm },
  cell: { flex: 1, height: 48, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  pressed: { backgroundColor: colors.pressed },
  num: { ...type.h3, fontVariant: ['tabular-nums'] },
  desc: { ...type.bodyStrong, color: colors.text, textAlign: 'center', marginTop: spacing.sm },
  descEmpty: { ...type.body, color: colors.muted },
});
