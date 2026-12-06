import { useQuery } from "@tanstack/react-query";
import { useId, useState } from "react";

import {
  ArrowClockwiseIcon,
  BellIcon,
  BasketIcon,
  BellSlashIcon,
  ClockIcon,
  ExportIcon,
  PaperPlaneTiltIcon,
  PlusSquareIcon,
} from "@/components/icons.ts";
import { Group } from "@/components/layout/Group.tsx";
import { OfflineNote } from "@/components/layout/OfflineNote.tsx";
import { SettingButton, SettingRow } from "@/components/layout/SettingRow.tsx";
import { GroupNote } from "@/components/layout/SettingsPage.tsx";
import { SHEET_BODY, SheetContent, SheetEyebrow } from "@/components/layout/Sheet.tsx";
import { Button } from "@/components/ui/button";
import { Drawer, DrawerDescription, DrawerTitle } from "@/components/ui/drawer";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { cn } from "cn";

import type { ReminderStatus } from "../reminders.api.ts";
import { useDeviceReminders, useReminderSettings, type DeviceState } from "../reminders.hooks.ts";
import { reminderStatusQuery } from "../reminders.queries.ts";
import { messageParts } from "@/lib/message-parts.ts";
import { m } from "@/paraglide/messages.js";

/** What today's reminder would say, from what's due now. The route works it out. */
export type ReminderPreview = { title: string; body: string };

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
      return <OfflineNote className="mt-2">{m.reminders_offline()}</OfflineNote>;
    }
    return (
      <Group className="mt-2">
        {isError ? (
          <SettingButton
            icon={ArrowClockwiseIcon}
            tone="plain"
            title={m.common_try_again()}
            sub={m.reminders_load_failed()}
            onClick={() => void refetch()}
          />
        ) : (
          <SettingRow
            icon={BellIcon}
            title={m.reminders_on_this_phone()}
            end={<Spinner aria-label={m.common_loading()} />}
          />
        )}
      </Group>
    );
  }

  if (!status.available) {
    return (
      <Group className="mt-2">
        <SettingRow
          icon={BellSlashIcon}
          tone="muted"
          title={m.reminders_notifications()}
          sub={m.reminders_unavailable()}
        />
      </Group>
    );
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
    return (
      <Group className="mt-2">
        <SettingRow
          icon={BellSlashIcon}
          tone="muted"
          title={m.reminders_notifications()}
          sub={m.reminders_unsupported()}
        />
      </Group>
    );
  }

  return (
    <>
      <Group className="mt-2">
        <SettingRow
          icon={blocked ? BellSlashIcon : BellIcon}
          tone={blocked ? "muted" : undefined}
          title={m.reminders_on_this_phone()}
          sub={deviceSub(device.state, time)}
          htmlFor={switchId}
          end={
            device.state === "loading" ? (
              <Spinner aria-label={m.common_loading()} />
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
      <GroupNote>{m.reminders_separately()}</GroupNote>

      <Drawer open={sheet !== null} onOpenChange={(open) => !open && setSheet(null)}>
        <SheetContent>
          <SheetEyebrow icon={BellIcon}>{m.reminders_notifications()}</SheetEyebrow>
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
      </Drawer>
    </>
  );
}

/** The line under the phone's switch */
function deviceSub(state: DeviceState, time: string): string {
  if (state === "blocked") return m.reminders_blocked_sub();
  if (state === "on") return m.reminders_on_sub();
  return m.reminders_off_sub({ time });
}

function BlockedNote() {
  return (
    <div className="mx-4 my-2 rounded-2xl bg-destructive/8 px-4 py-3 text-sm">
      <b className="block font-[700]">{m.reminders_blocked_title()}</b>
      <p className="mt-1 text-pretty text-muted-foreground">{m.reminders_blocked_body()}</p>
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
        title={m.reminders_daily()}
        sub={m.reminders_daily_sub()}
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
          title={m.reminders_time()}
          sub={m.reminders_time_sub()}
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
        title={m.reminders_shopping()}
        sub={m.reminders_shopping_sub()}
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
        title={m.reminders_test()}
        liveSub
        sub={testResult ?? m.reminders_test_sub()}
        disabled={pending}
        onClick={onTest}
      />
    </>
  );
}

const TITLE = "text-[1.75rem] leading-[1.08] font-[850] tracking-[-0.02em] [font-stretch:118%]";

/** iPhone and iPad only notify from the Home Screen: three steps to get there */
function InstallFirst() {
  const steps = [
    messageParts(m.reminders_install_share, {
      share: <b>{m.reminders_share()}</b>,
      icon: <ExportIcon aria-hidden weight="bold" className="inline size-4.5 align-[-3px]" />,
    }),
    messageParts(m.reminders_install_add, {
      add: <b>{m.reminders_add_to_home()}</b>,
      icon: <PlusSquareIcon aria-hidden weight="bold" className="inline size-4.5 align-[-3px]" />,
    }),
    m.reminders_install_open(),
  ];
  return (
    <div className={cn(SHEET_BODY, "pt-1")}>
      <DrawerTitle className={TITLE}>{m.reminders_install_title()}</DrawerTitle>
      <DrawerDescription className="mt-2 text-[0.9375rem] text-muted-foreground">
        {m.reminders_install_description()}
      </DrawerDescription>
      <ol className="mt-4 divide-y divide-border border-t border-border">
        {steps.map((step, index) => (
          <li key={index} className="flex items-start gap-3 py-3.5 text-[1.0625rem]">
            <span
              aria-hidden
              className="grid size-7 shrink-0 place-items-center rounded-full bg-muted text-sm font-[750]"
            >
              {index + 1}
            </span>
            <span className="pt-0.5">{step}</span>
          </li>
        ))}
      </ol>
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
      <DrawerTitle className={TITLE}>{m.reminders_ask_title()}</DrawerTitle>
      <div aria-hidden className="mt-4 flex gap-3 rounded-[20px] bg-muted p-3.5">
        <span className="grid size-10 shrink-0 place-items-center rounded-[10px] bg-card shadow-card">
          <BellIcon weight="fill" className="size-5 text-area-fg" />
        </span>
        <span className="min-w-0 flex-1 text-sm">
          <span className="flex items-baseline justify-between gap-2">
            <b className="font-[700]">{preview?.title ?? m.reminders_preview_title()}</b>
            <span className="text-xs text-muted-foreground tabular-nums">{time}</span>
          </span>
          <span className="block text-pretty text-muted-foreground">
            {preview?.body ?? m.reminders_preview_body()}
          </span>
        </span>
      </div>
      <DrawerDescription className="mt-3 text-[0.9375rem] text-pretty text-muted-foreground">
        {m.reminders_ask_description({ time })}
      </DrawerDescription>
      <Button
        size="xl"
        onClick={onTurnOn}
        className="mt-5 w-full rounded-2xl bg-foreground text-background hover:bg-foreground/90"
      >
        {m.reminders_turn_on()}
      </Button>
      <Button size="xl" variant="secondary" onClick={onNotNow} className="mt-2 w-full rounded-2xl">
        {m.reminders_not_now()}
      </Button>
      <p className="mt-3 text-center text-[0.8125rem] text-muted-foreground">
        {m.reminders_phone_asks()}
      </p>
    </div>
  );
}
