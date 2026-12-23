import { useId, useRef, useState, type FormEvent, type ReactNode, type RefObject } from "react";

import { cn } from "cn";

import { CaretRightIcon, EyeIcon, EyeSlashIcon, PlusIcon } from "@/components/icons.ts";
import {
  SHEET_BODY,
  SHEET_ICON_BUTTON,
  SheetContent,
  SheetEyebrow,
} from "@/components/layout/Sheet.tsx";
import { Button } from "@/components/ui/button";
import { Drawer, DrawerDescription, DrawerTitle } from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { FieldError } from "@/components/FieldError.tsx";
import { Textarea } from "@/components/ui/textarea";
import { formFocusTarget } from "@/lib/form-focus.ts";
import { useFieldErrors, type FieldErrors } from "@/lib/use-field-errors.ts";

import {
  contentFrom,
  draftFrom,
  type DraftError,
  type EntryDraft,
  type WifiSecurity,
} from "../entry-draft.ts";
import { ENTRY_KINDS } from "../entry-kinds.ts";
import type { Entry, EntryContent, EntryKind } from "../house-info.api.ts";

/**
 * What the sheet is open for: choosing a kind to add (with the form for the one picked stacked on
 * top, so Back returns to the list), adding a kind picked already, or changing an entry
 */
export type EntrySheetFor =
  | { choosing: EntryKind | null }
  | { adding: EntryKind }
  | { entry: Entry }
  | null;

type Handlers = {
  onAdd: (content: EntryContent) => void;
  onSave: (id: string, content: EntryContent) => void;
  onDelete: (id: string) => void;
  /** Who changed an entry last and when: "Changed by Sam yesterday" */
  changed: (entry: Entry) => string;
};

/**
 * Adds an entry or changes one. Closes straight away on Save, offline too; a failure the API
 * reports rolls back with a notice. Each sheet keeps showing what it showed while it slides away.
 */
export function EntrySheet({
  open,
  onOpen,
  ...handlers
}: { open: EntrySheetFor; onOpen: (open: EntrySheetFor) => void } & Handlers) {
  const close = () => onOpen(null);
  const choosing = open !== null && "choosing" in open ? open.choosing : undefined;
  const form = open !== null && !("choosing" in open) ? open : null;
  return (
    <>
      <Drawer open={choosing !== undefined} onOpenChange={(isOpen) => !isOpen && close()}>
        <SheetContent>
          <ChooseKind onKind={(kind) => onOpen({ choosing: kind })} />
          {/* Inside the list's sheet, so it stacks on it: closing it goes back to the list */}
          <FormDrawer
            open={choosing ? { adding: choosing } : null}
            stacked
            onClose={() => onOpen({ choosing: null })}
            onDone={close}
            {...handlers}
          />
        </SheetContent>
      </Drawer>
      <FormDrawer open={form} onClose={close} onDone={close} {...handlers} />
    </>
  );
}

/** The entry form in a sheet of its own */
function FormDrawer({
  open,
  stacked = false,
  onClose,
  onDone,
  onAdd,
  onSave,
  onDelete,
  changed,
}: {
  open: FormFor | null;
  /** On top of the list of kinds, with Back instead of ✕ */
  stacked?: boolean;
  onClose: () => void;
  /** After Add, Save or Delete: closes every sheet */
  onDone: () => void;
} & Handlers) {
  const [shown, setShown] = useState(open);
  if (open !== null && !sameForm(open, shown)) setShown(open);
  const formRef = useRef<HTMLFormElement>(null);
  const editing = shown !== null && "entry" in shown;

  return (
    <Drawer open={open !== null} onOpenChange={(isOpen) => !isOpen && onClose()}>
      <SheetContent
        initialFocus={(openedBy) =>
          formFocusTarget(formRef.current, { forTyping: !editing, openedBy })
        }
      >
        {shown && "adding" in shown && (
          <EntryForm
            key={`new-${shown.adding}`}
            kind={shown.adding}
            formRef={formRef}
            stacked={stacked}
            onSubmit={(content) => {
              onAdd(content);
              onDone();
            }}
          />
        )}
        {shown && "entry" in shown && (
          <EntryForm
            key={shown.entry.id}
            kind={shown.entry.kind}
            entry={shown.entry}
            changed={changed(shown.entry)}
            formRef={formRef}
            onSubmit={(content) => {
              onSave(shown.entry.id, content);
              onDone();
            }}
            onDelete={() => {
              onDelete(shown.entry.id);
              onDone();
            }}
          />
        )}
      </SheetContent>
    </Drawer>
  );
}

