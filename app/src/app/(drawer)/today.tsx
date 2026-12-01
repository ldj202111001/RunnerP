import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '@/components/Button';
import { Card, SectionTitle } from '@/components/Card';
import { hrRange, paceRange, RecapLines, targetOf, useRecommendation, ZoneBadge } from '@/components/Workout';
import type { Recommendation, WorkoutStep } from '@/engine/planner';
import type { Level } from '@/engine/zones';
import { colors, radius, spacing, type, zoneColors } from '@/theme';
import { formatDuration } from '@/utils/format';

const LEVEL_SOURCE: Record<Level['source'], string> = {
  runs: '최근 6주 기록 중 가장 좋은 기록 기준',
  input_5k: '입력한 5K 기록 기준 · 달릴수록 정확해져요',
  default: '기록이 없어 초보 러너 기준으로 시작해요',
};

// S2 오늘의 추천: 메인 화면 카드의 자세한 내용 (무엇을·얼마나·어떤 강도로·왜)
export default function TodayScreen() {
  const rec = useRecommendation();
  const insets = useSafeAreaInsets();

  if (!rec) {
    return (
      <View style={styles.empty}>
        <Text style={styles.emptyText}>추천을 준비하고 있어요…</Text>
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + spacing.xxl }]}>
      <Hero rec={rec} />

      {rec.steps.length > 1 ? (
        <>
          <SectionTitle title="훈련 순서" />
          <Card style={styles.steps}>
            {rec.steps.map((s, i) => (
              <StepRow key={i} step={s} rec={rec} />
            ))}
          </Card>
        </>
      ) : null}

      <SectionTitle title="강도 가이드" />
      <Card style={styles.zones}>
        {rec.zones.map((z) => {
          const active = z.zone === rec.zone;
          return (
            <View key={z.zone} style={[styles.zoneRow, active && { backgroundColor: zoneColors[z.zone].bg }]}>
              <ZoneBadge zone={z.zone} size="sm" />
              <View style={styles.zoneMain}>
                <Text style={[styles.zoneName, active && { color: zoneColors[z.zone].fg }]}>
                  {z.name}
                  <Text style={styles.zoneRpe}>  RPE {z.rpe[0]}–{z.rpe[1]}</Text>
                </Text>
                <Text style={styles.zonePurpose} numberOfLines={2}>
                  {z.purpose}
                </Text>
              </View>
              <View style={styles.zoneValues}>
                <Text style={styles.zonePace}>{paceRange(z)}</Text>
                {z.hr ? <Text style={styles.zoneHr}>{hrRange(z)} bpm</Text> : null}
              </View>
            </View>
          );
        })}
        <Text style={styles.zoneNote}>
          {rec.zones[0].hr
            ? '쉬운 날(Z1–Z3)은 심박을, 빠른 날(Z4–Z5)은 페이스를 기준으로 하세요. 심박은 1–2분 늦게 따라와요.'
            : '오르막이나 더운 날에는 같은 페이스도 더 힘들어요. 그럴 땐 페이스보다 느낌(RPE)을 따르세요.'}
        </Text>
      </Card>

      <SectionTitle title="내 수준" />
      <Card style={styles.level}>
        <View>
          <Text style={styles.levelLabel}>5K 예상 기록</Text>
          <Text style={styles.levelValue}>{formatDuration(rec.level.predicted5kSec * 1000)}</Text>
        </View>
        <View style={styles.levelRight}>
          <Text style={styles.levelLabel}>VDOT</Text>
          <Text style={styles.levelValue}>{rec.level.vdot.toFixed(1)}</Text>
        </View>
      </Card>
      <Text style={styles.levelNote}>{LEVEL_SOURCE[rec.level.source]}</Text>
      <Card style={styles.recap}>
        <RecapLines rec={rec} />
      </Card>

      <Button style={styles.cta} icon="play" label="이 러닝 시작하기" onPress={() => router.navigate('/')} />
    </ScrollView>
  );
}

function Hero({ rec }: { rec: Recommendation }) {
  const c = zoneColors[rec.zone];
  const t = targetOf(rec);
  return (
    <View style={[styles.hero, { backgroundColor: c.bg }]}>
      <View style={styles.heroTop}>
        <ZoneBadge zone={rec.zone} size="lg" />
        <View style={styles.heroTitleBox}>
          <Text style={[styles.heroOverline, { color: c.fg }]}>
            Z{rec.zone} · {rec.zoneInfo.name}
          </Text>
          <Text style={styles.heroTitle}>{rec.title}</Text>
        </View>
      </View>

      <View style={styles.heroStats}>
        <HeroStat value={`${rec.durationMin}`} unit="분" />
        <HeroStat value={rec.distanceKm.toFixed(1)} unit="km" />
        <HeroStat value={`${rec.zoneInfo.rpe[0]}–${rec.zoneInfo.rpe[1]}`} unit="RPE" />
      </View>

      <View style={styles.heroTarget}>
        <Text style={styles.heroTargetLabel}>{rec.useHr ? '목표 심박' : '목표 페이스'}</Text>
        <Text style={[styles.heroTargetValue, { color: c.fg }]}>
          {t.value} <Text style={styles.heroTargetUnit}>{t.unit}</Text>
        </Text>
        {t.sub ? <Text style={styles.heroTargetSub}>{t.sub}</Text> : null}
      </View>

      <View style={styles.reason}>
        <Ionicons name="bulb-outline" size={16} color={colors.textSecondary} />
        <Text style={styles.reasonText}>{rec.reason}</Text>
      </View>
    </View>
  );
}

