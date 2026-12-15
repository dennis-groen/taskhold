import { useId, useRef, useState, type FormEvent, type RefObject } from "react";

import { FieldError } from "@/components/FieldError.tsx";
import { SuitcaseRollingIcon } from "@/components/icons.ts";
import { SHEET_BODY, SheetContent, SheetEyebrow, SheetHeader } from "@/components/layout/Sheet.tsx";
import { UserAvatar } from "@/components/UserAvatar.tsx";
import { Button } from "@/components/ui/button";
import { Drawer, DrawerDescription, DrawerTitle } from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { daysBetween, shortDate } from "@/lib/dates.ts";
import { formFocusTarget } from "@/lib/form-focus.ts";
import { firstName, youOrFirstName } from "@/lib/shared-with.ts";
import { useFieldErrors, type FieldErrors, type FieldProblem } from "@/lib/use-field-errors.ts";
import { cn } from "cn";

import { homeDay, isUnderWay, tripHeadline, whatWaits } from "../away-text.ts";
import type { Trip, TripInput } from "../away.api.ts";
import { useAwayCommands } from "../away.hooks.ts";

export type Member = { id: string; name: string; image: string | null };

/** The longest time away the API takes */
const MAX_DAYS = 366;

/**
 * Plans time away, or changes it: the first and last day away and who's going, with what that does
 * to the chores said as it's picked. A trip under way can be ended ("I'm home"), one still to come
 * cancelled. `trip` is "new" to plan one; null keeps the sheet closed.
 */
