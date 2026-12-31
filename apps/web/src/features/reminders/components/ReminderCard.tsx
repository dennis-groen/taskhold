import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { BellIcon, XIcon } from "@/components/icons.ts";
import { Button } from "@/components/ui/button";
import { today } from "@taskhold/core/lib/dates.ts";
import { notify } from "@taskhold/core/lib/feedback.ts";

import { browserPushDevice } from "../browser-push-device.ts";
import { dismissOffer, offerDismissed } from "@taskhold/core/features/reminders/offer-dismissed.ts";
import {
  deviceOffer,
  hasChoreToRemind,
  offersReminders,
  type DeviceOffer,
} from "../reminder-offer.ts";
import {
  reminderPreview,
  type ReminderPreview,
} from "@taskhold/core/features/reminders/reminder-preview.ts";
import { useDeviceReminders } from "../reminders.hooks.ts";
import {
  reminderKeys,
  reminderStatusQuery,
} from "@taskhold/core/features/reminders/reminders.queries.ts";
import { TurnOnSheet } from "./TurnOnSheet.tsx";

export function ReminderCard({
  chores,
  todos,
  viewerId,
}: {
  chores: Parameters<typeof reminderPreview>[2];
  todos: Parameters<typeof reminderPreview>[3];
  viewerId: string;
}) {
  const [dismissed, setDismissed] = useState(offerDismissed);
  const worthAsking = !dismissed && hasChoreToRemind(chores, viewerId);
  const { data: offer = null } = useQuery({
    queryKey: reminderKeys.deviceOffer(),
    queryFn: () => deviceOffer(browserPushDevice),
    networkMode: "always",
    staleTime: 0,
    gcTime: 0,
    enabled: worthAsking,
  });
  const { data: status } = useQuery({
    ...reminderStatusQuery(),
    enabled: worthAsking && offer !== null,
  });
  if (offer === null || !offersReminders({ dismissed, chores, viewerId, status })) return null;
  return (
    <Offer
      offer={offer}
      publicKey={status?.publicKey ?? null}
      time={status?.settings?.remindAt ?? "8:00"}
      preview={reminderPreview(today(), viewerId, chores, todos)}
      onDismiss={() => {
        dismissOffer();
        setDismissed(true);
      }}
    />
  );
}

function Offer({
  offer,
  publicKey,
  time,
  preview,
  onDismiss,
}: {
  offer: DeviceOffer;
  publicKey: string | null;
  time: string;
  preview: ReminderPreview | null;
  onDismiss: () => void;
}) {
  const device = useDeviceReminders(publicKey);
  const [sheet, setSheet] = useState<DeviceOffer | null>(null);
  const [turning, setTurning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (device.state === "on") return null;

  async function turnOn() {
    setSheet(null);
    setTurning(true);
    setError(null);
    try {
      const state = await device.turnOn();
      if (state === "on") notify("Reminders are on", `At ${time}, when something's due`);
      if (state === "blocked") setError("Blocked in this device's settings");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setTurning(false);
    }
  }

  return (
    <section
      aria-label="Daily reminder"
      className="mx-1 mt-3 flex min-h-16 items-center gap-3 rounded-2xl bg-area-tint py-2.5 pr-1 pl-3"
    >
      <span
        aria-hidden
        className="grid size-10 shrink-0 place-items-center rounded-full bg-card/70 text-area-fg"
      >
        <BellIcon weight="duotone" className="size-[22px]" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[0.9375rem] font-[700]">Get a daily reminder</span>
        <output className="block text-sm text-pretty text-muted-foreground">
          {error ?? "Only when something's due"}
        </output>
      </span>
      <span className="flex shrink-0 items-center">
        <Button
          size="sm"
          disabled={turning}
          onClick={() => {
            if (offer === "ask" && device.firstTap() === "turn-on") void turnOn();
            else setSheet(offer);
          }}
          className="h-9 rounded-full px-3.5 font-[700]"
        >
          Turn on
        </Button>
        <Button
          variant="ghost"
          size="icon-lg"
          aria-label="Don't offer reminders on this device"
          onClick={onDismiss}
          className="rounded-full text-muted-foreground"
        >
          <XIcon weight="bold" className="size-4" />
        </Button>
      </span>
      <TurnOnSheet
        sheet={sheet}
        time={time}
        preview={preview}
        onTurnOn={() => void turnOn()}
        onNotNow={onDismiss}
        onClose={() => setSheet(null)}
      />
    </section>
  );
}
