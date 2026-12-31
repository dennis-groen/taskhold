import { api, parseResponse } from "@taskhold/core/lib/api.ts";

export async function forgetPushDevice(): Promise<void> {
  try {
    const subscription = await currentPushSubscription();
    if (!subscription) return;
    await subscription.unsubscribe();
    await parseResponse(
      api.reminders.subscription.$delete({ json: { endpoint: subscription.endpoint } }),
    ).catch(() => {});
  } catch {}
}

export async function pushEndpointHere(): Promise<string | undefined> {
  try {
    return (await currentPushSubscription())?.endpoint;
  } catch {
    return undefined;
  }
}

export async function closeNotifications(tag: string): Promise<void> {
  try {
    const registration = await pushRegistration();
    const shown = (await registration?.getNotifications({ tag })) ?? [];
    for (const notification of shown) notification.close();
  } catch {}
}

export async function pushRegistration(): Promise<ServiceWorkerRegistration | null> {
  if (
    !("serviceWorker" in navigator) ||
    !("PushManager" in window) ||
    !("Notification" in window)
  ) {
    return null;
  }
  return (await navigator.serviceWorker.getRegistration()) ?? null;
}

export async function currentPushSubscription(): Promise<PushSubscription | null> {
  const registration = await pushRegistration();
  return (await registration?.pushManager.getSubscription()) ?? null;
}
