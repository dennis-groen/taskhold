import { noTransaction, transaction, type Executor } from "../../db/db.ts";
import { env } from "../../env.ts";
import { oneAtATime } from "../../lib/one-at-a-time.ts";
import { annotate } from "../../lib/wide-event.ts";
import * as authService from "../auth/auth.service.ts";
import * as householdsService from "../households/households.service.ts";
import { announce, announceAll } from "../live/live-changes.ts";
import * as shoppingService from "../shopping/shopping.service.ts";
import { buildDemoSeed } from "./demo-seed.ts";
import * as demoRepo from "./demo.repo.ts";
import {
  alreadyInDemo,
  demoBudgetSpent,
  demoFull,
  demoOff,
  notInDemo,
  tooManyDemos,
} from "./demo.errors.ts";
import type { DemoStatus, HousemateAction, HousemateRequest } from "./demo.schema.ts";

export const DEMO_LASTS = Temporal.Duration.from({ hours: 24 });

const MAX_DEMOS = 500;

const DEMOS_PER_IP = 5;

export const DEMO_WRITE_BUDGET = 1000;

const CLEANUP_BATCH = 100;

const SPARE_ITEMS = ["Lemons", "Peanut butter", "Rice", "Tomatoes", "Onions", "Apples"];

export async function startDemo(
  headers: Headers,
  currentUserId: string | null,
): Promise<{ cookies: string[] }> {
  if (!env.DEMO_MODE) throw demoOff();
  if (currentUserId && (await authService.isAnonymous(currentUserId, noTransaction)))
    throw alreadyInDemo();
  const ip = authService.clientIpOf(headers) ?? "";
  await refuseIfFull(ip, noTransaction);

  const { userId, cookies } = await authService.signInAnonymously(headers);
  annotate("demo", { user_id: userId });
  try {
    await seed(userId, ip);
  } catch (err) {
    await transaction((tx) => demoRepo.deleteDemos({ householdIds: [], userIds: [userId] }, tx));
    throw err;
  }
  return { cookies };
}

async function refuseIfFull(ip: string, executor: Executor): Promise<void> {
  if ((await demoRepo.countDemoHouseholds(executor)) >= MAX_DEMOS) throw demoFull();
  const running = await demoRepo.countDemoHouseholdsFrom(ip, executor);
  annotate("demo", { running_from_ip: running });
  if (running >= DEMOS_PER_IP && env.NODE_ENV !== "development") throw tooManyDemos();
}

export async function spendDemoWrite(userId: string): Promise<void> {
  const spent = await demoRepo.spendDemoWrite(userId, noTransaction);
  if (spent === null) throw notInDemo();
  annotate("demo", { writes: spent });
  if (spent > DEMO_WRITE_BUDGET) throw demoBudgetSpent();
}

async function seed(visitorId: string, ip: string): Promise<void> {
  const now = Temporal.Now.instant();
  const today = now.toZonedDateTimeISO("UTC").toPlainDate();
  const householdId = await oneAtATime("demo-start", () =>
    transaction(async (tx) => {
      await demoRepo.lockDemoStarts(tx);
      await refuseIfFull(ip, tx);
      const [noor, sam] = await demoRepo.insertHousemates(["Noor", "Sam"], tx);
      if (!noor || !sam) throw new Error("Couldn't make the demo housemates");
      const id = await householdsService.createDemoHousehold(
        { name: "The Flat", ownerId: visitorId, memberIds: [noor, sam] },
        tx,
      );
      await demoRepo.recordDemoIp(id, ip, tx);
      const people = { you: visitorId, noor, sam };
      await demoRepo.insertSeed(
        { householdId: id, visitorId, memberIds: [visitorId, noor, sam] },
        buildDemoSeed(people, now, today),
        tx,
      );
      return id;
    }),
  );
  annotate("demo", { household_id: householdId });
}

export async function demoStatusOf(userId: string | null): Promise<DemoStatus> {
  const demo = userId ? await demoRepo.findDemoHouseholdOf(userId, noTransaction) : null;
  return { available: env.DEMO_MODE, endsAt: demo ? demo.createdAt.add(DEMO_LASTS) : null };
}

export async function endDemo(userId: string): Promise<void> {
  if (!(await authService.isAnonymous(userId, noTransaction))) throw notInDemo();
  await transaction(async (tx) => {
    const demo = await demoRepo.findDemoHouseholdOf(userId, tx);
    await demoRepo.deleteDemos(
      { householdIds: demo ? [demo.id] : [], userIds: [userId, ...(demo?.memberIds ?? [])] },
      tx,
    );
    await announce({ userId, topic: "account" }, tx);
  });
  annotate("demo", { ended: true });
}

export async function housemateActs(
  userId: string,
  { does }: HousemateRequest = {},
): Promise<HousemateAction> {
  if (!(await demoRepo.findDemoHouseholdOf(userId, noTransaction))) throw notInDemo();
  const { members } = await householdsService.getHouseholdOf(userId);
  const housemate = members.find((member) => member.id !== userId);
  if (!housemate) throw notInDemo();

  const lists = await shoppingService.getFullLists(housemate.id);
  const isOut = (list: (typeof lists)[number], personId: string) =>
    list.trip?.shoppers.some((shopper) => shopper.id === personId) ?? false;
  lists.sort((a, b) => Number(isOut(b, housemate.id)) - Number(isOut(a, housemate.id)));
  for (const list of does === "add" ? [] : lists) {
    const unticked = list.items.findLast((item) => !item.checked);
    if (unticked) {
      await shoppingService.updateItem(
        housemate.id,
        { listId: list.id, itemId: unticked.id },
        { checked: true },
      );
      return { housemate: housemate.name, action: "ticked", item: unticked.name };
    }
  }

  const list = lists.find((each) => isOut(each, userId)) ?? lists[0];
  if (!list) throw notInDemo();
  const waiting = new Set(list.items.filter((item) => !item.checked).map((item) => item.name));
  const spare = SPARE_ITEMS.filter((item) => !waiting.has(item));
  const name = spare[Math.floor(Math.random() * spare.length)] ?? "Lemons";
  await shoppingService.addItem(housemate.id, list.id, { name });
  return { housemate: housemate.name, action: "added", item: name };
}

export async function removeExpiredDemos(
  now: Temporal.Instant,
): Promise<{ households: number; accounts: number }> {
  const cutoff = now.subtract(DEMO_LASTS);
  return transaction(async (tx) => {
    const demos = await demoRepo.findDemoHouseholdsBefore(cutoff, CLEANUP_BATCH, tx);
    const strays = await demoRepo.findStrayAnonymousUsersBefore(cutoff, CLEANUP_BATCH, tx);
    const userIds = [...demos.flatMap((demo) => demo.memberIds), ...strays];
    await demoRepo.deleteDemos({ householdIds: demos.map((demo) => demo.id), userIds }, tx);
    await announceAll(
      userIds.map((userId) => ({ userId, topic: "account" })),
      tx,
    );
    return { households: demos.length, accounts: userIds.length };
  });
}
