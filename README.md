# 딱도착 React Native

도착 시간 기준 길찾기 앱을 Expo 기반 React Native 앱으로 전환하고, 네이버 지도 SDK와 NAVER Cloud Maps REST API를 실제 호출하는 구조로 재구성했습니다.

## 현재 구조

- 모바일 앱: [App.tsx](</C:/Users/ados/Documents/New project/App.tsx>)
- 앱 설정: [app.config.ts](</C:/Users/ados/Documents/New project/app.config.ts>)
- 네이버 API 프록시 서버: [api/server.mjs](</C:/Users/ados/Documents/New project/api/server.mjs>)
- 타입/유틸: [src](</C:/Users/ados/Documents/New project/src>)
- 이전 웹 MVP 보관: [legacy-web-mvp](</C:/Users/ados/Documents/New project/legacy-web-mvp>)

## 왜 서버 프록시가 필요한가

네이버 지도 SDK는 모바일 앱에 `Client ID`를 넣어도 되지만, Geocoding/Directions REST API는 `x-ncp-apigw-api-key-id` 와 `x-ncp-apigw-api-key` 헤더가 필요합니다. 이 비밀키를 앱 번들 안에 직접 넣으면 노출되므로, 이번 구조는 Node 기반 BFF 서버를 통해 안전하게 호출합니다.

공식 참고:

- React Native Naver Map 설치/Expo 플러그인: [RN Naver Map Docs](https://rnnavermap.mjstudio.net/docs/installation/expo/permissions)
- NAVER Maps Directions 15: [공식 문서](https://api.ncloud-docs.com/docs/ai-naver-mapsdirections15-driving)
- NAVER Maps Geocoding: [공식 문서](https://api.ncloud-docs.com/docs/ja/ai-naver-mapsgeocoding-geocode)
- NAVER 연동 API 인증 개요: [공식 문서](https://api.ncloud-docs.com/docs/common-naverapi-naverapi)

## 필요한 키

`.env.example` 를 복사해서 `.env` 로 만든 뒤 아래 값을 채워 주세요.

```bash
NAVER_MAP_CLIENT_ID=YOUR_NAVER_MAP_CLIENT_ID
NAVER_MAP_API_KEY_ID=YOUR_NAVER_CLOUD_API_KEY_ID
NAVER_MAP_API_KEY=YOUR_NAVER_CLOUD_API_KEY_SECRET

NAVER_MAP_BUNDLE_ID=com.ddakarrival.app
NAVER_MAP_PACKAGE_NAME=com.ddakarrival.app

EXPO_PUBLIC_API_BASE_URL=http://10.0.2.2:8787
API_PORT=8787
```

설명:

- `NAVER_MAP_CLIENT_ID`: 모바일 지도 SDK용
- `NAVER_MAP_API_KEY_ID`: REST API용 Key ID
- `NAVER_MAP_API_KEY`: REST API용 Secret
- `EXPO_PUBLIC_API_BASE_URL`
  - Android 에뮬레이터: `http://10.0.2.2:8787`
  - iOS 시뮬레이터: `http://127.0.0.1:8787`
  - 실제 기기: 개발 PC의 LAN IP로 변경

## 실행 순서

### 1. 의존성 설치

```powershell
cd "C:\Users\ados\Documents\New project"
npm install
npx expo install react react-native expo expo-status-bar expo-location expo-build-properties
npm install @mj-studio/react-native-naver-map @react-native-async-storage/async-storage @react-native-community/datetimepicker dotenv
```

### 2. 프록시 서버 실행

```powershell
npm run api
```

### 3. 네이티브 프로젝트 생성

```powershell
npm run prebuild
```

### 4. 앱 실행

```powershell
npm run android
```

또는

```powershell
npm run ios
```

## 이번에 붙인 실제 기능

- 네이버 주소 검색 API 기반 출발지/목적지 검색
- 네이버 Directions 15 기반 실제 자동차 경로 계산
- 지도 위 실제 경로 폴리라인 표시
- 도착 희망 시간 기준 추천 출발 시각 계산
- 정시 도착 확률 계산
- 현재 위치 사용
- 실시간 재조회 버튼으로 ETA 재탐색
- 즐겨찾기/일정 로컬 저장

## 현재 범위

이번 버전의 실제 연동은 `자동차 길찾기` 기준입니다. 대중교통 복합 추천, 캘린더 OAuth, 백그라운드 푸시는 아직 포함하지 않았습니다.

## 다음 확장 추천

1. 대중교통 API 또는 자체 멀티모달 조합 로직 추가
2. 일정 캘린더 연동
3. 푸시 알림과 백그라운드 ETA 감시
4. 사용자 계정/클라우드 동기화
