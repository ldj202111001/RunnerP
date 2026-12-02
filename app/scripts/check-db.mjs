// 폰 DB 함수(app/src/db)를 Node 내장 SQLite로 검사합니다. 앱의 expo-sqlite와 같은 SQLite라 SQL·규칙을 그대로 확인할 수 있습니다.
// 실행: npm run check:db  (src/engine·src/db를 scripts/.engine-check로 컴파일한 뒤 이 파일을 실행)

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { DatabaseSync } from 'node:sqlite';

const require = createRequire(import.meta.url);
const out = './.engine-check';
const { createModel } = require(`${out}/engine/model.js`);
const { predictWith, setModel } = require(`${out}/engine/predictor.js`);
const { riegelTimeSec } = require(`${out}/engine/features.js`);
const { analyzeProfile } = require(`${out}/engine/terrain.js`);
const { NotFoundError, ValidationError } = require(`${out}/db/sqlite.js`);
const { migrate, SCHEMA_VERSION } = require(`${out}/db/schema.js`);
const { getProfile, updateProfile } = require(`${out}/db/profile.js`);
const { createRun, deleteRun, getRun, listRuns, runHistory, saveFeedback, summarizeRuns, PAGE_SIZE } = require(`${out}/db/runs.js`);
const { createGoal, currentGoal, updateGoal } = require(`${out}/db/goals.js`);
const { recommendation } = require(`${out}/db/coach.js`);
const zones = require(`${out}/engine/zones.js`);
const { recommendNext } = require(`${out}/engine/planner.js`);

const model = createModel(JSON.parse(readFileSync(new URL('../assets/model/model_v1.json', import.meta.url), 'utf8')));
setModel(model);

// expo-sqlite의 SQLiteDatabase와 같은 모양 (src/db/sqlite.ts의 Db)
function wrap(raw) {
  const db = {
    async execAsync(sql) {
      raw.exec(sql);
    },
    async runAsync(sql, params) {
      const r = raw.prepare(sql).run(...params);
      return { lastInsertRowId: Number(r.lastInsertRowid), changes: Number(r.changes) };
    },
    // node:sqlite는 프로토타입 없는 객체를 주므로 expo-sqlite처럼 일반 객체로 바꿉니다.
    async getFirstAsync(sql, params) {
      const row = raw.prepare(sql).get(...params);
      return row ? { ...row } : null;
    },
    async getAllAsync(sql, params) {
      return raw.prepare(sql).all(...params).map((row) => ({ ...row }));
    },
    async withExclusiveTransactionAsync(task) {
      raw.exec('BEGIN EXCLUSIVE');
      try {
        await task(db);
        raw.exec('COMMIT');
      } catch (e) {
        raw.exec('ROLLBACK');
        throw e;
      }
    },
  };
  return db;
}

const raw = new DatabaseSync(':memory:');
const db = wrap(raw);
const count = (table) => raw.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n;
let passed = 0;
async function check(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`OK   ${name}`);
  } catch (e) {
    console.log(`FAIL ${name}\n     ${e.stack ?? e}`);
    process.exitCode = 1;
  }
}

function runBody(startedAt, distanceM, durationSec, extra = {}) {
  return {
    started_at: startedAt,
    duration_sec: durationSec,
    distance_m: distanceM,
    avg_pace_sec_per_km: Math.round(durationSec / (distanceM / 1000)),
    max_speed_mps: 3.4,
    elevation_gain_m: 18,
    elevation_loss_m: 17,
    elevation_profile: [14, 15.2, 16.8, 15.1, 13.9, 12.5],
    steps: 5046,
    route_polyline: 'gfo}EtohhU',
    splits: [
      { km_index: 1, pace_sec_per_km: 338, elevation_delta_m: 2 },
      { km_index: 2, pace_sec_per_km: 387, elevation_delta_m: -1 },
    ],
    planned_session_id: null,
    ...extra,
  };
}

await check('마이그레이션: 두 번 실행해도 같은 버전', async () => {
  await migrate(db);
  await migrate(db);
  assert.equal(raw.prepare('PRAGMA user_version').get().user_version, SCHEMA_VERSION);
  assert.equal(raw.prepare('PRAGMA foreign_keys').get().foreign_keys, 1);
  for (const t of ['profile', 'goals', 'weekly_plans', 'planned_sessions', 'runs', 'run_splits', 'predictions']) count(t);
});