type FormFor = { adding: EntryKind } | { entry: Entry };

// By what it's for, since the stacked sheet gets a new object each render
function sameForm(a: FormFor, b: FormFor | null): boolean {
  if (b === null) return false;
  if ("adding" in a) return "adding" in b && a.adding === b.adding;
  return "entry" in b && a.entry === b.entry;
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
          {ENTRY_KINDS.map(({ kind, name, hint, icon: KindIcon }) => (
            <button
              key={kind}
              type="button"
              onClick={() => onKind(kind)}
              className="flex min-h-15 w-full items-center gap-3.5 rounded-lg px-2 py-2.5 text-left outline-none hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/80 focus-visible:ring-inset active:bg-muted"
            >
              <span aria-hidden className="grid size-10 shrink-0 place-items-center">
                <KindIcon className="size-[22px] text-area-fg" weight="duotone" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-base font-[650]">{name}</span>
                <span className="block text-sm text-pretty text-muted-foreground">{hint}</span>
              </span>
              <CaretRightIcon
                aria-hidden
                weight="bold"
                className="size-4 shrink-0 text-muted-foreground"
              />
            </button>
          ))}
        </div>
      </div>
    </>
  );
}

/** What hiding hides, by kind (a contact has nothing to hide) */
const HIDES: Partial<Record<EntryKind, string>> = {
  wifi: "the password",
  code: "the code",
  note: "the note",
};

