import { randomUUID } from "node:crypto";

import { sql } from "drizzle-orm";
import { afterAll, describe, expect, it, vi } from "vitest";

import {
  anonymous,
  errorCode,
  householdWith,
  json,
  signUp,
  type TestUser,
} from "../../../test/harness.ts";
import { db, transaction, type Transaction } from "../../db/db.ts";
import { stopFeed, watch, type LiveChange } from "../live/live-changes.ts";
import * as householdsRepo from "./households.repo.ts";
import { householdUpkeep, householdWrites, regenerateInviteCode } from "./households.service.ts";

afterAll(() => stopFeed());

/** Collects every change announced from now on, until `stop` */
async function listen() {
  const heard: LiveChange[] = [];
  const stop = await watch((event) => {
    if (event.type === "change") heard.push(event.change);
  });
  return { heard, stop };
}

/** Gives an announcement a moment to arrive */
const settle = () => new Promise((resolve) => setTimeout(resolve, 150));

/** Makes `change` with the household locked, and commits it once `act` is waiting for that lock */
async function whileWaiting<T>(
  householdId: string,
  change: (tx: Transaction) => Promise<unknown>,
  act: () => Promise<T>,
): Promise<PromiseSettledResult<T>> {
  const acting = await transaction(async (tx) => {
    await householdsRepo.lockHousehold(householdId, tx);
    await change(tx);
    const { rows } = await tx.execute<{ pid: number }>(sql`select pg_backend_pid() as pid`);
    const outcome = Promise.allSettled([act()]);
    await vi.waitFor(
      async () => {
        const waiting = await db.execute<{ pid: number }>(
          sql`select pid from pg_stat_activity where ${rows[0]?.pid}::int = any(pg_blocking_pids(pid))`,
        );
        expect(waiting.rows).toHaveLength(1);
      },
      { timeout: 4_000, interval: 5 },
    );
    // In an object, so the transaction commits without waiting for it
    return { outcome };
  });
  const [settled] = await acting.outcome;
  return settled;
}

async function ownerAndMember() {
  const owner = await signUp();
  const member = await signUp();
  const { id: householdId } = await householdWith(owner, member);
  return { owner, member, householdId };
}

const refused = (code: string) => ({ status: "rejected", reason: { code } });

describe("creating and joining", () => {
  it("makes the creator the owner, and anyone with the code a member", async () => {
    const owner = await signUp("Owner");
    const member = await signUp("Member");
    await householdWith(owner, member);

    const { household } = await json(await member.api.households.current.$get(), 200);
    expect(household.members.map(({ id, role }) => ({ id, role }))).toEqual([
      { id: owner.id, role: "owner" },
      { id: member.id, role: "member" },
    ]);
  });

  it("only lets a person be in one household", async () => {
    const owner = await signUp();
    const other = await signUp();
    const otherHome = await householdWith(other);
    await householdWith(owner);

    const create = await owner.api.households.$post({ json: { name: "Second home" } });
    expect(await errorCode(create, 409)).toBe("ALREADY_IN_HOUSEHOLD");
    const join = await owner.api.households.invites[":code"].accept.$post({
      param: { code: otherHome.inviteCode },
    });
    expect(await errorCode(join, 409)).toBe("ALREADY_IN_HOUSEHOLD");
  });

  it("accepts codes typed loosely, and previews who's in the household", async () => {
    const owner = await signUp("Robin Owner");
    const visitor = await signUp();
    const { inviteCode } = await householdWith(owner);

    const loose = `${inviteCode.slice(0, 4)}-${inviteCode.slice(4).toLowerCase()}`;
    const { invite } = await json(
      await visitor.api.households.invites[":code"].preview.$post({ param: { code: loose } }),
      200,
    );
    expect(invite.householdName).toBe("Test home");
    expect(invite.members).toEqual([{ name: "Robin Owner", image: null }]);
  });
});

