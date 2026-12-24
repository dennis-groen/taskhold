import { useQuery } from "@tanstack/react-query";
import { useId, useState } from "react";

import {
  ArrowClockwiseIcon,
  BellIcon,
  BasketIcon,
  BellSlashIcon,
  ClockIcon,
  PaperPlaneTiltIcon,
} from "@/components/icons.ts";
import { Group, GroupHeading } from "@/components/layout/Group.tsx";
import { OfflineNote } from "@/components/layout/OfflineNote.tsx";
import { SettingButton, SettingRow } from "@/components/layout/SettingRow.tsx";
import { GroupNote } from "@/components/layout/SettingsPage.tsx";
import { Sheet, SHEET_BODY, SheetContent, SheetEyebrow } from "@/components/layout/Sheet.tsx";
import { Button } from "@/components/ui/button";
import { DrawerDescription, DrawerTitle } from "@/components/ui/drawer";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { cn } from "cn";

import { InstallSteps } from "./InstallSteps.tsx";
import { NoReminders } from "./NoReminders.tsx";
import { ReminderSample, type ReminderPreview } from "./ReminderSample.tsx";
import type { ReminderStatus } from "../reminders.api.ts";
import { useDeviceReminders, useReminderSettings, type DeviceState } from "../reminders.hooks.ts";
import { reminderStatusQuery } from "../reminders.queries.ts";

/**
 * The Notifications page's body, with its loading, offline and unavailable states. The rows: the
 * switch for this phone, which notifications, the time, and Send a test. Turning it on the first
 * time explains it with a sample before the phone asks; on an iPhone outside the Home Screen it
 * explains how to install first.
 */
export function ChoreReminders({ preview }: { preview: ReminderPreview | null }) {
  const { data: status, isError, fetchStatus, refetch } = useQuery(reminderStatusQuery());

  if (!status) {
    // A query made offline waits rather than fails
    if (fetchStatus === "paused") {
      return (
        <OfflineNote className="mt-2">
          You're offline. Notification settings come back once you're connected.
        </OfflineNote>
      );
    }
    return (
      <Group className="mt-2">
        {isError ? (
          <SettingButton
            icon={ArrowClockwiseIcon}
            tone="plain"
            title="Try again"
            sub="Couldn't load your notification settings."
            onClick={() => void refetch()}
          />
        ) : (
          <SettingRow icon={BellIcon} title="Notifications on this device" end={<Spinner />} />
        )}
      </Group>
    );
  }

  if (!status.available) {
    return <NoReminders why="not-set-up" preview={preview} />;
  }

  return (
    <ReminderSettings publicKey={status.publicKey} settings={status.settings} preview={preview} />
  );
}

type Sheet = "install" | "ask" | null;

function ReminderSettings({
  publicKey,
  settings,
  preview,
}: {
  publicKey: string | null;
  settings: Settings | null;
  preview: ReminderPreview | null;
}) {
  const device = useDeviceReminders(publicKey);
  const writes = useReminderSettings();
  const switchId = useId();
  const [pending, setPending] = useState(false);
  // Where the phone's switch is headed while that's saved, so a tap shows at once. Turning on can
  // take a second or two (the push service, then the API), and a switch that sat still read as a
  // missed tap: the second tap turned it straight off again.
  const [turning, setTurning] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<string | null>(null);
  const [sheet, setSheet] = useState<Sheet>(null);
  const time = settings?.remindAt ?? "8:00";

  // Each write throws an Error that says what to tell the person
  async function run(action: () => Promise<unknown>) {
    setPending(true);
    setError(null);
    await action()
      .catch((err: unknown) => setError(err instanceof Error ? err.message : String(err)))
      .finally(() => setPending(false));
  }

  async function switchDevice(next: boolean, action: () => Promise<unknown>) {
    setTurning(next);
    await run(action);
    setTurning(null);
  }

  function flip(checked: boolean) {
    const tap = checked ? device.firstTap() : null;
    if (tap === "install" || tap === "ask") setSheet(tap);
    else void switchDevice(checked, checked ? device.turnOn : device.turnOff);
  }

  const on = device.state === "on";
  const blocked = device.state === "blocked";

  if (device.state === "unsupported") {
    return <NoReminders why="browser" preview={preview} />;
  }

  return (
    <>
      <Group className="mt-2">
        <SettingRow
          icon={blocked ? BellSlashIcon : BellIcon}
          tone={blocked ? "muted" : undefined}
          title="Notifications on this device"
          sub={deviceSub(device.state, time)}
          htmlFor={switchId}
          end={
            device.state === "loading" ? (
              <Spinner />
            ) : (
              <Switch
                id={switchId}
                checked={turning ?? on}
                disabled={pending || blocked}
                onCheckedChange={flip}
              />
            )
          }
        />

        {blocked && <BlockedNote />}

        {on && settings && (
          <ReminderChoices
            settings={settings}
            pending={pending}
            testResult={testResult}
            onChoice={(changes) => void run(() => writes.saveChoice(changes))}
            onTime={(value) => void run(() => writes.saveTime(value))}
            onTest={() => void run(async () => setTestResult(await writes.sendTest()))}
          />
        )}

        {error && (
          <p role="alert" className="px-4 py-3 text-sm text-destructive">
            {error}
          </p>
        )}
      </Group>
      <GroupNote>
        Turn notifications on separately on each phone or browser. Which ones you get and the
        reminder time are the same on all of them.
      </GroupNote>
      <SampleBeforeOn state={device.state} time={time} preview={preview} />

      <Sheet open={sheet !== null} onOpenChange={(open) => !open && setSheet(null)}>
        <SheetContent>
          <SheetEyebrow icon={BellIcon}>Notifications</SheetEyebrow>
          {sheet === "install" ? (
            <InstallFirst />
          ) : (
            <AskFirst
              time={time}
              preview={preview}
              onTurnOn={() => {
                setSheet(null);
                void switchDevice(true, device.turnOn);
              }}
              onNotNow={() => setSheet(null)}
            />
          )}
        </SheetContent>
      </Sheet>
    </>
  );
}

