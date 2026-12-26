import { describe, expect, it } from "vitest";

import {
  lunchSend,
  weekSend,
  type AlreadyOn,
  type ListChoice,
  type NeededLine,
  type SendLists,
} from "./meal-send.ts";

const groceries = { id: "groceries", name: "Groceries" };
const market = { id: "market", name: "Market" };
const corner = { id: "corner", name: "Corner shop" };

/** Device memory that starts with `last` and keeps what's remembered */
function memoryOf(last: string | null = null) {
  const memory = {
    kept: last,
    last: () => memory.kept,
    remember: (listId: string) => {
      memory.kept = listId;
    },
  };
  return memory;
}

/** Lists where `holding` answers for every set of lines, recording what's sent */
function listsOf(lists: readonly ListChoice[], holding: AlreadyOn | null = null) {
  const sent: { list: string; lines: readonly string[] }[] = [];
  const sendLists: SendLists = {
    lists,
    holding: () => holding,
    send: (list, lines) => sent.push({ list: list.id, lines }),
  };
  return { sendLists, sent };
}

const onGroceries = (inCart: AlreadyOn["inCart"], short: string[] = []): AlreadyOn => ({
  list: groceries,
  short,
  inCart,
});

function needed(overrides: Partial<NeededLine> & { key: string }): NeededLine {
  return {
    name: overrides.key,
    needed: null,
    lines: [overrides.key],
    onList: undefined,
    mismatch: null,
    ...overrides,
  };
}

const lasagne = { name: "Lasagne", ingredients: ["2 onions", "Mince"] };
const soup = { name: "Soup", ingredients: ["Onion"] };

describe("the list a lunch's tap sends to", () => {
  it("is the one this device sent to last", () => {
    const { sendLists } = listsOf([groceries, market]);
    expect(lunchSend(sendLists, ["Milk"], memoryOf("market")).target).toBe(market);
  });

  it("is asked for when none was sent to yet, or that list is gone", () => {
    const { sendLists } = listsOf([groceries, market]);
    expect(lunchSend(sendLists, ["Milk"], memoryOf(null)).target).toBeNull();
    expect(lunchSend(sendLists, ["Milk"], memoryOf("deleted")).target).toBeNull();
  });

  it("is the only list there is", () => {
    expect(lunchSend(listsOf([groceries]).sendLists, ["Milk"], memoryOf("deleted")).target).toBe(
      groceries,
    );
    expect(lunchSend(listsOf([]).sendLists, ["Milk"], memoryOf("deleted")).target).toBeNull();
  });
});

describe("the lists a lunch offers instead", () => {
  it("puts the one sent to last first", () => {
    const { sendLists } = listsOf([groceries, market, corner]);
    expect(lunchSend(sendLists, ["Milk"], memoryOf("corner")).choices).toEqual([
      corner,
      groceries,
      market,
    ]);
  });

  it("leaves out the list that has it all waiting, but not once some is in the cart", () => {
    const waiting = listsOf([groceries, market], onGroceries("none")).sendLists;
    expect(lunchSend(waiting, ["Milk"], memoryOf()).choices).toEqual([market]);
    const inCart = listsOf([groceries, market], onGroceries("some")).sendLists;
    expect(lunchSend(inCart, ["Milk"], memoryOf()).choices).toEqual([groceries, market]);
  });

  it("says which list has it all already", () => {
    const { sendLists } = listsOf([groceries, market], onGroceries("none"));
    expect(lunchSend(sendLists, ["Milk"], memoryOf()).already).toEqual(onGroceries("none"));
  });
});

describe("sending a lunch", () => {
  it("puts its ingredients on the list and remembers that list", () => {
    const { sendLists, sent } = listsOf([groceries, market]);
    const memory = memoryOf(null);
    lunchSend(sendLists, ["Milk", "2 eggs"], memory).send(market);
    expect(sent).toEqual([{ list: "market", lines: ["Milk", "2 eggs"] }]);
    expect(memory.kept).toBe("market");
  });

  it("remembers nothing until a send happens", () => {
    const memory = memoryOf(null);
    lunchSend(listsOf([groceries, market]).sendLists, ["Milk"], memory);
    weekSend(
      listsOf([groceries, market]).sendLists,
      { lunches: [lasagne], weekName: "this week", picked: null },
      memory,
    ).pickOnOpen();
    expect(memory.kept).toBeNull();
  });
});