await check('프로필: 없음 → 만들기 → 보낸 필드만 바꾸기', async () => {
  assert.equal(await getProfile(db), null);
  await updateProfile(db, { weekly_days: 3 });
  await updateProfile(db, { weekly_days: 3, gender: 'M', height_cm: 172.5 });
  const p = await updateProfile(db, { weekly_days: 4 });
  assert.deepEqual(p, {
    weekly_days: 4,
    availability: null,
    gender: 'M',
    birth_year: null,
    height_cm: 172.5,
    weight_kg: null,
    recent_5k_sec: null,
    has_hr_monitor: false,
    max_hr: null,
    intensity: null,
  });
  assert.equal(count('profile'), 1);
});

await check('프로필: 잘못된 값은 ValidationError, 저장 안 됨', async () => {
  await assert.rejects(updateProfile(db, { weekly_days: 7 }), ValidationError);
  await assert.rejects(
    updateProfile(db, { weekly_days: 4, availability: { mon: 60, wed: 30, sat: 0 } }),
    /가능한 요일 수\(2일\)/,
  );
  assert.equal((await getProfile(db)).weekly_days, 4);
  const p = await updateProfile(db, { weekly_days: 2, availability: { mon: 60, wed: 30 } });
  assert.deepEqual(p.availability, { mon: 60, wed: 30 });
});

let firstGoal;
await check('목표: 기록 없음 + 최근 5K → Riegel 예측, 목표 = 95%', async () => {
  firstGoal = await createGoal(db, { type: 'IMPROVE', distance_km: 10, recent_5k_sec: 1500 });
  const baseline = Math.round(riegelTimeSec(5000, 1500, 10000));
  assert.equal(firstGoal.baseline_time_sec, baseline);
  assert.equal(firstGoal.target_time_sec, Math.round(baseline * 0.95));
  assert.equal(firstGoal.status, 'ACTIVE');
  const pred = raw.prepare('SELECT * FROM predictions WHERE goal_id = ?').get(firstGoal.id);
  assert.equal(pred.model_version, 'riegel_5k');
});

await check('목표: 5K 기록도 없으면 35분 가정', async () => {
  const g = await createGoal(db, { type: 'HEALTH' });
  assert.equal(g.baseline_time_sec, 35 * 60);
  assert.equal(g.weekly_minutes_target, 150);
  assert.equal(g.distance_km, null);
  assert.equal(g.target_time_sec, null);
});

let runId;
await check('러닝 저장: 지형·케이던스 계산, 1km 구간', async () => {
  const run = await createRun(db, runBody('2026-10-28T07:10:00+09:00', 4920, 1802));
  runId = run.id;
  assert.equal(run.started_at, '2026-10-27T22:10:00.000Z');
  assert.equal(run.cadence_spm, Math.round(5046 / (1802 / 60)));
  const t = analyzeProfile([14, 15.2, 16.8, 15.1, 13.9, 12.5]);
  for (const k of Object.keys(t)) assert.equal(run[k], t[k], k);
  assert.deepEqual(run.elevation_profile, [14, 15.2, 16.8, 15.1, 13.9, 12.5]);
  assert.equal(run.splits.length, 2);
  assert.equal(run.completed, null);
  assert.deepEqual(await getRun(db, run.id), run);
});

await check('러닝 목록: 최신순 20개씩, 기간 합계', async () => {
  for (let i = 0; i < 24; i++) {
    const day = String(1 + i).padStart(2, '0');
    await createRun(db, runBody(`2026-09-${day}T06:00:00Z`, 3000 + i * 100, 1100 + i * 30, { splits: [] }));
  }
  const p1 = await listRuns(db, { page: 1 });
  const p2 = await listRuns(db, { page: 2 });
  assert.equal(p1.total, 25);
  assert.equal(p1.items.length, PAGE_SIZE);
  assert.equal(p2.items.length, 5);
  assert.equal(p1.items[0].id, runId);
  assert.ok(p1.items[1].started_at > p1.items[2].started_at);
  const oct = await summarizeRuns(db, { from: '2026-10-01T00:00:00+09:00' });
  assert.deepEqual(oct, { count: 1, distance_m: 4920, duration_sec: 1802 });
  const sep = await summarizeRuns(db, { from: '2026-09-01T00:00:00Z', to: '2026-10-01T00:00:00Z' });
  assert.equal(sep.count, 24);
  assert.equal((await listRuns(db, { from: '2026-09-20T00:00:00Z', to: '2026-09-22T00:00:00Z' })).total, 2);
});

