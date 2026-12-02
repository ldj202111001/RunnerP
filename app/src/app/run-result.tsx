import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { coachDb, profileDb, runsDb } from '@/db';
import type { Profile, Run } from '@/db/types';
import type { Recommendation } from '@/engine/planner';
import { Button } from '@/components/Button';
import { Card, SectionTitle } from '@/components/Card';
import { HR_ERROR, HrField, parseHr } from '@/components/HrField';
import { RpePicker } from '@/components/RpePicker';
import { RunSummary } from '@/components/RunSummary';
import { TextField } from '@/components/TextField';
import { NextRunCard } from '@/components/Workout';
import { colors, spacing, type } from '@/theme';

// S5 결과 입력 (S3 종료 후 자동 진입): 체감 강도(RPE)를 고르면 바로 저장하고 다음 러닝 추천을 다시 계산합니다.
// 워치에 나온 평균 심박을 적으면 심박으로 강도를 정하므로 RPE는 선택입니다 (자동 연동은 아직 없음).
export default function RunResultScreen() {
  const { runId } = useLocalSearchParams<{ runId: string }>();
  const insets = useSafeAreaInsets();
  const [run, setRun] = useState<Run | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [memo, setMemo] = useState('');
  const [next, setNext] = useState<Recommendation | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [hrText, setHrText] = useState('');
  const [profile, setProfile] = useState<Profile | null>(null);
  const [birthYear, setBirthYear] = useState('');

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
        setHrText(r.avg_hr != null ? String(r.avg_hr) : '');
      })
      .catch(() => setError('러닝 기록을 불러오지 못했습니다.'));
    refreshNext();
    profileDb
      .get()
      .then(setProfile)
      .catch(() => setProfile(null));
  }, [runId, refreshNext]);

  // 적은 심박 저장. 바뀐 게 없으면 그냥 통과, 잘못 적었으면 false
  const saveHr = async (): Promise<boolean> => {
    if (!run) return true;
    const hr = parseHr(hrText);
    if (hr === 'invalid') {
      setSaveError(HR_ERROR);
      return false;
    }
    if (hr === run.avg_hr) return true;
    setSaveError(null);
    try {
      setRun(await runsDb.feedback(run.id, { avg_hr: hr }));
      refreshNext();
      return true;
    } catch {
      setSaveError('심박을 저장하지 못했습니다. 다시 적어 주세요.');
      return false;
    }
  };

  // 최대 심박을 모르면 심박으로 강도를 못 정하므로 출생 연도를 받아 추정 (208 − 0.7 × 나이)
  const saveBirthYear = async () => {
    const y = Number(birthYear);
    if (!/^\d{4}$/.test(birthYear) || y < 1930 || y > new Date().getFullYear() - 10) {
      setSaveError('출생 연도를 확인해 주세요.');
      return;
    }
    setSaveError(null);
    try {
      if (!profile) return;
      setProfile(await profileDb.update({ weekly_days: profile.weekly_days, birth_year: y }));
      refreshNext();
    } catch {
      setSaveError('출생 연도를 저장하지 못했습니다.');
    }
  };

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
    if (!(await saveHr())) return;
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
  const needAge = hasHr && profile != null && !profile.max_hr && !profile.birth_year;

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <RunSummary run={run} badge="러닝 완료" />

        <SectionTitle title={hasHr ? '얼마나 힘들었나요? (선택)' : '얼마나 힘들었나요?'} />
        <Card style={styles.feedback}>
          {hasHr ? (
            <Text style={styles.hint}>평균 심박 {run.avg_hr} bpm으로 강도를 계산했어요. 느낌을 남기고 싶으면 골라 주세요.</Text>
          ) : (
            <Text style={styles.hint}>
              고른 강도로 훈련량을 계산해 다음 러닝 추천에 반영해요. 워치가 있으면 평균 심박을 적어 주세요.
            </Text>
          )}
          <HrField value={hrText} onChangeText={setHrText} onCommit={() => void saveHr()} />
          {needAge ? (
            <View style={styles.age}>
              <Text style={styles.hint}>심박으로 강도를 정하려면 최대 심박이 필요해요. 출생 연도로 추정할게요.</Text>
              <TextField
                placeholder="출생 연도 · 예: 2002"
                keyboardType="number-pad"
                returnKeyType="done"
                maxLength={4}
                value={birthYear}
                onChangeText={setBirthYear}
                onEndEditing={() => void saveBirthYear()}
                onSubmitEditing={() => void saveBirthYear()}
              />
            </View>
          ) : null}
          <RpePicker value={run.rpe} onChange={(v) => void pickRpe(v)} />
          {run.load != null ? <Text style={styles.load}>훈련 부하 {run.load} (분 × RPE)</Text> : null}
          <TextField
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
  container: { padding: spacing.lg, paddingBottom: spacing.xxxl },

  feedback: { gap: spacing.lg },
  hint: { ...type.body, color: colors.muted },
  age: { gap: spacing.sm },
  load: { ...type.caption, color: colors.muted, textAlign: 'center', marginTop: -spacing.sm },
  saveError: { ...type.caption, color: colors.danger },

  footer: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    backgroundColor: colors.background,
  },
});
