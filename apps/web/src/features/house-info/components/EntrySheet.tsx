import { useId, useState, type FormEvent, type ReactNode } from "react";

import { cn } from "cn";

import { CaretRightIcon, PlusIcon } from "@/components/icons.ts";
import { SHEET_BODY, SheetContent, SheetEyebrow } from "@/components/layout/Sheet.tsx";
import { Button } from "@/components/ui/button";
import { Drawer, DrawerDescription, DrawerTitle } from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";

import {
  contentFrom,
  draftFrom,
  switchKind,
  type EntryDraft,
  type WifiSecurity,
} from "../entry-draft.ts";
import { ENTRY_KINDS } from "../entry-kinds.ts";
import type { Entry, EntryContent, EntryKind } from "../house-info.api.ts";

/** What the sheet is open for: adding (a kind, or "choose" to pick one first) or changing an entry */
export type EntrySheetFor = { adding: EntryKind | "choose" } | { entry: Entry } | null;

/**
 * Adds an entry, asking for its kind first, or changes one. Closes straight away on Save, offline
 * too; a failure the API reports rolls back with a notice.
 */
export function EntrySheet({
  open,
  onOpen,
  onAdd,
  onSave,
  onDelete,
}: {
  open: EntrySheetFor;
  onOpen: (open: EntrySheetFor) => void;
  onAdd: (content: EntryContent) => void;
  onSave: (id: string, content: EntryContent) => void;
  onDelete: (id: string) => void;
}) {
  const close = () => onOpen(null);
  return (
    <Drawer open={open !== null} onOpenChange={(isOpen) => !isOpen && close()}>
      <SheetContent>
        {open && "adding" in open && open.adding === "choose" && (
          <ChooseKind onKind={(kind) => onOpen({ adding: kind })} />
        )}
        {open && "adding" in open && open.adding !== "choose" && (
          <EntryForm
            key="new"
            kind={open.adding}
            onSubmit={(content) => {
              onAdd(content);
              close();
            }}
          />
        )}
        {open && "entry" in open && (
          <EntryForm
            key={open.entry.id}
            kind={open.entry.kind}
            entry={open.entry}
            onSubmit={(content) => {
              onSave(open.entry.id, content);
              close();
            }}
            onDelete={() => {
              onDelete(open.entry.id);
              close();
            }}
          />
        )}
      </SheetContent>
    </Drawer>
  );
}

function ChooseKind({ onKind }: { onKind: (kind: EntryKind) => void }) {
  return (
    <>
      <SheetEyebrow icon={PlusIcon}>House info</SheetEyebrow>
      <div className={cn("overflow-y-auto", SHEET_BODY, "pt-1")}>
        <DrawerTitle className="font-heading text-2xl">What would you like to add?</DrawerTitle>
        <DrawerDescription className="mt-1 text-sm text-muted-foreground">
          Everyone in the household can see it.
        </DrawerDescription>
        <div className="-mx-2 mt-3 divide-y divide-border">
          {ENTRY_KINDS.map(({ kind, name, icon: KindIcon }) => (
            <button
              key={kind}
              type="button"
              onClick={() => onKind(kind)}
              className="flex min-h-15 w-full items-center gap-3.5 rounded-lg px-2 text-left outline-none hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/80 focus-visible:ring-inset active:bg-muted"
            >
              <span aria-hidden className="grid size-10 place-items-center">
                <KindIcon className="size-[22px] text-area-fg" weight="duotone" />
              </span>
              <span className="flex-1 text-base font-[650]">{name}</span>
              <CaretRightIcon aria-hidden weight="bold" className="size-4 text-muted-foreground" />
            </button>
          ))}
        </div>
      </div>
    </>
  );
}

/** What "Hide until tapped" hides, by kind (a contact has nothing to hide) */
const HIDES: Partial<Record<EntryKind, string>> = {
  wifi: "the password",
  code: "the code",
  note: "the note",
};

const KIND_HINTS: Record<EntryKind, string> = {
  wifi: "Guests can join from its QR code.",
  code: "Door, alarm, bike shed: anything with a code.",
  contact: "The landlord, the plumber, a neighbour with a key.",
  note: "How to top up the boiler, where the fuse box is.",
};

function EntryForm({
  kind: startKind,
  entry,
  onSubmit,
  onDelete,
}: {
  kind: EntryKind;
  entry?: Entry;
  onSubmit: (content: EntryContent) => void;
  onDelete?: () => void;
}) {
  const [kind, setKind] = useState(startKind);
  const [draft, setDraft] = useState<EntryDraft>(() => draftFrom(startKind, entry));
  const [error, setError] = useState<string | null>(null);
  const meta = kindMeta(kind);
  const hides = HIDES[kind];
  const set = (changes: Partial<EntryDraft>) => setDraft({ ...draft, ...changes });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = contentFrom(kind, draft);
    if ("error" in result) {
      setError(result.error);
      return;
    }
    setError(null);
    onSubmit(result.content);
  }

  return (
    <>
      <SheetEyebrow icon={meta.icon}>{entry ? `Change ${meta.name}` : "House info"}</SheetEyebrow>
      <form onSubmit={submit} className={cn("flex flex-col gap-5 overflow-y-auto", SHEET_BODY)}>
        <div>
          <DrawerTitle className="font-heading text-2xl">
            {entry ? entry.title : meta.add}
          </DrawerTitle>
          <DrawerDescription className="mt-1 text-sm text-muted-foreground">
            {KIND_HINTS[kind]}
          </DrawerDescription>
        </div>

        {!entry && (
          <KindPicker
            kind={kind}
            onKind={(option) => {
              setKind(option);
              setDraft(switchKind(draft, option));
            }}
          />
        )}

        <KindFields kind={kind} draft={draft} set={set} />

        {hides && (
          <HiddenSwitch
            checked={draft.sensitive}
            onChange={(sensitive) => set({ sensitive })}
            what={hides}
          />
        )}

        <div aria-live="polite">
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
        </div>

        <Button type="submit" size="xl">
          {entry ? "Save changes" : "Add"}
        </Button>
        {onDelete && (
          <Button type="button" variant="destructive-ghost" size="xl" onClick={onDelete}>
            Delete {entry?.title}
          </Button>
        )}
      </form>
    </>
  );
}

