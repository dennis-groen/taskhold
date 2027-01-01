import { afterEach, describe, expect, it, jest } from "@jest/globals";

import { fakeApi } from "@/../test/fake-api.ts";
import { newPhone, openApp } from "@/../test/open-app.tsx";

const googleSays = (idToken: string) => () =>
  Promise.resolve({ type: "success", data: { idToken } });

const noGoogleAccount = () => Promise.resolve({ type: "noSavedCredentialFound" });

afterEach(() => {
  jest.useRealTimers();
});

describe("opening the app signed out", () => {
  it("offers the demo, which opens the lists of a household made for it", async () => {
    const app = await openApp({ api: fakeApi() });
    await app.wait(0);

    expect(app.screen.getByRole("header", { name: "Who's getting the milk?" })).toBeTruthy();
    await app.tap("Try the demo");
    await app.wait(0);

    expect(app.screen.getByRole("header", { name: "Shopping" })).toBeTruthy();
    expect(app.screen.getByRole("link", { name: /^Groceries/ })).toBeTruthy();
  });

  it("signs in with the phone's Google account, and stays signed in", async () => {
    const api = fakeApi();
    const phone = newPhone();
    const app = await openApp({ api, phone, google: googleSays("google-says-sam") });
    await app.wait(0);

    await app.tap("Continue with Google");
    expect(app.screen.getByRole("header", { name: "Shopping" })).toBeTruthy();
    await app.close();

    const later = await openApp({ api, phone });
    await later.wait(0);
    expect(later.screen.getByRole("header", { name: "Shopping" })).toBeTruthy();
  });

  it("stays on the sign-in page, without a complaint, when Google is closed", async () => {
    const app = await openApp({ api: fakeApi() });
    await app.wait(0);

    await app.tap("Continue with Google");

    expect(app.screen.getByRole("button", { name: "Continue with Google" })).toBeEnabled();
    expect(app.screen.queryByRole("alert")).toBeNull();
  });

  it("says what to do when the phone has no Google account", async () => {
    const app = await openApp({ api: fakeApi(), google: noGoogleAccount });
    await app.wait(0);

    await app.tap("Continue with Google");

    expect(app.screen.getByRole("alert")).toHaveTextContent(
      "There's no Google account on this phone. Add one in its settings, then try again.",
    );
  });

  it.each([
    ["the API doesn't accept the account", googleSays("someone-else")],
    ["Google can't be asked", () => Promise.reject(new Error("[DEVELOPER_ERROR]"))],
  ])("says so when %s", async (_case, google) => {
    const app = await openApp({ api: fakeApi(), google });
    await app.wait(0);

    await app.tap("Continue with Google");

    expect(app.screen.getByRole("alert")).toHaveTextContent(
      "Couldn't sign you in. Check your connection and try again.",
    );
  });

  it("says so when the demo can't be started", async () => {
    const api = fakeApi();
    const app = await openApp({ api });
    await app.wait(0);
    api.setReachable(false);

    await app.tap("Try the demo");

    expect(app.screen.getByRole("alert")).toHaveTextContent(
      "Couldn't start the demo. Check your connection and try again.",
    );
  });
});

describe("opening the app without what it needs", () => {
  it("says it's connecting when an answer takes a while", async () => {
    const api = fakeApi();
    const app = await openApp({ api: { ...api, fetch: () => new Promise(() => {}) } });

    await app.wait(1_000);

    expect(app.screen.getByText("Connecting…")).toBeTruthy();
  });

  it("sends someone without a household to the website to make or join one", async () => {
    const api = fakeApi({ household: false });
    const app = await openApp({ api });
    await app.wait(0);
    await app.tap("Try the demo");

    expect(app.screen.getByRole("header", { name: "You're not in a household yet" })).toBeTruthy();
    expect(app.screen.getByRole("button", { name: "I've joined one" })).toBeTruthy();
  });

  it("says it can't reach taskhold, and opens by itself once it can", async () => {
    const api = fakeApi();
    api.setReachable(false);
    const app = await openApp({ api });
    await app.wait(5_000);
    expect(app.screen.getByRole("header", { name: "Can't reach taskhold" })).toBeTruthy();

    api.setReachable(true);
    await app.wait(30_000);

    expect(app.screen.getByRole("header", { name: "Who's getting the milk?" })).toBeTruthy();
  });
});
