import "./hermes.ts";
import "temporal-polyfill/global";

import "@/lib/fill-engine-gaps.ts";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID = "web-client-id.test";
