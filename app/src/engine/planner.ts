// 규칙 기반 다음 러닝 추천 (ML 아님, predictor와 섞지 않음).
// 입력: 목표 + 사용자 수준(zones.estimateLevel) + 최근 러닝 기록. 출력: 오늘 뛸 러닝 1개.
// 규칙 (설계서 원칙: 80/20, ACWR)
//  1) 강한 러닝(Z4–Z5) 다음 48시간은 회복·이지
//  2) 최근 7일 부하가 4주 평균의 1.5배를 넘으면(ACWR) 회복
//  3) 강한 러닝은 주 1–2회(80/20). 러너 성향이 '일반인' 쪽이거나 처음 2주면 강한 러닝 없음
//  4) 주말에는 장거리(LSD) 1회
//  5) 대회 직전 2주는 양을 줄이고(테이퍼), 대회 이틀 전부터는 짧은 이지런

import { raceTimeFromVdot, zoneOfHr, zoneOfPace, zoneOfRpe, zoneTable, type Level, type Zone, type ZoneInfo } from './zones';

export type WorkoutKind = 'RECOVERY' | 'EASY' | 'LONG' | 'MARATHON' | 'TEMPO' | 'INTERVAL' | 'RACE_DAY';
export type GoalKind = 'HEALTH' | 'IMPROVE' | 'RACE';

export interface PlannerRun {
  startedAt: Date;
  distanceM: number;
  durationSec: number;
  rpe: number | null;
  avgHr?: number | null; // 심박계 연동으로 받은 평균 심박
}

export interface PlannerGoal {
  type: GoalKind;
  distanceKm: number | null;
  targetDate: string | null; // YYYY-MM-DD
  intensity?: number | null; // 러너 성향 0 일반인 – 50 기록 깨기 – 100 운동선수. 비우면 목표 종류로 (defaultIntensity)
  targetTimeSec?: number | null; // 목표 기록 (기록·대회 목표)
}

// 최근 7일 요약 (주간 통계 한 줄)
export interface WeekSummary {
  km: number;
  runs: number;
  easyPct: number | null; // 달린 시간 중 Z1–Z3 비율 (80/20), 러닝이 없으면 null
  loadRatio: number | null; // ACWR (최근 7일 부하 ÷ 4주 주평균), 기록이 2주 미만이면 null
}

// 목표 진행 한 줄: 지금 수준(VDOT)이면 목표 종목을 몇 분에 뛸지 (공식, ML 아님)
export interface GoalEstimate {
  distanceKm: number;
  estimateSec: number;
  targetSec: number | null;
}

// 러너 성향 (사용자 설정 슬라이더). 0·50·100은 온보딩의 세 가지 목적
export function defaultIntensity(type: GoalKind): number {
  return type === 'HEALTH' ? 0 : type === 'IMPROVE' ? 50 : 100;
}

export const EASY_ONLY_BELOW = 25; // 이보다 낮으면 강한 러닝 없이 이지만
export const TWO_HARD_FROM = 75; // 이 이상이면 주 4회 이상 달릴 때 강한 러닝 주 2회

export function runnerStyle(intensity: number): { label: string; desc: string } {
  if (intensity < EASY_ONLY_BELOW) return { label: '일반인', desc: '편한 강도로 꾸준히. 강한 훈련 없이 건강을 챙겨요.' };
  if (intensity < TWO_HARD_FROM) return { label: '기록 깨기', desc: '주 1회 템포·인터벌로 기록을 줄여요.' };
  return { label: '운동선수', desc: '강한 훈련 주 최대 2회, 더 긴 장거리와 많은 반복.' };
}

// 0·50·100의 값 사이를 직선으로 이음
function byIntensity(t: number, at0: number, at50: number, at100: number): number {
  return t <= 50 ? at0 + ((at50 - at0) * t) / 50 : at50 + ((at100 - at50) * (t - 50)) / 50;
}

export interface WorkoutStep {
  label: string; // 워밍업 / 본 운동 / 회복 조깅 / 쿨다운
  zone: Zone;
  minutes: number;
  repeat?: number; // 반복 횟수 (인터벌)
  rest?: { zone: Zone; minutes: number }; // 반복 사이 회복 조깅
}