await check('목표: 최근 기록이 있으면 모델 예측, 이전 목표는 DROPPED', async () => {
  const now = new Date('2026-10-29T00:00:00Z');
  const g = await createGoal(db, { type: 'IMPROVE', distance_km: 10 }, now);
  const expected = predictWith(model, await runHistory(db), 'M', 10, now);
  assert.equal(expected.method, 'model');
  assert.equal(g.baseline_time_sec, expected.predictedTimeSec);
  assert.equal(raw.prepare("SELECT COUNT(*) AS n FROM goals WHERE status = 'ACTIVE'").get().n, 1);
  assert.equal((await currentGoal(db)).id, g.id);
  const pred = raw.prepare('SELECT * FROM predictions WHERE goal_id = ?').get(g.id);
  assert.equal(pred.model_version, 'xgb_v1');
  assert.equal(JSON.parse(pred.features_json).gender_male, 1);
});

await check('목표: 입력 검사 (대회 날짜·종목·종류별 필드)', async () => {
  const now = new Date('2026-10-29T09:00:00+09:00');
  await assert.rejects(createGoal(db, { type: 'RACE', distance_km: 10, target_date: '2026-11-05' }, now), /2주 이후/);
  await assert.rejects(createGoal(db, { type: 'IMPROVE', distance_km: 7 }, now), ValidationError);
  await assert.rejects(createGoal(db, { type: 'HEALTH', recent_5k_sec: 60 }, now), ValidationError);
  const race = await createGoal(db, { type: 'RACE', distance_km: 21.0975, target_date: '2026-11-12' }, now);
  assert.equal(race.target_date, '2026-11-12');
  const edited = await updateGoal(db, race.id, { type: 'RACE', distance_km: 10, target_date: '2026-12-20' }, now);
  assert.equal(edited.distance_km, 10);
  await assert.rejects(updateGoal(db, firstGoal.id, { type: 'HEALTH' }, now), /진행 중인 목표만/);
  await assert.rejects(updateGoal(db, 9999, { type: 'HEALTH' }, now), NotFoundError);
});

await check('러닝 삭제: 1km 구간도 함께, 없는 id는 NotFoundError', async () => {
  const before = count('run_splits');
  await deleteRun(db, runId);
  assert.equal(count('run_splits'), before - 2);
  await assert.rejects(getRun(db, runId), NotFoundError);
  await assert.rejects(deleteRun(db, runId), NotFoundError);
});

await check('거래 묶음: 중간에 실패하면 러닝도 저장 안 됨', async () => {
  const before = count('runs');
  const dup = [
    { km_index: 1, pace_sec_per_km: 300, elevation_delta_m: 0 },
    { km_index: 1, pace_sec_per_km: 300, elevation_delta_m: 0 },
  ];
  await assert.rejects(createRun(db, runBody('2026-10-29T06:00:00Z', 2000, 700, { splits: dup })));
  assert.equal(count('runs'), before);
});

await check('수준: VDOT·존 페이스가 Daniels 표와 비슷 (5K 24:08 → VDOT 40)', async () => {
  const v = zones.vdotFromPerformance(5000, 24 * 60 + 8);
  assert.ok(Math.abs(v - 40) < 0.5, `VDOT ${v}`);
  const t = zones.zoneTable(v, null);
  assert.ok(Math.abs(t[3].paceSecPerKm[0] - 306) < 8, `역치 ${t[3].paceSecPerKm}`); // 5'06"
  assert.ok(Math.abs(t[4].paceSecPerKm[0] - 282) < 8, `인터벌 ${t[4].paceSecPerKm}`); // 4'42"
  for (let i = 1; i < 5; i++) assert.ok(t[i].paceSecPerKm[0] < t[i - 1].paceSecPerKm[0], '존이 오를수록 빠름');
  assert.equal(t[0].hr, null);
  assert.deepEqual(zones.zoneTable(v, 190)[1].hr, [114, 133]);
  assert.equal(zones.estimateMaxHr(null, 1996, new Date('2026-12-01')), 187);
  assert.equal(zones.zoneOfPace(t, 290), 5);
  assert.equal(zones.zoneOfPace(t, 380), 2);
});

