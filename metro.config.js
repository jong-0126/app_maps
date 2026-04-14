const { getDefaultConfig: getExpoConfig } = require("expo/metro-config");
const {
  getDefaultConfig: getReactNativeConfig,
  mergeConfig,
} = require("@react-native/metro-config");

module.exports = mergeConfig(
  getReactNativeConfig(__dirname),
  getExpoConfig(__dirname)
);
