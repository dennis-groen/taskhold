import { expect, it } from "vitest";
import { render } from "vitest-browser-react";

import { HouseholdMembers } from "./HouseholdMembers.tsx";
import "@/styles/globals.css";

it("shows the people before their roles are known, in rows that don't move when those come", async () => {
  const people = [
    { id: "1", name: "Robin", image: null },
    { id: "2", name: "Noor", image: null },
  ];
  const screen = await render(<HouseholdMembers members={people} currentUserId="1" />);
  await expect.element(screen.getByText("Noor")).toBeVisible();
  const before = screen.container.getBoundingClientRect().height;

  await screen.rerender(
    <HouseholdMembers
      members={people.map((person) => ({ ...person, role: "member" as const }))}
      currentUserId="1"
    />,
  );
  expect(screen.getByText("Member").elements()).toHaveLength(2);
  expect(screen.container.getBoundingClientRect().height).toBe(before);
});
