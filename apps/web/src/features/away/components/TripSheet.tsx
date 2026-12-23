import { useId, useRef, useState, type FormEvent, type RefObject } from "react";

import { DateField } from "@/components/DateField.tsx";
import { FieldError } from "@/components/FieldError.tsx";
import { SuitcaseRollingIcon } from "@/components/icons.ts";
import {
  Sheet,
  SHEET_BODY,
  SheetContent,
  SheetEyebrow,
  SheetHeader,
} from "@/components/layout/Sheet.tsx";
import { UserAvatar } from "@/components/UserAvatar.tsx";
import { Button } from "@/components/ui/button";
import { DrawerDescription, DrawerTitle } from "@/components/ui/drawer";
import { Label } from "@/components/ui/label";
import { daysBetween, shortDate } from "@/lib/dates.ts";
import { formFocusTarget } from "@/lib/form-focus.ts";
import { youOrFirstName } from "@/lib/shared-with.ts";
import { useFieldErrors, type FieldErrors } from "@/lib/use-field-errors.ts";
import { cn } from "cn";

import { homeDay, isUnderWay, tripHeadline, whatWaits } from "../away-text.ts";
import type { Trip, TripInput } from "../away.api.ts";
import { useAwayCommands } from "../away.hooks.ts";
import { whatsWrong, type TripField } from "../trip-rules.ts";

export type Member = { id: string; name: string; image: string | null };

/**
 * Plans time away, or changes it: the first and last day away and who's going, with what that does
 * to the chores said as it's picked. A trip under way can be ended ("I'm home"), one still to come
 * called off. `trip` is "new" to plan one; null keeps the sheet closed.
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
    <Sheet open={trip !== null} onOpenChange={(open) => !open && onClose()}>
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
    </Sheet>
  );
}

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
  const [firstDay, setFirstDay] = useState(trip?.firstDay ?? today);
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
      <SheetEyebrow icon={SuitcaseRollingIcon}>Time away</SheetEyebrow>
      <SheetHeader className="pt-1 pb-0">
        <DrawerTitle className="text-[1.75rem] leading-[1.1]">
          {trip ? tripHeadline(trip, members, viewerId, today) : "When are you away?"}
        </DrawerTitle>
        <DrawerDescription className="sr-only">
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
                  {...errors.describe("who")}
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

        {/* Said as people are picked, so it's always there to be read out */}
        <p
          aria-live="polite"
          // sr-only rather than hidden while empty, so the first thing said in it is read out
          className={cn(
            memberIds.length > 0 ? "rounded-xl bg-muted px-4 py-3 text-sm text-pretty" : "sr-only",
          )}
        >
          {memberIds.length > 0 && whatWaits(memberIds, members, viewerId)}
        </p>

        <FormActions
          trip={trip}
          underWay={underWay}
          today={today}
          viewerId={viewerId}
          onDone={onDone}
        />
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
  const problem = errors.messageFor("firstDay") ?? errors.messageFor("lastDay");
  return (
    <div className="flex flex-col gap-2">
      <div className="grid grid-cols-2 gap-3">
        {underWay ? (
          // Days gone by can't change; I'm home ends it
          <dl className="flex min-w-0 flex-col gap-2">
            <dt className="text-sm leading-none font-semibold">First day away</dt>
            <dd className="flex h-12 items-center text-base text-muted-foreground tabular-nums">
              {shortDate(firstDay)}
            </dd>
          </dl>
        ) : (
          <div className="flex min-w-0 flex-col gap-2">
            <Label htmlFor={ids.first}>First day away</Label>
            <DateField
              id={ids.first}
              name="firstDay"
              value={firstDay || null}
              today={today}
              min={today}
              onChange={(picked) => {
                const first = picked ?? "";
                // The last day follows when it would be before the first
                onChange({
                  firstDay: first,
                  lastDay: lastDay && first > lastDay ? first : lastDay,
                });
              }}
              {...errors.describe("firstDay")}
            />
          </div>
        )}
        <div className="flex min-w-0 flex-col gap-2">
          <Label htmlFor={ids.last}>Last day away</Label>
          <DateField
            id={ids.last}
            name="lastDay"
            value={lastDay || null}
            today={today}
            min={firstDay || today}
            onChange={(picked) => onChange({ firstDay, lastDay: picked ?? "" })}
            {...errors.describe("lastDay")}
            // The day home is read with the last day, after any message about it
            aria-describedby={[errors.describe("lastDay")["aria-describedby"], ids.home]
              .filter(Boolean)
              .join(" ")}
          />
        </div>
      </div>
      <FieldError error={problem} />
      {/* What's wrong says what to pick, so the hint isn't there to say it twice */}
      {(days > 0 || !problem) && (
        <p id={ids.home} className="text-sm text-muted-foreground">
          {days > 0
            ? `Home again ${shortDate(homeDay({ lastDay }))} · ${days === 1 ? "1 day" : `${days} days`} away`
            : "Pick the first and last day you're away."}
        </p>
      )}
    </div>
  );
}

/** Save, and for a trip already set, the ways to end it */
function FormActions({
  trip,
  underWay,
  today,
  viewerId,
  onDone,
}: {
  trip: Trip | null;
  underWay: boolean;
  today: string;
  viewerId: string;
  onDone: () => void;
}) {
  const commands = useAwayCommands();
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" size="xl" className="flex-1">
          {trip ? "Save" : "Plan time away"}
        </Button>
        {trip && (
          <EndButton
            trip={trip}
            underWay={underWay}
            today={today}
            viewerId={viewerId}
            onDone={onDone}
          />
        )}
      </div>
      {trip && underWay && trip.memberIds.length > 1 && (
        <Button
          type="button"
          variant="ghost"
          size="lg"
          className="-mt-3 self-center"
          onClick={() => {
            commands.comeHome(trip.id, today);
            onDone();
          }}
        >
          We're all home
        </Button>
      )}
    </>
  );
}

/**
 * Under way: I'm home, which ends it today for the viewer (the others stay away; We're all home
 * ends it for all). Still to come: call it off, for everyone on it (one person not going unticks
 * themselves). Both with Undo.
 */
function EndButton({
  trip,
  underWay,
  today,
  viewerId,
  onDone,
}: {
  trip: Trip;
  underWay: boolean;
  today: string;
  viewerId: string;
  onDone: () => void;
}) {
  const commands = useAwayCommands();
  return underWay ? (
    <Button
      type="button"
      variant="outline"
      size="xl"
      onClick={() => {
        if (trip.memberIds.length > 1) commands.comeHomeAlone(trip.id, today, viewerId);
        else commands.comeHome(trip.id, today);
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
      {trip.memberIds.length > 1 ? "Call it off for everyone" : "Call it off"}
    </Button>
  );
}