export interface Recommendation {
  kind: WorkoutKind;
  title: string; // 이지런 / 템포런 ...
  zone: Zone; // 핵심 강도
  zoneInfo: ZoneInfo;
  durationMin: number;
  distanceKm: number; // 예상 총 거리
  steps: WorkoutStep[]; // 한 가지 강도로만 뛰면 1개
  reason: string; // 왜 오늘 이 러닝인지 한 줄
  useHr: boolean; // 심박으로 강도를 맞추라고 안내할지 (심박 기준이 있고 Z1–Z3일 때)
  zones: ZoneInfo[];
  level: Level;
  week: WeekSummary;
  goalEstimate: GoalEstimate | null; // 종목이 없는 건강 목표는 null
}

const DAY_MS = 86_400_000;
const HARD_RECOVERY_HOURS = 48;
const ACWR_LIMIT = 1.5;
const BEGINNER_RUNS = 6; // 기록이 이보다 적으면 처음 2주로 보고 이지만
const DEFAULT_EASY_MIN = 30;
const BEGINNER_EASY_MIN = 25;

const TITLES: Record<WorkoutKind, string> = {
  RECOVERY: '회복 조깅',
  EASY: '이지런',
  LONG: '장거리 (LSD)',
  MARATHON: '대회 페이스런',
  TEMPO: '템포런',
  INTERVAL: '인터벌',
  RACE_DAY: '대회 날',
};

const round5 = (m: number) => Math.max(5, Math.round(m / 5) * 5);

// 러닝 1건의 강도: 심박(연동됐고 최대 심박을 알 때) → 입력한 RPE → 평균 페이스로 추정
function runZone(r: PlannerRun, table: ZoneInfo[], maxHr: number | null): Zone {
  if (r.avgHr != null && maxHr) return zoneOfHr(r.avgHr, maxHr);
  if (r.rpe != null) return zoneOfRpe(r.rpe);
  return zoneOfPace(table, r.durationSec / (r.distanceM / 1000));
}

// sRPE 부하 = 분 × RPE. 심박이 있으면 심박 존의, 둘 다 없으면 페이스 존의 가운데 RPE로 대신
function runLoad(r: PlannerRun, table: ZoneInfo[], maxHr: number | null): number {
  let rpe: number;
  if (r.rpe != null && !(r.avgHr != null && maxHr)) rpe = r.rpe;
  else {
    const z = table[runZone(r, table, maxHr) - 1].rpe;
    rpe = (z[0] + z[1]) / 2;
  }
  return (r.durationSec / 60) * rpe;
}

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function daysUntil(isoDate: string, now: Date): number {
  const [y, m, d] = isoDate.split('-').map(Number);
  const target = new Date(y, m - 1, d).getTime();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  return Math.round((target - today) / DAY_MS);
}

// 장거리 상한 (분): 목표 종목이 길수록 길게
function longCapMin(goal: PlannerGoal): number {
  const km = goal.distanceKm ?? 5;
  return km >= 42 ? 150 : km >= 21 ? 110 : km >= 10 ? 80 : 60;
}

