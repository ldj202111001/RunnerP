import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, View } from 'react-native';

import { runsDb } from '@/db';
import type { Run } from '@/db/types';
import { Button } from '@/components/Button';
import { Card, SectionTitle } from '@/components/Card';
import { HR_ERROR, HrField, parseHr } from '@/components/HrField';
import { RpePicker } from '@/components/RpePicker';
import { RunSummary } from '@/components/RunSummary';
import { StatTile } from '@/components/StatTile';
import { colors, radius, spacing, type } from '@/theme';

// S6 러닝 상세: 지난 러닝 하나의 경로·지표·구간, 체감 강도(RPE)·평균 심박 입력·수정, 그리고 삭제
export default function RunDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [run, setRun] = useState<Run | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [hrText, setHrText] = useState('');

  useEffect(() => {
    runsDb
      .get(Number(id))
      .then((r) => {
        setRun(r);
        setHrText(r.avg_hr != null ? String(r.avg_hr) : '');
      })
      .catch(() => setError('러닝 기록을 불러오지 못했습니다.'));
  }, [id]);

  const remove = async () => {
    setDeleting(true);
    try {
      await runsDb.remove(Number(id));
      router.back();
    } catch {
      setDeleting(false);
      Alert.alert('삭제하지 못했습니다', '잠시 후 다시 시도해 주세요.');
    }
  };

  // 결과 화면에서 건너뛴 RPE도 여기서 넣거나 고칠 수 있습니다.
  const pickRpe = async (rpe: number) => {
    if (!run) return;
    const before = run;
    setRun({ ...run, rpe });
    try {
      setRun(await runsDb.feedback(run.id, { rpe }));
    } catch {
      setRun(before);
      Alert.alert('저장하지 못했습니다', '잠시 후 다시 시도해 주세요.');
    }
  };

  const saveHr = async () => {
    if (!run) return;
    const hr = parseHr(hrText);
    if (hr === 'invalid') {
      Alert.alert('심박을 확인해 주세요', HR_ERROR);
      return;
    }
    if (hr === run.avg_hr) return;
    try {
      setRun(await runsDb.feedback(run.id, { avg_hr: hr }));
    } catch {
      Alert.alert('저장하지 못했습니다', '잠시 후 다시 시도해 주세요.');
    }
  };

  const confirmRemove = () =>
    Alert.alert('기록 삭제', '이 러닝 기록을 삭제할까요? 되돌릴 수 없습니다.', [
      { text: '취소', style: 'cancel' },
      { text: '삭제', style: 'destructive', onPress: () => void remove() },
    ]);

  if (error) {
    return (
      <View style={styles.center}>
        <Text style={styles.errorText}>{error}</Text>
        <Button variant="secondary" label="돌아가기" onPress={() => router.back()} />
      </View>
    );
  }
  if (!run) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.container}>
      <RunSummary run={run} />

      <SectionTitle title="체감 강도 (RPE)" />
      <Card>
        <View style={styles.hr}>
          <HrField value={hrText} onChangeText={setHrText} onCommit={() => void saveHr()} />
        </View>
        <RpePicker value={run.rpe} onChange={(v) => void pickRpe(v)} />
        {run.load != null || run.avg_hr != null ? (
          <View style={styles.grid}>
            <StatTile label="훈련 부하 (분 × RPE)" value={run.load != null ? String(run.load) : '-'} />
            {run.avg_hr != null ? <StatTile label="평균 심박" value={String(run.avg_hr)} unit="bpm" /> : null}
          </View>
        ) : null}
        {run.memo ? <Text style={styles.memo}>{run.memo}</Text> : null}
      </Card>

      <Button
        variant="danger"
        label="기록 삭제"
        loading={deleting}
        onPress={confirmRemove}
        style={styles.delete}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.lg,
    padding: spacing.xxl,
    backgroundColor: colors.background,
  },
  errorText: { ...type.body, color: colors.textSecondary },
  container: { padding: spacing.lg, paddingBottom: spacing.xxxl },
  hr: { marginBottom: spacing.lg },
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginTop: spacing.md },
  memo: {
    ...type.body,
    color: colors.textSecondary,
    marginTop: spacing.lg,
    backgroundColor: colors.surfaceAlt,
    borderRadius: radius.md,
    padding: spacing.lg,
  },
  delete: { marginTop: spacing.xl },
});