function kindMeta(kind: EntryKind): (typeof ENTRY_KINDS)[number] {
  const meta = ENTRY_KINDS.find((candidate) => candidate.kind === kind);
  if (!meta) throw new Error(`No such kind: ${kind}`);
  return meta;
}

function KindPicker({ kind, onKind }: { kind: EntryKind; onKind: (kind: EntryKind) => void }) {
  return (
    <fieldset className="flex flex-wrap gap-2">
      <legend className="sr-only">Kind</legend>
      {ENTRY_KINDS.map(({ kind: option, name }) => (
        <Button
          key={option}
          type="button"
          variant="chip"
          aria-pressed={kind === option}
          onClick={() => onKind(option)}
        >
          {name}
        </Button>
      ))}
    </fieldset>
  );
}

function KindFields({
  kind,
  draft,
  set,
}: {
  kind: EntryKind;
  draft: EntryDraft;
  set: (changes: Partial<EntryDraft>) => void;
}) {
  switch (kind) {
    case "wifi":
      return (
        <>
          <TextField
            label="Network name"
            value={draft.network}
            onChange={(network) => set({ network })}
            maxLength={60}
            placeholder="Fernhill-5G"
          />
          {draft.security !== "nopass" && (
            <TextField
              label="Password"
              value={draft.password}
              onChange={(password) => set({ password })}
              maxLength={200}
              keep
            />
          )}
          <SecurityPicker value={draft.security} onChange={(security) => set({ security })} />
        </>
      );
    case "code":
      return (
        <>
          <TextField
            label="What it's for"
            value={draft.label}
            onChange={(label) => set({ label })}
            maxLength={60}
            placeholder="Front door"
          />
          <TextField
            label="Code"
            value={draft.code}
            onChange={(code) => set({ code })}
            maxLength={200}
            placeholder="4471"
          />
        </>
      );
    case "contact":
      return (
        <>
          <TextField
            label="Name"
            value={draft.name}
            onChange={(name) => set({ name })}
            maxLength={60}
            placeholder="Pat Jones"
          />
          <TextField
            label="Who they are"
            value={draft.role}
            onChange={(role) => set({ role })}
            maxLength={60}
            placeholder="Landlord"
          />
          <TextField
            label="Phone"
            value={draft.phone}
            onChange={(phone) => set({ phone })}
            maxLength={40}
            type="tel"
          />
        </>
      );
  }
  return (
    <>
      <TextField
        label="Title"
        value={draft.title}
        onChange={(title) => set({ title })}
        maxLength={60}
        placeholder="Topping up the boiler"
      />
      <TextField
        label="Note"
        value={draft.text}
        onChange={(text) => set({ text })}
        maxLength={2000}
        multiline
      />
    </>
  );
}

function TextField({
  label,
  value,
  onChange,
  maxLength,
  placeholder,
  type = "text",
  multiline = false,
  keep = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  maxLength: number;
  placeholder?: string;
  type?: "text" | "tel";
  multiline?: boolean;
  /** No autocorrect or capitals, for a password typed exactly */
  keep?: boolean;
}) {
  const id = useId();
  const shared = {
    id,
    value,
    maxLength,
    placeholder,
    autoComplete: "off",
    onChange: (event: { target: { value: string } }) => onChange(event.target.value),
  };
  return (
    <Field id={id} label={label}>
      {multiline ? (
        <Textarea {...shared} rows={4} className="rounded-xl px-4 py-3 text-base md:text-base" />
      ) : (
        <Input
          {...shared}
          type={type}
          autoCapitalize={keep ? "off" : undefined}
          autoCorrect={keep ? "off" : undefined}
          spellCheck={keep ? false : undefined}
          className="h-12 rounded-xl px-4 text-base md:text-base"
        />
      )}
    </Field>
  );
}

function Field({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      {children}
    </div>
  );
}

const SECURITY: { value: WifiSecurity; name: string }[] = [
  { value: "WPA", name: "WPA (most)" },
  { value: "WEP", name: "WEP" },
  { value: "nopass", name: "No password" },
];

function SecurityPicker({
  value,
  onChange,
}: {
  value: WifiSecurity;
  onChange: (value: WifiSecurity) => void;
}) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="pb-2 text-sm font-medium">Security</legend>
      <div className="flex flex-wrap gap-2">
        {SECURITY.map((option) => (
          <Button
            key={option.value}
            type="button"
            variant="chip"
            aria-pressed={value === option.value}
            onClick={() => onChange(option.value)}
          >
            {option.name}
          </Button>
        ))}
      </div>
    </fieldset>
  );
}

function HiddenSwitch({
  checked,
  onChange,
  what,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  what: string;
}) {
  const id = useId();
  return (
    <div className="flex items-center gap-4">
      <label htmlFor={id} className="min-w-0 flex-1">
        <span className="block text-base font-[650]">Hide until tapped</span>
        <span className="block text-sm text-pretty text-muted-foreground">
          Shows {what} as dots, so it isn't read over your shoulder.
        </span>
      </label>
      <Switch id={id} checked={checked} onCheckedChange={onChange} />
    </div>
  );
}