function EntryForm({
  kind,
  entry,
  changed,
  formRef,
  stacked = false,
  onSubmit,
  onDelete,
}: {
  kind: EntryKind;
  entry?: Entry;
  changed?: string;
  formRef: RefObject<HTMLFormElement | null>;
  stacked?: boolean;
  onSubmit: (content: EntryContent) => void;
  onDelete?: () => void;
}) {
  const [draft, setDraft] = useState<EntryDraft>(() => draftFrom(kind, entry));
  const errors = useFieldErrors<EntryField>();
  const meta = kindMeta(kind);
  // An open network has no password to hide. An empty note has no text yet: its switch stays put,
  // off and disabled, so the Add button doesn't jump as the first letter is typed.
  const hides = kind === "wifi" && draft.security === "nopass" ? undefined : HIDES[kind];
  const emptyNote = kind === "note" && !draft.text.trim();
  // Typing again clears the last complaint; Save checks afresh
  const set = (changes: Partial<EntryDraft>) => {
    setDraft({ ...draft, ...changes });
    errors.clear();
  };

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = contentFrom(kind, draft);
    if ("error" in result) {
      errors.show(
        { field: result.field, message: result.error },
        event.currentTarget.querySelector(`[name="${result.field}"]`),
      );
      return;
    }
    onSubmit(result.content);
  }

  return (
    <>
      <SheetEyebrow icon={meta.icon} back={stacked}>
        {entry ? `Change ${meta.noun}` : "House info"}
      </SheetEyebrow>
      <form
        ref={formRef}
        tabIndex={-1}
        onSubmit={submit}
        className={cn("flex flex-col gap-5 overflow-y-auto outline-none", SHEET_BODY)}
      >
        <div>
          <DrawerTitle className="max-w-full font-heading text-2xl break-words">
            {entry ? entry.title : meta.add}
          </DrawerTitle>
          <DrawerDescription className="mt-1 text-sm text-muted-foreground">
            {entry ? `${changed}. Everyone in the household sees what you change.` : meta.hint}
          </DrawerDescription>
        </div>

        <KindFields kind={kind} draft={draft} set={set} errors={errors} adding={!entry} />

        {hides && (
          <HiddenSwitch
            checked={draft.sensitive && !emptyNote}
            disabled={emptyNote}
            onChange={(sensitive) => set({ sensitive })}
            what={hides}
          />
        )}

        <Button type="submit" size="xl">
          {entry ? "Save changes" : "Add"}
        </Button>
        {onDelete && (
          <Button type="button" variant="destructive-ghost" size="xl" onClick={onDelete}>
            Delete {meta.noun}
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

/** The fields a problem can be in; each input carries its name, so focus can find it */
type EntryField = DraftError["field"];

function KindFields({
  kind,
  draft,
  set,
  adding,
  errors,
}: {
  kind: EntryKind;
  draft: EntryDraft;
  set: (changes: Partial<EntryDraft>) => void;
  errors: FieldErrors<EntryField>;
  adding: boolean;
}) {
  const field = (name: EntryField) => ({ name, errors });
  // A secret is masked on a line set to show as dots, but readable while it's first typed in
  const secret = { secret: draft.sensitive, startShown: adding };
  switch (kind) {
    case "wifi":
      return (
        <>
          <TextField
            label="Network name"
            value={draft.network}
            onChange={(network) => set({ network })}
            {...field("network")}
            maxLength={60}
            placeholder="Fernhill-5G"
            keep
          />
          {/* Before the password, so what it shows or hides sits below it and nothing jumps */}
          <SecurityPicker
            value={draft.security}
            // A network getting a password starts with it shown as dots, like a new one
            onChange={(security) =>
              set(draft.security === "nopass" ? { security, sensitive: true } : { security })
            }
          />
          {draft.security !== "nopass" && (
            <TextField
              label="Password"
              value={draft.password}
              onChange={(password) => set({ password })}
              {...field("password")}
              maxLength={200}
              keep
              {...secret}
            />
          )}
        </>
      );
    case "code":
      return (
        <>
          <TextField
            label="What it's for"
            value={draft.label}
            onChange={(label) => set({ label })}
            {...field("label")}
            maxLength={60}
            placeholder="Front door"
          />
          <TextField
            label="Code"
            value={draft.code}
            onChange={(code) => set({ code })}
            {...field("code")}
            maxLength={200}
            placeholder="4471"
            keep
            {...secret}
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
            {...field("name")}
            maxLength={60}
            placeholder="Pat Jones"
          />
          <TextField
            label="Who they are"
            value={draft.role}
            onChange={(role) => set({ role })}
            {...field("role")}
            maxLength={60}
            placeholder="Landlord"
          />
          <TextField
            label="Phone"
            value={draft.phone}
            onChange={(phone) => set({ phone })}
            {...field("phone")}
            maxLength={40}
            type="tel"
          />
        </>
      );
    case "note":
      return (
        <>
          <TextField
            label="Title"
            value={draft.title}
            onChange={(title) => set({ title })}
            {...field("title")}
            maxLength={60}
            placeholder="Topping up the boiler"
          />
          <TextField
            label="Note"
            value={draft.text}
            onChange={(text) => set({ text })}
            {...field("text")}
            maxLength={2000}
            multiline
          />
        </>
      );
  }
}

function TextField({
  name,
  errors,
  label,
  value,
  onChange,
  maxLength,
  placeholder,
  type = "text",
  multiline = false,
  keep = false,
  secret = false,
  startShown = false,
}: {
  name: EntryField;
  errors: FieldErrors<EntryField>;
  label: string;
  value: string;
  onChange: (value: string) => void;
  maxLength: number;
  placeholder?: string;
  type?: "text" | "tel";
  multiline?: boolean;
  /** No autocorrect or capitals, for a network name, password or code typed exactly */
  keep?: boolean;
  /** Shown as dots, with an eye to show it, for a line set to show as dots on the page */
  secret?: boolean;
  /** A secret starts readable, for typing one in (as it does when there's none yet) */
  startShown?: boolean;
}) {
  const id = useId();
  const shared: SharedProps = {
    id,
    name,
    value,
    ...errors.describe(name),
    maxLength,
    placeholder,
    autoComplete: "off",
    onChange: (event) => onChange(event.target.value),
  };
  return (
    <Field id={id} label={label}>
      {multiline ? (
        <Textarea {...shared} rows={4} className="rounded-xl px-4 py-3 text-base md:text-base" />
      ) : (
        <LineInput
          shared={shared}
          type={type}
          keep={keep}
          secret={secret}
          startShown={startShown}
          what={label.toLowerCase()}
        />
      )}
      <FieldError error={errors.messageFor(name)} />
    </Field>
  );
}

type SharedProps = {
  id: string;
  name: string;
  value: string;
  "aria-invalid": true | undefined;
  "aria-describedby": string | undefined;
  maxLength: number;
  placeholder: string | undefined;
  autoComplete: string;
  onChange: (event: { target: { value: string } }) => void;
};

/** A one-line field, with an eye at its end when it holds a secret */
function LineInput({
  shared,
  type,
  keep,
  secret,
  startShown,
  what,
}: {
  shared: SharedProps;
  type: "text" | "tel";
  keep: boolean;
  secret: boolean;
  startShown: boolean;
  what: string;
}) {
  // Readable while it's first typed in: when adding, or when there was none yet (a network that
  // had no password), so a typo shows
  const [revealed, setRevealed] = useState(startShown || shared.value === "");
  const masked = secret && !revealed;
  return (
    <div className="relative">
      <Input
        {...shared}
        {...(keep && EXACTLY)}
        // Dots without type="password" where the browser can, so password managers don't offer to
        // save a door code; Firefox can't, so it gets a password field
        type={masked && !CAN_MASK ? "password" : type}
        className={cn(
          "h-12 rounded-xl px-4 text-base md:text-base",
          secret && "pr-13",
          masked && CAN_MASK && "[-webkit-text-security:disc]",
        )}
      />
      {secret && (
        <RevealButton what={what} revealed={revealed} onReveal={() => setRevealed(!revealed)} />
      )}
    </div>
  );
}

const CAN_MASK = globalThis.CSS?.supports("-webkit-text-security", "disc") ?? false;

/** For text typed exactly: no capitals, autocorrect or spellcheck */
const EXACTLY = { autoCapitalize: "off", autoCorrect: "off", spellCheck: false } as const;

/** The eye at the end of a secret field */
function RevealButton({
  what,
  revealed,
  onReveal,
}: {
  what: string;
  revealed: boolean;
  onReveal: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={`Show ${what}`}
      aria-pressed={revealed}
      onClick={onReveal}
      className={cn("absolute top-0.5 right-0.5", SHEET_ICON_BUTTON)}
    >
      {revealed ? (
        <EyeSlashIcon weight="bold" className="size-5" />
      ) : (
        <EyeIcon weight="bold" className="size-5" />
      )}
    </button>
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
  { value: "WPA", name: "WPA (most networks)" },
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
  disabled,
  onChange,
  what,
}: {
  checked: boolean;
  disabled: boolean;
  onChange: (checked: boolean) => void;
  what: string;
}) {
  const id = useId();
  return (
    <div className="flex items-center gap-4">
      <label htmlFor={id} className={cn("min-w-0 flex-1", disabled && "opacity-60")}>
        <span className="block text-base font-[650]">Show as dots</span>
        <span className="block text-sm text-pretty text-muted-foreground">
          {disabled
            ? `Write ${what} above to hide it as dots.`
            : `Hides ${what} until someone taps Show, so it isn't read over their shoulder.`}
        </span>
      </label>
      <Switch
        id={id}
        checked={checked}
        disabled={disabled}
        onCheckedChange={onChange}
        // Reaches 44px down
        className="after:-inset-y-3"
      />
    </div>
  );
}
