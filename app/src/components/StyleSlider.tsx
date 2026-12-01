// 0–100 슬라이더 (네이티브 패키지 없이 View의 터치 응답으로 만들어 개발 빌드를 다시 하지 않아도 됨).
// 눈금(marks) 근처에서 놓으면 눈금으로 붙습니다. 트랙을 탭하면 그 자리로 이동합니다.

import { useState } from 'react';
import { StyleSheet, Text, View, type GestureResponderEvent } from 'react-native';

import { colors, radius, spacing, type } from '@/theme';

interface Props {
  value: number;
  marks: { value: number; label: string }[];
  onChange: (v: number) => void; // 끄는 동안
  onComplete: (v: number) => void; // 손을 뗐을 때
  snap?: number; // 눈금에서 이 거리 안이면 붙임
}

const THUMB = 28;

export function StyleSlider({ value, marks, onChange, onComplete, snap = 4 }: Props) {
  const [width, setWidth] = useState(0);

  // 손가락 위치(트랙 기준 x) → 0–100, 눈금 근처면 눈금으로
  const toValue = (x: number) => {
    const usable = Math.max(width - THUMB, 1);
    let v = Math.round(Math.min(Math.max((x - THUMB / 2) / usable, 0), 1) * 100);
    for (const m of marks) if (Math.abs(v - m.value) <= snap) v = m.value;
    return v;
  };
  const move = (e: GestureResponderEvent) => {
    const v = toValue(e.nativeEvent.locationX);
    if (v !== value) onChange(v);
  };

  const usable = Math.max(width - THUMB, 0);
  const left = (value / 100) * usable;

  return (
    <View>
      <View
        style={styles.touch}
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderTerminationRequest={() => false} // 옆 메뉴 스와이프에 빼앗기지 않도록
        onResponderGrant={move}
        onResponderMove={move}
        onResponderRelease={(e) => onComplete(toValue(e.nativeEvent.locationX))}
        accessible
        accessibilityRole="adjustable"
        accessibilityValue={{ min: 0, max: 100, now: value }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(e) => {
          const v = Math.min(Math.max(value + (e.nativeEvent.actionName === 'increment' ? 10 : -10), 0), 100);
          onChange(v);
          onComplete(v);
        }}
      >
        <View style={styles.track} pointerEvents="none">
          <View style={[styles.fill, { width: left + THUMB / 2 }]} />
        </View>
        {marks.map((m) => (
          <View
            key={m.value}
            pointerEvents="none"
            style={[styles.tick, { left: THUMB / 2 + (m.value / 100) * usable - 1 }, value >= m.value && styles.tickOn]}
          />
        ))}
        <View pointerEvents="none" style={[styles.thumb, { left }]} />
      </View>
      <View style={styles.labels}>
        {marks.map((m, i) => (
          <Text
            key={m.value}
            style={[
              styles.label,
              i === 0 ? styles.labelStart : i === marks.length - 1 ? styles.labelEnd : styles.labelMid,
              value === m.value && styles.labelOn,
            ]}
          >
            {m.label}
          </Text>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  touch: { height: 44, justifyContent: 'center' },
  track: {
    height: 6,
    marginHorizontal: THUMB / 2,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceAlt,
    overflow: 'hidden',
  },
  fill: { height: 6, backgroundColor: colors.primary, marginLeft: -THUMB / 2 },
  tick: { position: 'absolute', width: 2, height: 14, borderRadius: 1, backgroundColor: colors.border },
  tickOn: { backgroundColor: colors.primary },
  thumb: {
    position: 'absolute',
    width: THUMB,
    height: THUMB,
    borderRadius: THUMB / 2,
    backgroundColor: colors.surface,
    borderWidth: 3,
    borderColor: colors.primary,
  },
  labels: { flexDirection: 'row', justifyContent: 'space-between', marginTop: spacing.xs },
  label: { ...type.caption, color: colors.muted, flex: 1 },
  labelStart: { textAlign: 'left' },
  labelMid: { textAlign: 'center' },
  labelEnd: { textAlign: 'right' },
  labelOn: { color: colors.primary, fontWeight: '700' },
});
