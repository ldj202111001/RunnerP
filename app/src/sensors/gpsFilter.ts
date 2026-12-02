import { distanceBetween, type TrackPoint } from './summary';

export interface GpsFix {
  timestamp: number;
  latitude: number;
  longitude: number;
  altitude: number | null;
  accuracy: number | null; // m, 작을수록 정확
  speed: number | null;
}

export type FilterResult = 'accept' | 'inaccurate' | 'jump' | 'stationary';

export const MAX_ACCURACY_M = 25; // 이보다 오차가 큰 지점은 버림
const MAX_SPEED_MPS = 10; // 36 km/h. 이보다 빠른 이동은 GPS 튐으로 판단
const MIN_MOVE_M = 4; // 제자리 흔들림 무시 (오차가 크면 오차의 절반까지 늘림)
const STILL_SPEED_MPS = 0.6; // 폰이 알려 주는 속도가 이보다 느리고
const STILL_MOVE_MPS = 1.5; // 지난 지점에서 움직인 속도도 이보다 느리면 서 있는 것으로 봄
export const SMOOTH_FIXES = 3; // 위치는 최근 GPS 3개의 평균을 씀 (지그재그 오차가 거리로 쌓이지 않도록)

// 새 GPS 지점을 기록할지 판정합니다. last는 같은 구간에서 마지막으로 받아들인 지점(없으면 null).
// 가짜 GPS 시험(오차 3–8m)에서 예전 규칙(2m 이상 움직이면 인정)은 거리가 2–60% 길게 나왔고,
// 서 있기만 해도 1분에 수십–수백 m가 쌓였습니다. 아래 규칙 + 3개 평균으로 ±1% 안팎.
export function filterFix(last: TrackPoint | null, fix: GpsFix): FilterResult {
  if (fix.accuracy != null && fix.accuracy > MAX_ACCURACY_M) return 'inaccurate';
  if (last == null) return 'accept';

  const moved = distanceBetween(last, fix);
  const seconds = (fix.timestamp - last.timestamp) / 1000;
  if (seconds > 0 && moved / seconds > MAX_SPEED_MPS) return 'jump';
  // 속도를 모르면 0을 보내는 기기도 있어서, 실제로 움직인 거리도 느릴 때만 서 있는 것으로 봅니다.
  const still = fix.speed != null && fix.speed >= 0 && fix.speed < STILL_SPEED_MPS;
  if (still && seconds > 0 && moved / seconds < STILL_MOVE_MPS) return 'stationary';
  if (moved < Math.max(MIN_MOVE_M, (fix.accuracy ?? 0) * 0.5)) return 'stationary';
  return 'accept';
}

// 최근 GPS 몇 개의 위치 평균 (마지막 GPS의 시각·고도·오차·속도는 그대로)
export function smoothFix(recent: GpsFix[]): GpsFix {
  const last = recent[recent.length - 1];
  return {
    ...last,
    latitude: recent.reduce((sum, f) => sum + f.latitude, 0) / recent.length,
    longitude: recent.reduce((sum, f) => sum + f.longitude, 0) / recent.length,
  };
}
