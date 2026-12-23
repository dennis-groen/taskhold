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
    lines: [{ label: "Code", value: "1", sensitive }],
    updatedBy: null,
    updatedAt: changed,
    createdAt: changed,
  };
}

function wifi(id: string, password: string): Entry {
  return {
    id,
    kind: "wifi",
    title: id,
    sensitive: true,
    fields: { network: id, password, security: password ? "WPA" : "nopass" },
    lines: [
      { label: "Network", value: id, sensitive: false },
      ...(password ? [{ label: "Password", value: password, sensitive: true }] : []),
    ],
    updatedBy: null,
    updatedAt: "2026-11-01T09:00:00Z",
    createdAt: "2026-11-01T09:00:00Z",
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
      text: "Sam left. They knew the Alarm code and the Front door code.",
      count: 2,
      leftAt,
    });
  });

  it("names a Wi-Fi network's password, and leaves out a network without one", () => {
    const info: HouseInfo = {
      departure: { names: ["Sam"], leftAt },
      entries: [wifi("Fernhill-5G", "hunter2"), wifi("Guest", "")],
    };
    expect(departureNotice(info)?.text).toBe("Sam left. They knew the Fernhill-5G Wi-Fi password.");
  });

  it("names everyone who left, and shows nothing once every hidden entry has changed", () => {
    const info: HouseInfo = {
      departure: { names: ["Sam", "Kit", "Noor"], leftAt },
      entries: [entry("door", "Front door", "2026-11-01T09:00:00Z")],
    };
    expect(departureNotice(info)?.text).toBe(
      "Sam, Kit and Noor left. They knew the Front door code.",
    );

    const changed = { ...info, entries: [entry("door", "Front door", "2026-11-22T09:00:00Z")] };
    expect(departureNotice(changed)).toBeNull();
    expect(departureNotice({ departure: null, entries: info.entries })).toBeNull();
  });

  it("names an entry of a kind this build doesn't know by its title", () => {
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- a kind from a newer version
    const parcel = {
      ...entry("parcel", "Parcel locker", "2026-11-01T09:00:00Z"),
      kind: "locker",
      fields: {},
    } as unknown as Entry;
    const info: HouseInfo = { departure: { names: ["Sam"], leftAt }, entries: [parcel] };
    expect(departureNotice(info)?.text).toBe("Sam left. They knew Parcel locker.");
  });
});