describe("the list a week's review adds to", () => {
  const week = { lunches: [lasagne], weekName: "this week" };

  it("is the one picked in the review, above all", () => {
    const { sendLists } = listsOf([groceries, market, corner], onGroceries("none"));
    expect(weekSend(sendLists, { ...week, picked: "corner" }, memoryOf("market")).list).toBe(
      corner,
    );
  });

  it("is then the list that has it all, then the one sent to last, then the first", () => {
    const lists = [groceries, market, corner];
    const holding = listsOf(lists, { ...onGroceries("none"), list: corner }).sendLists;
    expect(weekSend(holding, { ...week, picked: null }, memoryOf("market")).list).toBe(corner);
    const { sendLists } = listsOf(lists);
    expect(weekSend(sendLists, { ...week, picked: null }, memoryOf("market")).list).toBe(market);
    expect(weekSend(sendLists, { ...week, picked: "deleted" }, memoryOf(null)).list).toBe(
      groceries,
    );
  });

  it("is kept on opening as the one it would be with nothing picked", () => {
    const lists = [groceries, market];
    for (const holding of [null, onGroceries("none")]) {
      for (const last of [null, "market"]) {
        const { sendLists } = listsOf(lists, holding);
        const send = weekSend(sendLists, { ...week, picked: null }, memoryOf(last));
        expect(send.pickOnOpen()).toBe(send.list?.id);
      }
    }
    // Even while another is picked, opening again starts from the rules
    const { sendLists } = listsOf(lists);
    expect(weekSend(sendLists, { ...week, picked: "market" }, memoryOf()).pickOnOpen()).toBe(
      "groceries",
    );
  });

  it("is none when there are no lists", () => {
    const send = weekSend(listsOf([]).sendLists, { ...week, picked: null }, memoryOf());
    expect(send.list).toBeUndefined();
    expect(send.pickOnOpen()).toBeNull();
  });
});

describe("the week's review rows", () => {
  const send = weekSend(
    listsOf([groceries]).sendLists,
    { lunches: [lasagne, soup, lasagne], weekName: "this week", picked: null },
    memoryOf(),
  );

  it("use the name on the list over the line's own", () => {
    const [row] = send.rows([
      needed({
        key: "onion",
        name: "onions",
        onList: { name: "Onion", checked: false, quantity: null },
      }),
    ]);
    expect(row?.name).toBe("Onion");
    expect(send.rows([needed({ key: "rice", name: "Rice" })])[0]?.name).toBe("Rice");
  });

  it("show what's waiting there, and what's in the cart with its amount", () => {
    const [waiting, ticked, missing] = send.rows([
      needed({ key: "a", onList: { name: "A", checked: false, quantity: "2" } }),
      needed({ key: "b", onList: { name: "B", checked: true, quantity: "3" } }),
      needed({ key: "c" }),
    ]);
    expect(waiting).toMatchObject({ there: true, tickedOff: null });
    expect(ticked).toMatchObject({ there: false, tickedOff: { amount: "3" } });
    expect(missing).toMatchObject({ there: false, tickedOff: null });
  });

  it("name each lunch asking for a thing once, even when it's planned twice", () => {
    const rows = send.rows([
      needed({ key: "onion", lines: ["2 onions"] }),
      needed({ key: "onions", lines: ["2 onions", "Onion"] }),
      needed({ key: "rice", lines: ["Rice"] }),
    ]);
    expect(rows.map((row) => row.meals)).toEqual(["Lasagne", "Lasagne, Soup", ""]);
  });

  it("carry the amount needed and any mismatch", () => {
    const mismatch = { listed: "1", needed: "2" };
    expect(send.rows([needed({ key: "onion", needed: "2", mismatch })])[0]).toMatchObject({
      amount: "2",
      mismatch,
    });
  });
});

describe("sending a week", () => {
  it("sends only the lines of what was chosen, and remembers the list", () => {
    const { sendLists, sent } = listsOf([groceries, market]);
    const memory = memoryOf(null);
    const send = weekSend(
      sendLists,
      { lunches: [lasagne, soup], weekName: "this week", picked: "market" },
      memory,
    );
    send.send(new Set(["onion", "rice"]), [
      needed({ key: "onion", lines: ["2 onions", "Onion"] }),
      needed({ key: "mince", lines: ["Mince"] }),
      needed({ key: "rice", lines: ["Rice"] }),
    ]);
    expect(sent).toEqual([{ list: "market", lines: ["2 onions", "Onion", "Rice"] }]);
    expect(memory.kept).toBe("market");
  });
});

/** What the week's row says for `lunchCount` lunches */
function weekRow(lunchCount: number, holding: AlreadyOn | null) {
  const lunches = Array.from({ length: lunchCount }, () => lasagne);
  const { sendLists } = listsOf([groceries, market], holding);
  return weekSend(sendLists, { lunches, weekName: "this week", picked: null }, memoryOf()).row;
}

describe("what the week's row says", () => {
  it("counts the lunches while something's still to send", () => {
    expect(weekRow(1, null)).toEqual({ tone: "accent", sub: "Ingredients for 1 lunch" });
    expect(weekRow(2, null)).toEqual({ tone: "accent", sub: "Ingredients for 2 lunches" });
  });

  it("says where it all is once it's there", () => {
    expect(weekRow(2, onGroceries("none"))).toEqual({
      tone: "plain",
      sub: "Everything's on Groceries",
    });
    expect(weekRow(2, onGroceries("some")).sub).toBe("Everything's on Groceries or in the cart");
    expect(weekRow(2, onGroceries("all")).sub).toBe("Everything's in the cart");
  });

  it("says how many amounts to check", () => {
    expect(weekRow(2, onGroceries("none", ["a"])).sub).toBe(
      "Everything's on Groceries, 1 amount to check",
    );
    expect(weekRow(2, onGroceries("none", ["a", "b"])).sub).toBe(
      "Everything's on Groceries, 2 amounts to check",
    );
  });

  it("titles the review with the week", () => {
    const { sendLists } = listsOf([groceries]);
    expect(
      weekSend(sendLists, { lunches: [lasagne], weekName: "this week", picked: null }, memoryOf())
        .title,
    ).toBe("Shop for this week");
  });
});