/** While reminders are off here: what turning them on would bring */
function SampleBeforeOn({
  state,
  time,
  preview,
}: {
  state: DeviceState;
  time: string;
  preview: ReminderPreview | null;
}) {
  if (state !== "off" && state !== "needs-install") return null;
  return (
    <section>
      <GroupHeading>{preview ? "Today's would say" : "What one looks like"}</GroupHeading>
      <ReminderSample time={time} preview={preview} />
    </section>
  );
}

/** The line under the phone's switch */
function deviceSub(state: DeviceState, time: string): string | undefined {
  if (state === "blocked") return "Blocked in this device's settings";
  if (state === "on") return undefined;
  return `${time}, when chores or to-dos are due`;
}

function BlockedNote() {
  return (
    <div className="mx-4 my-2 rounded-2xl bg-destructive/8 px-4 py-3 text-sm">
      <b className="block font-[700]">Notifications are blocked for taskhold</b>
      <p className="mt-1 text-pretty text-muted-foreground">
        This device said no when we asked, so taskhold can't ask again. Allow notifications for
        taskhold in your phone's or browser's settings, then come back here.
      </p>
    </div>
  );
}

type Settings = NonNullable<ReminderStatus["settings"]>;

/** Once this phone is on: which notifications, the time, and Send a test */
function ReminderChoices({
  settings,
  pending,
  testResult,
  onChoice,
  onTime,
  onTest,
}: {
  settings: Settings;
  pending: boolean;
  testResult: string | null;
  onChoice: (changes: { dailySummary: boolean } | { shoppingTrips: boolean }) => void;
  onTime: (value: string) => void;
  onTest: () => void;
}) {
  const timeId = useId();
  const dailyId = useId();
  const shoppingId = useId();
  return (
    <>
      <SettingRow
        icon={BellIcon}
        title="Daily reminder"
        sub="Your chores, Anyone's, and your to-dos"
        htmlFor={dailyId}
        end={
          <Switch
            id={dailyId}
            checked={settings.dailySummary}
            disabled={pending}
            onCheckedChange={(checked) => onChoice({ dailySummary: checked })}
          />
        }
      />
      {settings.dailySummary && (
        <SettingRow
          icon={ClockIcon}
          title="Reminder time"
          sub="Same on all your devices"
          htmlFor={timeId}
          end={
            <input
              id={timeId}
              key={settings.remindAt}
              type="time"
              required
              defaultValue={settings.remindAt}
              disabled={pending}
              className="h-11 rounded-xl bg-muted px-3 text-base font-[650] tabular-nums outline-none focus-visible:ring-3 focus-visible:ring-ring/80"
              onBlur={(event) => onTime(event.currentTarget.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") onTime(event.currentTarget.value);
              }}
            />
          }
        />
      )}
      <SettingRow
        icon={BasketIcon}
        title="When someone goes shopping"
        sub="Who's going, what's added while you're out, and how it went"
        htmlFor={shoppingId}
        end={
          <Switch
            id={shoppingId}
            checked={settings.shoppingTrips}
            disabled={pending}
            onCheckedChange={(checked) => onChoice({ shoppingTrips: checked })}
          />
        }
      />
      <SettingButton
        icon={PaperPlaneTiltIcon}
        title="Send a test"
        liveSub
        sub={testResult ?? "Arrives on every device with notifications on"}
        disabled={pending}
        onClick={onTest}
      />
    </>
  );
}

const TITLE = "text-[1.75rem] leading-[1.08] font-[850] tracking-[-0.02em] [font-stretch:118%]";

/** iPhone and iPad only notify from the Home Screen: three steps to get there */
function InstallFirst() {
  return (
    <div className={cn(SHEET_BODY, "pt-1")}>
      <DrawerTitle className={TITLE}>Add taskhold to your Home Screen first</DrawerTitle>
      <DrawerDescription className="mt-2 text-[0.9375rem] text-muted-foreground">
        iPhone only sends notifications to web apps on the Home Screen. It takes three taps.
      </DrawerDescription>
      <div className="mt-4 border-t border-border">
        <InstallSteps />
      </div>
    </div>
  );
}

/** Shows what the reminder looks like before the phone's own one-time question */
function AskFirst({
  time,
  preview,
  onTurnOn,
  onNotNow,
}: {
  time: string;
  preview: ReminderPreview | null;
  onTurnOn: () => void;
  onNotNow: () => void;
}) {
  return (
    <div className={cn(SHEET_BODY, "pt-1")}>
      <DrawerTitle className={TITLE}>One reminder a day, only when something's due</DrawerTitle>
      <div aria-hidden className="mt-4">
        <ReminderSample time={time} preview={preview} />
      </div>
      <DrawerDescription className="mt-3 text-[0.9375rem] text-pretty text-muted-foreground">
        At {time}, when your chores, Anyone's chores or your to-dos are due or late. Nothing on days
        with nothing due. You can change the time.
      </DrawerDescription>
      <Button
        size="xl"
        onClick={onTurnOn}
        className="mt-5 w-full rounded-2xl bg-foreground text-background hover:bg-foreground/90"
      >
        Turn on reminders
      </Button>
      <Button size="xl" variant="secondary" onClick={onNotNow} className="mt-2 w-full rounded-2xl">
        Not now
      </Button>
      <p className="mt-3 text-center text-[0.8125rem] text-muted-foreground">
        Next, your phone asks to allow notifications.
      </p>
    </div>
  );
}
