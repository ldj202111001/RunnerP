import { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import type { Run, Split } from '@/db/types';
import { Card, SectionTitle } from '@/components/Card';
import { RouteMap } from '@/components/RouteMap';
import { StatTile } from '@/components/StatTile';
import { decodePolyline } from '@/sensors/summary';
import { colors, radius, spacing, type } from '@/theme';
import { formatDateTime, formatDuration, formatKm, formatPace } from '@/utils/format';

interface Props {
  run: Run;
  badge?: string; // 요약 덩어리 맨 위 한 줄 (예: "러닝 완료")
}

// 러닝 1건의 요약·경로·상세 지표·코스 지형·1km 구간 (결과 화면과 러닝 상세가 함께 씀)
export function RunSummary({ run, badge }: Props) {
  const route = useMemo(() => decodePolyline(run.route_polyline), [run.route_polyline]);
  const hasTerrain = run.max_grade_pct != null && run.min_grade_pct != null;

  return (
    <>
      <Card style={styles.hero}>
        {badge ? <Text style={styles.badge}>{badge}</Text> : null}
        <Text style={styles.date}>{formatDateTime(run.started_at)}</Text>
        <View style={styles.heroMain}>
          <Text style={styles.heroDistance}>{formatKm(run.distance_m)}</Text>
          <Text style={styles.heroUnit}>km</Text>
        </View>
        <View style={styles.heroRow}>
          <HeroMetric label="시간" value={formatDuration(run.duration_sec * 1000)} />
          <HeroMetric label="평균 페이스" value={formatPace(run.avg_pace_sec_per_km)} />
        </View>
        {route.length > 0 ? (
          <View style={styles.map}>
            <RouteMap points={route} />
          </View>
        ) : null}
      </Card>

      <SectionTitle title="상세 지표" />
      <Card style={styles.grid}>
        <StatTile label="상승 고도" value={String(run.elevation_gain_m)} unit="m" />
        <StatTile
          label="하강 고도"
          value={run.elevation_loss_m != null ? String(run.elevation_loss_m) : '-'}
          unit={run.elevation_loss_m != null ? 'm' : undefined}
        />
        <StatTile label="걸음수" value={run.steps != null ? run.steps.toLocaleString() : '-'} />
        <StatTile
          label="케이던스"
          value={run.cadence_spm != null ? String(run.cadence_spm) : '-'}
          unit={run.cadence_spm != null ? 'spm' : undefined}
        />
        {hasTerrain ? (
          <>
            <StatTile label="고도 범위" value={`${run.min_altitude_m}–${run.max_altitude_m}`} unit="m" />
            <StatTile
              label="최대 경사 (오르막/내리막)"
              value={`${formatGrade(run.max_grade_pct!)} / ${formatGrade(run.min_grade_pct!)}`}
            />
            <StatTile label="오르막 (3%+)" value={formatKm(run.uphill_distance_m ?? 0)} unit="km" />
            <StatTile label="내리막 (3%+)" value={formatKm(run.downhill_distance_m ?? 0)} unit="km" />
          </>
        ) : null}
      </Card>

      {run.splits.length > 0 ? (
        <>
          <SectionTitle title="1km 구간" />
          <Card>
            <Splits splits={run.splits} />
          </Card>
        </>
      ) : null}
    </>
  );
}

function formatGrade(pct: number): string {
  return `${pct > 0 ? '+' : ''}${pct}%`;
}

function HeroMetric({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.heroMetric}>
      <Text style={styles.heroMetricLabel}>{label}</Text>
      <Text style={styles.heroMetricValue}>{value}</Text>
    </View>
  );
}

// 구간별 페이스 막대: 가장 빠른 구간이 가장 길고 포인트 색입니다.
function Splits({ splits }: { splits: Split[] }) {
  const paces = splits.map((s) => s.pace_sec_per_km).filter((p) => p > 0);
  const fastest = paces.length ? Math.min(...paces) : 0;

  return (
    <View style={styles.splits}>
      <View style={styles.splitRow}>
        <Text style={[styles.splitHead, styles.splitKm]}>km</Text>
        <Text style={[styles.splitHead, styles.splitPace]}>페이스</Text>
        <View style={styles.splitBarWrap} />
        <Text style={[styles.splitHead, styles.splitElev]}>고도</Text>
      </View>
      {splits.map((s) => {
        const ratio = fastest && s.pace_sec_per_km > 0 ? fastest / s.pace_sec_per_km : 0;
        const best = s.pace_sec_per_km === fastest;
        return (
          <View key={s.km_index} style={styles.splitRow}>
            <Text style={[styles.splitText, styles.splitKm]}>{s.km_index}</Text>
            <Text style={[styles.splitText, styles.splitPace, best && styles.splitBest]}>
              {formatPace(s.pace_sec_per_km)}
            </Text>
            <View style={styles.splitBarWrap}>
              <View
                style={[
                  styles.splitBar,
                  { width: `${Math.max(ratio * 100, 8)}%`, backgroundColor: best ? colors.primary : colors.border },
                ]}
              />
            </View>
            <Text style={[styles.splitText, styles.splitElev]}>
              {s.elevation_delta_m >= 0 ? '+' : ''}
              {s.elevation_delta_m}m
            </Text>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { padding: spacing.xxl - 4 },
  badge: { ...type.label, color: colors.primary, marginBottom: 4 },
  date: { ...type.caption, color: colors.muted },
  heroMain: { flexDirection: 'row', alignItems: 'baseline', gap: 6, marginTop: spacing.xs },
  heroDistance: { ...type.display, color: colors.text },
  heroUnit: { ...type.h2, color: colors.muted },
  heroRow: { flexDirection: 'row', marginTop: spacing.lg },
  heroMetric: { flex: 1 },
  heroMetricLabel: { ...type.caption, color: colors.muted },
  heroMetricValue: { ...type.stat, color: colors.text, marginTop: 4 },

  map: {
    height: 200,
    borderRadius: radius.lg,
    overflow: 'hidden',
    backgroundColor: colors.surfaceAlt,
    marginTop: spacing.xl,
  },

  grid: { flexDirection: 'row', flexWrap: 'wrap', paddingVertical: spacing.md },

  splits: { gap: spacing.md },
  splitRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  splitHead: { ...type.caption, color: colors.muted },
  splitText: { ...type.bodyStrong, color: colors.text, fontVariant: ['tabular-nums'] },
  splitKm: { width: 24 },
  splitPace: { width: 52 },
  splitBest: { color: colors.primary },
  splitBarWrap: { flex: 1 },
  splitBar: { height: 8, borderRadius: radius.pill },
  splitElev: { width: 48, textAlign: 'right', color: colors.muted },
});
