import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router";
import { afterEach, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";

import type { InviteLookup } from "../households.api.ts";
import { JoinHouseholdPage } from "./JoinHouseholdPage.tsx";
// Laid out as in the app, so the cells sit side by side
import "@/styles/globals.css";

afterEach(() => vi.unstubAllGlobals());

const WRONG: InviteLookup = { status: "wrong", message: "No household uses this code." };

/** The page as an invite link with `code` opens it, once the API answered `lookup` */
async function openJoinPage(code: string, lookup: InviteLookup) {
  const root = createRootRoute();
  const onboarding = createRoute({ getParentRoute: () => root, path: "/onboarding" });
  const join = createRoute({
    getParentRoute: () => onboarding,
    path: "/join",
    validateSearch: () => ({ code }),
    loader: () => lookup,
    component: () => <JoinHouseholdPage account={null} />,
  });
  const router = createRouter({
    routeTree: root.addChildren([onboarding.addChildren([join])]),
    history: createMemoryHistory({ initialEntries: ["/onboarding/join"] }),
  });
  const screen = await render(<RouterProvider router={router} />);
  return { screen, input: screen.getByRole("textbox", { name: "Invite code" }) };
}

it("keeps a wrong code when Edit code is tapped, ready to type in", async () => {
  const { screen, input } = await openJoinPage("FQVH79ZA", WRONG);

  await screen.getByRole("button", { name: "Edit code" }).click();

  await expect.element(input).toHaveValue("FQVH79ZA");
  await expect.element(input).toHaveFocus();
});

it("replaces the one letter that was tapped, and looks the new code up", async () => {
  const asked = vi.fn(() => Promise.reject(new TypeError("Failed to fetch")));
  vi.stubGlobal("fetch", asked);
  const { screen, input } = await openJoinPage("FQVH79ZA", WRONG);
  const cell = document.querySelectorAll("[data-slot='input-otp-slot']")[2];
  if (!cell) throw new Error("No third cell");
  const { left, width } = cell.getBoundingClientRect();
  const field = input.element().getBoundingClientRect();

  await input.click({ position: { x: left + width / 2 - field.left, y: field.height / 2 } });
  await userEvent.keyboard("M");

  await expect.element(input).toHaveValue("FQMH79ZA");
  expect(asked).toHaveBeenCalledOnce();
  // No connection doesn't make the code wrong
  await expect.element(screen.getByRole("button", { name: "Try again" })).toBeVisible();
  await expect.element(input).not.toHaveAttribute("aria-invalid");
});
