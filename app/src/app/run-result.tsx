import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { coachDb, runsDb } from '@/db';
import type { Run } from '@/db/types';
import type { Recommendation } from '@/engine/planner';
import { Button } from '@/components/Button';
import { Card, SectionTitle } from '@/components/Card';
import { RpePicker } from '@/components/RpePicker';
import { RunSummary } from '@/components/RunSummary';
import { TextField } from '@/components/TextField';
import { NextRunCard } from '@/components/Workout';
import { colors, spacing, type } from '@/theme';

// S5 결과 입력 (S3 종료 후 자동 진입): 체감 강도(RPE)를 고르면 바로 저장하고 다음 러닝 추천을 다시 계산합니다.
// 심박계 연동으로 평균 심박이 들어온 러닝은 심박으로 강도를 정하므로 RPE는 선택입니다.
export default function RunResultScreen() {
  const { runId } = useLocalSearchParams<{ runId: string }>();
  const insets = useSafeAreaInsets();
  const [run, setRun] = useState<Run | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [memo, setMemo] = useState('');
  const [next, setNext] = useState<Recommendation | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const refreshNext = useCallback(() => {
    coachDb
      .next()
      .then(setNext)
      .catch(() => setNext(null));
  }, []);

  useEffect(() => {
    runsDb
      .get(Number(runId))
      .then((r) => {
        setRun(r);
        setMemo(r.memo ?? '');
      })
      .catch(() => setError('러닝 기록을 불러오지 못했습니다.'));
    refreshNext();
  }, [runId, refreshNext]);

  const pickRpe = async (rpe: number) => {
    if (!run) return;
    const before = run;
    setRun({ ...run, rpe }); // 누른 즉시 표시
    setSaveError(null);
    try {
      setRun(await runsDb.feedback(run.id, { rpe }));
      refreshNext();
    } catch {
      setRun(before);
      setSaveError('저장하지 못했습니다. 다시 눌러 주세요.');
    }
  };

  const finish = async () => {
    if (run && memo.trim() !== (run.memo ?? '')) {
      setSaving(true);
      try {
        await runsDb.feedback(run.id, { memo });
      } catch {
        setSaving(false);
        setSaveError('메모를 저장하지 못했습니다.');
        return;
      }
    }
    router.dismissTo('/');
  };

  if (error) {
    return (
      <View style={styles.center}>
        <Ionicons name="cloud-offline-outline" size={40} color={colors.muted} />
        <Text style={styles.errorText}>{error}</Text>
        <Button variant="secondary" label="홈으로" onPress={() => router.dismissTo('/')} />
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

  const hasHr = run.avg_hr != null;

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <RunSummary run={run} badge="러닝 완료" />

        <SectionTitle title={hasHr ? '얼마나 힘들었나요? (선택)' : '얼마나 힘들었나요?'} />
        <Card style={styles.feedback}>
          {hasHr ? (
            <Text style={styles.hint}>평균 심박 {run.avg_hr} bpm으로 강도를 계산했어요. 느낌을 남기고 싶으면 골라 주세요.</Text>
          ) : (
            <Text style={styles.hint}>고른 강도로 훈련량을 계산해 다음 러닝 추천에 반영해요.</Text>
          )}
          <RpePicker value={run.rpe} onChange={(v) => void pickRpe(v)} />
          {run.load != null ? <Text style={styles.load}>훈련 부하 {run.load} (분 × RPE)</Text> : null}
          <TextField
            icon="create-outline"
            placeholder="메모 (선택) · 예: 다리가 무거웠음"
            value={memo}
            onChangeText={setMemo}
            maxLength={500}
          />
          {saveError ? <Text style={styles.saveError}>{saveError}</Text> : null}
        </Card>

        {next ? (
          <>
            <SectionTitle title="다음 러닝" />
            <NextRunCard rec={next} onPress={() => router.navigate('/today')} />
          </>
        ) : null}
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: insets.bottom + spacing.md }]}>
        <Button
          label={run.rpe == null && !hasHr ? '건너뛰고 완료' : '완료'}
          variant={run.rpe == null && !hasHr ? 'secondary' : undefined}
          icon="checkmark"
          loading={saving}
          onPress={() => void finish()}
        />
      </View>
    </KeyboardAvoidingView>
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
  container: { padding: spacing.xl, paddingBottom: spacing.xxxl },

  feedback: { gap: spacing.lg },
  hint: { ...type.caption, color: colors.textSecondary, lineHeight: 18 },
  load: { ...type.caption, color: colors.muted, textAlign: 'center', marginTop: -spacing.sm },
  saveError: { ...type.caption, color: colors.danger },

  footer: {
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.md,
    backgroundColor: colors.surface,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
});
