import { onlineManager } from "@tanstack/react-query";
import { DetailedError } from "@taskhold/api/client";

import { api, parseResponse, type InferResponseType } from "../../lib/api.ts";

export type Viewer = InferResponseType<typeof api.viewer.$get, 200>;

export class ViewerUnavailableError extends Error {
  constructor(options?: ErrorOptions) {
    super("Couldn't reach taskhold.", options);
    this.name = "ViewerUnavailableError";
  }
}

const RETRY_DELAYS_MS = [500, 1_000, 2_000];

export async function fetchViewer(): Promise<Viewer> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await parseResponse(api.viewer.$get());
    } catch (error) {
      const delay = RETRY_DELAYS_MS[attempt];
      if (delay === undefined || !isTransient(error) || !onlineManager.isOnline()) {
        throw new ViewerUnavailableError({ cause: error });
      }
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
}

function isTransient(error: unknown): boolean {
  return !(error instanceof DetailedError) || (error.statusCode ?? 500) >= 500;
}

export async function deleteAccount(): Promise<void> {
  await parseResponse(api.viewer.$delete());
}

export async function signOutElsewhere(endpoint: string | undefined): Promise<number> {
  const { ended } = await parseResponse(
    api.viewer["other-sessions"].$delete({ json: { endpoint } }),
  );
  return ended;
}
