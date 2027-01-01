import { noTransaction, transaction } from "../../db/db.ts";
import { announce } from "../live/live-changes.ts";
import { annotate } from "../../lib/wide-event.ts";
import { deleteUser, endOtherSessions, getSession, isAnonymous } from "../auth/auth.service.ts";
import { demoStatusOf, endDemo } from "../demo/demo.service.ts";
import { findMembership, leaveAnyHousehold } from "../households/households.service.ts";
import { forgetOtherDevices } from "../reminders/reminders.service.ts";

export async function getViewer(headers: Headers) {
  const session = await getSession(headers);
  if (!session) {
    return { user: null, household: null, demo: await demoStatusOf(null) };
  }

  const { id, name, email, image } = session.user;
  return {
    user: { id, name, email, image: image ?? null },
    household: await findMembership(id, noTransaction),
    demo: await demoStatusOf(session.user.isAnonymous === true ? id : null),
  };
}

export async function deleteAccount(userId: string): Promise<void> {
  if (await isAnonymous(userId, noTransaction)) return endDemo(userId);
  await transaction(async (tx) => {
    await leaveAnyHousehold(userId, tx);
    await deleteUser(userId, tx);
    await announce({ userId, topic: "account" }, tx);
  });
  annotate("account", { deleted: true });
}

export async function signOutElsewhere(
  userId: string,
  here: { sessionId: string; endpoint?: string | undefined },
): Promise<number> {
  const ended = await transaction(async (tx) => {
    const sessions = await endOtherSessions(userId, here.sessionId, tx);
    await forgetOtherDevices(userId, here.endpoint, tx);
    return sessions;
  });
  annotate("account", { sessions_ended: ended });
  return ended;
}
