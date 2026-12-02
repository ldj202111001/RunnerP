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
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + spacing.xxl }]}
    >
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
            <View key={z.zone} style={[styles.zoneRow, active && styles.zoneRowActive]}>
              <View style={[styles.zoneBar, { backgroundColor: active ? zoneColors[z.zone].fg : colors.border }]} />
              <View style={styles.zoneMain}>
                <Text style={styles.zoneName}>
                  Z{z.zone} {z.name}
                  <Text style={styles.zoneRpe}>  RPE {z.rpe[0]}–{z.rpe[1]}</Text>
                </Text>
                <Text style={styles.zonePurpose} numberOfLines={2}>
                  {z.purpose}
                </Text>
              </View>
              <View style={styles.zoneValues}>
                <Text style={[styles.zonePace, active && { color: zoneColors[z.zone].fg }]}>{paceRange(z)}</Text>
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
      <Card>
        <View style={styles.levelTop}>
          <View style={styles.levelItem}>
            <Text style={styles.levelLabel}>5K 예상 기록</Text>
            <Text style={styles.levelValue}>{formatDuration(rec.level.predicted5kSec * 1000)}</Text>
          </View>
          <View style={styles.levelItem}>
            <Text style={styles.levelLabel}>VDOT</Text>
            <Text style={styles.levelValue}>{rec.level.vdot.toFixed(1)}</Text>
          </View>
        </View>
        <Text style={styles.levelNote}>{LEVEL_SOURCE[rec.level.source]}</Text>
        <View style={styles.divider} />
        <RecapLines rec={rec} />
      </Card>

      <Button style={styles.cta} label="이 러닝 시작하기" onPress={() => router.navigate('/')} />
    </ScrollView>
  );
}

function Hero({ rec }: { rec: Recommendation }) {
  const c = zoneColors[rec.zone];
  const t = targetOf(rec);
  return (
    <Card style={styles.hero}>
      <View style={styles.heroTop}>
        <ZoneBadge zone={rec.zone} />
        <Text style={[styles.heroZone, { color: c.fg }]}>{rec.zoneInfo.name}</Text>
      </View>
      <Text style={styles.heroTitle}>{rec.title}</Text>
      <Text style={styles.heroMeta}>
        {rec.durationMin}분 · {rec.distanceKm.toFixed(1)}km · RPE {rec.zoneInfo.rpe[0]}–{rec.zoneInfo.rpe[1]}
      </Text>

      <View style={styles.divider} />

      <Text style={styles.heroTargetLabel}>{rec.useHr ? '목표 심박' : '목표 페이스'}</Text>
      <Text style={[styles.heroTargetValue, { color: c.fg }]}>
        {t.value}
        <Text style={styles.heroTargetUnit}> {t.unit}</Text>
      </Text>
      {t.sub ? <Text style={styles.heroTargetSub}>{t.sub}</Text> : null}

      <View style={styles.reason}>
        <Text style={styles.reasonText}>{rec.reason}</Text>
      </View>
    </Card>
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
  screen: { flex: 1, backgroundColor: colors.background },
  scroll: { padding: spacing.lg },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background },
  emptyText: { ...type.body, color: colors.muted },

  hero: { padding: spacing.xxl - 4 },
  heroTop: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  heroZone: { ...type.label },
  heroTitle: { ...type.title, color: colors.text, marginTop: spacing.md },
  heroMeta: { ...type.body, color: colors.textSecondary, marginTop: 2, fontVariant: ['tabular-nums'] },
  divider: { height: 1, backgroundColor: colors.surfaceAlt, marginVertical: spacing.xl },
  heroTargetLabel: { ...type.caption, color: colors.muted },
  heroTargetValue: { fontSize: 32, fontWeight: '700', letterSpacing: -1, fontVariant: ['tabular-nums'], marginTop: 4 },
  heroTargetUnit: { ...type.h3, color: colors.muted },
  heroTargetSub: { ...type.caption, color: colors.muted, marginTop: 4 },
  reason: { backgroundColor: colors.surfaceAlt, borderRadius: radius.md, padding: spacing.lg, marginTop: spacing.xl },
  reasonText: { ...type.body, color: colors.textSecondary },

  steps: { gap: spacing.lg },
  stepRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  stepBar: { width: 4, alignSelf: 'stretch', borderRadius: 2 },
  stepMain: { flex: 1 },
  stepLabel: { ...type.bodyStrong, color: colors.text },
  stepAmount: { ...type.body, color: colors.textSecondary },
  stepRest: { ...type.caption, color: colors.muted, marginTop: 2 },
  stepTarget: { ...type.label, color: colors.text, fontVariant: ['tabular-nums'] },

  zones: { padding: spacing.md, gap: 2 },
  zoneRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.sm, borderRadius: radius.md },
  zoneRowActive: { backgroundColor: colors.surfaceAlt },
  zoneBar: { width: 3, alignSelf: 'stretch', borderRadius: 2 },
  zoneMain: { flex: 1 },
  zoneName: { ...type.bodyStrong, color: colors.text },
  zoneRpe: { ...type.caption, color: colors.muted },
  zonePurpose: { ...type.caption, color: colors.muted, marginTop: 2 },
  zoneValues: { alignItems: 'flex-end' },
  zonePace: { ...type.label, color: colors.text, fontVariant: ['tabular-nums'] },
  zoneHr: { ...type.caption, color: colors.muted, fontVariant: ['tabular-nums'] },
  zoneNote: { ...type.caption, color: colors.muted, padding: spacing.sm, paddingTop: spacing.md, lineHeight: 18 },

  levelTop: { flexDirection: 'row' },
  levelItem: { flex: 1 },
  levelLabel: { ...type.caption, color: colors.muted },
  levelValue: { ...type.h1, color: colors.text, marginTop: 4, fontVariant: ['tabular-nums'] },
  levelNote: { ...type.caption, color: colors.muted, marginTop: spacing.md },

  cta: { marginTop: spacing.xxl },
});
