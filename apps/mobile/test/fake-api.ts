import type { Viewer } from "@taskhold/core/features/auth/auth.api.ts";
import type { Household } from "@taskhold/core/features/households/households.api.ts";
import type { ShoppingItem, ShoppingList } from "@taskhold/core/features/shopping/shopping.api.ts";

const ADDED = "2027-01-01T09:00:00Z";
const COOKIE = "__Host-taskhold.session_token";
const LIST_PATH = /^\/api\/shopping\/lists\/([^/]+)(?:\/items\/([^/]+))?$/;
const sam = { id: "sam", name: "Sam de Wit", email: "sam@example.test", image: null };
const noor = { id: "noor", name: "Noor Bakker" };

export const GROCERIES = "11111111-1111-4111-8111-111111111111";
export const PHARMACY = "22222222-2222-4222-8222-222222222222";

type Answer = { status?: number; body?: unknown; cookie?: string };
type Request = { method: string; path: string; body: unknown; signedIn: boolean };

function item(id: string, name: string, more: Partial<ShoppingItem> = {}): ShoppingItem {
  return {
    id,
    name,
    quantity: null,
    checked: false,
    checkedAt: null,
    checkedBy: null,
    addedBy: { id: sam.id, name: sam.name },
    createdAt: ADDED,
    photoId: null,
    ...more,
  };
}

function shoppingList(id: string, name: string, items: ShoppingItem[]): ShoppingList {
  return { id, name, aisleOrder: null, sortByAisle: null, trip: null, items };
}

