import { afterEach, describe, expect, it, jest } from "@jest/globals";

import { isUnreachable } from "@taskhold/core/lib/api.ts";

import { createPhonePlatform, type PhoneDevice } from "./phone-platform.ts";

const API_URL = "https://taskhold.test";
const SESSION = "__Host-taskhold.session_token";

type Sent = { url: string; headers: Record<string, string>; init: RequestInit };

function reply(status = 200, cookies: string[] = []): Response {
  const headers = new Headers({ "content-type": "application/json" });
  if (cookies.length > 0) headers.set("set-cookie", cookies.join(", "));
  return new Response("{}", { status, headers });
}

function phone(answer: () => Promise<Response> = () => Promise.resolve(reply())) {
  const sent: Sent[] = [];
  const onRefused = jest.fn();
  let secret: string | null = null;
  const device: PhoneDevice = {
    apiUrl: API_URL,
    fetch: (url, init = {}) => {
      sent.push({ url, init, headers: Object.fromEntries(new Headers(init.headers).entries()) });
      return answer();
    },
    secrets: {
      read: () => secret,
      write: (value) => {
        secret = value;
      },
      remove: () => {
        secret = null;
      },
    },
    keyValueStore: { getItemSync: () => null, setItemSync: () => {}, removeItemSync: () => true },
    newId: () => "a-new-id",
    onFrontChange: () => () => {},
    onRefused,
    showToast: () => {},
  };
  return { device, sent, onRefused, open: () => createPhonePlatform(device) };
}

function broken(): never {
  throw new Error("Could not decrypt the value");
}

afterEach(() => {
  jest.useRealTimers();
});

describe("requests to the API", () => {
  it("go to the API's address, from its own origin, without the system's cookies or redirects", async () => {
    const { sent, open } = phone();

    await open().fetch("/api/shopping/lists", { method: "POST", body: "{}" });

    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({
      url: "https://taskhold.test/api/shopping/lists",
      headers: { origin: "https://taskhold.test" },
      init: { method: "POST", body: "{}", credentials: "omit", redirect: "error" },
    });
    expect(sent[0]?.headers).not.toHaveProperty("cookie");
  });

  it("keep the session the API gives, and send it from then on, after a restart too", async () => {
    const answers = [
      reply(200, [
        `${SESSION}=abc.d%3D; Max-Age=604800; Expires=Fri, 08 Jan 2027 10:00:00 GMT; Path=/; HttpOnly; Secure`,
        "__Host-taskhold.session_data=xyz; Path=/; Secure",
      ]),
    ];
    const { sent, open } = phone(() => Promise.resolve(answers.shift() ?? reply()));

    await open().fetch("/api/demo", { method: "POST" });
    await open().fetch("/api/viewer");

    expect(sent[0]?.headers).not.toHaveProperty("cookie");
    expect(sent[1]?.headers.cookie).toBe(`${SESSION}=abc.d%3D; __Host-taskhold.session_data=xyz`);
  });

  it.each(["Max-Age=0; Path=/", "Path=/; max-age=0", "Expires=Thu, 01 Jan 1970 00:00:00 GMT"])(
    "stop sending a session the API ends (%s)",
    async (ended) => {
      const answers = [
        reply(200, [`${SESSION}=abc; Path=/`]),
        reply(200, [`${SESSION}=; ${ended}`]),
      ];
      const { sent, open } = phone(() => Promise.resolve(answers.shift() ?? reply()));
      const platform = open();

      await platform.fetch("/api/demo", { method: "POST" });
      await platform.fetch("/api/auth/sign-out", { method: "POST" });
      await platform.fetch("/api/viewer");

      expect(sent[1]?.headers.cookie).toBe(`${SESSION}=abc`);
      expect(sent[2]?.headers).not.toHaveProperty("cookie");
    },
  );

  it("start signed out when the phone can't read or keep its secrets", async () => {
    const { device, sent } = phone(() => Promise.resolve(reply(200, [`${SESSION}=abc; Path=/`])));
    const platform = createPhonePlatform({
      ...device,
      secrets: { read: broken, write: broken, remove: broken },
    });

    await platform.fetch("/api/demo", { method: "POST" });
    await platform.fetch("/api/viewer");

    expect(sent[0]?.headers).not.toHaveProperty("cookie");
    expect(sent[1]?.headers.cookie).toBe(`${SESSION}=abc`);
  });

  it("count as unreachable when the phone has no connection, so changes wait instead of failing", async () => {
    const { open } = phone(() => Promise.reject(new Error("fetch failed: Unable to resolve host")));

    const failure = await open()
      .fetch("/api/shopping/lists")
      .catch((error: unknown) => error);

    expect(isUnreachable(failure)).toBe(true);
  });

  it("include the live updates, with the session", async () => {
    const answers = [reply(200, [`${SESSION}=abc; Path=/`])];
    const { sent, open } = phone(() => Promise.resolve(answers.shift() ?? reply(401)));
    const platform = open();
    await platform.fetch("/api/demo", { method: "POST" });

    platform.openLiveStream("/api/live").close();

    expect(sent[1]).toMatchObject({
      url: "https://taskhold.test/api/live",
      headers: { cookie: `${SESSION}=abc`, accept: "text/event-stream" },
    });
  });
});

const isStuck = (sent: Promise<unknown>) =>
  sent.then(
    () => "answered",
    (error: unknown) => (isUnreachable(error) ? "unreachable" : "failed"),
  );

const refuse = (cookies: string[] = []) => Promise.resolve(reply(401, cookies));

describe("a request that gets stuck", () => {
  it("counts as unreachable when the connection drops halfway through the answer", async () => {
    const cut = Object.defineProperty(reply(), "json", {
      configurable: true,
      value: () => Promise.reject(new Error("unexpected end of stream")),
    });
    const { open } = phone(() => Promise.resolve(cut));

    const response = await open().fetch("/api/viewer");

    expect(await isStuck(response.json())).toBe("unreachable");
  });

  it("isn't unreachable when the answer came but makes no sense", async () => {
    const { open } = phone(() => Promise.resolve(new Response("<html>")));

    const response = await open().fetch("/api/viewer");

    expect(await isStuck(response.json())).toBe("failed");
  });

  it("is given up on when no answer comes, so later changes aren't held up", async () => {
    jest.useFakeTimers();
    const { device } = phone();
    const platform = createPhonePlatform({
      ...device,
      fetch: (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => reject(new Error("Canceled")));
        }),
    });

    const outcome = isStuck(platform.fetch("/api/shopping/lists"));
    await jest.advanceTimersByTimeAsync(15_000);

    expect(await outcome).toBe("unreachable");
  });
});

describe("a session the API refuses", () => {
  it("is reported, so the app can ask who is signed in", async () => {
    const answers = [Promise.resolve(reply(200, [`${SESSION}=abc; Path=/`])), refuse()];
    const { onRefused, open } = phone(() => answers.shift() ?? refuse());
    const platform = open();
    await platform.fetch("/api/demo", { method: "POST" });
    expect(onRefused).not.toHaveBeenCalled();

    await platform.fetch("/api/shopping/lists");

    expect(onRefused).toHaveBeenCalledTimes(1);
  });

  it("isn't one when nobody was signed in", async () => {
    const { onRefused, open } = phone(() => refuse());

    await open().fetch("/api/auth/sign-in/social", { method: "POST" });

    expect(onRefused).not.toHaveBeenCalled();
  });
});
