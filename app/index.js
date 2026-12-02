// 앱 입구. 배포용 빌드(APK)에서 JS 오류로 앱이 바로 꺼지지 않고, 오류 내용을 창으로 보여 주게 합니다.
// (개발 중에는 원래의 빨간 오류 화면을 그대로 씁니다.)
import { Alert } from 'react-native';

if (!__DEV__ && global.ErrorUtils) {
  const fallback = global.ErrorUtils.getGlobalHandler();
  let shown = false;
  global.ErrorUtils.setGlobalHandler((error, isFatal) => {
    if (!isFatal) return fallback(error, isFatal);
    if (shown) return;
    shown = true;
    const message = String(error?.message ?? error);
    const stack = String(error?.stack ?? '').split('\n').slice(0, 8).join('\n');
    Alert.alert('앱 오류 (이 화면을 캡처해 주세요)', `${message}\n\n${stack}`);
  });
}

// import는 맨 위로 끌어올려지므로, 위 설정이 먼저 되도록 require로 불러옵니다.
require('expo-router/entry');
