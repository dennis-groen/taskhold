import { useQuery } from "@tanstack/react-query";
import { createFileRoute, getRouteApi } from "@tanstack/react-router";
import { useState } from "react";

import { BasketIcon } from "@/components/icons.ts";
import { Group } from "@/components/layout/Group.tsx";
import { SettingButton } from "@/components/layout/SettingRow.tsx";
import { MealsPage } from "@/features/meals/components/MealsPage.tsx";
import { ShopWeekSheet } from "@/features/meals/components/ShopWeekSheet.tsx";
import {
  lastSentFirst,
  weekSend,
  type SendLists,
  type ShopMeal,
} from "@/features/meals/meal-send.ts";
import { shownWeek } from "@/features/meals/meal-week.ts";
import { mealsQuery } from "@/features/meals/meals.queries.ts";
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
  const sendLists: SendLists = {
    lists: lists.map((list) => ({ id: list.id, name: list.name })),
    holding: (lines) => listHolding(lines, lastSentFirst(listsWithItems)),
    send: (list, lines) => sendLines({ listId: list.id, listName: list.name, lines }),
  };

  return (
    <MealsPage
      week={week}
      day={day}
      planning={search.plan === true}
      members={household.members}
      sendLists={sendLists}
      renderShopForWeek={(lunches, weekName) =>
        sendLists.lists.length > 0 && (
          <ShopForWeek lunches={lunches} weekName={weekName} sendLists={sendLists} />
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
  sendLists,
}: {
  lunches: ShopMeal[];
  weekName: string;
  sendLists: SendLists;
}) {
  const [open, setOpen] = useState(false);
  const [visit, setVisit] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const week = weekSend(sendLists, { lunches, weekName, picked });
  const { list } = week;
  const { data } = useQuery({ ...listQuery(list?.id ?? ""), enabled: open && list !== undefined });
  if (!list) return null;

  const needed = neededItems(
    lunches.flatMap((lunch) => lunch.ingredients),
    data?.items ?? [],
  );
  return (
    <>
      <Group>
        <SettingButton
          icon={BasketIcon}
          title={week.title}
          tone={week.row.tone}
          sub={week.row.sub}
          onClick={() => {
            setPicked(week.pickOnOpen());
            setVisit(visit + 1);
            setOpen(true);
          }}
        />
      </Group>
      <ShopWeekSheet
        open={open}
        visit={visit}
        title={week.title}
        onClose={() => setOpen(false)}
        lists={sendLists.lists}
        list={list}
        onList={({ id }) => setPicked(id)}
        items={week.rows(needed)}
        onSend={(keys) => {
          week.send(keys, needed);
          setOpen(false);
        }}
      />
    </>
  );
}
