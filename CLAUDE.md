# Runner Project — 개인 맞춤 러닝 관리 서비스

스마트폰 센서(GPS·가속도계·기압계)만으로 러닝을 기록하고, 규칙(VDOT 페이스 존·ACWR·80/20)으로 다음 러닝 1건을 추천하는 앱.
**ML은 일단 배제 (2026-12-01)**: 앱 기능과 발표에서 ML 기록 예측을 내세우지 않는다. 실력·목표 진행은 VDOT 공식(`engine/zones.ts`)으로 보여 준다. 이미 만든 ML 코드(`ml/`, `engine/model.ts`·`predictor.ts`, 목표 만들 때의 예측)는 지우지 않고 그대로 두었다.
전체 설계(화면·API·DB·데이터 흐름)는 `전체구조설계서.md`에 있다. 기능을 만들기 전에 해당 절을 먼저 읽는다.

일정: 중간 발표 10/29 (ML 학습 범위, 끝남), 최종 발표 12/03.

## 구조

**폰 단독 구조 (2026-10-29 전환)**: 서버·로그인 없이 폰 하나로 기록 저장(`app/src/db/`, 폰 SQLite)·예측(`app/src/engine/`, 앱에 포함한 모델)·계획을 한다. 학습만 PC에서 한다. 앱은 더 이상 `server/`를 부르지 않는다. `server/`는 전환 전 구현으로, 파이썬 쪽 피처 정의(`server/app/services/features.py`, 학습이 import)와 모델 원본(`server/ml_models/`) 때문에 남아 있다.

```
app/      Expo(SDK 58) + Expo Router 앱. 지침은 app/AGENTS.md (Expo API는 기억 말고 버전 문서 확인)
server/   (전환 전 구현, 앱은 안 씀) FastAPI. 학습이 쓰는 features.py와 모델 원본 ml_models/만 현역
ml/       오프라인 학습 (FitRec → preprocess.py → train.py → model_v1.json, 지금은 server/ml_models/에 저장). 지침은 ml/README.md, 데이터 받기는 ml/DATA.md
app/eas.json     EAS 빌드 프로필 (development = 개발 빌드 APK)
start_phone.bat  app에서 npx expo start (개발 빌드 앱이 PC에서 JS를 받아 감)
```

## 설계 원칙 (어기지 말 것)

1. 심박은 선택이다 (2026-12-01 변경). 심박계 없는 사용자도 페이스 존(VDOT)과 RPE만으로 모든 추천이 돼야 하고, 심박계가 있으면 심박 범위를 더해 보여 준다(쉬운 날 Z1–Z3는 심박, Z4–Z5는 페이스). 훈련 부하는 sRPE = 운동 시간(분) × RPE(1–10), RPE가 없으면 페이스로 추정한 존의 RPE.
2. 훈련 추천은 규칙(`planner`: ACWR·80/20)으로. ML(`predictor`)은 일단 배제했고(위 참고), 다시 쓰더라도 성과 예측에만 쓰고 planner와 섞지 않는다.
3. 폰 하나로 동작한다. 서버·로그인·인터넷 없이 앱 안에서 저장·예측·계획까지 한다. 모델은 정적 파일로 앱에 포함하고 폰에서 재학습하지 않는다.
4. 원본 GPS 시계열은 저장하지 않는다. 러닝 1건당 요약값 + 폴리라인 + 1km 구간 + 100m 간격 고도 프로필만. 경사 등 지형 값은 프로필로 계산(`terrain`).
5. ML 피처는 앱 DB의 `runs` 테이블만으로 계산 가능해야 한다.
6. 주간 계획은 만들지 않는다 (2026-12-01 철회). 언제 뛸지는 사용자 마음이고, 앱은 다음 러닝 1건만 추천한다. 쉬는 게 좋은 시점 같은 권고는 해도 강제·일정표는 없다.

## 실행

처음 받은 PC에서 (git에 없어서 코드 말고 따로 챙길 것):
1. `git clone` 또는 `git pull` 후 `cd app; npm install`
2. **`app/.env` 만들기 (필수)**: 다른 PC의 `app/.env`를 복사하거나, `app/.env.example`을 `app/.env`로 복사하고 `NAVER_MAP_CLIENT_ID=`에 키를 넣는다 (네이버 클라우드 플랫폼 > Maps > Application). 이미 폰에 설치한 앱은 빌드 때 키가 들어가 있으므로 이 파일은 이 PC에서 빌드할 때 쓰인다.
3. 실행 확인: 폰과 PC가 같은 Wi-Fi → 루트의 `start_phone.bat` → 폰의 개발 빌드 앱으로 QR 스캔. 개발 빌드 앱은 PC를 바꿔도 다시 설치할 필요 없다 (네이티브 패키지를 바꿨을 때만 재빌드).
4. APK를 이 PC에서 빌드할 때만: `cd app; npx eas-cli@latest login` (EAS 계정 로그인, 한 번만)
5. 다시 학습할 때만: 파이썬 가상환경(`ml/README.md`의 `py -3.11 -m venv .venv` → `pip install -r requirements.txt`)과 FitRec 데이터셋(`ml/data/`, 약 3GB, `ml/DATA.md`의 링크)

