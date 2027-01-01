import { afterEach, beforeEach, describe, expect, it, jest } from "@jest/globals";

import { GROCERIES, PHARMACY, fakeApi, type FakeApi } from "@/../test/fake-api.ts";
import { newPhone, openApp, type Phone } from "@/../test/open-app.tsx";

const SETTLED = 3_000;

let api: FakeApi;
let phone: Phone;

async function signedInAt(path: string) {
  const app = await openApp({ api, phone, at: path });
  await app.wait(0);
  if (app.screen.queryByRole("button", { name: "Try the demo" })) await app.tap("Try the demo");
  await app.wait(0);
  return app;
}

type App = Awaited<ReturnType<typeof openApp>>;
const row = (app: App, name: RegExp) => app.screen.getByRole("checkbox", { name });

beforeEach(() => {
  api = fakeApi();
  phone = newPhone();
});

afterEach(() => {
  jest.useRealTimers();
});

describe("the lists", () => {
  it("say what's on each, and open one with a tap", async () => {
    const app = await signedInAt("/");
    await app.wait(100);

    expect(
      app.screen.getByRole("link", { name: "Groceries, 3 to get. Apples, Bread, Oat milk" }),
    ).toBeTruthy();
    expect(app.screen.getByText("Canal house · Shared with Noor Bakker")).toBeTruthy();

    expect(app.screen.getByRole("link", { name: /^Groceries/ })).toHaveStyle({
      flexDirection: "row",
    });

    await app.tap(/^Groceries/, "link");

    expect(app.screen.getByRole("header", { name: "Groceries" })).toBeTruthy();
    expect(row(app, /^Oat milk, 2/)).not.toBeChecked();
  });
});

describe("ticking something off", () => {
  it("shows straight away, reaches the API, and folds into In cart once you stop tapping", async () => {
    const app = await signedInAt(`/lists/${GROCERIES}`);

    await app.tap(/^Oat milk/, "checkbox");
    expect(row(app, /^Oat milk, 2/)).toBeChecked();
    expect(app.screen.queryByRole("button", { name: /^In cart/ })).toBeNull();
    expect(api.ticked(GROCERIES)).toEqual(["Oat milk"]);

    await app.wait(SETTLED);
    expect(app.screen.queryByRole("checkbox", { name: /^Oat milk/ })).toBeNull();
    await app.tap(/^In cart, 1 item/);

    await app.tap(/^Oat milk/, "checkbox");
    await app.wait(SETTLED);
    expect(api.ticked(GROCERIES)).toEqual([]);
    expect(row(app, /^Oat milk/)).not.toBeChecked();
  });

  it("works offline: it's kept, the app says so, and it's sent once there's a connection", async () => {
    const app = await signedInAt(`/lists/${GROCERIES}`);
    await app.setOnline(false);

    await app.tap(/^Bread/, "checkbox");
    await app.wait(SETTLED);
    expect(app.screen.getByText("1 change waiting", { exact: false })).toBeTruthy();
    expect(api.ticked(GROCERIES)).toEqual([]);

    await app.setOnline(true);
    await app.wait(100);
    expect(api.ticked(GROCERIES)).toEqual(["Bread"]);
  });

  it("isn't lost when the app is closed offline and opened again, still offline", async () => {
    const app = await signedInAt(`/lists/${GROCERIES}`);
    await app.wait(1_000);
    await app.setOnline(false);
    await app.tap(/^Bread/, "checkbox");
    await app.close();

    const later = await openApp({ api, phone, at: `/lists/${GROCERIES}`, online: false });
    await later.wait(5_000);
    expect(later.screen.getByRole("button", { name: /^In cart, 1 item/ })).toBeTruthy();
    expect(row(later, /^Apples/)).not.toBeChecked();

    await later.setOnline(true);
    await later.wait(31_000);
    expect(api.ticked(GROCERIES)).toEqual(["Bread"]);
  });
});

describe("a housemate's tick", () => {
  it("shows up by itself, with who it was", async () => {
    const app = await signedInAt(`/lists/${GROCERIES}`);

    await app.act(() => api.noorTicks(GROCERIES, "apples"));
    await app.wait(100);

    expect(row(app, /^Apples. Ticked by Noor$/)).toBeChecked();
  });
});

describe("an open list", () => {
  it("stays open when looking up the household again fails", async () => {
    const app = await signedInAt(`/lists/${GROCERIES}`);
    api.breakRoutes(/households/);

    await app.act(() => api.announce("household"));
    await app.wait(5_000);

    await app.tap(/^Bread/, "checkbox");
    expect(api.ticked(GROCERIES)).toEqual(["Bread"]);
  });

  it("makes way for the sign-in page when the session has ended", async () => {
    const app = await signedInAt(`/lists/${GROCERIES}`);
    await app.wait(10_000);
    api.endSessions();

    await app.tap(/^Bread/, "checkbox");
    await app.wait(100);

    expect(app.screen.getByRole("header", { name: "Who's getting the milk?" })).toBeTruthy();
  });

  it("makes way for the sign-in page when the app comes back after the session ended", async () => {
    const app = await signedInAt(`/lists/${GROCERIES}`);
    await app.wait(10_000);
    api.endSessions();

    await app.leaveAndComeBack();
    await app.wait(100);

    expect(app.screen.getByRole("header", { name: "Who's getting the milk?" })).toBeTruthy();
  });
});

