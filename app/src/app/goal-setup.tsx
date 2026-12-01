import Ionicons from '@expo/vector-icons/Ionicons';
import { useState, type ComponentProps } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { goalsDb, profileDb, ValidationError } from '@/db';
import type { Goal, GoalCreateRequest, GoalType } from '@/db/types';
import { defaultIntensity } from '@/engine/planner';
import { useSession } from '@/session';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { TextField } from '@/components/TextField';
import { colors, radius, spacing, type } from '@/theme';
import { formatDate, formatDuration, parseDuration, toISODate } from '@/utils/format';

type Step = 'type' | 'detail' | 'level' | 'done';

const TYPES: { value: GoalType; icon: ComponentProps<typeof Ionicons>['name']; title: string; desc: string }[] = [
  {
    value: 'HEALTH',
    icon: 'heart-outline',
    title: '건강하게 꾸준히',
    desc: '직장인·취미 러너. 다음 날 지치지 않을 만큼만 달리며 건강을 챙겨요.',
  },
  {
    value: 'IMPROVE',
    icon: 'trending-up-outline',
    title: '기록 단축',
    desc: '대회는 없지만 5K·10K 기록을 줄이고 싶어요.',
  },
  {
    value: 'RACE',
    icon: 'trophy-outline',
    title: '대회 준비',
    desc: '대회 날짜에 맞춰 최고 기록을 노려요. 강도 높은 훈련도 포함돼요.',
  },
];

const DISTANCES = [
  { km: 5, label: '5K' },
  { km: 10, label: '10K' },
  { km: 21.0975, label: '하프' },
  { km: 42.195, label: '풀' },
];

// 주 몇 회는 묻지 않습니다. 추천(engine/planner)이 실제 기록에서 빈도를 읽고, 프로필에는 기본값만 넣음
const DEFAULT_WEEKLY_DAYS = 3;
const THIS_YEAR = new Date().getFullYear();
const MIN_RACE_DAYS = 14; // 목표 저장 규칙(db/goals.ts): 대회는 오늘부터 2주 이후

// 시각을 버리고 날짜만 더함 (자정 기준)
const addDays = (d: Date, days: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + days);
const weeksUntil = (d: Date) => Math.floor(Math.round((d.getTime() - addDays(new Date(), 0).getTime()) / 86_400_000) / 7);