옮길 필요 없는 것: 기록 DB(폰 안 `runner.db`에 있음), `node_modules`(npm install로 생김).
루트(`D:\RunnerProject`)에서 `npm`을 실행하지 않는다. 빈 `package-lock.json`·`node_modules`가 생기면 지운다 (앱 패키지는 `app/` 안).

실행은 루트의 `start_phone.bat` (폰과 PC가 같은 Wi-Fi, 폰에 설치한 개발 빌드 앱으로 QR 스캔).

지도는 네이버 지도(`@mj-studio/react-native-naver-map`)라 Expo Go가 아니라 **개발 빌드**가 필요하다. Expo Go로 열면 `RunMap.tsx`가 Leaflet(OSM) 지도로 대신 그린다.
- 키: 네이버 클라우드 플랫폼 Maps Client ID, 패키지명 `com.runnerp.app`. EAS에는 `NAVER_MAP_CLIENT_ID` 환경변수로, 로컬은 `app/.env`(git에 없음, `app/.env.example` 참고).
- 개발 빌드 만들기: `cd app; npx eas-cli@latest build --profile development --platform android` → 나온 APK를 폰에 설치. 네이티브 패키지나 키를 바꿨을 때만 다시 빌드한다 (JS 수정은 그대로 반영).
- 밖에서 쓸 설치용 APK(PC 없이 실행): `cd app; npx eas-cli@latest build --profile preview --platform android`. EAS의 preview 환경에도 `NAVER_MAP_CLIENT_ID`가 있어야 한다. 개발 빌드와 패키지명이 같아 폰에 설치하면 개발 빌드를 덮어쓴다(데이터는 유지). 업로드는 루트 `.easignore`로 app/만 보낸다(없으면 2GB 한도 초과). C 드라이브가 꽉 차면 `TMP`·`TEMP`를 D 드라이브 폴더로 두고 빌드. 배포용 빌드의 R8(코드 줄이기)은 꺼 둠(`app.json`의 expo-build-properties): 켜면 WorkManager의 Room DB 클래스가 지워져 APK가 켜자마자 튕겼음(2026-12-03). USB 디버깅 없이 튕김 원인 보기: 개발자 옵션 → 버그 신고 → zip의 `dumpstate.txt`에서 `FATAL EXCEPTION`
- 앱 검사: `cd app; npx expo lint; npx tsc --noEmit`
- 엔진 검사: `cd app; npm run check:engine` (`src/engine`의 모델 예측·피처·지형이 파이썬과 같은 값인지, 검사 데이터는 `app/scripts/engine-parity.json`)
- 폰 DB 검사: `cd app; npm run check:db` (`src/db`를 Node 내장 SQLite로 실행해 저장·조회·목표 예측·입력 검사 확인)

## 진행 상황 (2026-12-01 기준)

ML (`ml/`, 일단 배제, 코드만 남김):
- FitRec endomondoMeta → `preprocess.py` → 러닝 318,611건 / 1,191명 → `train.py` → `server/ml_models/model_v1.json` (+ feature_list, meta)
- 평가(사용자 단위 분리, 페이스 MAE): Riegel 기준선 32.9 → 선형회귀 31.2 → 랜덤포레스트 31.1 → XGBoost 30.3초/km
- `export_app_model.py`: 학습한 모델 → 앱용 가벼운 JSON(`app/assets/model/model_v1.json`, 1.4MB) + 엔진 검사 데이터. 재학습하면 이것도 다시 실행

