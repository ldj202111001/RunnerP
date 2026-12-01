// 사용자 수준(VDOT)과 강도 존 Z1–Z5. ML이 아니라 공식 (Daniels·Gilbert의 VDOT 식).
// - 페이스 존은 누구에게나: 최근 기록(또는 입력한 5K 기록)으로 VDOT를 구해 존별 페이스를 냅니다.
// - 심박 존은 심박계가 있는 사용자만: 최대 심박의 %로 나눕니다 (최대 심박을 모르면 나이로 추정).

export type Zone = 1 | 2 | 3 | 4 | 5;

export interface ZoneInfo {
  zone: Zone;
  name: string; // 회복 / 이지 / 마라톤 페이스 / 역치 / 인터벌
  purpose: string; // 이 존을 뛰는 이유 한 줄
  rpe: [number, number];
  paceSecPerKm: [number, number]; // [빠른 쪽, 느린 쪽]
  hr: [number, number] | null; // bpm, 심박 기준이 없으면 null
}

const DAY_MS = 86_400_000;
const LEVEL_WINDOW_DAYS = 42; // 최근 6주 기록으로 수준 계산
const MIN_LEVEL_RUN_M = 2000; // 2km 미만은 수준 계산에서 뺌 (GPS 오차 영향이 큼)
export const DEFAULT_5K_SEC = 35 * 60; // 기록도 입력도 없을 때 (초보 러너 기준)
const MIN_VDOT = 20;
const MAX_VDOT = 85;

// 존별 VO2max 대비 비율 (Daniels 훈련 강도 기준을 5개 존으로 묶음)
const ZONE_DEFS: { zone: Zone; name: string; purpose: string; vo2: [number, number]; rpe: [number, number]; hrPct: [number, number] }[] = [
  { zone: 1, name: '회복', purpose: '피로를 풀고 다음 훈련을 준비해요', vo2: [0.55, 0.62], rpe: [1, 2], hrPct: [0.5, 0.6] },
  { zone: 2, name: '이지', purpose: '지구력의 바탕, 모세혈관·지방 대사를 키워요', vo2: [0.62, 0.72], rpe: [3, 4], hrPct: [0.6, 0.7] },
  { zone: 3, name: '마라톤 페이스', purpose: '대회 페이스에 몸을 적응시켜요', vo2: [0.75, 0.82], rpe: [5, 6], hrPct: [0.7, 0.8] },
  { zone: 4, name: '역치', purpose: '빠른 페이스를 오래 버티는 힘(젖산 역치)을 올려요', vo2: [0.83, 0.88], rpe: [7, 8], hrPct: [0.8, 0.9] },
  { zone: 5, name: '인터벌', purpose: '심폐 최대 능력(VO2max)을 키워요', vo2: [0.95, 1.0], rpe: [9, 10], hrPct: [0.9, 1.0] },
];

// 속도(m/분)에서 필요한 산소량 (ml/kg/분)
function vo2AtVelocity(v: number): number {
  return -4.6 + 0.182258 * v + 0.000104 * v * v;
}

// 위 식의 역: 산소량 → 속도(m/분)
function velocityAtVo2(vo2: number): number {
  const a = 0.000104;
  const b = 0.182258;
  const c = -4.6 - vo2;
  return (-b + Math.sqrt(b * b - 4 * a * c)) / (2 * a);
}

// 그 시간 동안 낼 수 있는 VO2max 비율
function fractionSustained(minutes: number): number {
  return 0.8 + 0.1894393 * Math.exp(-0.012778 * minutes) + 0.2989558 * Math.exp(-0.1932605 * minutes);
}

// 한 번의 기록(거리·시간)이 전력이었다고 보고 구한 VDOT
export function vdotFromPerformance(distanceM: number, timeSec: number): number {
  const minutes = timeSec / 60;
  const vdot = vo2AtVelocity(distanceM / minutes) / fractionSustained(minutes);
  return Math.min(Math.max(vdot, MIN_VDOT), MAX_VDOT);
}

