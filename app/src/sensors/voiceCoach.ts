import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useRef, useState } from 'react';

import type { Recommendation } from '@/engine/planner';
import type { TrackerView } from '@/sensors/useRunTracker';

// 달리는 중 목표 페이스를 벗어나면 음성으로 알려 줍니다.
// 판단(nextVoiceCue)은 순수 함수, 소리 내기·켜고 끄기는 usePaceVoice 훅.

const WARMUP_MS = 60_000; // 출발 직후 1분은 페이스가 불안정해 말하지 않음
const OUT_FOR_MS = 20_000; // 이만큼 계속 벗어나야 말함 (잠깐 흔들린 건 무시)
const REPEAT_MS = 60_000; // 한 번 말한 뒤 이 시간 동안은 다시 말하지 않음
const MARGIN_SEC = 5; // 범위 경계에서 왔다 갔다 하지 않도록 초/km 여유

export interface VoiceState {
  outDir: 'slow' | 'fast' | null;
  outSince: number; // 운동 시간(ms) 기준
  lastSpokenAt: number;
  corrected: boolean; // 고치라고 말한 뒤 아직 범위로 돌아오지 않음
}

export const initialVoiceState = (): VoiceState => ({
  outDir: null,
  outSince: 0,
  lastSpokenAt: -Infinity,
  corrected: false,
});

// 1킬로 6분 10초 → "6분 10초"
export function spokenPace(secPerKm: number): string {
  const total = Math.round(secPerKm);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return s === 0 ? `${m}분` : `${m}분 ${s}초`;
}

/** 이번 틱에 말할 문장 (없으면 null). state는 그 자리에서 바꿉니다. */
export function nextVoiceCue(
  state: VoiceState,
  elapsedMs: number,
  pace: number,
  [fast, slow]: [number, number],
): string | null {
  if (elapsedMs < WARMUP_MS || !pace || pace >= 3600) {
    state.outDir = null;
    return null;
  }
  const dir = pace > slow + MARGIN_SEC ? 'slow' : pace < fast - MARGIN_SEC ? 'fast' : null;

  if (dir == null) {
    state.outDir = null;
    // 범위보다 안쪽으로 확실히 들어왔을 때만 칭찬 (경계에서 바로 말하지 않음)
    if (state.corrected && pace >= fast && pace <= slow) {
      state.corrected = false;
      state.lastSpokenAt = elapsedMs;
      return '좋아요. 목표 페이스예요.';
    }
    return null;
  }

  if (state.outDir !== dir) {
    state.outDir = dir;
    state.outSince = elapsedMs;
  }
  if (elapsedMs - state.outSince < OUT_FOR_MS || elapsedMs - state.lastSpokenAt < REPEAT_MS) return null;

  state.lastSpokenAt = elapsedMs;
  state.corrected = true;
  const now = `지금 1킬로 ${spokenPace(pace)}.`;
  return dir === 'slow'
    ? `페이스가 느려요. 조금 더 빠르게 달려 보세요. ${now}`
    : `너무 빨라요. 조금 천천히 달려 보세요. ${now}`;
}

// expo-speech는 네이티브 모듈이라, 이 패키지 전에 만든 개발 빌드에는 없습니다. 그때는 조용히 꺼 둡니다.
type SpeechModule = typeof import('expo-speech');
let Speech: SpeechModule | null = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  Speech = require('expo-speech') as SpeechModule;
} catch {
  Speech = null;
}
export const voiceAvailable = Speech != null;

const ENABLED_KEY = 'settings/voice_coach';

/** 음성 안내 켜기/끄기 (폰에 기억, 기본 켬) */
export function useVoiceEnabled(): [boolean, () => void] {
  const [enabled, setEnabled] = useState(true);
  useEffect(() => {
    AsyncStorage.getItem(ENABLED_KEY)
      .then((v) => {
        if (v != null) setEnabled(v === '1');
      })
      .catch(() => {});
  }, []);
  const toggle = useCallback(() => {
    setEnabled((on) => {
      const next = !on;
      void AsyncStorage.setItem(ENABLED_KEY, next ? '1' : '0').catch(() => {});
      if (!next) void Speech?.stop();
      return next;
    });
  }, []);
  return [enabled, toggle];
}

/** 측정 화면에서 1초마다 갱신되는 view를 보고, 필요할 때 말합니다. */
export function usePaceVoice(rec: Recommendation | null, view: TrackerView, enabled: boolean): void {
  const state = useRef(initialVoiceState());
  // 심박으로 맞추는 날(실시간 심박 없음)이나 인터벌처럼 강도가 섞인 날은 말하지 않습니다 (TargetBar와 같은 기준).
  const range = rec && !rec.useHr && rec.steps.length === 1 ? rec.zoneInfo.paceSecPerKm : null;

  useEffect(() => {
    if (view.status === 'idle') state.current = initialVoiceState();
  }, [view.status]);

  useEffect(() => {
    if (!Speech || !enabled || !range || view.status !== 'running') return;
    const cue = nextVoiceCue(state.current, view.elapsedMs, view.currentPace, range);
    if (cue) Speech.speak(cue, { language: 'ko-KR' });
  }, [enabled, range, view.status, view.elapsedMs, view.currentPace]);
}