폰 단독 전환 (설계서 8절 5단계, 완료):
- 예측 `app/src/engine/`: `model.ts`(XGBoost 나무를 직접 따라가 예측, float32 비교), `features.ts`, `predictor.ts`(모델 + Riegel 대체), `terrain.ts`. 파이썬과 일치 확인(모델 600건 최대 차이 0.0008초/km, 피처 80건 동일, 지형은 .5 반올림 방향만 다름)
- 저장 `app/src/db/`: `schema.ts`(테이블 7개, users 없음, 프로필 한 줄, `PRAGMA user_version` 마이그레이션), `profile.ts`·`goals.ts`(목표 생성 시 예측 → baseline·predictions)·`runs.ts`(저장 시 지형·케이던스 계산), 화면용 입구 `index.ts`(`profileDb`·`goalsDb`·`runsDb`), 타입 `types.ts`
- 화면은 모두 `@/db`를 쓴다. 로그인·토큰·axios·expo-secure-store 제거, 세션(`src/session.tsx`)은 진행 중 목표 유무로 첫 화면만 정함
- 목표 진행률·주간 통계는 따로 화면을 두지 않고 추천 카드 아래 한 줄씩으로 (아래 "다음 러닝 추천")

앱 (`app/src/app/`):
- 구현: 목표 설정 온보딩(`goal-setup.tsx`: 목적 3종 → 기록·대회만 종목·대회 날짜 → 지금 실력(5K·심박계, 선택) → 요약), 러닝 측정(`(drawer)/index.tsx` + `src/sensors/`의 GPS 필터·걸음수·고도·요약, `src/storage/runBuffer.ts`), 결과 화면(`run-result.tsx`), 기록 목록(`(drawer)/history.tsx`: 이번 달 합계·20개씩 이어 불러오기·당겨서 새로고침), 러닝 상세(`runs/[id].tsx`: 삭제 포함). 결과·상세는 `components/RunSummary.tsx`(요약·경로 지도·지표·코스 지형·1km 구간)를 함께 쓴다
- UI (2026-12-02 토스식 미니멀로 다시 디자인): 옅은 회색 바탕(`#F2F4F6`) 위에 테두리·그림자 없는 흰 덩어리, 포인트 색은 코랄 하나, 굵기는 700·600·400만, 아이콘은 꼭 필요한 곳만(지표·버튼·입력칸의 장식 아이콘과 이모지 없음). 토큰 `src/theme.ts`, 공통 컴포넌트 `src/components/`(Button: primary·secondary·ghost·danger, Card·SectionTitle·InfoRow, StatTile, TextField, RoundButton), 현재 목표를 보여 주는 옆 메뉴(`(drawer)/_layout.tsx`). 온보딩만 흰 바탕
- 지도: 네이버 지도(`RunMapNaver.tsx`, 개발 빌드)와 Expo Go용 Leaflet 대체(`RunMapLeaflet.tsx`). 측정 중 지도를 흐리게, 브랜드색 현재 위치 점, 출발·1km 마커. 지난 러닝 경로는 정지 지도 `RouteMap`(Naver/Leaflet, 경로 전체에 맞춤)
- 측정 화면 지표는 옆으로 넘기는 2페이지: 1) 거리·시간·평균/현재 페이스 2) 케이던스(최근 30초)·걸음수·현재 경사(최근 약 100m)·현재 고도·누적 상승. 측정 중에는 옆 메뉴 스와이프를 끈다
- 플레이스홀더: 기록 탭의 주간 그래프·예상 기록 추이, 결과 화면의 완주 여부(추천과 실제 러닝 연결)

다음 러닝 추천 (2026-12-01, FitRec 모델과 무관한 규칙):
- `src/engine/zones.ts`: 사용자 수준 = 최근 6주 최고 기록의 VDOT(없으면 온보딩 5K, 그것도 없으면 35분 가정) → Z1–Z5 페이스 범위, 심박계가 있으면 최대 심박(입력 또는 208 − 0.7×나이)의 %로 심박 범위
- `src/engine/planner.ts` `recommendNext`: 강한 러닝 후 48시간 회복, ACWR > 1.5면 회복, 80/20(강한 러닝 주 1–2회, 건강 목표·처음 6회는 이지만), 주말 장거리, 5K·10K는 인터벌↔템포, 하프·풀은 템포(대회 8주 안 대회 페이스런), 대회 2주 전 테이퍼
- `src/db/coach.ts` → `coachDb.next()`. 프로필에 `recent_5k_sec`·`has_hr_monitor`·`max_hr` 추가(마이그레이션 2)
- 화면: 메인 "달릴 준비 되셨나요?" 아래 한 줄 추천 카드(`components/Workout.tsx`의 NextRunCard) → 탭하면 `today.tsx`(훈련 순서·강도 가이드·내 수준). 측정 중에는 목표 범위 막대(TargetBar). 온보딩의 "주 몇 회" 화면은 없애고 "지금 실력"(5K·심박계·출생 연도·최대 심박) 화면으로 바꿈