// VDOT로 거리별 예상 기록 (초). fractionSustained가 시간에 따라 변하므로 이분법으로 풉니다.
export function raceTimeFromVdot(vdot: number, distanceM: number): number {
  let lo = distanceM / 1000 * 120; // 2'00"/km
  let hi = distanceM / 1000 * 1200; // 20'00"/km
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (vdotFromPerformanceRaw(distanceM, mid) > vdot) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

function vdotFromPerformanceRaw(distanceM: number, timeSec: number): number {
  const minutes = timeSec / 60;
  return vo2AtVelocity(distanceM / minutes) / fractionSustained(minutes);
}

function paceAt(vdot: number, fraction: number): number {
  return 60_000 / velocityAtVo2(vdot * fraction); // 초/km
}

export interface LevelRun {
  startedAt: Date;
  distanceM: number;
  durationSec: number;
}

export interface Level {
  vdot: number;
  source: 'runs' | 'input_5k' | 'default';
  predicted5kSec: number;
}

// 사용자 수준: 최근 6주 기록 중 가장 좋은 기록의 VDOT (이지런은 낮게 나오므로 최댓값을 씀).
// 기록이 없으면 입력한 5K, 그것도 없으면 기본값.
export function estimateLevel(runs: LevelRun[], recent5kSec: number | null, asOf: Date): Level {
  const from = asOf.getTime() - LEVEL_WINDOW_DAYS * DAY_MS;
  let best: number | null = null;
  for (const r of runs) {
    const t = r.startedAt.getTime();
    if (t < from || t > asOf.getTime() || r.distanceM < MIN_LEVEL_RUN_M || r.durationSec <= 0) continue;
    const v = vdotFromPerformance(r.distanceM, r.durationSec);
    if (best == null || v > best) best = v;
  }
  const input = recent5kSec ? vdotFromPerformance(5000, recent5kSec) : null;
  let vdot: number;
  let source: Level['source'];
  if (best != null && (input == null || best >= input)) {
    vdot = best;
    source = 'runs';
  } else if (input != null) {
    vdot = input;
    source = 'input_5k';
  } else {
    vdot = vdotFromPerformance(5000, DEFAULT_5K_SEC);
    source = 'default';
  }
  return { vdot, source, predicted5kSec: Math.round(raceTimeFromVdot(vdot, 5000)) };
}

// 최대 심박: 직접 입력 > 나이로 추정 (Tanaka: 208 − 0.7 × 나이) > 모름
export function estimateMaxHr(maxHr: number | null, birthYear: number | null, asOf: Date): number | null {
  if (maxHr) return maxHr;
  if (birthYear) return Math.round(208 - 0.7 * (asOf.getFullYear() - birthYear));
  return null;
}

export function zoneTable(vdot: number, maxHr: number | null): ZoneInfo[] {
  return ZONE_DEFS.map((d) => ({
    zone: d.zone,
    name: d.name,
    purpose: d.purpose,
    rpe: d.rpe,
    paceSecPerKm: [Math.round(paceAt(vdot, d.vo2[1])), Math.round(paceAt(vdot, d.vo2[0]))],
    hr: maxHr ? [Math.round(maxHr * d.hrPct[0]), Math.round(maxHr * d.hrPct[1])] : null,
  }));
}

// 평균 페이스가 어느 존이었는지 (지난 러닝의 강도 추정용, RPE가 없을 때)
export function zoneOfPace(table: ZoneInfo[], paceSecPerKm: number): Zone {
  for (let i = table.length - 1; i >= 0; i--) {
    // 존 사이 빈틈은 아래 존의 빠른 끝까지 위 존으로 봅니다.
    const slowEdge = i > 0 ? table[i - 1].paceSecPerKm[0] : Infinity;
    if (paceSecPerKm < slowEdge) return table[i].zone;
  }
  return 1;
}

// 평균 심박이 최대 심박의 몇 %인지로 존 (zoneTable의 hrPct 경계와 같음)
export function zoneOfHr(avgHr: number, maxHr: number): Zone {
  const pct = avgHr / maxHr;
  return pct < 0.6 ? 1 : pct < 0.7 ? 2 : pct < 0.8 ? 3 : pct < 0.9 ? 4 : 5;
}

export function zoneOfRpe(rpe: number): Zone {
  return rpe <= 2 ? 1 : rpe <= 4 ? 2 : rpe <= 6 ? 3 : rpe <= 8 ? 4 : 5;
}
