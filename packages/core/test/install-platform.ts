import { beforeEach } from "vitest";

import { memoryPlatform } from "../src/lib/memory-platform.ts";
import { installPlatform } from "../src/lib/platform.ts";

beforeEach(() => installPlatform(memoryPlatform()));
