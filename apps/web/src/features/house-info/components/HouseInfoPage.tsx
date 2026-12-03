import { getRouteApi } from "@tanstack/react-router";
import { Fragment, useState } from "react";

import { HouseIcon, PlusIcon, WarningCircleIcon } from "@/components/icons.ts";
import { EmptyState } from "@/components/layout/EmptyState.tsx";
import { Group, GroupHeading } from "@/components/layout/Group.tsx";
import { SettingButton } from "@/components/layout/SettingRow.tsx";
import { GroupNote, SettingsPage } from "@/components/layout/SettingsPage.tsx";
import { Button } from "@/components/ui/button";
import { pastDateLabel, today } from "@/lib/dates.ts";

import { departureNotice, type DepartureNotice } from "../departure-notice.ts";
import { groupEntries } from "../entry-groups.ts";
import { ENTRY_KINDS } from "../entry-kinds.ts";
import type { Entry } from "../house-info.api.ts";
import { useHouseInfo } from "../house-info.hooks.ts";
import { EntryCard } from "./EntryCard.tsx";
import { EntrySheet, type EntrySheetFor } from "./EntrySheet.tsx";
import { WifiQrSheet } from "./WifiQrSheet.tsx";

const householdRoute = getRouteApi("/_household");

/**
 * House info: the practical facts the household needs to know, grouped by kind, each line one tap
 * to copy. Works offline from the copy kept on the device, changes included.
 */
export function HouseInfoPage() {
  const { user } = householdRoute.useRouteContext();
  const household = householdRoute.useLoaderData();
  const { entries, departure, add, save, remove, leaveAsIs } = useHouseInfo(user.id);
  const [sheet, setSheet] = useState<EntrySheetFor>(null);
  const [qrFor, setQrFor] = useState<string | null>(null);
  const notice = departureNotice({ entries, departure });
  const qrEntry = entries.find((entry) => entry.id === qrFor);

  const names = new Map(household.members.map((member) => [member.id, member.name]));
  const on = today();
  const changed = (entry: Entry) => {
    const who =
      entry.updatedBy === user.id
        ? "you"
        : (names.get(entry.updatedBy ?? "")?.split(" ")[0] ?? "someone");
    const when = Temporal.Instant.from(entry.updatedAt)
      .toZonedDateTimeISO(Temporal.Now.timeZoneId())
      .toPlainDate()
      .toString();
    return `Changed by ${who} ${pastDateLabel(when, on)}`;
  };

  return (
    <SettingsPage title="House info">
      {notice && <Departure notice={notice} onLeaveAsIs={leaveAsIs} />}

      {entries.length === 0 ? (
        <Empty onAdd={(kind) => setSheet({ adding: kind })} />
      ) : (
        <>
          {groupEntries(entries).map((group) => (
            <Fragment key={group.heading}>
              <GroupHeading>{group.heading}</GroupHeading>
              <Group>
                {group.entries.map((entry) => (
                  <EntryCard
                    key={entry.id}
                    entry={entry}
                    changed={changed(entry)}
                    onEdit={() => setSheet({ entry })}
                    onShowQr={() => setQrFor(entry.id)}
                  />
                ))}
              </Group>
            </Fragment>
          ))}
          <Group className="mt-6">
            <SettingButton
              icon={PlusIcon}
              title="Add to House info"
              sub="Wi-Fi, a code, a contact or a note"
              onClick={() => setSheet({ adding: "choose" })}
            />
          </Group>
        </>
      )}
      <GroupNote>
        Everyone in {household.name} can see and change this. Hidden lines show as dots until
        tapped; they're hidden from view, not from the household.
      </GroupNote>

      <EntrySheet open={sheet} onOpen={setSheet} onAdd={add} onSave={save} onDelete={remove} />
      <WifiQrSheet
        wifi={qrEntry?.kind === "wifi" ? qrEntry.fields : null}
        onClose={() => setQrFor(null)}
      />
    </SettingsPage>
  );
}

/** After someone left: which hidden entries they knew, until each changes or it's left as is */
function Departure({ notice, onLeaveAsIs }: { notice: DepartureNotice; onLeaveAsIs: () => void }) {
  return (
    <section
      aria-label="Someone left"
      className="mt-2 flex flex-col gap-2 rounded-2xl bg-(--warn-tint) px-4 py-3.5 text-foreground"
    >
      <p className="flex items-start gap-3 text-pretty">
        <WarningCircleIcon
          aria-hidden
          weight="duotone"
          className="mt-0.5 size-5 shrink-0 text-(--warn)"
        />
        <span>{notice.text} Change any that matter; they change for everyone.</span>
      </p>
      <Button variant="ghost" size="sm" className="self-end" onClick={onLeaveAsIs}>
        Leave as is
      </Button>
    </section>
  );
}

function Empty({ onAdd }: { onAdd: (kind: Entry["kind"]) => void }) {
  return (
    <>
      <EmptyState icon={HouseIcon}>
        The Wi-Fi, the door code, who to call when the boiler stops. Write it down once for
        everyone.
      </EmptyState>
      <div className="grid grid-cols-2 gap-2">
        {ENTRY_KINDS.map(({ kind, add, icon: KindIcon }) => (
          <Button key={kind} variant="secondary" size="xl" onClick={() => onAdd(kind)}>
            <KindIcon aria-hidden weight="bold" />
            {add}
          </Button>
        ))}
      </div>
    </>
  );
}
