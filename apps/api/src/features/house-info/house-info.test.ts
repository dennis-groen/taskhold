import { randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { db } from "../../db/db.ts";
import { errorCode, householdWith, json, signUp, type TestUser } from "../../../test/harness.ts";
import * as houseInfoRepo from "./house-info.repo.ts";
import { houseInfoEntry } from "./house-info.table.ts";

const wifi = {
  kind: "wifi",
  fields: { network: "Fernhill", password: "kettle-on-42", security: "WPA" },
  sensitive: true,
} as const;

async function entryOf(person: TestUser, entry: Parameters<typeof add>[1] = wifi) {
  return (await json(await add(person, entry), 201)).entry;
}

function add(
  person: TestUser,
  entry: Parameters<TestUser["api"]["house-info"]["$post"]>[0]["json"],
) {
  return person.api["house-info"].$post({ json: entry });
}

async function houseInfoOf(person: TestUser) {
  return json(await person.api["house-info"].$get(), 200);
}

describe("house info", () => {
  it("starts empty and shows what a member adds to everyone in the household", async () => {
    const owner = await signUp("Ana");
    const housemate = await signUp("Sam");
    await householdWith(owner, housemate);
    expect((await houseInfoOf(housemate)).entries).toEqual([]);

    const entry = await entryOf(owner);

    expect(entry).toMatchObject({
      kind: "wifi",
      fields: wifi.fields,
      sensitive: true,
      title: "Fernhill",
      lines: [
        { label: "Network", value: "Fernhill", sensitive: false },
        { label: "Password", value: "kettle-on-42", sensitive: true },
      ],
      updatedBy: owner.id,
    });
    expect((await houseInfoOf(housemate)).entries).toEqual([entry]);
  });

  it("takes an edit from any member, who then shows as the last to change it", async () => {
    const owner = await signUp("Ana");
    const housemate = await signUp("Sam");
    await householdWith(owner, housemate);
    const entry = await entryOf(owner, {
      kind: "code",
      fields: { label: "Front door", code: "4471" },
    });
    expect(entry).toMatchObject({ sensitive: true, title: "Front door" });

    const edited = await housemate.api["house-info"][":entryId"].$put({
      param: { entryId: entry.id },
      json: { kind: "code", fields: { label: "Front door", code: "9902" }, sensitive: false },
    });

    expect((await json(edited, 200)).entry).toMatchObject({
      id: entry.id,
      fields: { label: "Front door", code: "9902" },
      lines: [{ label: "Code", value: "9902", sensitive: false }],
      updatedBy: housemate.id,
    });
  });

  it("can be deleted, and deleting it again changes nothing", async () => {
    const owner = await signUp();
    await householdWith(owner);
    const entry = await entryOf(owner);
    const param = { entryId: entry.id };

    expect((await owner.api["house-info"][":entryId"].$delete({ param })).status).toBe(204);
    expect((await owner.api["house-info"][":entryId"].$delete({ param })).status).toBe(204);
    expect((await houseInfoOf(owner)).entries).toEqual([]);
  });

  it("is invisible to other households, as if it didn't exist", async () => {
    const owner = await signUp();
    const stranger = await signUp();
    await householdWith(owner);
    await householdWith(stranger);
    const entry = await entryOf(owner);
    const param = { entryId: entry.id };

    expect((await houseInfoOf(stranger)).entries).toEqual([]);
    const edit = await stranger.api["house-info"][":entryId"].$put({ param, json: wifi });
    expect(await errorCode(edit, 404)).toBe("ENTRY_NOT_FOUND");
    expect((await stranger.api["house-info"][":entryId"].$delete({ param })).status).toBe(204);
    const reuse = await add(stranger, { ...wifi, id: entry.id });
    expect(await errorCode(reuse, 409)).toBe("ENTRY_ID_TAKEN");

    expect((await houseInfoOf(owner)).entries).toEqual([entry]);
  });

  it("needs a household", async () => {
    const loner = await signUp();
    expect(await errorCode(await loner.api["house-info"].$get(), 404)).toBe("NOT_IN_HOUSEHOLD");
    expect(await errorCode(await add(loner, wifi), 404)).toBe("NOT_IN_HOUSEHOLD");
  });

  it("adds once when the same add is retried with its id", async () => {
    const owner = await signUp();
    await householdWith(owner);
    const id = randomUUID();

    const first = await entryOf(owner, { ...wifi, id });
    const again = await entryOf(owner, { ...wifi, id });

    expect(again).toEqual(first);
    expect((await houseInfoOf(owner)).entries).toHaveLength(1);
  });

  it("keeps a contact's lines visible, and turns down a phone number with letters in it", async () => {
    const owner = await signUp();
    await householdWith(owner);

    const contact = await entryOf(owner, {
      kind: "contact",
      fields: { name: "Pat Jones", role: "Landlord", phone: "+44 20 7946 0000" },
    });
    expect(contact.lines).toEqual([
      { label: "Who they are", value: "Landlord", sensitive: false },
      { label: "Phone", value: "+44 20 7946 0000", sensitive: false },
    ]);

    const letters = await add(owner, {
      kind: "contact",
      fields: { name: "Plumber", role: "", phone: "call me" },
    });
    expect(await errorCode(letters, 400)).toBe("INVALID_REQUEST");
  });

  it("still takes what older apps send that the form now stops: no Wi-Fi password, a phone without digits", async () => {
    const owner = await signUp();
    await householdWith(owner);

    const noPassword = await add(owner, {
      kind: "wifi",
      fields: { network: "Fernhill", password: "", security: "WPA" },
    });
    expect((await json(noPassword, 201)).entry.lines).toEqual([
      { label: "Network", value: "Fernhill", sensitive: false },
    ]);
    const noDigits = await add(owner, {
      kind: "contact",
      fields: { name: "Neighbour", role: "", phone: "+" },
    });
    expect(noDigits.status).toBe(201);
  });

  it("shows no password for a network an older app opened while keeping its old password", async () => {
    const owner = await signUp();
    await householdWith(owner);
    const entry = await entryOf(owner);

    // An older app sends the password it had along with the change to No password
    const opened = await owner.api["house-info"][":entryId"].$put({
      param: { entryId: entry.id },
      json: { ...wifi, fields: { ...wifi.fields, security: "nopass" } },
    });

    expect((await json(opened, 200)).entry.lines).toEqual([
      { label: "Network", value: "Fernhill", sensitive: false },
    ]);
  });

  it("stops at 100 entries a household", async () => {
    const owner = await signUp();
    await householdWith(owner);
    for (let i = 0; i < 100; i++) {
      await entryOf(owner, { kind: "note", fields: { title: `Note ${i}`, text: "" } });
    }

    const one = await add(owner, { kind: "note", fields: { title: "One more", text: "" } });
    expect(await errorCode(one, 409)).toBe("ENTRY_LIMIT_REACHED");
  });

  it("says who left or was removed, until a member leaves it as is", async () => {
    const owner = await signUp("Ana");
    const sam = await signUp("Sam");
    const kit = await signUp("Kit");
    await householdWith(owner, sam, kit);
    expect((await houseInfoOf(owner)).departure).toBeNull();

    await json(await sam.api.households.current.leave.$post(), 200);
    const removed = await owner.api.households.current.members[":userId"].$delete({
      param: { userId: kit.id },
    });
    await json(removed, 200);

    const { departure } = await houseInfoOf(owner);
    expect(departure?.names.toSorted()).toEqual(["Kit", "Sam"]);

    const acknowledged = await owner.api["house-info"].departure.acknowledge.$post({
      json: { leftAt: departure?.leftAt ?? "" },
    });
    expect(acknowledged.status).toBe(204);
    expect((await houseInfoOf(owner)).departure).toBeNull();
  });

  it("still accepts a retry of an add that got in when the household is at its limit", async () => {
    const owner = await signUp();
    const household = await householdWith(owner);
    const id = randomUUID();
    await entryOf(owner, { ...wifi, id });
    await Promise.all(
      Array.from({ length: 99 }, (_, n) =>
        houseInfoRepo.insertEntry({
          id: randomUUID(),
          householdId: household.id,
          kind: "note",
          fields: { title: `Note ${n}`, text: "" },
          sensitive: false,
          updatedBy: owner.id,
        }),
      ),
    );

    expect((await add(owner, { ...wifi, id })).status).toBe(201);
    const oneMore = await add(owner, { kind: "note", fields: { title: "One more", text: "" } });
    expect(await errorCode(oneMore, 409)).toBe("ENTRY_LIMIT_REACHED");
  });

  it("hides a code's code and a note's text when they're marked hidden, and only then", async () => {
    const owner = await signUp();
    await householdWith(owner);

    const code = await entryOf(owner, { kind: "code", fields: { label: "Alarm", code: "1234" } });
    const note = await entryOf(owner, {
      kind: "note",
      fields: { title: "Safe", text: "Left 3, right 7" },
      sensitive: true,
    });
    const shownNote = await entryOf(owner, {
      kind: "note",
      fields: { title: "Bins", text: "Tue" },
    });

    expect(code.lines).toEqual([{ label: "Code", value: "1234", sensitive: true }]);
    expect(note.lines).toEqual([{ label: "Note", value: "Left 3, right 7", sensitive: true }]);
    expect(shownNote.lines).toEqual([{ label: "Note", value: "Tue", sensitive: false }]);
  });

  it("keeps fields an edit didn't send, so an older app can't wipe ones it doesn't know", async () => {
    const owner = await signUp();
    const household = await householdWith(owner);
    const id = randomUUID();
    await houseInfoRepo.insertEntry({
      id,
      householdId: household.id,
      kind: "code",
      fields: { label: "Gate", code: "11", addedLater: "kept" },
      sensitive: true,
      updatedBy: owner.id,
    });

    const edit = await owner.api["house-info"][":entryId"].$put({
      param: { entryId: id },
      json: { kind: "code", fields: { label: "Gate", code: "22" } },
    });
    await json(edit, 200);

    const stored = await houseInfoRepo.findEntry({ householdId: household.id, entryId: id });
    expect(stored?.fields).toEqual({ label: "Gate", code: "22", addedLater: "kept" });
  });

  it("keeps an entry's fields sealed in the database, so a leaked copy doesn't give them away", async () => {
    const owner = await signUp();
    await householdWith(owner);
    const entry = await entryOf(owner);
    await owner.api["house-info"][":entryId"].$put({
      param: { entryId: entry.id },
      json: { ...wifi, fields: { ...wifi.fields, password: "kettle-on-43" } },
    });

    const rows = await db.select().from(houseInfoEntry).where(eq(houseInfoEntry.id, entry.id));
    const stored = JSON.stringify(rows);
    expect(stored).not.toContain("kettle-on");
    expect(stored).not.toContain("Fernhill");
    expect((await houseInfoOf(owner)).entries[0]?.fields).toMatchObject({
      password: "kettle-on-43",
    });
  });

  it("only tells people who were there when someone left", async () => {
    const owner = await signUp("Ana");
    const sam = await signUp("Sam");
    const newcomer = await signUp("Kit");
    const household = await householdWith(owner, sam);
    await json(await sam.api.households.current.leave.$post(), 200);
    const { household: current } = await json(await owner.api.households.current.$get(), 200);
    const joined = await newcomer.api.households.invites[":code"].accept.$post({
      param: { code: current.inviteCode },
    });
    await json(joined, 200);

    expect(household.id).toBe(current.id);
    expect((await houseInfoOf(owner)).departure?.names).toEqual(["Sam"]);
    expect((await houseInfoOf(newcomer)).departure).toBeNull();
  });
});