export function TripSheet({
  trip,
  trips,
  members,
  viewerId,
  today,
  onClose,
}: {
  trip: Trip | "new" | null;
  /** All the household's trips, to catch someone being away twice */
  trips: Trip[];
  members: Member[];
  viewerId: string;
  today: string;
  onClose: () => void;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  return (
    <Drawer open={trip !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent
        // Picking days and people is tapping, not typing: on a phone the keyboard stays down
        initialFocus={(openedBy) =>
          formFocusTarget(formRef.current, { forTyping: false, openedBy })
        }
      >
        {trip !== null && (
          <TripForm
            // Fresh state for each trip
            key={trip === "new" ? "new" : trip.id}
            trip={trip === "new" ? null : trip}
            trips={trips}
            members={members}
            viewerId={viewerId}
            today={today}
            formRef={formRef}
            onDone={onClose}
          />
        )}
      </SheetContent>
    </Drawer>
  );
}

type TripField = "firstDay" | "lastDay" | "who";

function TripForm({
  trip,
  trips,
  members,
  viewerId,
  today,
  formRef,
  onDone,
}: {
  trip: Trip | null;
  trips: Trip[];
  members: Member[];
  viewerId: string;
  today: string;
  formRef: RefObject<HTMLFormElement | null>;
  onDone: () => void;
}) {
  const commands = useAwayCommands();
  const [firstDay, setFirstDay] = useState(trip?.firstDay ?? "");
  const [lastDay, setLastDay] = useState(trip?.lastDay ?? "");
  const [memberIds, setMemberIds] = useState(trip?.memberIds ?? [viewerId]);
  const errors = useFieldErrors<TripField>();
  const underWay = trip !== null && isUnderWay(trip, today);
  const input: TripInput = { firstDay, lastDay, memberIds };

  function toggle(memberId: string) {
    setMemberIds((now) =>
      now.includes(memberId) ? now.filter((id) => id !== memberId) : [...now, memberId],
    );
    errors.clear();
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const problem = whatsWrong(input, { trip, trips, members, viewerId, today });
    if (problem) {
      errors.show(problem, event.currentTarget.querySelector(`[name="${problem.field}"]`));
      return;
    }
    // Shows straight away; a failure shows as a notice (away.changes.ts)
    if (trip) commands.change(trip.id, input);
    else commands.plan(input);
    onDone();
  }

  return (
    <>
      <SheetEyebrow icon={SuitcaseRollingIcon}>
        {trip ? "Time away · shared" : "Plan time away"}
      </SheetEyebrow>
      <SheetHeader className="pt-1 pb-0">
        <DrawerTitle className="text-[1.75rem] leading-[1.1]">
          {trip ? tripHeadline(trip, members, viewerId, today) : "When are you away?"}
        </DrawerTitle>
        <DrawerDescription className="text-sm text-muted-foreground">
          Chores wait for whoever is away, and reminders stop until they're home.
        </DrawerDescription>
      </SheetHeader>

      <form
        ref={formRef}
        tabIndex={-1}
        noValidate
        onSubmit={submit}
        className={cn("flex flex-col gap-6 overflow-y-auto outline-none", SHEET_BODY)}
      >
        <DaysFields
          firstDay={firstDay}
          lastDay={lastDay}
          today={today}
          underWay={underWay}
          errors={errors}
          onChange={(days) => {
            setFirstDay(days.firstDay);
            setLastDay(days.lastDay);
            errors.clear();
          }}
        />

        {members.length > 1 && (
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 text-sm font-semibold">Who's going</legend>
            <div className="flex flex-wrap gap-2">
              {members.map((member) => (
                <Button
                  key={member.id}
                  type="button"
                  name="who"
                  variant="chip"
                  aria-pressed={memberIds.includes(member.id)}
                  onClick={() => toggle(member.id)}
                  className="has-data-[slot=avatar]:pl-1.5"
                >
                  <UserAvatar name={member.name} image={member.image} size="sm" />
                  {youOrFirstName(member, viewerId)}
                </Button>
              ))}
            </div>
            <FieldError error={errors.messageFor("who")} />
          </fieldset>
        )}

        {memberIds.length > 0 && (
          <p className="rounded-xl bg-muted px-4 py-3 text-sm text-pretty">
            {whatWaits(memberIds, members, viewerId)}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" size="xl" className="flex-1">
            {trip ? "Save" : "Plan time away"}
          </Button>
          {trip && <EndButton trip={trip} underWay={underWay} today={today} onDone={onDone} />}
        </div>
      </form>
    </>
  );
}

/** The first and last day away, and the day home they make */
function DaysFields({
  firstDay,
  lastDay,
  today,
  underWay,
  errors,
  onChange,
}: {
  firstDay: string;
  lastDay: string;
  today: string;
  underWay: boolean;
  errors: FieldErrors<TripField>;
  onChange: (days: { firstDay: string; lastDay: string }) => void;
}) {
  const ids = { first: useId(), last: useId(), home: useId() };
  const days = firstDay && lastDay && lastDay >= firstDay ? daysBetween(firstDay, lastDay) + 1 : 0;
  return (
    <div className="flex flex-col gap-2">
      <div className="grid grid-cols-2 gap-3">
        <div className="flex min-w-0 flex-col gap-2">
          <Label htmlFor={ids.first}>First day away</Label>
          <Input
            id={ids.first}
            name="firstDay"
            type="date"
            value={firstDay}
            min={underWay ? undefined : today}
            // Days gone by can't change; I'm home ends it
            disabled={underWay}
            onChange={(event) => {
              const first = event.target.value;
              // The last day follows when it would be before the first
              onChange({ firstDay: first, lastDay: !lastDay || first > lastDay ? first : lastDay });
            }}
            {...errors.describe("firstDay")}
            className="h-12 rounded-xl px-3 text-base tabular-nums md:text-base"
          />
        </div>
        <div className="flex min-w-0 flex-col gap-2">
          <Label htmlFor={ids.last}>Last day away</Label>
          <Input
            id={ids.last}
            name="lastDay"
            type="date"
            value={lastDay}
            min={firstDay || today}
            onChange={(event) => onChange({ firstDay, lastDay: event.target.value })}
            {...errors.describe("lastDay")}
            className="h-12 rounded-xl px-3 text-base tabular-nums md:text-base"
          />
        </div>
      </div>
      <FieldError error={errors.messageFor("firstDay") ?? errors.messageFor("lastDay")} />
      <p id={ids.home} aria-live="polite" className="text-sm text-muted-foreground">
        {days > 0
          ? `Home again ${shortDate(homeDay({ lastDay }))} · ${days === 1 ? "1 day" : `${days} days`} away`
          : "Pick the first and last day you're away."}
      </p>
    </div>
  );
}

/** Under way: I'm home, which ends it today. Still to come: cancel it. Both with Undo. */
function EndButton({
  trip,
  underWay,
  today,
  onDone,
}: {
  trip: Trip;
  underWay: boolean;
  today: string;
  onDone: () => void;
}) {
  const commands = useAwayCommands();
  return underWay ? (
    <Button
      type="button"
      variant="outline"
      size="xl"
      onClick={() => {
        commands.comeHome(trip.id, today);
        onDone();
      }}
    >
      I'm home
    </Button>
  ) : (
    <Button
      type="button"
      variant="destructive-ghost"
      size="xl"
      onClick={() => {
        commands.cancel(trip.id);
        onDone();
      }}
    >
      Cancel it
    </Button>
  );
}

/**
 * Why the trip can't be saved yet, or null. Checked here, with the same rules the API has, so the
 * message sits with the field rather than in a notice after the sheet has closed.
 */
function whatsWrong(
  input: TripInput,
  {
    trip,
    trips,
    members,
    viewerId,
    today,
  }: { trip: Trip | null; trips: Trip[]; members: Member[]; viewerId: string; today: string },
): FieldProblem<TripField> | null {
  const { firstDay, lastDay, memberIds } = input;
  if (!firstDay) return { field: "firstDay", message: "Pick the first day you're away." };
  if (!lastDay) return { field: "lastDay", message: "Pick the last day you're away." };
  if (firstDay < today && firstDay !== trip?.firstDay) {
    return { field: "firstDay", message: "Pick a first day from today on." };
  }
  if (lastDay < today) return { field: "lastDay", message: "Pick a last day from today on." };
  if (lastDay < firstDay) {
    return { field: "lastDay", message: "The last day can't be before the first." };
  }
  if (daysBetween(firstDay, lastDay) >= MAX_DAYS) {
    return { field: "lastDay", message: "Time away can last a year at most." };
  }
  if (memberIds.length === 0) return { field: "who", message: "Pick who's going." };
  if (!trip && !memberIds.includes(viewerId)) {
    return { field: "who", message: "Put yourself on it: everyone plans their own time away." };
  }
  const clash = trips.find(
    (other) =>
      other.id !== trip?.id &&
      other.firstDay <= lastDay &&
      firstDay <= other.lastDay &&
      other.memberIds.some((id) => memberIds.includes(id)),
  );
  if (clash) {
    const who = members.find(
      (member) => clash.memberIds.includes(member.id) && memberIds.includes(member.id),
    );
    const name = !who || who.id === viewerId ? "You're" : `${firstName(who.name)} is`;
    return { field: "firstDay", message: `${name} already away on some of those days.` };
  }
  return null;
}