export function fakeApi({ household = true }: { household?: boolean } = {}) {
  const encode = new TextEncoder();
  const requests: Request[] = [];
  const streams = new Set<ReadableStreamDefaultController<Uint8Array>>();
  const lists = [
    shoppingList(GROCERIES, "Groceries", [
      item("milk", "Oat milk", { quantity: "2" }),
      item("bread", "Bread"),
      item("apples", "Apples"),
    ]),
    shoppingList(PHARMACY, "Pharmacy", []),
  ];
  let sessions = new Set<string>();
  let demoEndsAt: string | null = null;
  let reachable = true;
  let broken: RegExp | null = null;

  const home: Household = {
    id: "home",
    name: "Canal house",
    inviteCode: "FQVH79ZK",
    members: [
      { id: sam.id, name: sam.name, image: null, role: "owner", joinedAt: ADDED },
      { id: noor.id, name: noor.name, image: null, role: "member", joinedAt: ADDED },
    ],
  };

  function signIn(): Answer {
    const token = `token-${sessions.size + 1}`;
    sessions.add(token);
    return { cookie: `${COOKIE}=${token}; Max-Age=604800; Path=/; HttpOnly; Secure` };
  }

  function viewer(signedIn: boolean): Viewer {
    if (!signedIn) return { user: null, household: null, demo: { available: true, endsAt: null } };
    return {
      user: sam,
      household: household ? { id: home.id, name: home.name, role: "owner" } : null,
      demo: { available: true, endsAt: demoEndsAt },
    };
  }

  const summaries = () =>
    lists.map(({ id, name, items }) => ({
      id,
      name,
      itemCount: items.length,
      openCount: items.filter(({ checked }) => !checked).length,
    }));

  function tick(listId: string, itemId: string, by: { id: string; name: string } | null) {
    const list = lists.find(({ id }) => id === listId);
    const found = list?.items.find(({ id }) => id === itemId);
    if (!list || !found) return null;
    const ticked: ShoppingItem = {
      ...found,
      checked: by !== null,
      checkedBy: by,
      checkedAt: by ? Temporal.Now.instant().toString() : null,
    };
    list.items = list.items.map((each) => (each.id === itemId ? ticked : each));
    return ticked;
  }

  const beforeSignIn: Record<string, (request: Request) => Answer> = {
    "GET /api/viewer": ({ signedIn }) => ({ body: viewer(signedIn) }),
    "POST /api/auth/sign-in/social": ({ body }) =>
      isRecord(body) && isRecord(body.idToken) && body.idToken.token === "google-says-sam"
        ? { ...signIn(), body: { redirect: false } }
        : { status: 401, body: { code: "INVALID_TOKEN", message: "Invalid token" } },
    "POST /api/demo": () => {
      demoEndsAt = Temporal.Now.instant().add({ hours: 24 }).toString();
      return { ...signIn(), status: 204 };
    },
  };

  const signedInOnly: Record<string, (url: URL) => Answer> = {
    "POST /api/auth/sign-out": () => ({ body: { success: true }, cookie: endSession() }),
    "DELETE /api/demo": () => ({ status: 204, cookie: endSession() }),
    "GET /api/households/current": () => ({ body: { household: home } }),
    "GET /api/shopping/aisles": () => ({ body: { choices: [] } }),
    "GET /api/shopping/lists": () => ({ body: { lists: summaries() } }),
    "GET /api/shopping/lists-with-items": ({ searchParams }) => {
      const ids = searchParams.get("ids")?.split(",") ?? [];
      return { body: { lists: lists.filter(({ id }) => ids.includes(id)) } };
    },
  };

  function endSession(): string {
    sessions = new Set();
    return `${COOKIE}=; Max-Age=0; Path=/`;
  }

  function answer(request: Request): Answer {
    const url = new URL(request.path, "https://taskhold.test");
    const route = `${request.method} ${url.pathname}`;
    const open = beforeSignIn[route];
    if (open) return open(request);
    if (!request.signedIn) return failure(401, "UNAUTHORIZED", "Sign in to continue.");
    const known = signedInOnly[route];
    if (known) return known(url);
    const [, listId, itemId] = LIST_PATH.exec(url.pathname) ?? [];
    if (!listId) throw new Error(`The fake API doesn't know ${route}`);
    return answerList(request, listId, itemId);
  }

  function answerList({ method, body }: Request, listId: string, itemId = ""): Answer {
    const list = lists.find(({ id }) => id === listId);
    if (!list) return failure(404, "LIST_NOT_FOUND", "This list doesn't exist anymore.");
    if (method === "GET") return { body: { list } };
    if (method !== "PATCH" || !isRecord(body) || typeof body.checked !== "boolean") {
      throw new Error(`The fake API can't ${method} a list with ${JSON.stringify(body)}`);
    }
    const changed = tick(listId, itemId, body.checked ? sam : null);
    return changed
      ? { body: { item: changed } }
      : failure(404, "ITEM_NOT_FOUND", "This item isn't on the list anymore.");
  }

  function openStream(signal: AbortSignal | null | undefined): Response {
    let controller: ReadableStreamDefaultController<Uint8Array> | undefined;
    const body = new ReadableStream<Uint8Array>({
      start: (made) => {
        controller = made;
        streams.add(made);
        made.enqueue(encode.encode("data: ready\n\n"));
      },
    });
    signal?.addEventListener("abort", () => {
      if (!controller || !streams.delete(controller)) return;
      controller.error(new Error("aborted"));
    });
    return Object.defineProperty(new Response(null), "body", { value: body });
  }

  function announce(topic = "shopping") {
    for (const stream of streams) stream.enqueue(encode.encode(`data: ${topic}\n\n`));
  }

  return {
    requests,
    fetch: async (url: string, init: RequestInit = {}): Promise<Response> => {
      if (!reachable) throw new Error("fetch failed: Unable to resolve host");
      const headers = new Headers(init.headers);
      const signedIn = [...sessions].some((token) =>
        headers.get("cookie")?.includes(`${COOKIE}=${token}`),
      );
      const path = url.replace("https://taskhold.test", "");
      if (path === "/api/live") {
        return signedIn ? openStream(init.signal) : new Response("{}", { status: 401 });
      }
      const sent: unknown = typeof init.body === "string" ? JSON.parse(init.body) : null;
      const request = { method: init.method ?? "GET", path, body: sent, signedIn };
      requests.push(request);
      const {
        status = 200,
        body,
        cookie,
      } = broken?.test(path)
        ? failure(500, "INTERNAL_ERROR", "Something went wrong.")
        : answer(request);
      return new Response(status === 204 ? null : JSON.stringify(body ?? {}), {
        status,
        headers: { "content-type": "application/json", ...(cookie && { "set-cookie": cookie }) },
      });
    },
    setReachable: (next: boolean) => {
      reachable = next;
      if (next) return;
      for (const stream of streams) stream.close();
      streams.clear();
    },
    breakRoutes: (routes: RegExp | null) => {
      broken = routes;
    },
    endSessions: () => {
      sessions = new Set();
    },
    announce,
    noorTicks: (listId: string, itemId: string) => {
      tick(listId, itemId, noor);
      announce();
    },
    deleteList: (listId: string) => {
      lists.splice(
        lists.findIndex(({ id }) => id === listId),
        1,
      );
      announce();
    },
    ticked: (listId: string) =>
      lists
        .find(({ id }) => id === listId)
        ?.items.filter(({ checked }) => checked)
        .map(({ name }) => name),
  };
}

export type FakeApi = ReturnType<typeof fakeApi>;

function failure(status: number, code: string, message: string): Answer {
  return { status, body: { error: { code, message } } };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