// S1 목표 설정: 목적 → (기록·대회만) 종목·날짜 → 지금 실력·심박계 → 완료. 나머지는 기본값 (설계서 2절)
export default function GoalSetupScreen() {
  const { markGoalCreated } = useSession();
  const insets = useSafeAreaInsets();
  const today = new Date();
  const minRaceDate = addDays(today, MIN_RACE_DAYS);

  const [step, setStep] = useState<Step>('type');
  const [goalType, setGoalType] = useState<GoalType | null>(null);
  const [distanceKm, setDistanceKm] = useState(10);
  const [raceDate, setRaceDate] = useState(addDays(today, 12 * 7));
  const [recent5k, setRecent5k] = useState('');
  const [hasHr, setHasHr] = useState(false);
  const [birthYear, setBirthYear] = useState('');
  const [maxHr, setMaxHr] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<Goal | null>(null);

  const recent5kSec = recent5k.trim() === '' ? undefined : parseDuration(recent5k);
  const recent5kInvalid = recent5kSec === null || (recent5kSec !== undefined && (recent5kSec < 12 * 60 || recent5kSec > 90 * 60));
  // 비워 두면 undefined, 형식이 틀리면 null
  const birthYearNum = parseOptionalInt(birthYear);
  const maxHrNum = parseOptionalInt(maxHr);
  const birthYearInvalid =
    hasHr && (birthYearNum === null || (birthYearNum !== undefined && (birthYearNum < 1930 || birthYearNum > THIS_YEAR - 10)));
  const maxHrInvalid = hasHr && (maxHrNum === null || (maxHrNum !== undefined && (maxHrNum < 120 || maxHrNum > 230)));
  const steps: Step[] = goalType === 'HEALTH' ? ['type', 'level'] : ['type', 'detail', 'level'];
  const stepIndex = steps.indexOf(step);

  const next = () => setStep(steps[stepIndex + 1]);
  const back = () => {
    setError(null);
    setStep(steps[stepIndex - 1]);
  };

  const moveRaceDate = (days: number) => {
    const moved = addDays(raceDate, days);
    setRaceDate(moved < minRaceDate ? minRaceDate : moved);
  };

  const submit = async () => {
    if (!goalType || recent5kInvalid || birthYearInvalid || maxHrInvalid) return;
    setError(null);
    setSubmitting(true);
    const extra = recent5kSec ? { recent_5k_sec: recent5kSec } : {};
    const body: GoalCreateRequest =
      goalType === 'HEALTH'
        ? { type: 'HEALTH', ...extra }
        : goalType === 'IMPROVE'
          ? { type: 'IMPROVE', distance_km: distanceKm, ...extra }
          : { type: 'RACE', distance_km: distanceKm, target_date: toISODate(raceDate), ...extra };
    try {
      const existing = await profileDb.get();
      await profileDb.update({
        weekly_days: existing?.weekly_days ?? DEFAULT_WEEKLY_DAYS,
        recent_5k_sec: recent5kSec ?? null,
        has_hr_monitor: hasHr,
        intensity: defaultIntensity(goalType), // 사용자 설정 슬라이더의 0·50·100
        ...(hasHr ? { birth_year: birthYearNum ?? null, max_hr: maxHrNum ?? null } : {}),
      });
      setCreated(await goalsDb.create(body));
      setStep('done');
    } catch (e) {
      setError(e instanceof ValidationError ? e.message : '저장하지 못했습니다. 다시 시도해 주세요.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + spacing.xxl }]}
        keyboardShouldPersistTaps="handled"
      >
        {step !== 'done' ? (
          <View style={styles.dots}>
            {steps.map((s, i) => (
              <View key={s} style={[styles.dot, i <= stepIndex && styles.dotActive]} />
            ))}
          </View>
        ) : null}

        {step === 'type' ? (
          <>
            <Text style={styles.title}>어떤 러너인가요?</Text>
            <Text style={styles.subtitle}>목적에 따라 훈련 강도와 계획이 달라져요. 나중에 바꿀 수 있어요.</Text>
            <View style={styles.options}>
              {TYPES.map((t) => {
                const selected = goalType === t.value;
                return (
                  <Pressable
                    key={t.value}
                    onPress={() => setGoalType(t.value)}
                    accessibilityRole="radio"
                    accessibilityState={{ selected }}
                    style={[styles.option, selected && styles.optionSelected]}
                  >
                    <View style={[styles.optionIcon, selected && styles.optionIconSelected]}>
                      <Ionicons name={t.icon} size={22} color={selected ? '#fff' : colors.primary} />
                    </View>
                    <View style={styles.optionText}>
                      <Text style={styles.optionTitle}>{t.title}</Text>
                      <Text style={styles.optionDesc}>{t.desc}</Text>
                    </View>
                  </Pressable>
                );
              })}
            </View>
            <Button style={styles.cta} label="다음" onPress={next} disabled={!goalType} />
          </>
        ) : null}

        {step === 'detail' ? (
          <>
            <Text style={styles.title}>{goalType === 'RACE' ? '어떤 대회인가요?' : '어떤 기록을 줄일까요?'}</Text>
            <Text style={styles.label}>종목</Text>
            <View style={styles.chips}>
              {DISTANCES.map((d) => (
                <Chip key={d.km} label={d.label} selected={distanceKm === d.km} onPress={() => setDistanceKm(d.km)} />
              ))}
            </View>

            {goalType === 'RACE' ? (
              <>
                <Text style={styles.label}>대회 날짜</Text>
                <Card style={styles.dateCard}>
                  <Text style={styles.dateText}>{formatDate(toISODate(raceDate))}</Text>
                  <Text style={styles.dateHint}>{weeksUntil(raceDate)}주 남음</Text>
                  <View style={styles.dateButtons}>
                    <Chip label="‹ 1주" onPress={() => moveRaceDate(-7)} />
                    <Chip label="‹ 1일" onPress={() => moveRaceDate(-1)} />
                    <Chip label="1일 ›" onPress={() => moveRaceDate(1)} />
                    <Chip label="1주 ›" onPress={() => moveRaceDate(7)} />
                  </View>
                </Card>
              </>
            ) : null}

            <Text style={styles.note}>목표 기록은 현재 실력을 바탕으로 자동으로 정해요.</Text>
            <View style={styles.nav}>
              <Button style={styles.navButton} variant="secondary" label="이전" onPress={back} />
              <Button style={styles.navButton} label="다음" onPress={next} />
            </View>
          </>
        ) : null}

        {step === 'level' ? (
          <>
            <Text style={styles.title}>지금 실력을 알려 주세요</Text>
            <Text style={styles.subtitle}>러닝 강도(Z1–Z5)와 목표 페이스를 맞추는 데 써요. 몰라도 괜찮아요.</Text>

            <Text style={styles.label}>최근 5K 기록 (선택)</Text>
            <TextField
              icon="stopwatch-outline"
              placeholder="예: 28:30 · 모르면 비워 두세요"
              keyboardType="numbers-and-punctuation"
              value={recent5k}
              onChangeText={setRecent5k}
            />
            {recent5kInvalid ? <Text style={styles.fieldError}>12:00 ~ 90:00 사이로 분:초 형식으로 적어 주세요.</Text> : null}
            <Text style={styles.hint}>비워 두면 첫 러닝들로 수준을 계산해요.</Text>

            <Text style={styles.label}>심박계(워치·가슴 스트랩)가 있나요?</Text>
            <View style={styles.chips}>
              <Chip label="없어요" selected={!hasHr} onPress={() => setHasHr(false)} />
              <Chip label="있어요" selected={hasHr} onPress={() => setHasHr(true)} />
            </View>
            <Text style={styles.hint}>
              {hasHr ? '쉬운 날은 심박 범위로, 빠른 날은 페이스로 안내해요.' : '페이스와 느낌(RPE)으로 강도를 안내해요.'}
            </Text>

            {hasHr ? (
              <View style={styles.hrFields}>
                <View style={styles.hrField}>
                  <Text style={styles.smallLabel}>출생 연도</Text>
                  <TextField icon="calendar-outline" placeholder="예: 1998" keyboardType="number-pad" maxLength={4} value={birthYear} onChangeText={setBirthYear} />
                </View>
                <View style={styles.hrField}>
                  <Text style={styles.smallLabel}>최대 심박 (알면)</Text>
                  <TextField icon="heart-outline" placeholder="예: 190" keyboardType="number-pad" maxLength={3} value={maxHr} onChangeText={setMaxHr} />
                </View>
              </View>
            ) : null}
            {birthYearInvalid ? <Text style={styles.fieldError}>출생 연도를 확인해 주세요.</Text> : null}
            {maxHrInvalid ? <Text style={styles.fieldError}>최대 심박은 120–230 사이로 적어 주세요.</Text> : null}
            {hasHr && !birthYearNum && !maxHrNum ? (
              <Text style={styles.hint}>둘 중 하나를 알려 주시면 심박 범위를 보여 드려요 (최대 심박 ≈ 208 − 0.7 × 나이).</Text>
            ) : null}

            {error ? (
              <View style={styles.error}>
                <Ionicons name="alert-circle" size={18} color={colors.danger} />
                <Text style={styles.errorText}>{error}</Text>
              </View>
            ) : null}

            <View style={styles.nav}>
              <Button style={styles.navButton} variant="secondary" label="이전" onPress={back} disabled={submitting} />
              <Button
                style={styles.navButton}
                label="시작하기"
                onPress={submit}
                loading={submitting}
                disabled={recent5kInvalid || birthYearInvalid || maxHrInvalid}
              />
            </View>
          </>
        ) : null}

        {step === 'done' && created ? (
          <>
            <View style={styles.doneIcon}>
              <Ionicons name="checkmark" size={32} color="#fff" />
            </View>
            <Text style={styles.title}>준비됐어요!</Text>
            <Card style={styles.summary}>
              <SummaryRow label="목적" value={TYPES.find((t) => t.value === created.type)?.title ?? ''} />
              <SummaryRow label="강도 안내" value={hasHr ? '심박 + 페이스' : '페이스 + 느낌(RPE)'} />
              {created.type === 'HEALTH' ? (
                <SummaryRow label="주간 목표 시간" value={`${created.weekly_minutes_target}분`} />
              ) : (
                <>
                  <SummaryRow
                    label="종목"
                    value={DISTANCES.find((d) => d.km === created.distance_km)?.label ?? `${created.distance_km}km`}
                  />
                  {created.target_date ? <SummaryRow label="대회 날짜" value={formatDate(created.target_date)} /> : null}
                  {created.baseline_time_sec ? (
                    <SummaryRow label="현재 예상 기록" value={formatDuration(created.baseline_time_sec * 1000)} />
                  ) : null}
                  {created.target_time_sec ? (
                    <SummaryRow label="목표 기록" value={formatDuration(created.target_time_sec * 1000)} strong />
                  ) : null}
                </>
              )}
            </Card>
            <Text style={styles.note}>
              {created.type === 'HEALTH'
                ? '홈 화면에서 매번 다음 러닝의 거리와 강도를 추천해 드려요.'
                : '홈 화면에서 매번 다음 러닝을 추천하고, 달릴수록 수준이 실제 실력에 맞춰 갱신돼요.'}
            </Text>
            <Button style={styles.cta} label="홈으로" onPress={markGoalCreated} />
          </>
        ) : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function parseOptionalInt(text: string): number | undefined | null {
  const t = text.trim();
  if (t === '') return undefined;
  return /^\d+$/.test(t) ? Number(t) : null;
}

function Chip({ label, selected, onPress }: { label: string; selected?: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected }}
      style={({ pressed }) => [styles.chip, selected && styles.chipSelected, pressed && !selected && styles.chipPressed]}
    >
      <Text style={[styles.chipText, selected && styles.chipTextSelected]}>{label}</Text>
    </Pressable>
  );
}

function SummaryRow({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <View style={styles.summaryRow}>
      <Text style={styles.summaryLabel}>{label}</Text>
      <Text style={[styles.summaryValue, strong && styles.summaryStrong]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  scroll: { flexGrow: 1, paddingHorizontal: spacing.xxl, paddingTop: spacing.lg },
  dots: { flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.xxl },
  dot: { flex: 1, height: 4, borderRadius: radius.pill, backgroundColor: colors.surfaceAlt },
  dotActive: { backgroundColor: colors.primary },
  title: { ...type.h2, color: colors.text },
  subtitle: { ...type.body, color: colors.textSecondary, marginTop: spacing.sm },
  label: { ...type.bodyStrong, color: colors.text, marginTop: spacing.xxl, marginBottom: spacing.md },
  note: { ...type.caption, color: colors.muted, marginTop: spacing.xl },
  options: { gap: spacing.md, marginTop: spacing.xxl },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.lg,
    padding: spacing.lg,
    borderRadius: radius.lg,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  optionSelected: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  optionIcon: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primarySoft,
  },
  optionIconSelected: { backgroundColor: colors.primary },
  optionText: { flex: 1 },
  optionTitle: { ...type.h3, color: colors.text },
  optionDesc: { ...type.caption, color: colors.textSecondary, marginTop: 2, lineHeight: 18 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  chip: {
    minWidth: 64,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceAlt,
    alignItems: 'center',
  },
  chipSelected: { backgroundColor: colors.ink },
  chipPressed: { backgroundColor: colors.border },
  chipText: { ...type.bodyStrong, color: colors.textSecondary },
  chipTextSelected: { color: '#fff' },
  dateCard: { alignItems: 'center' },
  dateText: { ...type.h3, color: colors.text },
  dateHint: { ...type.caption, color: colors.muted, marginTop: spacing.xs },
  dateButtons: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.lg },
  hint: { ...type.caption, color: colors.muted, marginTop: spacing.sm },
  smallLabel: { ...type.caption, color: colors.textSecondary, marginBottom: spacing.xs },
  hrFields: { flexDirection: 'row', gap: spacing.md, marginTop: spacing.lg },
  hrField: { flex: 1 },
  fieldError: { ...type.caption, color: colors.danger, marginTop: spacing.sm },
  error: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.dangerSoft,
    borderRadius: radius.sm,
    padding: spacing.md,
    marginTop: spacing.xl,
  },
  errorText: { ...type.caption, color: colors.danger, flex: 1 },
  cta: { marginTop: spacing.xxl },
  nav: { flexDirection: 'row', gap: spacing.md, marginTop: spacing.xxl },
  navButton: { flex: 1 },
  doneIcon: {
    width: 64,
    height: 64,
    borderRadius: radius.pill,
    backgroundColor: colors.success,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: spacing.xxl,
    marginBottom: spacing.xl,
  },
  summary: { marginTop: spacing.xl, gap: spacing.md },
  summaryRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  summaryLabel: { ...type.body, color: colors.textSecondary },
  summaryValue: { ...type.bodyStrong, color: colors.text },
  summaryStrong: { color: colors.primary, fontSize: 17 },
});
