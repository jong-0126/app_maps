import "dotenv/config";

const clientId = process.env.NAVER_MAP_CLIENT_ID ?? "YOUR_NAVER_MAP_CLIENT_ID";
const androidPackage = process.env.NAVER_MAP_PACKAGE_NAME ?? "com.ddakarrival.app";
const iosBundleId = process.env.NAVER_MAP_BUNDLE_ID ?? "com.ddakarrival.app";

export default {
  expo: {
    name: "딱도착",
    slug: "ddak-arrival",
    scheme: "ddakarrival",
    version: "1.0.0",
    orientation: "portrait",
    userInterfaceStyle: "light",
    platforms: ["android", "ios"],
    ios: {
      bundleIdentifier: iosBundleId,
      supportsTablet: false,
      infoPlist: {
        NMFClientId: clientId,
        NMFNcpKeyId: clientId,
      },
    },
    android: {
      package: androidPackage,
      permissions: ["ACCESS_FINE_LOCATION", "ACCESS_COARSE_LOCATION"],
    },
    plugins: [
      [
        "@mj-studio/react-native-naver-map",
        {
          client_id: clientId,
          android: {
            ACCESS_FINE_LOCATION: true,
            ACCESS_COARSE_LOCATION: true,
          },
          ios: {
            NSLocationWhenInUseUsageDescription:
              "딱도착이 현재 위치를 기준으로 출발 시간을 계산할 수 있도록 위치 권한을 사용합니다.",
            NSLocationAlwaysAndWhenInUseUsageDescription:
              "딱도착이 현재 위치를 기준으로 출발 시간을 계산할 수 있도록 위치 권한을 사용합니다.",
          },
        },
      ],
      [
        "expo-build-properties",
        {
          android: {
            extraMavenRepos: ["https://repository.map.naver.com/archive/maven"],
          },
        },
      ],
      [
        "expo-location",
        {
          locationWhenInUsePermission:
            "딱도착이 현재 위치를 기준으로 길찾기와 출발 추천을 제공하기 위해 위치 정보를 사용합니다.",
          locationAlwaysAndWhenInUsePermission:
            "딱도착이 현재 위치를 기준으로 길찾기와 출발 추천을 제공하기 위해 위치 정보를 사용합니다.",
        },
      ],
    ],
    extra: {
      apiBaseUrl: process.env.EXPO_PUBLIC_API_BASE_URL ?? "",
    },
  },
};