function HeroStat({ value, unit }: { value: string; unit: string }) {
  return (
    <View style={styles.heroStat}>
      <Text style={styles.heroStatValue}>{value}</Text>
      <Text style={styles.heroStatUnit}>{unit}</Text>
    </View>
  );
}

function StepRow({ step, rec }: { step: WorkoutStep; rec: Recommendation }) {
  const z = rec.zones[step.zone - 1];
  const amount = step.repeat ? `${step.minutes}분 × ${step.repeat}` : `${step.minutes}분`;
  const target = rec.zones[0].hr && step.zone <= 3 ? `${hrRange(z)} bpm` : `${paceRange(z)} /km`;
  return (
    <View style={styles.stepRow}>
      <View style={[styles.stepBar, { backgroundColor: zoneColors[step.zone].fg }]} />
      <View style={styles.stepMain}>
        <Text style={styles.stepLabel}>
          {step.label} <Text style={styles.stepAmount}>{amount}</Text>
        </Text>
        {step.rest ? (
          <Text style={styles.stepRest}>
            사이사이 {step.rest.minutes}분 천천히 조깅 (Z{step.rest.zone})
          </Text>
        ) : null}
      </View>
      <Text style={styles.stepTarget}>{target}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: spacing.xl },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  emptyText: { ...type.body, color: colors.muted },
  hero: { borderRadius: radius.xl, padding: spacing.xl, gap: spacing.lg },
  heroTop: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  heroTitleBox: { flex: 1 },
  heroOverline: { ...type.overline },
  heroTitle: { ...type.h1, color: colors.text },
  heroStats: { flexDirection: 'row', gap: spacing.xxl },
  heroStat: { flexDirection: 'row', alignItems: 'baseline', gap: 3 },
  heroStatValue: { ...type.stat, color: colors.text },
  heroStatUnit: { ...type.caption, color: colors.textSecondary },
  heroTarget: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: spacing.lg },
  heroTargetLabel: { ...type.caption, color: colors.muted },
  heroTargetValue: { fontSize: 30, fontWeight: '800', letterSpacing: -0.8, fontVariant: ['tabular-nums'], marginTop: 2 },
  heroTargetUnit: { ...type.bodyStrong, color: colors.muted },
  heroTargetSub: { ...type.caption, color: colors.textSecondary, marginTop: 2 },
  reason: { flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start' },
  reasonText: { ...type.body, color: colors.textSecondary, flex: 1, lineHeight: 21 },
  steps: { gap: spacing.md },
  stepRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  stepBar: { width: 4, alignSelf: 'stretch', borderRadius: 2 },
  stepMain: { flex: 1 },
  stepLabel: { ...type.bodyStrong, color: colors.text },
  stepAmount: { ...type.body, color: colors.textSecondary },
  stepRest: { ...type.caption, color: colors.muted, marginTop: 2 },
  stepTarget: { ...type.caption, color: colors.text, fontVariant: ['tabular-nums'] },
  zones: { padding: spacing.sm, gap: 2 },
  zoneRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.sm, borderRadius: radius.md },
  zoneMain: { flex: 1 },
  zoneName: { ...type.bodyStrong, color: colors.text },
  zoneRpe: { ...type.caption, color: colors.muted },
  zonePurpose: { ...type.caption, color: colors.textSecondary, marginTop: 1 },
  zoneValues: { alignItems: 'flex-end' },
  zonePace: { ...type.caption, fontWeight: '700', color: colors.text, fontVariant: ['tabular-nums'] },
  zoneHr: { ...type.caption, color: colors.muted, fontVariant: ['tabular-nums'] },
  zoneNote: { ...type.caption, color: colors.muted, padding: spacing.sm, lineHeight: 18 },
  level: { flexDirection: 'row', justifyContent: 'space-between' },
  levelRight: { alignItems: 'flex-end' },
  levelLabel: { ...type.caption, color: colors.muted },
  levelValue: { ...type.stat, color: colors.text, marginTop: 2 },
  levelNote: { ...type.caption, color: colors.muted, marginTop: spacing.sm },
  recap: { marginTop: spacing.md },
  cta: { marginTop: spacing.xxl },
});
