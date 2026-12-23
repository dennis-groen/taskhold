import { useQuery } from "@tanstack/react-query";
import { createFileRoute, getRouteApi } from "@tanstack/react-router";
import { useState } from "react";

import { BasketIcon } from "@/components/icons.ts";
import { Group } from "@/components/layout/Group.tsx";
import { SettingButton } from "@/components/layout/SettingRow.tsx";
import { MealsPage } from "@/features/meals/components/MealsPage.tsx";
import { alreadyText, type AlreadyOn } from "@/features/meals/already-on.ts";
import type { SendToList } from "@/features/meals/components/MealSheet.tsx";
import { ShopWeekSheet } from "@/features/meals/components/ShopWeekSheet.tsx";
import { lastListFirst, rememberList, sendTarget } from "@/features/meals/last-list.ts";
import { shownWeek } from "@/features/meals/meal-week.ts";
import { mealsQuery } from "@/features/meals/meals.queries.ts";
import { mealsAskingFor, type ShopMeal } from "@/features/meals/week-shop.ts";
import { listHolding, neededItems } from "@/features/shopping/send-lines.ts";
import { useListsWithItems, useSendLines } from "@/features/shopping/shopping.hooks.ts";
import { listQuery, listsQuery } from "@/features/shopping/shopping.queries.ts";
import { today } from "@/lib/dates.ts";

const householdRoute = getRouteApi("/_household");

/** A day in the page's address, "2026-12-03", or nothing */
function dayParam(value: unknown): string | undefined {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/u.test(value)) return undefined;
  try {
    return Temporal.PlainDate.from(value).toString();
  } catch {
    return undefined;
  }
}

export const Route = createFileRoute("/_household/meals/")({
  validateSearch: (search): { week?: string; day?: string; plan?: true } => ({
    week: dayParam(search.week),
    day: dayParam(search.day),
    // The planning sheet is open, from the dock or an empty day
    plan: search.plan === true || search.plan === "true" ? true : undefined,
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(mealsQuery()),
  component: MealsRoute,
});

// Meals and shopping meet here: a lunch's ingredients, or a whole week's, go on a shopping list
function MealsRoute() {
  const household = householdRoute.useLoaderData();
  const { user } = householdRoute.useRouteContext();
  const search = Route.useSearch();
  const { data: meals } = useQuery(mealsQuery());
  const plannedDays = meals?.plannedMeals.map((planned) => planned.day) ?? [];
  const { week, day } = shownWeek(search, today(), plannedDays);
  const navigate = Route.useNavigate();
  const { data: lists = [] } = useQuery(listsQuery());
  const sendLines = useSendLines(user);
  const listsWithItems = useListsWithItems(lists);
  const sendToList: SendToList = {
    lists: lists.map((list) => ({ id: list.id, name: list.name })),
    send: (list, lines) => sendLines({ listId: list.id, listName: list.name, lines }),
    alreadyOn: (lines) => listHolding(lines, lastListFirst(listsWithItems)),
  };

  return (
    <MealsPage
      week={week}
      day={day}
      planning={search.plan === true}
      members={household.members}
      sendToList={sendToList}
      renderShopForWeek={(lunches, weekName) =>
        sendToList.lists.length > 0 && (
          <ShopForWeek lunches={lunches} weekName={weekName} sendToList={sendToList} />
        )
      }
      onSearch={(next) => void navigate({ search: next, replace: true })}
    />
  );
}

/** The row under the week that opens its lunches' ingredients, held against a shopping list */
function ShopForWeek({
  lunches,
  weekName,
  sendToList: { lists, send, alreadyOn },
}: {
  lunches: ShopMeal[];
  weekName: string;
  sendToList: SendToList;
}) {
  const [open, setOpen] = useState(false);
  const [visit, setVisit] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const lines = lunches.flatMap((lunch) => lunch.ingredients);
  const already = alreadyOn(lines);
  const list =
    lists.find(({ id }) => id === picked) ?? already?.list ?? sendTarget(lists) ?? lists[0];
  const { data } = useQuery({ ...listQuery(list?.id ?? ""), enabled: open && list !== undefined });
  if (!list) return null;

  const needed = neededItems(lines, data?.items ?? []);
  const title = `Shop for ${weekName}`;
  return (
    <>
      <Group>
        <SettingButton
          icon={BasketIcon}
          title={title}
          tone={already ? "plain" : "accent"}
          sub={already ? alreadySub(already) : lunchCount(lunches.length)}
          onClick={() => {
            // Kept while the review is open, whatever a housemate ticks off meanwhile
            setPicked((already?.list ?? sendTarget(lists) ?? lists[0])?.id ?? null);
            setVisit(visit + 1);
            setOpen(true);
          }}
        />
      </Group>
      <ShopWeekSheet
        open={open}
        visit={visit}
        title={title}
        onClose={() => setOpen(false)}
        lists={lists}
        list={list}
        onList={({ id }) => setPicked(id)}
        items={needed.map((item) => ({
          key: item.key,
          name: item.onList?.name ?? item.name,
          amount: item.needed,
          meals: mealsAskingFor(item.lines, lunches),
          there: item.onList?.checked === false,
          tickedOff: item.onList?.checked ? { amount: item.onList.quantity } : null,
          mismatch: item.mismatch,
        }))}
        onSend={(keys) => {
          rememberList(list.id);
          send(
            list,
            needed.flatMap((item) => (keys.has(item.key) ? item.lines : [])),
          );
          setOpen(false);
        }}
      />
    </>
  );
}

/** "Everything's on Groceries", and how many amounts there fall short */
function alreadySub(already: AlreadyOn): string {
  const everything = alreadyText(already);
  const { short } = already;
  if (short.length === 0) return everything;
  return `${everything}, ${short.length === 1 ? "1 amount" : `${short.length} amounts`} to check`;
}

function lunchCount(count: number): string {
  return `Ingredients for ${count === 1 ? "1 lunch" : `${count} lunches`}`;
}
