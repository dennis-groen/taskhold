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
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { NoReminders } from "./NoReminders.tsx";
import { ReminderSample } from "./ReminderSample.tsx";
import { TurnOnSheet } from "./TurnOnSheet.tsx";
import type { DeviceOffer } from "../reminder-offer.ts";
import type { ReminderPreview } from "@taskhold/core/features/reminders/reminder-preview.ts";
import type { ReminderStatus } from "@taskhold/core/features/reminders/reminders.api.ts";
import { useDeviceReminders, useReminderSettings, type DeviceState } from "../reminders.hooks.ts";
import { reminderStatusQuery } from "@taskhold/core/features/reminders/reminders.queries.ts";

export function ChoreReminders({ preview }: { preview: ReminderPreview | null }) {
  const { data: status, isError, fetchStatus, refetch } = useQuery(reminderStatusQuery());

  if (!status) {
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
  const [turning, setTurning] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<string | null>(null);
  const [sheet, setSheet] = useState<DeviceOffer | null>(null);
  const time = settings?.remindAt ?? "8:00";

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

      <TurnOnSheet
        sheet={sheet}
        time={time}
        preview={preview}
        onTurnOn={() => {
          setSheet(null);
          void switchDevice(true, device.turnOn);
        }}
        onNotNow={() => setSheet(null)}
        onClose={() => setSheet(null)}
      />
    </>
  );
}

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
