import { describe, expect, it } from "vitest";

import type { Entry, HouseInfo } from "./house-info.api.ts";
import { departureNotice } from "./departure-notice.ts";

function entry(id: string, title: string, changed: string, sensitive = true): Entry {
  return {
    id,
    kind: "code",
    title,
    sensitive,
    fields: { label: title, code: "1" },
    lines: [],
    updatedBy: null,
    updatedAt: changed,
    createdAt: changed,
  };
}

const leftAt = "2026-11-20T12:00:00Z";

describe("the notice after someone leaves", () => {
  it("lists the hidden entries they knew: ones not changed since they left", () => {
    const info: HouseInfo = {
      departure: { names: ["Sam"], leftAt },
      entries: [
        entry("door", "Front door", "2026-11-01T09:00:00Z"),
        entry("alarm", "Alarm", "2026-11-02T09:00:00Z"),
        entry("changed", "Shed", "2026-11-21T09:00:00Z"),
        entry("open", "Bike lock", "2026-11-01T09:00:00Z", false),
      ],
    };

    expect(departureNotice(info)).toEqual({
      text: "Sam left. They knew Alarm and Front door.",
      leftAt,
    });
  });

  it("names everyone who left, and shows nothing once every hidden entry has changed", () => {
    const info: HouseInfo = {
      departure: { names: ["Sam", "Kit", "Noor"], leftAt },
      entries: [entry("door", "Front door", "2026-11-01T09:00:00Z")],
    };
    expect(departureNotice(info)?.text).toBe("Sam, Kit and Noor left. They knew Front door.");

    const changed = { ...info, entries: [entry("door", "Front door", "2026-11-22T09:00:00Z")] };
    expect(departureNotice(changed)).toBeNull();
    expect(departureNotice({ departure: null, entries: info.entries })).toBeNull();
  });
});