await check('수준: 최근 6주 최고 기록 > 입력 5K > 기본값', async () => {
  const now = new Date('2026-12-01T09:00:00Z');
  const run = (daysAgo, m, s) => ({ startedAt: new Date(now.getTime() - daysAgo * 86400000), distanceM: m, durationSec: s });
  assert.equal(zones.estimateLevel([], null, now).source, 'default');
  assert.equal(zones.estimateLevel([], 25 * 60, now).source, 'input_5k');
  const lv = zones.estimateLevel([run(3, 5000, 32 * 60), run(10, 10000, 50 * 60), run(60, 5000, 18 * 60)], 30 * 60, now);
  assert.equal(lv.source, 'runs'); // 60일 전 18분은 6주 밖이라 제외, 10K 50분이 최고
  assert.ok(Math.abs(lv.vdot - zones.vdotFromPerformance(10000, 3000)) < 1e-9);
});

await check('추천 규칙: 강한 러닝 다음은 회복, 건강 목표는 이지, 기록 목표는 주 1회 강하게', async () => {
  const lv = zones.estimateLevel([], 25 * 60, new Date());
  const t = zones.zoneTable(lv.vdot, null);
  const wed = new Date(2026, 11, 2, 7); // 수요일
  const run = (daysAgo, zone, min) => ({
    startedAt: new Date(wed.getTime() - daysAgo * 86400000),
    distanceM: ((min * 60) / ((t[zone - 1].paceSecPerKm[0] + t[zone - 1].paceSecPerKm[1]) / 2)) * 1000,
    durationSec: min * 60,
    rpe: null,
  });
  const easyWeeks = [20, 17, 15, 13, 10, 8, 6, 4].map((d) => run(d, 2, 35));
  const improve = { type: 'IMPROVE', distanceKm: 10, targetDate: null };

  const hard = recommendNext(improve, lv, [...easyWeeks, run(1, 5, 40)], null, wed);
  assert.equal(hard.kind, 'RECOVERY');
  assert.equal(hard.zone, 1);

  const health = recommendNext({ type: 'HEALTH', distanceKm: null, targetDate: null }, lv, easyWeeks, null, wed);
  assert.equal(health.kind, 'EASY');
  assert.equal(health.durationMin, 35);

  const quality = recommendNext(improve, lv, easyWeeks, null, wed);
  assert.equal(quality.kind, 'INTERVAL');
  assert.equal(quality.steps[1].repeat, 5);
  assert.equal(quality.durationMin, 10 + 5 * 3 + 4 * 2 + 10);

  const beginner = recommendNext(improve, lv, [], null, wed);
  assert.equal(beginner.kind, 'EASY');
  assert.equal(beginner.durationMin, 25);

  const half = recommendNext({ type: 'IMPROVE', distanceKm: 21.0975, targetDate: null }, lv, easyWeeks, null, wed);
  assert.equal(half.kind, 'TEMPO');

  const sat = new Date(2026, 11, 5, 7);
  const shifted = easyWeeks.map((r) => ({ ...r, startedAt: new Date(r.startedAt.getTime() + 3 * 86400000) }));
  assert.equal(recommendNext(improve, lv, shifted, null, sat).kind, 'LONG');

  const spike = recommendNext(improve, lv, [...easyWeeks, run(3, 2, 90), run(2, 2, 90)], null, wed);
  assert.equal(spike.kind, 'RECOVERY'); // ACWR > 1.5

  const raceSoon = recommendNext({ type: 'RACE', distanceKm: 10, targetDate: '2026-12-04' }, lv, easyWeeks, null, wed);
  assert.match(raceSoon.reason, /대회 2일 전/);
});

await check('추천: 심박계가 있으면 Z1–Z3는 심박으로 안내', async () => {
  const now = new Date('2026-12-02T07:00:00+09:00');
  await updateProfile(db, { recent_5k_sec: 25 * 60, has_hr_monitor: true, birth_year: 1996 });
  const rec = await recommendation(db, now);
  assert.ok(rec);
  assert.ok(rec.zoneInfo.hr, '심박 범위');
  assert.equal(rec.useHr, rec.zone <= 3);
  await updateProfile(db, { has_hr_monitor: false });
  const noHr = await recommendation(db, now);
  assert.equal(noHr.zoneInfo.hr, null);
  assert.equal(noHr.useHr, false);
  await assert.rejects(updateProfile(db, { max_hr: 300 }), ValidationError);
});