export function recommendNext(
  goal: PlannerGoal,
  level: Level,
  runs: PlannerRun[],
  maxHr: number | null,
  now: Date = new Date(),
): Recommendation {
  const zones = zoneTable(level.vdot, maxHr);
  const intensity = Math.min(Math.max(goal.intensity ?? defaultIntensity(goal.type), 0), 100);
  const past = runs
    .filter((r) => r.startedAt.getTime() <= now.getTime() && r.distanceM > 0 && r.durationSec > 0)
    .sort((a, b) => a.startedAt.getTime() - b.startedAt.getTime());
  const within = (days: number) => past.filter((r) => now.getTime() - r.startedAt.getTime() < days * DAY_MS);

  const last7 = within(7);
  const last28 = within(28);
  const last = past.at(-1) ?? null;
  const hoursSinceLast = last ? (now.getTime() - last.startedAt.getTime()) / 3_600_000 : Infinity;
  const lastHard = last != null && runZone(last, zones, maxHr) >= 4;
  const hardThisWeek = last7.filter((r) => runZone(r, zones, maxHr) >= 4);
  const beginner = past.length < BEGINNER_RUNS;

  // 평소 러닝 시간 (최근 5회 중앙값), 이지런 길이의 기준
  const recentMin = past.slice(-5).map((r) => r.durationSec / 60);
  const usualMin =
    (recentMin.length ? Math.min(Math.max(median(recentMin), 20), 60) : beginner ? BEGINNER_EASY_MIN : DEFAULT_EASY_MIN) *
    byIntensity(intensity, 1, 1, 1.2); // 운동선수 쪽일수록 이지런도 길게

  // ACWR: 최근 7일 부하 ÷ 4주 주평균. 기록이 2주 이상일 때만
  const spanDays = past.length ? (now.getTime() - past[0].startedAt.getTime()) / DAY_MS : 0;
  const acute = last7.reduce((s, r) => s + runLoad(r, zones, maxHr), 0);
  const chronic = last28.reduce((s, r) => s + runLoad(r, zones, maxHr), 0) / 4;
  const acwr = spanDays >= 14 && chronic > 0 ? acute / chronic : null;

  const weekMin = last7.reduce((s, r) => s + r.durationSec / 60, 0);
  const easyMin = last7.filter((r) => runZone(r, zones, maxHr) <= 3).reduce((s, r) => s + r.durationSec / 60, 0);
  const week: WeekSummary = {
    km: Math.round(last7.reduce((s, r) => s + r.distanceM, 0) / 100) / 10,
    runs: last7.length,
    easyPct: weekMin > 0 ? Math.round((easyMin / weekMin) * 100) : null,
    loadRatio: acwr == null ? null : Math.round(acwr * 10) / 10,
  };
  const goalEstimate: GoalEstimate | null = goal.distanceKm
    ? {
        distanceKm: goal.distanceKm,
        estimateSec: Math.round(raceTimeFromVdot(level.vdot, goal.distanceKm * 1000)),
        targetSec: goal.targetTimeSec ?? null,
      }
    : null;

  // 대회까지 남은 날
  const daysToRace = goal.type === 'RACE' && goal.targetDate ? daysUntil(goal.targetDate, now) : null;
  const taper = daysToRace != null && daysToRace >= 0 && daysToRace <= 14 ? (daysToRace <= 7 ? 0.5 : 0.7) : 1;

  const make = (kind: WorkoutKind, zone: Zone, steps: WorkoutStep[], reason: string): Recommendation => {
    // 반복 단계는 (본 운동 + 회복 조깅) × 횟수, 마지막 회복은 뺌
    const parts = steps.flatMap((st) => {
      const n = st.repeat ?? 1;
      const main = { zone: st.zone, minutes: st.minutes * n };
      return st.rest ? [main, { zone: st.rest.zone, minutes: st.rest.minutes * (n - 1) }] : [main];
    });
    const durationMin = parts.reduce((s, p) => s + p.minutes, 0);
    // 거리 = 단계별 (분 ÷ 그 존의 가운데 페이스)
    const distanceKm = parts.reduce((s, p) => {
      const [fast, slow] = zones[p.zone - 1].paceSecPerKm;
      return s + (p.minutes * 60) / ((fast + slow) / 2);
    }, 0);
    const zoneInfo = zones[zone - 1];
    return {
      kind,
      title: TITLES[kind],
      zone,
      zoneInfo,
      durationMin,
      distanceKm: Math.round(distanceKm * 10) / 10,
      steps,
      reason,
      useHr: zoneInfo.hr != null && zone <= 3,
      zones,
      level,
      week,
      goalEstimate,
    };
  };
  const single = (kind: WorkoutKind, zone: Zone, minutes: number, reason: string) =>
    make(kind, zone, [{ label: TITLES[kind], zone, minutes: round5(minutes) }], reason);

  // 대회 당일·직전
  if (daysToRace === 0) {
    const raceMin = Math.round(((goal.distanceKm ?? 5) * zones[3].paceSecPerKm[1]) / 60);
    return single('RACE_DAY', goal.distanceKm && goal.distanceKm >= 21 ? 3 : 4, raceMin, '오늘은 대회 날! 초반 1km는 계획보다 천천히 출발하세요.');
  }
  if (daysToRace != null && daysToRace > 0 && daysToRace <= 2) {
    return single('EASY', 2, 20, `대회 ${daysToRace}일 전이에요. 짧고 가볍게 다리만 풀어 두세요.`);
  }

  // 1) 강한 러닝 직후
  if (lastHard && hoursSinceLast < HARD_RECOVERY_HOURS) {
    return single('RECOVERY', 1, Math.min(usualMin, 30) * taper, '최근에 강하게 달렸어요. 오늘은 회복에 집중해 다음 훈련을 준비해요.');
  }
  // 2) 부하 급증
  if (acwr != null && acwr > ACWR_LIMIT) {
    return single('RECOVERY', 1, Math.min(usualMin, 30), `이번 주 훈련량이 평소의 ${acwr.toFixed(1)}배예요. 부상 예방을 위해 가볍게 달려요.`);
  }

  // 3) 일반인 성향 / 처음 2주: 이지 위주 (주말에는 조금 길게)
  const weekend = now.getDay() === 0 || now.getDay() === 6;
  const hadLong = last7.some((r) => r.durationSec / 60 >= usualMin * 1.3);
  if (intensity < EASY_ONLY_BELOW || beginner) {
    if (weekend && !hadLong && !beginner) {
      return single('LONG', 2, Math.min(usualMin * 1.4, 70), '주말엔 평소보다 조금 길게, 대화할 수 있는 편한 속도로 달려요.');
    }
    return single(
      'EASY',
      2,
      usualMin * taper,
      beginner
        ? '처음 2주는 몸을 적응시키는 기간이에요. 편하게 대화할 수 있는 속도로 달려요.'
        : '대화할 수 있는 편한 속도로 꾸준히. 이 강도가 지구력의 바탕이에요.',
    );
  }

  // 4) 주말 장거리 (테이퍼 기간 제외)
  if (weekend && !hadLong && taper === 1) {
    const longMin = Math.min(Math.max(usualMin * byIntensity(intensity, 1.4, 1.5, 1.7), 45), longCapMin(goal));
    return single('LONG', 2, longMin, '주 1회 장거리로 지구력을 쌓아요. 끝까지 편한 속도를 유지하세요.');
  }

  // 5) 강한 러닝 (80/20: 주 1–2회, 직전 러닝이 이지였고 하루 이상 지났을 때)
  const weeklyRuns = Math.max(last28.length / 4, 2);
  const hardQuota = intensity >= TWO_HARD_FROM && weeklyRuns >= 4 ? 2 : 1;
  if (hardThisWeek.length < hardQuota && hoursSinceLast >= 20) {
    const longRace = (goal.distanceKm ?? 5) >= 21;
    const lastHardKind = hardThisWeek.length ? runZone(hardThisWeek.at(-1)!, zones, maxHr) : null;
    // 5K·10K: 인터벌 ↔ 템포 번갈아 / 하프·풀: 템포, 대회 8주 안이면 대회 페이스런도
    let kind: WorkoutKind;
    if (longRace) kind = daysToRace != null && daysToRace <= 56 && lastHardKind === 4 ? 'MARATHON' : 'TEMPO';
    else kind = lastHardKind === 5 ? 'TEMPO' : 'INTERVAL';

    const warm: WorkoutStep = { label: '워밍업', zone: 2, minutes: 10 };
    const cool: WorkoutStep = { label: '쿨다운', zone: 1, minutes: 10 };
    if (kind === 'INTERVAL') {
      const baseReps = (level.vdot >= 45 ? 6 : level.vdot >= 35 ? 5 : 4) + (intensity >= TWO_HARD_FROM ? 1 : 0);
      const reps = Math.round(baseReps * (taper < 1 ? 0.6 : 1));
      return make('INTERVAL', 5, [warm, { label: '빠르게', zone: 5, minutes: 3, repeat: reps, rest: { zone: 1, minutes: 2 } }, cool], '심폐 능력(VO2max)을 키우는 날이에요. 3분은 힘차게, 2분은 천천히 걸어도 괜찮아요.');
    }
    if (kind === 'MARATHON') {
      const main = round5(Math.min(usualMin * 1.2, 60) * taper);
      return make('MARATHON', 3, [warm, { label: '대회 페이스', zone: 3, minutes: main }, cool], '대회 페이스를 몸에 익히는 날이에요. 일정한 속도를 유지해 보세요.');
    }
    const main = round5((level.vdot >= 40 ? 25 : 20) * byIntensity(intensity, 1, 1, 1.2) * taper);
    return make('TEMPO', 4, [warm, { label: '템포', zone: 4, minutes: main }, cool], '젖산 역치를 올리는 날이에요. "힘들지만 버틸 만한" 속도로 꾸준히.');
  }

  return single('EASY', 2, usualMin * taper, hardThisWeek.length ? '이번 주 강한 훈련은 마쳤어요. 나머지는 편하게 달려 80/20을 지켜요.' : '대화할 수 있는 편한 속도로 지구력을 쌓아요.');
}
