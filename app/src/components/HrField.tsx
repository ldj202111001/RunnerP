// 워치에 나온 평균 심박을 직접 적는 칸 (자동 연동 대신). 숫자만 받고 오른쪽에 bpm

import { StyleSheet, Text, View } from 'react-native';

import { TextField } from '@/components/TextField';
import { colors, spacing, type } from '@/theme';

// 빈칸이면 null(지우기), 40–230 정수가 아니면 'invalid'
export function parseHr(text: string): number | null | 'invalid' {
  const t = text.trim();
  if (!t) return null;
  if (!/^\d+$/.test(t)) return 'invalid';
  const n = Number(t);
  return n >= 40 && n <= 230 ? n : 'invalid';
}

export const HR_ERROR = '평균 심박은 40–230 사이 숫자로 적어 주세요.';

interface Props {
  value: string;
  onChangeText: (text: string) => void;
  onCommit: () => void; // 입력을 마쳤을 때 (키보드 완료·칸 벗어남)
}

export function HrField({ value, onChangeText, onCommit }: Props) {
  return (
    <View style={styles.row}>
      <Text style={styles.label}>워치 평균 심박</Text>
      <TextField
        style={styles.input}
        placeholder="예: 152"
        keyboardType="number-pad"
        returnKeyType="done"
        maxLength={3}
        value={value}
        onChangeText={(t) => onChangeText(t.replace(/[^0-9]/g, ''))}
        onEndEditing={onCommit}
        onSubmitEditing={onCommit}
      />
      <Text style={styles.unit}>bpm</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  label: { ...type.bodyStrong, color: colors.text, flex: 1 },
  input: { width: 96, textAlign: 'center' },
  unit: { ...type.body, color: colors.muted },
});
