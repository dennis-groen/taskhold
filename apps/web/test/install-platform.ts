import { installPlatform } from "@taskhold/core/lib/platform.ts";

import { browserPlatform } from "@/lib/browser-platform.ts";

installPlatform(browserPlatform);
