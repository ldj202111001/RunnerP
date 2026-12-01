// 다음 러닝 추천을 보여 주는 조각들: 존 배지, 목표 강도 문구, 메인 화면의 한 줄 카드, 측정 중 목표 막대.

import Ionicons from '@expo/vector-icons/Ionicons';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';

import { coachDb } from '@/db';
import type { Recommendation } from '@/engine/planner';
import type { Zone, ZoneInfo } from '@/engine/zones';
import { colors, radius, spacing, type, zoneColors } from '@/theme';
import { distanceLabel, formatDuration, formatPace } from '@/utils/format';

// 화면에 올 때마다 추천을 다시 계산합니다 (러닝을 저장하고 돌아오면 바로 바뀜).
export function useRecommendation(): Recommendation | null {
  const [rec, setRec] = useState<Recommendation | null>(null);
  useFocusEffect(
    useCallback(() => {
      let alive = true;
      coachDb
        .next()
        .then((r) => alive && setRec(r))
        .catch(() => {
          // 추천을 못 만들면 카드만 숨깁니다.
        });
      return () => {
        alive = false;
      };
    }, []),
  );
  return rec;
}

export const paceRange = (z: ZoneInfo) => `${formatPace(z.paceSecPerKm[0])}–${formatPace(z.paceSecPerKm[1])}`;
export const hrRange = (z: ZoneInfo) => (z.hr ? `${z.hr[0]}–${z.hr[1]}` : '');

// 오늘 지킬 강도 한 가지: 심박으로 안내하는 날은 bpm, 아니면 페이스
export function targetOf(rec: Recommendation): { value: string; unit: string; sub: string | null } {
  const z = rec.zoneInfo;
  if (rec.useHr) return { value: hrRange(z), unit: 'bpm', sub: `페이스 ${paceRange(z)} /km 참고` };
  return { value: paceRange(z), unit: '/km', sub: z.hr ? `심박 ${hrRange(z)} bpm` : null };
}

export function ZoneBadge({ zone, size = 'md' }: { zone: Zone; size?: 'sm' | 'md' | 'lg' }) {
  const c = zoneColors[zone];
  const dim = size === 'lg' ? 52 : size === 'md' ? 40 : 28;
  return (
    <View style={[styles.badge, { width: dim, height: dim, backgroundColor: c.bg }]}>
      <Text style={[styles.badgeText, { color: c.fg, fontSize: size === 'lg' ? 20 : size === 'md' ? 15 : 12 }]}>
        Z{zone}
      </Text>
    </View>
  );
}

// 메인 화면 "달릴 준비 되셨나요?" 아래의 한 줄 카드. 누르면 자세한 추천 화면으로
export function NextRunCard({ rec, onPress }: { rec: Recommendation; onPress: () => void }) {
  const t = targetOf(rec);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`오늘의 추천 ${rec.title}, ${rec.durationMin}분, 자세히 보기`}
      style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}
    >
      <ZoneBadge zone={rec.zone} />
      <View style={styles.cardBody}>
        <Text style={styles.cardOverline}>오늘의 추천</Text>
        <Text style={styles.cardTitle} numberOfLines={1}>
          {rec.title} · {rec.durationMin}분 · {rec.distanceKm.toFixed(1)}km
        </Text>
        <Text style={[styles.cardTarget, { color: zoneColors[rec.zone].fg }]} numberOfLines={1}>
          {t.value} {t.unit}
          <Text style={styles.cardZone}>  {rec.zoneInfo.name}</Text>
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={20} color={colors.muted} />
    </Pressable>
  );
}

// 추천 카드 아래 두 줄: 목표 진행(지금 실력이면 몇 분) + 최근 7일 요약
export function goalLine(rec: Recommendation): string | null {
  const g = rec.goalEstimate;
  if (!g) return null;
  const est = `지금 실력이면 ${distanceLabel(g.distanceKm)} ${formatDuration(g.estimateSec * 1000)}`;
  return g.targetSec ? `${est} · 목표 ${formatDuration(g.targetSec * 1000)}` : est;
}

export function weekLine(rec: Recommendation): string {
  const w = rec.week;
  if (w.runs === 0) return '최근 7일 러닝 없음';
  const parts = [`최근 7일 ${w.km.toFixed(1)}km`, `${w.runs}회`];
  if (w.easyPct != null) parts.push(`쉬운 러닝 ${w.easyPct}%`);
  if (w.loadRatio != null) parts.push(`부하 평소의 ${w.loadRatio.toFixed(1)}배`);
  return parts.join(' · ');
}

export function RecapLines({ rec }: { rec: Recommendation }) {
  const goal = goalLine(rec);
  return (
    <View style={styles.recap}>
      {goal ? (
        <View style={styles.recapRow}>
          <Ionicons name="flag-outline" size={14} color={colors.muted} />
          <Text style={styles.recapText} numberOfLines={1}>
            {goal}
          </Text>
        </View>
      ) : null}
      <View style={styles.recapRow}>
        <Ionicons name="calendar-outline" size={14} color={colors.muted} />
        <Text style={styles.recapText} numberOfLines={1}>
          {weekLine(rec)}
        </Text>
      </View>
    </View>
  );
}

// 측정 중 패널 위의 목표 강도 막대. 페이스 안내일 때는 현재 페이스가 범위 안인지 알려 줍니다.
export function TargetBar({ rec, currentPace }: { rec: Recommendation; currentPace: number }) {
  // 인터벌처럼 여러 존이 섞인 날은 핵심 존만 보여 줍니다.
  const z = rec.zoneInfo;
  const c = zoneColors[rec.zone];
  let status: { text: string; color: string } | null = null;
  if (!rec.useHr && currentPace > 0 && rec.steps.length === 1) {
    const [fast, slow] = z.paceSecPerKm;
    status =
      currentPace < fast
        ? { text: '조금 천천히', color: colors.warning }
        : currentPace > slow
          ? { text: '조금 빠르게', color: colors.info }
          : { text: '좋아요', color: colors.success };
  }
  return (
    <View style={[styles.bar, { backgroundColor: c.bg }]}>
      <Text style={[styles.barZone, { color: c.fg }]}>Z{rec.zone}</Text>
      <Text style={styles.barText} numberOfLines={1}>
        {rec.useHr ? `심박 ${hrRange(z)} bpm 유지` : `목표 ${paceRange(z)} /km`}
      </Text>
      {status ? <Text style={[styles.barStatus, { color: status.color }]}>{status.text}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  badgeText: { fontWeight: '800', letterSpacing: -0.3 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.lg,
    backgroundColor: colors.surfaceAlt,
  },
  cardPressed: { backgroundColor: colors.border },
  cardBody: { flex: 1 },
  cardOverline: { ...type.overline, color: colors.muted },
  cardTitle: { ...type.bodyStrong, color: colors.text, marginTop: 2 },
  cardTarget: { ...type.bodyStrong, fontVariant: ['tabular-nums'], marginTop: 1 },
  cardZone: { ...type.caption, color: colors.muted },
  recap: { gap: 4, paddingHorizontal: spacing.xs },
  recapRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  recapText: { ...type.caption, color: colors.textSecondary, fontVariant: ['tabular-nums'], flex: 1 },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    alignSelf: 'center',
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    marginBottom: spacing.sm,
  },
  barZone: { ...type.caption, fontWeight: '800' },
  barText: { ...type.caption, color: colors.text, fontVariant: ['tabular-nums'] },
  barStatus: { ...type.caption, fontWeight: '700' },
});
