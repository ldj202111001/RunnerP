// 개발 빌드 전용: 시연·화면 확인용 샘플 러닝 10개를 폰 DB에 넣습니다 (청주 무심천, 초심자 수준).
// 실제 측정과 같은 요약 함수(summarizeRun)를 거쳐 저장하므로 지도·1km 구간·지형이 모두 채워집니다.

import { runsDb } from '@/db';
import { summarizeRun, type TrackPoint } from '@/sensors/summary';

// 무심천 산책로를 따라 남→북으로 이어 둔 점들 (대략적인 강변 경로)
const MUSIMCHEON: [number, number][] = [
  [36.6155, 127.4752],
  [36.6205, 127.4768],
  [36.6252, 127.4779],
  [36.6301, 127.4785],
  [36.6350, 127.4792],
  [36.6398, 127.4805],
  [36.6445, 127.4822],
  [36.6490, 127.4843],
  [36.6532, 127.4868],
  [36.6575, 127.4893],
];

const M_PER_DEG_LAT = 111_320;
const M_PER_DEG_LON = M_PER_DEG_LAT * Math.cos((36.64 * Math.PI) / 180);

// 경로를 따라 distM 지점의 위치 (끝에 닿으면 되돌아오는 왕복)
function along(path: [number, number][], startM: number, distM: number): [number, number] {
  const seg = path.slice(1).map(([la, lo], i) => {
    const [pla, plo] = path[i];
    return Math.hypot((la - pla) * M_PER_DEG_LAT, (lo - plo) * M_PER_DEG_LON);
  });
  const total = seg.reduce((a, b) => a + b, 0);
  let d = (startM + distM) % (2 * total);
  if (d > total) d = 2 * total - d; // 반환점 이후는 되돌아옴
  for (let i = 0; i < seg.length; i++) {
    if (d <= seg[i]) {
      const r = d / seg[i];
      const [a, b] = [path[i], path[i + 1]];
      return [a[0] + (b[0] - a[0]) * r, a[1] + (b[1] - a[1]) * r];
    }
    d -= seg[i];
  }
  return path[path.length - 1];
}

let seed = 20261203;
const rand = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);

interface Plan {
  daysAgo: number;
  hour: number;
  km: number;
  pace: number; // 초/km
  rpe: number;
  startM: number; // 무심천 어디서 출발했는지
  memo?: string;
}

// 4주 동안 주 2–3회, 2–5km, 1km 7:00–8:10 정도. 뒤로 갈수록 조금씩 빨라지고 길어짐.
const PLANS: Plan[] = [
  { daysAgo: 27, hour: 19, km: 2.0, pace: 490, rpe: 6, startM: 1200, memo: '첫 러닝. 1km 지나고 숨이 찼다' },
  { daysAgo: 25, hour: 20, km: 2.2, pace: 485, rpe: 6, startM: 1200 },
  { daysAgo: 22, hour: 8, km: 2.5, pace: 478, rpe: 5, startM: 800 },
  { daysAgo: 19, hour: 19, km: 2.5, pace: 470, rpe: 5, startM: 1200 },
  { daysAgo: 17, hour: 20, km: 3.0, pace: 472, rpe: 6, startM: 1500 },
  { daysAgo: 14, hour: 9, km: 3.5, pace: 465, rpe: 6, startM: 300, memo: '주말이라 조금 길게' },
  { daysAgo: 11, hour: 19, km: 3.0, pace: 455, rpe: 5, startM: 1200 },
  { daysAgo: 8, hour: 7, km: 3.2, pace: 450, rpe: 5, startM: 800 },
  { daysAgo: 5, hour: 9, km: 4.2, pace: 458, rpe: 7, startM: 300, memo: '처음으로 4km 넘김' },
  { daysAgo: 2, hour: 19, km: 3.0, pace: 440, rpe: 4, startM: 1200, memo: '가볍게' },
];

function makeRun(p: Plan) {
  const start = new Date();
  start.setDate(start.getDate() - p.daysAgo);
  start.setHours(p.hour, Math.floor(rand() * 50), 0, 0);
  const startedAt = start.getTime();

  const points: TrackPoint[] = [];
  const target = p.km * 1000 + 5; // 마지막 1km 구간까지 채워지게
  let dist = 0;
  let t = 0;
  let kmPace = p.pace;
  let km = -1;
  while (dist < target) {
    // 1km마다 페이스를 조금 바꾸고, 초심자답게 뒤로 갈수록 살짝 느려짐
    if (Math.floor(dist / 1000) !== km) {
      km = Math.floor(dist / 1000);
      kmPace = p.pace + (rand() - 0.5) * 30 + (dist / target) * 12;
    }
    const speed = (1000 / kmPace) * (0.92 + rand() * 0.16);
    t += 1;
    dist += speed;
    const [lat, lon] = along(MUSIMCHEON, p.startM, dist);
    points.push({
      timestamp: startedAt + t * 1000,
      elapsedMs: t * 1000,
      segment: 0,
      latitude: lat,
      longitude: lon,
      altitude: 44 + 3 * Math.sin(dist / 700) + rand() * 0.5, // 강변이라 거의 평지
      speed,
    });
  }
  const steps = Math.round(t * (150 + rand() * 12) / 60); // 초심자 케이던스 150–162
  return summarizeRun(points, t, startedAt, steps, null);
}

/** 샘플 러닝 10개를 넣고, 넣은 개수를 돌려줍니다. */
export async function seedSampleRuns(): Promise<number> {
  seed = 20261203;
  for (const p of PLANS) {
    const run = await runsDb.create(makeRun(p));
    await runsDb.feedback(run.id, { rpe: p.rpe, memo: p.memo ?? null });
  }
  return PLANS.length;
}