describe("guessing invite codes", () => {
  it("stops an account after 10 codes that match nothing, even for a real code", async () => {
    const owner = await signUp();
    const guesser = await signUp();
    const { inviteCode } = await householdWith(owner);

    for (let attempt = 0; attempt < 10; attempt++) {
      const miss = await guesser.api.households.invites[":code"].preview.$post({
        param: { code: `ZZZZ${String(attempt).padStart(4, "Z")}` },
      });
      expect(await errorCode(miss, 404)).toBe("INVITE_NOT_FOUND");
    }

    const real = await guesser.api.households.invites[":code"].accept.$post({
      param: { code: inviteCode },
    });
    expect(await errorCode(real, 429)).toBe("TOO_MANY_INVITE_ATTEMPTS");

    // Only the guesser is stopped
    const someoneElse = await signUp();
    const joined = await someoneElse.api.households.invites[":code"].accept.$post({
      param: { code: inviteCode },
    });
    await json(joined, 200);
  });

  it("keeps counting after the guesser deletes their account and signs in again", async () => {
    const owner = await signUp();
    const googleId = crypto.randomUUID();
    const first = await signUp("Guesser", { googleId });
    const { inviteCode } = await householdWith(owner);

    for (let attempt = 0; attempt < 10; attempt++) {
      const miss = await first.api.households.invites[":code"].preview.$post({
        param: { code: `YYYY${String(attempt).padStart(4, "Y")}` },
      });
      expect(await errorCode(miss, 404)).toBe("INVITE_NOT_FOUND");
    }
    expect((await first.api.viewer.$delete()).status).toBe(204);

    const again = await signUp("Guesser", { googleId });
    const real = await again.api.households.invites[":code"].accept.$post({
      param: { code: inviteCode },
    });
    expect(await errorCode(real, 429)).toBe("TOO_MANY_INVITE_ATTEMPTS");
  });

  it("counts guesses sent all at once", async () => {
    const guesser = await signUp();
    const burst = await Promise.all(
      Array.from({ length: 25 }, (_, attempt) =>
        guesser.api.households.invites[":code"].preview.$post({
          param: { code: `XXXX${String(attempt).padStart(4, "X")}` },
        }),
      ),
    );
    const statuses: number[] = burst.map((response) => response.status);
    expect(statuses.filter((status) => status === 404)).toHaveLength(10);
    expect(statuses.filter((status) => status === 429)).toHaveLength(15);
  });

  it("only looks codes up for requests from the app itself", async () => {
    const owner = await signUp();
    const visitor = await signUp();
    const { inviteCode } = await householdWith(owner);

    const crossSite = await anonymous.households.invites[":code"].preview.$post(
      { param: { code: inviteCode } },
      { headers: { cookie: visitor.cookie, origin: "https://evil.example" } },
    );
    expect(await errorCode(crossSite, 403)).toBe("CROSS_ORIGIN_REQUEST");
  });
});

describe("managing members", () => {
  it("only lets the owner make a new invite code", async () => {
    const owner = await signUp();
    const member = await signUp();
    const { inviteCode } = await householdWith(owner, member);

    const byMember = await member.api.households.current["invite-code"].$post();
    expect(await errorCode(byMember, 403)).toBe("OWNER_ONLY");
    const { household } = await json(await owner.api.households.current.$get(), 200);
    expect(household.inviteCode).toBe(inviteCode);
  });

  it("lets the owner remove a member, and nobody else", async () => {
    const owner = await signUp();
    const member = await signUp();
    const other = await signUp();
    await householdWith(owner, member, other);

    const byMember = await member.api.households.current.members[":userId"].$delete({
      param: { userId: other.id },
    });
    expect(await errorCode(byMember, 403)).toBe("OWNER_ONLY");

    const byOwner = await owner.api.households.current.members[":userId"].$delete({
      param: { userId: member.id },
    });
    const { household } = await json(byOwner, 200);
    expect(household.members.map((person) => person.id)).toEqual([owner.id, other.id]);
    expect(await errorCode(await member.api.households.current.$get(), 404)).toBe(
      "NOT_IN_HOUSEHOLD",
    );
  });

  it("replaces the invite code when someone is removed, so they can't rejoin with it", async () => {
    const owner = await signUp();
    const member = await signUp();
    const { inviteCode: oldCode } = await householdWith(owner, member);

    const removed = await owner.api.households.current.members[":userId"].$delete({
      param: { userId: member.id },
    });
    const { household } = await json(removed, 200);
    expect(household.inviteCode).not.toBe(oldCode);

    const rejoin = await member.api.households.invites[":code"].accept.$post({
      param: { code: oldCode },
    });
    expect(await errorCode(rejoin, 404)).toBe("INVITE_NOT_FOUND");
  });

  it("replaces the invite code when someone leaves, so they can't rejoin with it", async () => {
    const owner = await signUp();
    const member = await signUp();
    const { inviteCode: oldCode } = await householdWith(owner, member);

    expect(await json(await member.api.households.current.leave.$post(), 200)).toEqual({
      householdDeleted: false,
    });
    const { household } = await json(await owner.api.households.current.$get(), 200);
    expect(household.inviteCode).not.toBe(oldCode);

    const rejoin = await member.api.households.invites[":code"].accept.$post({
      param: { code: oldCode },
    });
    expect(await errorCode(rejoin, 404)).toBe("INVITE_NOT_FOUND");
  });

  it("can't remove someone from another household", async () => {
    const owner = await signUp();
    const stranger = await signUp();
    await householdWith(owner);
    await householdWith(stranger);

    const response = await owner.api.households.current.members[":userId"].$delete({
      param: { userId: stranger.id },
    });
    expect(await errorCode(response, 404)).toBe("MEMBER_NOT_FOUND");
  });

  it("hands ownership to the earliest member when the owner leaves", async () => {
    const owner = await signUp();
    const first = await signUp();
    const second = await signUp();
    await householdWith(owner, first, second);

    const left = await owner.api.households.current.leave.$post();
    expect(await json(left, 200)).toEqual({ householdDeleted: false });

    const { household } = await json(await first.api.households.current.$get(), 200);
    expect(household.members.find((person) => person.role === "owner")?.id).toBe(first.id);
  });

  it("deletes the household when the last person leaves", async () => {
    const owner = await signUp();
    const { inviteCode } = await householdWith(owner);

    expect(await json(await owner.api.households.current.leave.$post(), 200)).toEqual({
      householdDeleted: true,
    });
    const visitor = await signUp();
    const preview = await visitor.api.households.invites[":code"].preview.$post({
      param: { code: inviteCode },
    });
    expect(await errorCode(preview, 404)).toBe("INVITE_NOT_FOUND");
  });

  it("stops the old invite code working once the owner makes a new one", async () => {
    const owner = await signUp();
    const late = await signUp();
    const { inviteCode: oldCode } = await householdWith(owner);

    const { household } = await json(
      await owner.api.households.current["invite-code"].$post(),
      200,
    );
    expect(household.inviteCode).not.toBe(oldCode);

    const withOld = await late.api.households.invites[":code"].accept.$post({
      param: { code: oldCode },
    });
    expect(await errorCode(withOld, 404)).toBe("INVITE_NOT_FOUND");
  });
});

