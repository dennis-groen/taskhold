import { getRouteApi } from "@tanstack/react-router";
import { Fragment, useState } from "react";

import { HouseIcon, PlusIcon, WarningCircleIcon } from "@/components/icons.ts";
import { ConfirmDialog } from "@/components/ConfirmDialog.tsx";
import { EmptyState } from "@/components/layout/EmptyState.tsx";
import { Group, GroupHeading } from "@/components/layout/Group.tsx";
import { SettingButton } from "@/components/layout/SettingRow.tsx";
import { GroupNote, SettingsPage } from "@/components/layout/SettingsPage.tsx";
import { Button } from "@/components/ui/button";
import { localDate, pastDayPhrase, today } from "@/lib/dates.ts";

import { departureNotice, type DepartureNotice } from "../departure-notice.ts";
import { groupEntries, isKnownKind, type EntryGroup } from "../entry-groups.ts";
import { ENTRY_KINDS, KIND_ICONS, OTHER_KIND_ICON } from "../entry-kinds.ts";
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
  // "Changed by Sam on 14 Nov", or just "Changed yesterday" for the viewer's own
  const changed = (entry: Entry) => {
    const when = pastDayPhrase(localDate(entry.updatedAt), on);
    if (entry.updatedBy === user.id) return `Changed ${when}`;
    const who = names.get(entry.updatedBy ?? "")?.split(" ")[0] ?? "someone";
    return `Changed by ${who} ${when}`;
  };
  const addButton = entries.length > 0 && (
    <button
      type="button"
      aria-label="Add to House info"
      onClick={() => setSheet({ choosing: null })}
      className="grid size-11 shrink-0 place-items-center rounded-[14px] text-area-on outline-none transition-[background-color,scale] duration-150 ease-(--ease-out) hover:bg-area-on/12 focus-visible:ring-3 focus-visible:ring-area-on/70 active:scale-[0.94] active:bg-area-on/15 motion-reduce:active:scale-100"
    >
      <PlusIcon weight="bold" className="size-6" />
    </button>
  );

  return (
    <SettingsPage title="House info" right={addButton}>
      {notice && (
        <Departure notice={notice} householdName={household.name} onLeaveAsIs={leaveAsIs} />
      )}

      {entries.length === 0 ? (
        <Empty onAdd={(kind) => setSheet({ adding: kind })} />
      ) : (
        <>
          {groupEntries(entries).map((group) => (
            <Fragment key={group.heading}>
              <Heading group={group} />
              <Group>
                {group.entries.map((entry) => (
                  <EntryCard
                    key={entry.id}
                    entry={entry}
                    onEdit={() => setSheet({ entry })}
                    onShowQr={() => setQrFor(entry.id)}
                  />
                ))}
              </Group>
            </Fragment>
          ))}
        </>
      )}
      <GroupNote>
        Everyone in {household.name} can see and change this.
        {entries.length > 0 && " Tap a name, code or number to copy it."}
      </GroupNote>

      <EntrySheet
        open={sheet}
        onOpen={setSheet}
        onAdd={add}
        onSave={save}
        onDelete={remove}
        changed={changed}
      />
      <WifiQrSheet
        wifi={qrEntry?.kind === "wifi" ? { ...qrEntry.fields, sensitive: qrEntry.sensitive } : null}
        onClose={() => setQrFor(null)}
      />
    </SettingsPage>
  );
}

/** A kind's name with its icon, once over all its entries */
function Heading({ group }: { group: EntryGroup }) {
  const kind = group.entries[0]?.kind ?? "";
  const KindIcon = isKnownKind(kind) ? KIND_ICONS[kind] : OTHER_KIND_ICON;
  return (
    <GroupHeading>
      <KindIcon aria-hidden weight="duotone" className="size-5 text-area-fg" />
      {group.heading}
    </GroupHeading>
  );
}

/**
 * After someone left: which hidden entries they knew, until each changes or it's left as is. Leaving
 * it as is ends the notice for everyone and can't be undone, so it asks first.
 */
function Departure({
  notice,
  householdName,
  onLeaveAsIs,
}: {
  notice: DepartureNotice;
  householdName: string;
  onLeaveAsIs: () => void;
}) {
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
        <span className="min-w-0 break-words">
          {notice.text}{" "}
          {notice.count === 1
            ? "Change it if it matters; it changes for everyone."
            : "Change any that matter; they change for everyone."}
        </span>
      </p>
      <ConfirmDialog
        trigger={
          <Button variant="outline" size="sm" className="self-end active:bg-foreground/10">
            Leave as is
          </Button>
        }
        title={notice.count === 1 ? "Leave it as it is?" : "Leave them as they are?"}
        description={`The notice goes away for everyone in ${householdName}.`}
        confirmLabel="Leave as is"
        onConfirm={async () => onLeaveAsIs()}
      />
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
      <Group>
        {ENTRY_KINDS.map(({ kind, add, hint, icon }) => (
          <SettingButton
            key={kind}
            icon={icon}
            title={add}
            sub={hint}
            onClick={() => onAdd(kind)}
          />
        ))}
      </Group>
    </>
  );
}
