// 다음 러닝 추천을 보여 주는 조각들: 존 배지, 목표 강도 문구, 추천 덩어리, 요약 줄, 측정 중 목표 막대.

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

// 존 표시: 존 색으로 꽉 찬 작은 알약 ("Z2")
export function ZoneBadge({ zone, size = 'md' }: { zone: Zone; size?: 'sm' | 'md' }) {
  return (
    <View style={[styles.badge, size === 'sm' && styles.badgeSm, { backgroundColor: zoneColors[zone].fg }]}>
      <Text style={[styles.badgeText, size === 'sm' && styles.badgeTextSm]}>Z{zone}</Text>
    </View>
  );
}

// 다음 러닝 한 덩어리. 누르면 자세한 추천 화면으로.
// inset: 흰 패널 안에 놓일 때(회색 면) · 기본: 회색 화면 위(흰 면)
export function NextRunCard({ rec, onPress, inset }: { rec: Recommendation; onPress: () => void; inset?: boolean }) {
  const t = targetOf(rec);
  const c = zoneColors[rec.zone];
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`오늘의 추천 ${rec.title}, ${rec.durationMin}분, 자세히 보기`}
      style={({ pressed }) => [
        styles.card,
        { backgroundColor: inset ? colors.surfaceAlt : colors.surface },
        pressed && { backgroundColor: inset ? colors.pressed : colors.surfaceAlt },
      ]}
    >
      <View style={styles.cardBody}>
        <View style={styles.cardTop}>
          <Text style={styles.cardOverline}>오늘의 추천</Text>
          <Text style={[styles.cardZone, { color: c.fg }]}>
            Z{rec.zone} {rec.zoneInfo.name}
          </Text>
        </View>
        <Text style={styles.cardTitle} numberOfLines={1}>
          {rec.title} {rec.durationMin}분
        </Text>
        <Text style={styles.cardSub} numberOfLines={1}>
          <Text style={[styles.cardTarget, { color: c.fg }]}>
            {t.value} {t.unit}
          </Text>
          {`  ·  ${rec.distanceKm.toFixed(1)}km`}
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.subtle} />
    </Pressable>
  );
}

// 추천 아래 요약 줄: [이름, 값]. 목표 진행(지금 실력이면 몇 분) + 최근 7일
export function goalRow(rec: Recommendation): [string, string] | null {
  const g = rec.goalEstimate;
  if (!g) return null;
  const est = formatDuration(g.estimateSec * 1000);
  return [
    `${distanceLabel(g.distanceKm)} 예상 기록`,
    g.targetSec ? `${est}  →  목표 ${formatDuration(g.targetSec * 1000)}` : est,
  ];
}

export function weekRow(rec: Recommendation): [string, string] {
  const w = rec.week;
  if (w.runs === 0) return ['최근 7일', '러닝 없음'];
  const parts = [`${w.km.toFixed(1)}km`, `${w.runs}회`];
  if (w.easyPct != null) parts.push(`쉬운 러닝 ${w.easyPct}%`);
  if (w.loadRatio != null) parts.push(`부하 ${w.loadRatio.toFixed(1)}배`);
  return ['최근 7일', parts.join(' · ')];
}

export function RecapLines({ rec }: { rec: Recommendation }) {
  const rows = [goalRow(rec), weekRow(rec)].filter((r): r is [string, string] => r != null);
  return (
    <View style={styles.recap}>
      {rows.map(([label, value]) => (
        <View key={label} style={styles.recapRow}>
          <Text style={styles.recapLabel}>{label}</Text>
          <Text style={styles.recapValue} numberOfLines={1}>
            {value}
          </Text>
        </View>
      ))}
    </View>
  );
}

// 측정 중 패널 위의 목표 강도 막대. 페이스 안내일 때는 현재 페이스가 범위 안인지 알려 줍니다.
export function TargetBar({ rec, currentPace }: { rec: Recommendation; currentPace: number }) {
  // 인터벌처럼 여러 존이 섞인 날은 핵심 존만 보여 줍니다.
  const z = rec.zoneInfo;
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
    <View style={styles.bar}>
      <ZoneBadge zone={rec.zone} size="sm" />
      <Text style={styles.barText} numberOfLines={1}>
        {rec.useHr ? `심박 ${hrRange(z)} bpm` : `목표 ${paceRange(z)} /km`}
      </Text>
      {status ? <Text style={[styles.barStatus, { color: status.color }]}>{status.text}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { borderRadius: 6, paddingHorizontal: 7, paddingVertical: 3, alignSelf: 'flex-start' },
  badgeSm: { borderRadius: 5, paddingHorizontal: 5, paddingVertical: 1 },
  badgeText: { color: '#fff', fontSize: 13, fontWeight: '700', fontVariant: ['tabular-nums'] },
  badgeTextSm: { fontSize: 11 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.lg,
    borderRadius: radius.xl,
  },
  cardBody: { flex: 1 },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  cardOverline: { ...type.label, color: colors.muted },
  cardZone: { ...type.label },
  cardTitle: { ...type.h2, color: colors.text, marginTop: 4 },
  cardSub: { ...type.body, color: colors.muted, marginTop: 2, fontVariant: ['tabular-nums'] },
  cardTarget: { fontWeight: '600' },
  recap: { gap: 6, paddingHorizontal: spacing.xs },
  recapRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md },
  recapLabel: { ...type.caption, color: colors.muted },
  recapValue: {
    ...type.caption,
    fontWeight: '600',
    color: colors.textSecondary,
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
    textAlign: 'right',
  },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    alignSelf: 'center',
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceAlt,
    paddingLeft: 6,
    paddingRight: spacing.md,
    paddingVertical: 5,
    marginBottom: spacing.sm,
  },
  barText: { ...type.label, color: colors.text, fontVariant: ['tabular-nums'] },
  barStatus: { ...type.label },
});
