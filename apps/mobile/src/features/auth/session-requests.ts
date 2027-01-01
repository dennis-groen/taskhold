import { platform } from "@taskhold/core/lib/platform.ts";

export async function signInWithGoogleToken(token: string): Promise<void> {
  await post("/api/auth/sign-in/social", { provider: "google", idToken: { token } });
}

export async function signOut(): Promise<void> {
  await post("/api/auth/sign-out", {});
}

async function post(path: string, body: unknown): Promise<void> {
  const response = await platform().fetch(path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`${path} answered ${response.status}`);
}
