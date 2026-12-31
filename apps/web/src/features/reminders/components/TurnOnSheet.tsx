import { BellIcon } from "@/components/icons.ts";
import { Sheet, SHEET_BODY, SheetContent, SheetEyebrow } from "@/components/layout/Sheet.tsx";
import { Button } from "@/components/ui/button";
import { DrawerDescription, DrawerTitle } from "@/components/ui/drawer";
import { cn } from "cn";

import type { DeviceOffer } from "../reminder-offer.ts";
import type { ReminderPreview } from "@taskhold/core/features/reminders/reminder-preview.ts";
import { InstallSteps } from "./InstallSteps.tsx";
import { ReminderSample } from "./ReminderSample.tsx";

export function TurnOnSheet({
  sheet,
  time,
  preview,
  onTurnOn,
  onNotNow,
  onClose,
}: {
  sheet: DeviceOffer | null;
  time: string;
  preview: ReminderPreview | null;
  onTurnOn: () => void;
  onNotNow: () => void;
  onClose: () => void;
}) {
  return (
    <Sheet open={sheet !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent>
        <SheetEyebrow icon={BellIcon}>Notifications</SheetEyebrow>
        {sheet === "install" ? (
          <InstallFirst />
        ) : (
          <AskFirst time={time} preview={preview} onTurnOn={onTurnOn} onNotNow={onNotNow} />
        )}
      </SheetContent>
    </Sheet>
  );
}

const TITLE = "text-[1.75rem] leading-[1.08] font-[850] tracking-[-0.02em] [font-stretch:118%]";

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
