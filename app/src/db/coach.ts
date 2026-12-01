// 다음 러닝 추천. 폰 DB의 목표·프로필·최근 기록을 읽어 engine/zones(수준·존)와 engine/planner(규칙)에 넘깁니다.

import { recommendNext, type PlannerRun, type Recommendation } from '../engine/planner';
import { estimateLevel, estimateMaxHr } from '../engine/zones';
import { currentGoal } from './goals';
import { getProfile } from './profile';
import type { Db } from './sqlite';

const HISTORY_DAYS = 42; // 수준(6주)·ACWR(4주) 계산에 필요한 만큼만 읽음

// intensity를 주면 저장된 러너 성향 대신 그 값으로 계산 (설정 화면에서 슬라이더를 움직이는 동안 미리 보기)
export async function recommendation(
  db: Db,
  now: Date = new Date(),
  intensity?: number,
): Promise<Recommendation | null> {
  const goal = await currentGoal(db);
  if (!goal) return null;
  const profile = await getProfile(db);
  const from = new Date(now.getTime() - HISTORY_DAYS * 86_400_000).toISOString();
  const rows = await db.getAllAsync<{
    started_at: string;
    distance_m: number;
    duration_sec: number;
    rpe: number | null;
    avg_hr: number | null;
  }>(
    'SELECT started_at, distance_m, duration_sec, rpe, avg_hr FROM runs WHERE started_at >= ? AND distance_m > 0 ORDER BY started_at',
    [from],
  );
  const runs: PlannerRun[] = rows.map((r) => ({
    startedAt: new Date(r.started_at),
    distanceM: r.distance_m,
    durationSec: r.duration_sec,
    rpe: r.rpe,
    avgHr: r.avg_hr,
  }));
  const level = estimateLevel(runs, profile?.recent_5k_sec ?? null, now);
  const maxHr = profile?.has_hr_monitor ? estimateMaxHr(profile.max_hr ?? null, profile.birth_year ?? null, now) : null;
  return recommendNext(
    {
      type: goal.type,
      distanceKm: goal.distance_km,
      targetDate: goal.target_date,
      intensity: intensity ?? profile?.intensity ?? null,
      targetTimeSec: goal.target_time_sec,
    },
    level,
    runs,
    maxHr,
    now,
  );
}
