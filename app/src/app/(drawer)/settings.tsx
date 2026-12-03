import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { coachDb, goalsDb, profileDb } from '@/db';
import { Button } from '@/components/Button';
import { Card, SectionTitle } from '@/components/Card';
import { StyleSlider } from '@/components/StyleSlider';
import { NextRunCard } from '@/components/Workout';
import { seedSampleRuns } from '@/dev/seedRuns';
import { defaultIntensity, runnerStyle, type Recommendation } from '@/engine/planner';
import { colors, spacing, type } from '@/theme';

// 0·50·100은 온보딩의 세 가지 목적과 같습니다.
const MARKS = [
  { value: 0, label: '일반인' },
  { value: 50, label: '기록 깨기' },
  { value: 100, label: '운동선수' },
];
const DEFAULT_WEEKLY_DAYS = 3;

// 사용자 설정: 러너 성향 슬라이더 (온보딩에서 고른 목적을 나중에 조절)
export default function SettingsScreen() {
  const insets = useSafeAreaInsets();
  const [intensity, setIntensity] = useState<number | null>(null);
  const [preview, setPreview] = useState<Recommendation | null>(null);
  const [saved, setSaved] = useState(false);
  const [seeding, setSeeding] = useState<'idle' | 'busy' | 'done' | 'error'>('idle');
  const request = useRef(0);

  const loadPreview = useCallback(async (v?: number) => {
    const id = ++request.current;
    const rec = await coachDb.next(v).catch(() => null);
    if (id === request.current) setPreview(rec); // 늦게 온 예전 결과는 버림
  }, []);

  useFocusEffect(
    useCallback(() => {
      (async () => {
        const [profile, goal] = await Promise.all([profileDb.get(), goalsDb.current()]);
        setIntensity(profile?.intensity ?? (goal ? defaultIntensity(goal.type) : 50));
        setSaved(false);
        void loadPreview();
      })().catch(() => setIntensity(50));
    }, [loadPreview]),
  );

  const save = async (v: number) => {
    setIntensity(v);
    void loadPreview(v);
    try {
      const profile = await profileDb.get();
      await profileDb.update({ weekly_days: profile?.weekly_days ?? DEFAULT_WEEKLY_DAYS, intensity: v });
      setSaved(true);
    } catch {
      setSaved(false);
    }
  };

  if (intensity == null) return <View style={styles.screen} />;
  const style = runnerStyle(intensity);

  return (
    <ScrollView style={styles.screen} contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + spacing.xxl }]}>
      <SectionTitle title="러너 성향" right={saved ? <Text style={styles.saved}>저장됨</Text> : null} />
      <Card style={styles.card}>
        <View style={styles.head}>
          <Text style={styles.styleLabel}>{style.label}</Text>
          <Text style={styles.value}>{intensity}</Text>
        </View>
        <Text style={styles.desc}>{style.desc}</Text>
        <StyleSlider
          value={intensity}
          marks={MARKS}
          onChange={(v) => {
            setIntensity(v);
            setSaved(false);
          }}
          onComplete={(v) => void save(v)}
        />
      </Card>
      <Text style={styles.note}>
        오른쪽으로 갈수록 강한 훈련이 잦아지고 이지런·장거리가 길어져요. 종목·대회 날짜 같은 목표는 그대로예요.
      </Text>

      {preview ? (
        <>
          <SectionTitle title="이 설정이면 다음 러닝은" />
          <NextRunCard rec={preview} onPress={() => router.navigate('/today')} />
        </>
      ) : null}

      {__DEV__ ? (
        <>
          <SectionTitle title="개발용" />
          <Button
            variant="secondary"
            size="md"
            label={seeding === 'done' ? '샘플 기록 10개를 넣었어요' : seeding === 'error' ? '실패, 다시 시도' : '샘플 기록 10개 넣기 (청주 무심천)'}
            loading={seeding === 'busy'}
            disabled={seeding === 'busy' || seeding === 'done'}
            onPress={() => {
              setSeeding('busy');
              seedSampleRuns()
                .then(() => {
                  setSeeding('done');
                  void loadPreview();
                })
                .catch(() => setSeeding('error'));
            }}
          />
        </>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  scroll: { paddingHorizontal: spacing.xl },
  card: { gap: spacing.md },
  head: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  styleLabel: { ...type.h2, color: colors.text },
  value: { ...type.stat, color: colors.primary },
  desc: { ...type.body, color: colors.textSecondary },
  note: { ...type.caption, color: colors.muted, marginTop: spacing.sm, lineHeight: 18 },
  saved: { ...type.caption, color: colors.success, fontWeight: '700' },
});
