import { Platform, type TextStyle, type ViewStyle } from 'react-native';

// 디자인 토큰: 화면에서는 색·간격·글자 크기를 직접 쓰지 말고 여기 값을 씁니다.
export const colors = {
  // 브랜드 포인트 색은 하나만: 코랄 오렌지. 글자·강조 버튼은 짙은 잉크
  primary: '#FF5A36',
  primaryPressed: '#E8492A',
  primarySoft: '#FFF0EB',
  ink: '#191F28',

  text: '#191F28',
  textSecondary: '#4E5968',
  muted: '#8B95A1',
  subtle: '#B0B8C1', // 비활성·자리 표시

  // 화면 바탕은 옅은 회색, 그 위 덩어리(카드)는 테두리 없는 흰색.
  // 흰 덩어리 안에서 한 번 더 구분할 때(입력칸·칩)는 surfaceAlt.
  background: '#F2F4F6',
  surface: '#FFFFFF',
  surfaceAlt: '#F2F4F6',
  border: '#E5E8EB',
  pressed: '#E8EBED',

  success: '#03B26C',
  successSoft: '#E5F8EF',
  warning: '#F08C00',
  warningSoft: '#FFF4E0',
  danger: '#F04452',
  dangerSoft: '#FEEBEC',
  info: '#3182F6',
  infoSoft: '#E8F3FF',
};

// 강도 존 색 (Z1 회색 → Z5 빨강, 러닝 워치에서 흔히 쓰는 순서)
export const zoneColors = {
  1: { fg: '#8B95A1', bg: '#F2F4F6' },
  2: { fg: '#3182F6', bg: '#E8F3FF' },
  3: { fg: '#03B26C', bg: '#E5F8EF' },
  4: { fg: '#F08C00', bg: '#FFF4E0' },
  5: { fg: '#F04452', bg: '#FEEBEC' },
} as const;

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 28, xxxl: 40 };

export const radius = { sm: 8, md: 12, lg: 16, xl: 22, pill: 999 };

const tabular: TextStyle = { fontVariant: ['tabular-nums'] };

// 굵기는 700(제목·숫자)·600(강조)·400(본문) 세 가지만
export const type = {
  display: { fontSize: 64, fontWeight: '700', letterSpacing: -2, ...tabular },
  title: { fontSize: 26, fontWeight: '700', letterSpacing: -0.6, lineHeight: 34 },
  h1: { fontSize: 24, fontWeight: '700', letterSpacing: -0.5 },
  h2: { fontSize: 20, fontWeight: '700', letterSpacing: -0.4 },
  h3: { fontSize: 17, fontWeight: '700', letterSpacing: -0.2 },
  body: { fontSize: 15, fontWeight: '400', lineHeight: 22 },
  bodyStrong: { fontSize: 15, fontWeight: '600' },
  caption: { fontSize: 13, fontWeight: '400' },
  label: { fontSize: 13, fontWeight: '600' },
  overline: { fontSize: 12, fontWeight: '600' },
  stat: { fontSize: 20, fontWeight: '700', letterSpacing: -0.4, ...tabular },
} satisfies Record<string, TextStyle>;

// 카드·떠 있는 버튼용 그림자 (안드로이드는 elevation)
export const shadow = {
  card: Platform.select<ViewStyle>({
    ios: { shadowColor: '#0B1020', shadowOpacity: 0.06, shadowRadius: 12, shadowOffset: { width: 0, height: 4 } },
    default: { elevation: 2 },
  }),
  float: Platform.select<ViewStyle>({
    ios: { shadowColor: '#0B1020', shadowOpacity: 0.18, shadowRadius: 10, shadowOffset: { width: 0, height: 4 } },
    default: { elevation: 6 },
  }),
};