describe("household writes", () => {
  const write = householdWrites("chores");

  it("refuses someone who isn't a member", async () => {
    const loner = await signUp();
    await expect(write(loner.id, async () => {})).rejects.toMatchObject({
      code: "NOT_IN_HOUSEHOLD",
    });
  });

  it("makes a removal wait for a write in progress, and refuses the removed member after", async () => {
    const owner = await signUp();
    const member = await signUp();
    await householdWith(owner, member);

    let release: (() => void) | undefined;
    const held = new Promise<void>((resolve) => (release = resolve));
    const writing = write(member.id, () => held);
    // Let the write take hold of the household before the removal starts
    await new Promise((resolve) => setTimeout(resolve, 100));

    let removed = false;
    const removing = owner.api.households.current.members[":userId"]
      .$delete({ param: { userId: member.id } })
      .then((response) => {
        removed = true;
        return response;
      });
    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(removed).toBe(false);

    release?.();
    await writing;
    expect((await removing).status).toBe(200);

    await expect(write(member.id, async () => {})).rejects.toMatchObject({
      code: "NOT_IN_HOUSEHOLD",
    });
  });

  it("makes leaving wait for the member's own write in progress, and refuses them after", async () => {
    const owner = await signUp();
    const member = await signUp();
    await householdWith(owner, member);

    let release: (() => void) | undefined;
    const held = new Promise<void>((resolve) => (release = resolve));
    const writing = write(member.id, () => held);
    await new Promise((resolve) => setTimeout(resolve, 100));

    let left = false;
    const leaving = member.api.households.current.leave.$post().then((response) => {
      left = true;
      return response;
    });
    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(left).toBe(false);

    release?.();
    await writing;
    expect((await leaving).status).toBe(200);

    await expect(write(member.id, async () => {})).rejects.toMatchObject({
      code: "NOT_IN_HOUSEHOLD",
    });
  });
});