await check('러너 성향 0–100: 0은 이지만, 50은 주 1회, 100은 더 많이·길게 (저장값이 목표 종류보다 우선)', async () => {
  const lv = zones.estimateLevel([], 25 * 60, new Date());
  const wed = new Date(2026, 11, 2, 7);
  const easy = (daysAgo) => ({ startedAt: new Date(wed.getTime() - daysAgo * 86400000), distanceM: 5500, durationSec: 35 * 60, rpe: 3 });
  const four = [26, 24, 22, 20, 19, 17, 15, 13, 12, 10, 8, 6, 5, 3].map(easy); // 주 3.5회
  const goal = (intensity) => ({ type: 'IMPROVE', distanceKm: 10, targetDate: null, intensity });
  assert.equal(recommendNext(goal(0), lv, four, null, wed).kind, 'EASY');
  assert.equal(recommendNext(goal(20), lv, four, null, wed).kind, 'EASY');
  const mid = recommendNext(goal(50), lv, four, null, wed);
  const top = recommendNext(goal(100), lv, four, null, wed);
  assert.equal(mid.kind, 'INTERVAL');
  assert.equal(top.steps[1].repeat, mid.steps[1].repeat + 1);
  assert.equal(recommendNext(goal(null), lv, four, null, wed).kind, 'INTERVAL'); // 비우면 IMPROVE → 50
  assert.equal(recommendNext({ type: 'HEALTH', distanceKm: null, targetDate: null, intensity: 60 }, lv, four, null, wed).kind, 'INTERVAL');
  const easyAt = (t) => recommendNext({ type: 'HEALTH', distanceKm: null, targetDate: null, intensity: t }, lv, four.slice(0, -1).concat([{ ...easy(1), rpe: 8 }]), null, wed);
  assert.equal(easyAt(100).kind, 'RECOVERY');

  const now = new Date('2026-12-02T07:00:00+09:00');
  await updateProfile(db, { intensity: 0 });
  assert.equal((await recommendation(db, now)).kind, 'EASY');
  assert.equal((await getProfile(db)).intensity, 0);
  await assert.rejects(updateProfile(db, { intensity: 101 }), ValidationError);
  await assert.rejects(updateProfile(db, { intensity: 12.5 }), ValidationError);
});

await check('RPE 입력: 부하 = 분 × RPE, 메모, 지우기, 입력 검사', async () => {
  const run = await createRun(db, runBody('2026-11-30T22:00:00Z', 5000, 30 * 60));
  assert.equal(run.rpe, null);
  assert.equal(run.avg_hr, null);
  let r = await saveFeedback(db, run.id, { rpe: 7 });
  assert.equal(r.rpe, 7);
  assert.equal(r.load, 210);
  r = await saveFeedback(db, run.id, { memo: '  다리가 무거웠음 ' });
  assert.equal(r.memo, '다리가 무거웠음');
  assert.equal(r.rpe, 7); // 보내지 않은 필드는 그대로
  r = await saveFeedback(db, run.id, { rpe: null, memo: '' });
  assert.equal(r.rpe, null);
  assert.equal(r.load, null);
  assert.equal(r.memo, null);
  await assert.rejects(saveFeedback(db, run.id, { rpe: 11 }), ValidationError);
  await assert.rejects(saveFeedback(db, run.id, { rpe: 6.5 }), ValidationError);
  await assert.rejects(saveFeedback(db, 99999, { rpe: 5 }), NotFoundError);
  await deleteRun(db, run.id);
});

await check('평균 심박 직접 입력: 저장·지우기·입력 검사, 심박계 있음으로 표시', async () => {
  const run = await createRun(db, runBody('2026-11-29T22:00:00Z', 5000, 30 * 60));
  await updateProfile(db, { has_hr_monitor: false });
  let r = await saveFeedback(db, run.id, { avg_hr: 152 });
  assert.equal(r.avg_hr, 152);
  assert.equal(r.rpe, null); // 다른 필드는 그대로
  assert.equal((await getProfile(db)).has_hr_monitor, true);
  r = await saveFeedback(db, run.id, { rpe: 6 });
  assert.equal(r.avg_hr, 152); // RPE만 바꿔도 심박 유지
  r = await saveFeedback(db, run.id, { avg_hr: null });
  assert.equal(r.avg_hr, null);
  await assert.rejects(saveFeedback(db, run.id, { avg_hr: 30 }), ValidationError);
  await assert.rejects(saveFeedback(db, run.id, { avg_hr: 250 }), ValidationError);
  await assert.rejects(saveFeedback(db, run.id, { avg_hr: 150.5 }), ValidationError);
  await deleteRun(db, run.id);
});