describe("lists that don't load", () => {
  it("are said to be missing, not shown as none, and can be tried again", async () => {
    api.breakRoutes(/shopping\/lists/);
    const app = await signedInAt("/");
    await app.wait(10_000);

    expect(app.screen.getByText("Couldn't load your lists.")).toBeTruthy();
    expect(app.screen.queryByText(/0 lists/)).toBeNull();

    api.breakRoutes(null);
    await app.tap("Try again");
    expect(app.screen.getByRole("link", { name: /^Groceries/ })).toBeTruthy();
  });

  it("say so when the household has none yet", async () => {
    const app = await signedInAt("/");
    await app.act(() => {
      api.deleteList(GROCERIES);
      api.deleteList(PHARMACY);
    });
    await app.wait(100);

    expect(app.screen.getByText("No lists yet.", { exact: false })).toBeTruthy();
  });
});

describe("a list that can't be shown", () => {
  it("can be left while it loads, and keeps saying it can't be opened while it tries", async () => {
    api.breakRoutes(/lists-with-items|lists\/2/);
    const app = await signedInAt("/");
    await app.tap(/^Pharmacy/, "link");

    expect(app.screen.getByRole("header", { name: "Pharmacy" })).toBeTruthy();
    expect(app.screen.getByRole("button", { name: "Back to your lists" })).toBeTruthy();

    await app.wait(10_000);
    expect(app.screen.getByRole("header", { name: "Can't open this list" })).toBeTruthy();
    await app.tap("Try again");
    expect(app.screen.getByRole("header", { name: "Can't open this list" })).toBeTruthy();
    expect(app.screen.getByRole("button", { name: "Back to your lists" })).toBeTruthy();
  });

  it("says it was deleted, with a way back", async () => {
    const app = await signedInAt("/");
    await app.tap(/^Pharmacy/, "link");

    await app.act(() => api.deleteList(PHARMACY));
    await app.wait(100);

    expect(app.screen.getByRole("header", { name: "This list isn't here anymore" })).toBeTruthy();
    await app.tap("Back to your lists");
    expect(app.pathname()).toBe("/");
  });

  it("says so when it was never on this phone and there's no connection", async () => {
    const app = await signedInAt("/");
    await app.setOnline(false);

    await app.open("/lists/44444444-4444-4444-8444-444444444444");

    expect(
      app.screen.getByText("This list isn't on your phone yet.", { exact: false }),
    ).toBeTruthy();
  });
});

async function confirm(app: App) {
  const buttons = app.alert.mock.lastCall?.[2] ?? [];
  await app.act(() => void buttons.at(-1)?.onPress?.());
  await app.wait(0);
}

describe("signing out", () => {
  it("ends the demo after asking, and leaves nothing of it on the phone", async () => {
    const app = await signedInAt("/");
    await app.wait(1_000);

    await app.tap("End the demo");
    expect(app.screen.getByRole("header", { name: "Shopping" })).toBeTruthy();
    await confirm(app);

    expect(app.screen.getByRole("header", { name: "Who's getting the milk?" })).toBeTruthy();
    expect(api.requests.at(-2)).toMatchObject({ method: "DELETE", path: "/api/demo" });
    expect(phone.secrets.read()).toBeNull();
    expect(phone.keyValueStore.getItemSync("taskhold:offline-cache")).toBeNull();
  });

  it("stays signed in, and says so, when there's no connection", async () => {
    const app = await signedInAt("/");
    await app.setOnline(false);

    await app.tap("End the demo");
    await confirm(app);

    expect(app.screen.getByRole("header", { name: "Shopping" })).toBeTruthy();
    expect(
      app.screen.getByText("Couldn't end the demo. Check your connection and try again."),
    ).toBeTruthy();
  });

  it("closes the household even when the connection drops right after", async () => {
    const app = await signedInAt("/");
    await app.wait(1_000);
    api.breakRoutes(/viewer/);

    await app.tap("End the demo");
    await confirm(app);
    await app.wait(5_000);

    expect(app.screen.getByRole("header", { name: "Can't reach taskhold" })).toBeTruthy();
  });

  it("warns about changes that haven't been sent", async () => {
    const app = await signedInAt(`/lists/${GROCERIES}`);
    await app.setOnline(false);
    await app.tap(/^Bread/, "checkbox");
    await app.tap("Back to your lists");

    await app.tap("End the demo");

    expect(app.alert).toHaveBeenCalledWith(
      "End the demo?",
      expect.stringContaining("1 change hasn't been sent yet and will be lost"),
      expect.anything(),
    );
  });
});
