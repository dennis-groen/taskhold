import type { Config } from "jest";

process.env.RNTL_SKIP_AUTO_CLEANUP = "true";

const NEEDS_COMPILING = [
  "\\.pnpm",
  "(jest-)?react-native",
  "@react-native(-community)?",
  "expo(nent)?",
  "@expo(nent)?/.*",
  "@expo-google-fonts/.*",
  "react-navigation",
  "@react-navigation/.*",
  "standard-navigation",
  "@taskhold/.*",
  "temporal-(polyfill|utils)",
  "hono",
].join("|");

const config: Config = {
  preset: "jest-expo",
  modulePaths: ["<rootDir>/node_modules"],
  moduleNameMapper: { "^@/(.*)$": "<rootDir>/src/$1" },
  setupFilesAfterEnv: ["<rootDir>/test/setup.ts"],
  testTimeout: 60_000,
  testMatch: ["<rootDir>/src/**/*.test.{ts,tsx}"],
  transformIgnorePatterns: [`node_modules/(?!(${NEEDS_COMPILING}))`],
};

export default config;
