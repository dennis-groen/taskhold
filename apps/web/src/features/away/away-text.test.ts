// How time away is said on screen
import { describe, expect, it } from "vitest";

import {
  choresBanner,
  dayRange,
  homeDay,
  shownOnChores,
  tripHeadline,
  tripWhen,
  whatWaits,
} from "./away-text.ts";

// Tuesday 15 December 2026
const today = "2026-12-15";
const me = { id: "me", name: "Dennis Groen" };
const sam = { id: "sam", name: "Sam Lee" };
const bo = { id: "bo", name: "Bo" };
const members = [me, sam, bo];
const christmas = {
  id: "c",
  firstDay: "2026-12-20",
  lastDay: "2027-01-03",
  memberIds: ["me", "sam"],
};
const underWay = { ...christmas, firstDay: "2026-12-12", lastDay: "2026-12-18" };

describe("days", () => {
  it("names the first day home and the days away", () => {
    expect(homeDay(christmas)).toBe("2027-01-04");
    expect(dayRange(christmas)).toBe("Sun 20 Dec – Sun 3 Jan");
    expect(dayRange({ ...christmas, lastDay: "2026-12-20" })).toBe("Sun 20 Dec");
  });
});

describe("tripHeadline", () => {
  it("says who's away, you first", () => {
    expect(tripHeadline(underWay, members, "me", today)).toBe("You and Sam are away");
    expect(tripHeadline({ ...underWay, memberIds: ["me"] }, members, "me", today)).toBe(
      "You're away",
    );
    expect(tripHeadline(underWay, members, "bo", today)).toBe("Dennis and Sam are away");
    expect(tripHeadline({ ...underWay, memberIds: ["sam"] }, members, "me", today)).toBe(
      "Sam is away",
    );
    expect(
      tripHeadline({ ...underWay, memberIds: ["me", "sam", "bo"] }, members, "me", today),
    ).toBe("Everyone's away");
  });

  it("looks ahead to a trip that hasn't started", () => {
    expect(tripHeadline(christmas, members, "me", today)).toBe("You and Sam are going away");
  });
});

describe("tripWhen", () => {
  it("says when a trip under way ends", () => {
    expect(tripWhen(underWay, today)).toBe("Back Sat 19 Dec");
    expect(tripWhen({ ...underWay, lastDay: today }, today)).toBe("Back tomorrow");
  });

  it("says when a trip starts", () => {
    expect(tripWhen({ ...christmas, firstDay: "2026-12-16" }, today)).toBe(
      "From tomorrow until Sun 3 Jan",
    );
    expect(tripWhen(christmas, today)).toBe("Sun 20 Dec – Sun 3 Jan");
  });
});

describe("shownOnChores", () => {
  it("shows a trip under way, or one starting within two weeks", () => {
    expect(shownOnChores(underWay, today)).toBe(true);
    expect(shownOnChores(christmas, today)).toBe(true);
    expect(shownOnChores({ ...christmas, firstDay: "2027-01-01" }, today)).toBe(false);
    expect(shownOnChores({ ...underWay, lastDay: "2026-12-14" }, today)).toBe(false);
  });
});

describe("whatWaits", () => {
  it("says which chores wait, and who keeps the shared ones going", () => {
    expect(whatWaits(["me"], members, "me")).toBe(
      "Chores assigned to you wait until you're back. Sam and Bo keep the shared ones going.",
    );
    expect(whatWaits(["me", "sam"], members, "me")).toBe(
      "Chores assigned to you and Sam wait until you're back. Bo keeps the shared ones going.",
    );
    expect(whatWaits(["me", "sam", "bo"], members, "me")).toBe(
      "Every chore waits until you're back.",
    );
    expect(whatWaits(["sam"], members, "me")).toBe(
      "Chores assigned to Sam wait until they're back. You and Bo keep the shared ones going.",
    );
  });
});

describe("the banner over Chores", () => {
  const household = { members, viewerId: "me", today, waiting: 3 };
  const samsTrip = { id: "s", firstDay: "2026-12-14", lastDay: "2026-12-16", memberIds: ["sam"] };

  it("shows the viewer's own time away first, for them to change", () => {
    expect(choresBanner([samsTrip, christmas], household)).toEqual({
      headline: "You and Sam are going away",
      line: "Sun 20 Dec – Sun 3 Jan · 3 chores wait",
      spoken: "Sun 20 Dec – Sun 3 Jan, 3 chores wait",
      action: "Change",
    });
  });

  it("shows a housemate's to see, and says nothing of chores when none wait", () => {
    expect(choresBanner([samsTrip], { ...household, waiting: 0 })).toMatchObject({
      headline: "Sam is away",
      line: "Back Thu 17 Dec",
      action: "See",
    });
  });

  it("shows nothing while no time away is under way or coming soon", () => {
    const later = { ...christmas, firstDay: "2027-02-01", lastDay: "2027-02-02" };
    expect(choresBanner([later], household)).toBeNull();
  });
});
