// What each thing a person does to House info sends and says, with a real QueryClient. Showing,
// rolling back and keeping changes on the device are lib/offline-changes.ts's.
import { QueryClient } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { offerUndo } from "@/lib/feedback.ts";
import { registerChanges } from "@/lib/offline-changes.ts";

import type { Entry, HouseInfo } from "./house-info.api.ts";
import { houseInfoChanges } from "./house-info.changes.ts";
import { houseInfoCommands } from "./house-info-commands.ts";
import { houseInfoQuery } from "./house-info.queries.ts";

const api = vi.hoisted(() => ({
  createEntry: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  updateEntry: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  deleteEntry: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  acknowledgeDeparture: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
}));
vi.mock("./house-info.api.ts", () => ({ ...api, fetchHouseInfo: vi.fn() }));
vi.mock("@/lib/feedback.ts", () => ({ changeFailed: vi.fn(), offerUndo: vi.fn() }));

const door: Entry = {
  id: "door",
  kind: "code",
  fields: { label: "Front door", code: "4471" },
  sensitive: true,
  title: "Front door",
  lines: [{ label: "Code", value: "4471", sensitive: true }],
  updatedBy: "sam",
  updatedAt: "2026-11-01T10:00:00Z",
  createdAt: "2026-11-01T10:00:00Z",
};

const leftAt = "2026-11-20T12:00:00Z";

function appClient(info: HouseInfo = { entries: [door], departure: null }) {
  const queryClient = new QueryClient();
  registerChanges(queryClient, houseInfoChanges);
  queryClient.setQueryData(houseInfoQuery().queryKey, info);
  return queryClient;
}

const shown = (queryClient: QueryClient) => queryClient.getQueryData(houseInfoQuery().queryKey);

/** Lets the change's send and what follows it run */
const settled = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  vi.resetAllMocks();
  for (const send of Object.values(api)) send.mockResolvedValue({});
});

describe("adding an entry", () => {
  it("shows it straight away, with the lines the API would give it, and sends it with its id", async () => {
    const queryClient = appClient();
    houseInfoCommands(queryClient, "ana").add({
      kind: "wifi",
      fields: { network: "Fernhill", password: "kettle-on-42", security: "WPA" },
      sensitive: true,
    });

    const added = shown(queryClient)?.entries[1];
    expect(added).toMatchObject({
      title: "Fernhill",
      lines: [
        { label: "Network", value: "Fernhill", sensitive: false },
        { label: "Password", value: "kettle-on-42", sensitive: true },
      ],
      updatedBy: "ana",
    });
    await settled();
    expect(api.createEntry).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ id: added?.id, kind: "wifi" }),
    );
  });
});

describe("saving an entry", () => {
  it("sends the whole entry when something changed, and marks who changed it", async () => {
    const queryClient = appClient();
    const content = {
      kind: "code",
      fields: { label: "Front door", code: "9902" },
      sensitive: true,
    } as const;
    houseInfoCommands(queryClient, "ana").save("door", content);

    expect(shown(queryClient)?.entries[0]).toMatchObject({ title: "Front door", updatedBy: "ana" });
    await settled();
    expect(api.updateEntry).toHaveBeenCalledExactlyOnceWith("door", content);
  });

  it("sends nothing when nothing changed", async () => {
    houseInfoCommands(appClient(), "ana").save("door", {
      kind: "code",
      fields: { code: "4471", label: "Front door" },
      sensitive: true,
    });
    await settled();
    expect(api.updateEntry).not.toHaveBeenCalled();
  });
});

describe("deleting an entry", () => {
  it("says which one went, with Undo that brings it back as it was", async () => {
    const queryClient = appClient();
    houseInfoCommands(queryClient, "ana").remove("door");
    expect(shown(queryClient)?.entries).toEqual([]);

    await settled();
    expect(api.deleteEntry).toHaveBeenCalledExactlyOnceWith("door");
    expect(offerUndo).toHaveBeenCalledExactlyOnceWith(
      "Front door deleted",
      expect.any(Function),
      expect.anything(),
    );

    vi.mocked(offerUndo).mock.calls[0]?.[1]();
    await settled();
    expect(api.createEntry).toHaveBeenCalledExactlyOnceWith({
      id: "door",
      kind: "code",
      fields: door.fields,
      sensitive: true,
    });
  });
});

describe("leaving the codes as they are after someone left", () => {
  it("ends the notice for everyone who left up to then", async () => {
    const queryClient = appClient({ entries: [door], departure: { names: ["Sam"], leftAt } });
    houseInfoCommands(queryClient, "ana").leaveAsIs();

    expect(shown(queryClient)?.departure).toBeNull();
    await settled();
    expect(api.acknowledgeDeparture).toHaveBeenCalledExactlyOnceWith(leftAt);
  });

  it("sends nothing when nobody left", async () => {
    houseInfoCommands(appClient(), "ana").leaveAsIs();
    await settled();
    expect(api.acknowledgeDeparture).not.toHaveBeenCalled();
  });
});