- 사용자 설정(`(drawer)/settings.tsx`): 러너 성향 슬라이더 0–100 (0 일반인 / 50 기록 깨기 / 100 운동선수 = 온보딩 목적 HEALTH·IMPROVE·RACE). 프로필 `intensity`(마이그레이션 3), 비우면 목표 종류로. planner에서 25 미만이면 이지만, 75 이상이면 강한 러닝 주 2회(주 4회 이상 달릴 때)·인터벌 +1회, 50→100으로 이지·장거리·템포 시간이 늘어남. 종목·대회 날짜(테이퍼)는 목표를 따름. 슬라이더는 네이티브 패키지 없이 `components/StyleSlider.tsx`

- RPE 입력: 결과 화면(`run-result.tsx`)에서 1–10을 누르면 바로 저장(`runsDb.feedback`, 부하 = 분 × RPE)하고 다음 러닝 추천을 다시 보여 줌, 메모는 완료 때 저장, 건너뛰기 가능. 러닝 상세에서도 고칠 수 있음(`components/RpePicker.tsx`)
- 러닝 강도 판단 순서(planner `runZone`): 평균 심박(`runs.avg_hr`, 마이그레이션 4, 최대 심박을 알 때) → 입력한 RPE → 평균 페이스. 심박이 있는 러닝은 결과 화면에서 RPE가 선택

- 한 줄 요약 (2026-12-01): 추천(`Recommendation`)에 `goalEstimate`(지금 VDOT면 목표 종목 몇 분, 목표 기록과 나란히, 건강 목표는 없음)와 `week`(최근 7일 거리·횟수·Z1–Z3 시간 비율·ACWR)를 담음. 메인 추천 카드 아래와 `today.tsx` 내 수준 아래에 `RecapLines`로 두 줄 표시 ("지금 실력이면 10K 52:30 · 목표 50:00", "최근 7일 18.2km · 3회 · 쉬운 러닝 80% · 부하 평소의 1.2배")

- GPS 거리 보정 (2026-12-02): `sensors/gpsFilter.ts`. 위치는 최근 GPS 3개 평균, 오차의 절반(최소 4m) 이상 움직여야 다음 지점, 폰 속도 0.6m/s 미만이고 실제 이동도 1.5m/s 미만이면 제자리. 가짜 GPS 시험에서 예전 규칙은 거리가 2–60% 길고 서 있어도 1분에 수십–수백 m가 쌓였는데 지금은 ±1%(도심 오차 8m에서 약 7%). 시작을 누르면 첫 GPS가 잡힐 때까지 시계를 멈추고 기다림(그동안 취소 가능)
- 페이스 음성 안내 (2026-12-02): `src/sensors/voiceCoach.ts`. 출발 1분 뒤부터 추천 페이스 범위를 20초 넘게 벗어나면 "조금 더 빠르게/천천히"를 말하고(1분에 한 번까지), 돌아오면 "좋아요". 심박으로 맞추는 날·인터벌은 말하지 않음. 측정 화면 오른쪽 위 스피커 버튼으로 켜고 끔(AsyncStorage). `expo-speech`는 네이티브 패키지라 개발 빌드 재빌드 필요, 없는 빌드에서는 버튼이 안 보이고 조용히 꺼짐. 앱을 뒤로 보내면(화면 꺼짐) 위치 추적도 멈추므로 안내도 멈춤

- 평균 심박 직접 입력 (2026-12-02): 사용자 워치(Daicoo, 전용 앱 Smartwatch Sync)는 Health Connect로 심박을 내보낸다는 근거가 없어 자동 연동 대신 결과 화면·러닝 상세에 "워치 평균 심박" 칸(`components/HrField.tsx`, 40–230)을 둠. `runsDb.feedback({ avg_hr })`로 저장하면 프로필을 심박계 있음으로 바꾸고, 최대 심박·출생 연도를 모르면 결과 화면에서 출생 연도를 받아 추정. 네이티브 패키지 없음(재빌드 불필요)

다음 순서: (선택) Health Connect 자동 연동 — 지원 워치일 때만 의미 있음(안드로이드 Health Connect로 러닝 시간대 심박을 읽어 `runs.avg_hr` 채우기, 동기화가 늦으면 RPE를 먼저 받고 나중에 심박으로 대체, 개발 빌드·APK 재빌드 필요) → 남은 플레이스홀더(기록 탭 주간 그래프·예상 기록 추이는 한 줄 요약으로 대신했으니 빼거나 정리, 결과 화면 완주 여부).

## 작업 규칙

- 두 PC(데스크톱·노트북)에서 GitHub `ldj202111001/RunnerP`로 동기화한다. 작업 시작 시 `git pull`, 끝나면 커밋·push.
- 위 "진행 상황"은 큰 기능을 끝낼 때마다 갱신한다.
