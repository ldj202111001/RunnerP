// 앱 데이터 타입 (폰 DB src/db의 입력·출력). 이름과 모양은 서버 시절 API(전체구조설계서 3장)를 그대로 따릅니다.

export type Gender = 'M' | 'F' | 'OTHER';
export type SessionType = 'EASY' | 'LONG' | 'TEMPO' | 'INTERVAL' | 'REST';
export type SessionStatus = 'PLANNED' | 'DONE' | 'MISSED';
export type GoalStatus = 'ACTIVE' | 'DONE' | 'DROPPED';
export type GoalType = 'HEALTH' | 'IMPROVE' | 'RACE'; // 건강·습관 / 기록 향상 / 대회 준비
export type Weekday = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun';

// 프로필 (기기 1대 = 사용자 1명). 수정은 보낸 필드만 바꿈. 신체 정보는 온보딩에서 묻지 않아 모두 선택
export interface Profile {
  weekly_days: number; // 2–6, 가능한 요일 수 이하
  availability?: Partial<Record<Weekday, number>> | null; // 요일별 가능 시간(분), 0 = 불가
  gender?: Gender | null;
  birth_year?: number | null;
  height_cm?: number | null;
  weight_kg?: number | null;
  recent_5k_sec?: number | null; // 온보딩에서 입력한 최근 5K 기록 (사용자 수준 계산용)
  has_hr_monitor?: boolean; // 워치·가슴 스트랩 등 심박계가 있는지
  max_hr?: number | null; // 최대 심박 (모르면 출생 연도로 추정)
  intensity?: number | null; // 러너 성향 0 일반인 – 50 기록 깨기 – 100 운동선수 (비우면 목표 종류로)
}

// 목표
// type별 필드 (설계서 3.2). 비운 값은 기본값: 주 150분, 목표 기록 = 현재 예상의 95%
export type GoalCreateRequest = { recent_5k_sec?: number } & ( // 콜드 스타트용 (Riegel), 없으면 35분
  | { type: 'HEALTH'; weekly_minutes_target?: number }
  | { type: 'IMPROVE'; distance_km: number; target_time_sec?: number }
  | { type: 'RACE'; distance_km: number; target_date: string; target_time_sec?: number } // YYYY-MM-DD
);

export interface Goal {
  id: number;
  type: GoalType;
  distance_km: number | null; // 5 / 10 / 21.0975 / 42.195, HEALTH는 null
  target_time_sec: number | null;
  target_date: string | null; // RACE만
  weekly_minutes_target: number | null; // HEALTH만
  baseline_time_sec: number | null;
  status: GoalStatus;
}

export type GoalProgress =
  | { type: 'HEALTH'; goal_id: number; minutes_this_week: number; weekly_minutes_target: number; streak_weeks: number }
  | {
      type: 'IMPROVE' | 'RACE';
      goal_id: number;
      target_time_sec: number;
      baseline_time_sec: number | null;
      predicted_time_sec: number;
      weeks_left: number | null; // RACE만
      phase: PlanPhase | null; // RACE만
    };

export type PlanPhase = 'BASE' | 'BUILD' | 'PEAK' | 'TAPER' | 'RECOVERY' | 'MAINTAIN';

// 러닝 기록
export interface Split {
  km_index: number;
  pace_sec_per_km: number;
  elevation_delta_m: number;
}

export interface RunCreateRequest {
  started_at: string; // ISO 8601
  duration_sec: number;
  distance_m: number;
  avg_pace_sec_per_km: number;
  max_speed_mps: number;
  elevation_gain_m: number;
  elevation_loss_m: number;
  elevation_profile: number[]; // 출발점부터 100m마다의 고도 (m)
  steps: number | null;
  route_polyline: string;
  splits: Split[];
  planned_session_id: number | null;
}

export interface Run extends RunCreateRequest {
  id: number;
  cadence_spm: number | null;
  // 저장할 때 elevation_profile로 계산한 코스 지형 (engine/terrain) (고도 데이터가 없으면 null)
  min_altitude_m: number | null;
  max_altitude_m: number | null;
  uphill_distance_m: number | null;
  downhill_distance_m: number | null;
  max_grade_pct: number | null;
  min_grade_pct: number | null;
  rpe: number | null;
  completed: boolean | null;
  load: number | null; // sRPE = 분 × RPE (RPE를 입력했을 때만)
  memo: string | null;
  avg_hr: number | null; // 심박계 연동으로 받은 평균 심박 (bpm)
}

// 러닝 후 입력. rpe를 null로 보내면 지움. 보내지 않은 필드는 그대로
export interface RunFeedbackRequest {
  rpe?: number | null; // 1–10
  memo?: string | null;
  avg_hr?: number | null; // 워치에 나온 평균 심박을 직접 입력 (bpm, 40–230)
}

export interface PlannedSession {
  id: number;
  date: string;
  type: SessionType;
  distance_km: number;
  target_pace_sec_per_km: number;
  target_rpe: number;
  description: string;
  status: SessionStatus;
  condition: number | null; // 출발 전 컨디션 1–5
  downgraded: boolean; // 컨디션 때문에 한 단계 낮췄는지
}

export interface RunFeedbackResponse {
  run_id: number;
  load: number;
  acwr: number;
  prediction: {
    goal_distance_km: number;
    predicted_time_sec: number;
    delta_sec: number;
  };
  next_session: Pick<PlannedSession, 'date' | 'type' | 'distance_km' | 'target_pace_sec_per_km'> | null;
  reason: string;
}

// 기간 합계 (GET /runs/summary)
export interface RunTotals {
  count: number;
  distance_m: number;
  duration_sec: number;
}

export interface Page<T> {
  items: T[];
  page: number;
  total: number;
}

// 추천·계획
export interface TodayPlan {
  session: PlannedSession | null; // null이면 휴식일
  reason: string;
}

export interface WeekPlan {
  week_start: string;
  sessions: PlannedSession[];
  target_load: number;
  target_distance_km: number;
  phase: PlanPhase;
  easy_ratio: number;
  acwr: number | null; // 기록 4주 미만이면 null
  reason: string;
}

// 통계
export interface WeeklyStat {
  week_start: string;
  distance_km: number;
  load: number;
  acwr: number | null;
  predicted_time_sec: number | null;
}