describe("a membership that changes while a write waits for the household", () => {
  const write = householdWrites("chores");

  it("refuses a member who was removed", async () => {
    const { member, householdId } = await ownerAndMember();
    const work = vi.fn(async () => {});

    const outcome = await whileWaiting(
      householdId,
      (tx) => householdsRepo.deleteMember({ householdId, userId: member.id }, tx),
      () => write(member.id, work),
    );

    expect(outcome).toMatchObject(refused("NOT_IN_HOUSEHOLD"));
    expect(work).not.toHaveBeenCalled();
  });

  it("refuses a member who is in another household by then, which isn't held", async () => {
    const { member, householdId } = await ownerAndMember();
    const { householdId: otherId } = await ownerAndMember();
    const work = vi.fn(async () => {});

    const outcome = await whileWaiting(
      householdId,
      async (tx) => {
        await householdsRepo.deleteMember({ householdId, userId: member.id }, tx);
        const moved = { householdId: otherId, userId: member.id, role: "member" as const };
        await householdsRepo.insertMember(moved, tx);
      },
      () => write(member.id, work),
    );

    expect(outcome).toMatchObject(refused("NOT_IN_HOUSEHOLD"));
    expect(work).not.toHaveBeenCalled();
  });

  it("refuses a member whose household was deleted", async () => {
    const { member, householdId } = await ownerAndMember();
    const work = vi.fn(async () => {});

    const outcome = await whileWaiting(
      householdId,
      (tx) => householdsRepo.deleteHousehold(householdId, tx),
      () => write(member.id, work),
    );

    expect(outcome).toMatchObject(refused("NOT_IN_HOUSEHOLD"));
    expect(work).not.toHaveBeenCalled();
  });

  it("gives a member who was made owner that role", async () => {
    const { member, householdId } = await ownerAndMember();

    const outcome = await whileWaiting(
      householdId,
      (tx) => householdsRepo.setMemberRole({ householdId, userId: member.id, role: "owner" }, tx),
      () => write(member.id, async ({ role }) => role),
    );

    expect(outcome).toEqual({ status: "fulfilled", value: "owner" });
  });

  it("refuses an owner's change once they no longer own it", async () => {
    const { owner, householdId } = await ownerAndMember();

    const outcome = await whileWaiting(
      householdId,
      (tx) => householdsRepo.setMemberRole({ householdId, userId: owner.id, role: "member" }, tx),
      () => regenerateInviteCode(owner.id),
    );

    expect(outcome).toMatchObject(refused("OWNER_ONLY"));
  });
});

describe("leaving, in every way out", () => {
  const waysOut: [string, (owner: TestUser, member: TestUser) => Promise<void>][] = [
    [
      "leaving",
      async (_owner, member) => {
        await json(await member.api.households.current.leave.$post(), 200);
      },
    ],
    [
      "being removed by the owner",
      async (owner, member) => {
        const removed = await owner.api.households.current.members[":userId"].$delete({
          param: { userId: member.id },
        });
        await json(removed, 200);
      },
    ],
    [
      "deleting the account",
      async (_owner, member) => {
        expect((await member.api.viewer.$delete()).status).toBe(204);
      },
    ],
  ];

  it.each(waysOut)(
    "%s stops the old invite code and tells the rest in House info",
    async (_way, goOut) => {
      const owner = await signUp("Ana");
      const member = await signUp("Sam");
      const { inviteCode: oldCode } = await householdWith(owner, member);

      await goOut(owner, member);

      const { household } = await json(await owner.api.households.current.$get(), 200);
      expect(household.members.map((person) => person.id)).toEqual([owner.id]);
      expect(household.inviteCode).not.toBe(oldCode);
      const late = await signUp();
      const withOld = await late.api.households.invites[":code"].accept.$post({
        param: { code: oldCode },
      });
      expect(await errorCode(withOld, 404)).toBe("INVITE_NOT_FOUND");

      const { departure } = await json(await owner.api["house-info"].$get(), 200);
      expect(departure?.names).toEqual(["Sam"]);
    },
  );
});

describe("membership announcements", () => {
  it("tells the household and the removed person about a removal", async () => {
    const owner = await signUp();
    const member = await signUp();
    const household = await householdWith(owner, member);
    const { heard, stop } = await listen();

    const removed = await owner.api.households.current.members[":userId"].$delete({
      param: { userId: member.id },
    });
    await json(removed, 200);
    await settle();
    stop();

    expect(heard).toContainEqual({ householdId: household.id, topic: "household" });
    expect(heard).toContainEqual({ userId: member.id, topic: "household" });
  });
});

describe("household upkeep", () => {
  const upkeep = householdUpkeep("chores", "away");

  it("announces its topics when the work changed something and commits", async () => {
    const owner = await signUp();
    const household = await householdWith(owner);
    const { heard, stop } = await listen();

    const result = await upkeep(household.id, async ({ householdId, changed }) => {
      changed();
      return householdId;
    });
    await settle();
    stop();

    expect(result).toBe(household.id);
    expect(
      heard.filter((change) => "householdId" in change && change.householdId === household.id),
    ).toEqual([
      { householdId: household.id, topic: "chores" },
      { householdId: household.id, topic: "away" },
    ]);
  });

  it("announces nothing when the work changed nothing, or rolled back", async () => {
    const owner = await signUp();
    const household = await householdWith(owner);
    const { heard, stop } = await listen();

    await upkeep(household.id, async () => {});
    await expect(
      upkeep(household.id, async ({ changed }) => {
        changed();
        throw new Error("Rolled back");
      }),
    ).rejects.toThrow("Rolled back");
    await settle();
    stop();

    expect(
      heard.filter((change) => "householdId" in change && change.householdId === household.id),
    ).toEqual([]);
  });

  it("answers null without running the work for a household that's gone", async () => {
    let ran = false;
    const result = await upkeep(randomUUID(), async () => {
      ran = true;
      return "done";
    });

    expect(result).toBeNull();
    expect(ran).toBe(false);
  });
});