await check('강도 판단 순서: 심박 → RPE → 페이스 (RPE를 입력하면 다음 추천이 바뀜)', async () => {
  const lv = zones.estimateLevel([], 25 * 60, new Date());
  const t = zones.zoneTable(lv.vdot, 190);
  const wed = new Date(2026, 11, 2, 7);
  const easyM = ((35 * 60) / ((t[1].paceSecPerKm[0] + t[1].paceSecPerKm[1]) / 2)) * 1000;
  const at = (d) => new Date(wed.getTime() - d * 86400000);
  const base = [20, 17, 15, 13, 10, 8, 6, 4].map((d) => ({ startedAt: at(d), distanceM: easyM, durationSec: 35 * 60, rpe: null }));
  const yesterday = { startedAt: at(1), distanceM: easyM, durationSec: 35 * 60, rpe: null };
  const goal = { type: 'IMPROVE', distanceKm: 10, targetDate: null };
  const kind = (last, maxHr = 190) => recommendNext(goal, lv, [...base, last], maxHr, wed).kind;
  assert.equal(kind(yesterday), 'INTERVAL'); // 페이스로는 이지 → 오늘 강한 훈련 가능
  assert.equal(kind({ ...yesterday, rpe: 9 }), 'RECOVERY'); // 같은 러닝도 RPE 9면 회복
  assert.equal(kind({ ...yesterday, rpe: 9, avgHr: 120 }), 'INTERVAL'); // 심박 우선: 120 = 최대의 63% = Z2
  assert.equal(kind({ ...yesterday, avgHr: 175 }), 'RECOVERY'); // 175 = 92% = Z5
  assert.equal(kind({ ...yesterday, rpe: 9, avgHr: 120 }, null), 'RECOVERY'); // 최대 심박을 모르면 RPE로
  assert.equal(zones.zoneOfHr(150, 190), 3);
});

await check('한 줄 요약: 최근 7일 거리·횟수·쉬운 비율, 지금 실력이면 목표 종목 몇 분', async () => {
  const lv = zones.estimateLevel([], 25 * 60, new Date());
  const t = zones.zoneTable(lv.vdot, null);
  const wed = new Date(2026, 11, 2, 7);
  const run = (daysAgo, zone, min) => ({
    startedAt: new Date(wed.getTime() - daysAgo * 86400000),
    distanceM: ((min * 60) / ((t[zone - 1].paceSecPerKm[0] + t[zone - 1].paceSecPerKm[1]) / 2)) * 1000,
    durationSec: min * 60,
    rpe: null,
  });
  const runs = [20, 17, 15, 13, 10, 8, 6, 4].map((d) => run(d, 2, 35)).concat([run(2, 5, 30)]);
  const rec = recommendNext({ type: 'IMPROVE', distanceKm: 10, targetDate: null, targetTimeSec: 3000 }, lv, runs, null, wed);
  assert.equal(rec.week.runs, 3); // 6·4·2일 전
  assert.equal(rec.week.easyPct, 70); // 70분 이지 / 100분
  const km = runs.slice(-3).reduce((s, r) => s + r.distanceM, 0) / 1000;
  assert.ok(Math.abs(rec.week.km - km) <= 0.05);
  assert.ok(rec.week.loadRatio != null);
  // 5K 25:00 → 10K 약 52분 (Daniels 표 VDOT 38.3: 51:57)
  assert.equal(rec.goalEstimate.estimateSec, Math.round(zones.raceTimeFromVdot(lv.vdot, 10000)));
  assert.ok(Math.abs(rec.goalEstimate.estimateSec - 3117) < 30);
  assert.equal(rec.goalEstimate.targetSec, 3000);

  const health = recommendNext({ type: 'HEALTH', distanceKm: null, targetDate: null }, lv, [], null, wed);
  assert.equal(health.goalEstimate, null);
  assert.deepEqual(health.week, { km: 0, runs: 0, easyPct: null, loadRatio: null });
});

console.log(`\n${passed}개 통과${process.exitCode ? ', 실패 있음' : ''}`);
