import type { ExpoConfig } from "expo/config";

const ARCHIVO = [
  { weight: 400, file: "400Regular/Archivo_400Regular.ttf" },
  { weight: 500, file: "500Medium/Archivo_500Medium.ttf" },
  { weight: 600, file: "600SemiBold/Archivo_600SemiBold.ttf" },
  { weight: 700, file: "700Bold/Archivo_700Bold.ttf" },
  { weight: 800, file: "800ExtraBold/Archivo_800ExtraBold.ttf" },
].map(({ weight, file }) => ({
  weight,
  path: `./node_modules/@expo-google-fonts/archivo/${file}`,
}));

const config: ExpoConfig = {
  name: "taskhold",
  slug: "taskhold",
  version: "0.1.0",
  scheme: "taskhold",
  orientation: "portrait",
  userInterfaceStyle: "automatic",
  icon: "./assets/icon.png",
  platforms: ["android"],
  android: {
    package: "dev.lunexa.taskhold",
    allowBackup: false,
    blockedPermissions: [
      "android.permission.READ_EXTERNAL_STORAGE",
      "android.permission.WRITE_EXTERNAL_STORAGE",
      "android.permission.SYSTEM_ALERT_WINDOW",
      "android.permission.VIBRATE",
    ],
    adaptiveIcon: { foregroundImage: "./assets/adaptive-icon.png", backgroundColor: "#f6f5f2" },
  },
  plugins: [
    "expo-router",
    ["expo-navigation-bar", { enforceContrast: false }],
    "expo-sqlite",
    ["expo-font", { android: { fonts: [{ fontFamily: "Archivo", fontDefinitions: ARCHIVO }] } }],
    ["expo-secure-store", { configureAndroidBackup: false }],
    ["expo-splash-screen", { image: "./assets/adaptive-icon.png", backgroundColor: "#f6f5f2" }],
  ],
  experiments: { typedRoutes: false, reactCompiler: true },
};

export default config;
