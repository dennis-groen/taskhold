import { Link, getRouteApi, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState, type ReactNode } from "react";

import { ArrowClockwiseIcon, ClipboardTextIcon, PencilSimpleIcon } from "@/components/icons.ts";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { UserAvatar } from "@/components/UserAvatar.tsx";
import { errorMessage } from "@/lib/api.ts";
import { notify } from "@/lib/feedback.ts";
import { cn } from "cn";

import { InviteCodeSlots } from "./InviteCodeSlots.tsx";
import { SetupSlab } from "./SetupSlab.tsx";
import { acceptInvite, lookUpInvite, type InvitePreview } from "../households.api.ts";
import { extractInviteCode } from "../invite-code.ts";
import { anotherCode, answered, openEntry, typed, whoIsHere } from "../invite-entry.ts";

const routeApi = getRouteApi("/onboarding/join");

const QUIET_LINK =
  "flex min-h-11 w-full items-center justify-center rounded-xl text-[0.9375rem] font-[650] text-muted-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/80 active:opacity-60";

/**
 * Joining with an invite. A link that works opens on the household and one button; without one,
 * the code's cells come first, and the household shows under them once a code matches.
 */
export function JoinHouseholdPage({ account }: { account: ReactNode }) {
  const lookedUp = routeApi.useLoaderData();
  const { code: linkCode = "" } = routeApi.useSearch();
  const [entry, setEntry] = useState(() => openEntry(linkCode, lookedUp));

  const { code, lookup, entering } = entry;
  const invite = lookup.status === "found" ? lookup.invite : null;
  // A link's household heads the page; a typed code's shows under the cells, so they stay put
  const heading = entering ? null : invite;

  function changeCode(next: string) {
    const changed = typed(entry, next);
    setEntry(changed);
    if (changed.lookup.status !== "loading") return;
    void lookUpInvite(next).then((answer) => setEntry((now) => answered(now, next, answer)));
  }

  return (
    <>
      <SetupSlab
        title={heading ? `Join ${heading.householdName}` : "Join a household"}
        // Each window is someone's who lives there; dark until the code says whose
        people={(invite?.members ?? []).map(({ name }, index) => ({ id: `${index}`, name }))}
        back="/onboarding"
        account={account}
      >
        {heading
          ? whoIsHere(heading.members)
          : "Ask someone in it for their link or code: Household, then Invite someone."}
      </SetupSlab>

      {entering && <CodeField code={code} lookup={lookup} onChange={changeCode} />}

      {invite && (
        <div aria-live={entering ? "polite" : undefined}>
          <Faces invite={invite} named={entering} />
        </div>
      )}

      <JoinButton key={code} code={code} invite={invite} />
      {entering ? (
        <Link to="/onboarding/create" className={cn(QUIET_LINK, "mt-3")}>
          Start a new household instead
        </Link>
      ) : (
        <button
          type="button"
          onClick={() => setEntry(anotherCode(entry))}
          className={cn(QUIET_LINK, "mt-3")}
        >
          Use another code
        </button>
      )}
    </>
  );
}

function JoinButton({ code, invite }: { code: string; invite: InvitePreview | null }) {
  const navigate = useNavigate();
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function join() {
    setJoining(true);
    setError(null);
    try {
      await acceptInvite(code);
      await navigate({ to: "/lists" });
      if (invite) notify(`Welcome to ${invite.householdName}`);
    } catch (err) {
      setError(errorMessage(err, "Couldn't join the household. Try again."));
      setJoining(false);
    }
  }

  return (
    <>
      <Button
        size="xl"
        disabled={!invite || joining}
        onClick={() => void join()}
        className="mt-6 w-full"
      >
        {joining && <Spinner />}
        Join household
      </Button>
      {error && (
        <p role="alert" className="mt-3 text-sm text-destructive">
          {error}
        </p>
      )}
    </>
  );
}

/** The eight cells, what's wrong with the code in them, and ways to fix it */
function CodeField({
  code,
  lookup,
  onChange,
}: {
  code: string;
  lookup: ReturnType<typeof openEntry>["lookup"];
  onChange: (code: string) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  // Nothing filled in yet: the page is for typing a code, so start there
  const startEmpty = useRef(code === "");
  useEffect(() => {
    if (startEmpty.current) inputRef.current?.focus();
  }, []);
  const wrong = lookup.status === "wrong";
  const problem = wrong || lookup.status === "failed" ? lookup.message : null;

  async function paste() {
    // Refused, or nothing like a code: the field still takes a paste
    const pasted = extractInviteCode(await navigator.clipboard.readText().catch(() => ""));
    if (pasted) onChange(pasted);
  }

  return (
    <div className="mt-6">
      <label htmlFor="invite-code" className="text-sm font-[750]">
        Invite code
      </label>
      <div className="mt-2">
        <InviteCodeSlots
          id="invite-code"
          inputRef={inputRef}
          value={code}
          onChange={onChange}
          invalid={wrong}
          describedBy="invite-code-note"
        />
      </div>
      <p
        id="invite-code-note"
        aria-live="polite"
        className={cn(
          "mt-2 flex min-h-5 items-center gap-2 text-sm text-pretty",
          wrong ? "text-destructive" : "text-muted-foreground",
        )}
      >
        {lookup.status === "loading" && (
          <>
            <Spinner className="size-3.5" />
            Looking up this code…
          </>
        )}
        {problem}
      </p>
      {lookup.status !== "found" && lookup.status !== "loading" && (
        <div className="mt-2 flex flex-wrap gap-2">
          {lookup.status === "failed" && (
            <Button variant="secondary" size="lg" onClick={() => onChange(code)}>
              <ArrowClockwiseIcon />
              Try again
            </Button>
          )}
          {wrong && (
            // The code stays: most are one letter off, and a tap on a cell picks it
            <Button variant="secondary" size="lg" onClick={() => inputRef.current?.focus()}>
              <PencilSimpleIcon />
              Edit code
            </Button>
          )}
          <Button variant="secondary" size="lg" onClick={() => void paste()}>
            <ClipboardTextIcon />
            Paste
          </Button>
        </div>
      )}
    </div>
  );
}

/** Who lives there; with the household's name when the slab doesn't have it */
function Faces({ invite, named }: { invite: InvitePreview; named: boolean }) {
  return (
    <section className="mt-5 flex items-center gap-3.5 rounded-[20px] bg-card p-4 shadow-card">
      <div className="flex -space-x-2 *:rounded-full *:ring-2 *:ring-card">
        {invite.members.slice(0, 4).map((member, index) => (
          <UserAvatar key={index} name={member.name} image={member.image} />
        ))}
      </div>
      <div className="min-w-0 flex-1 text-sm text-muted-foreground">
        {named && (
          <h2 className="text-lg leading-tight font-[750] break-words text-foreground">
            {invite.householdName}
          </h2>
        )}
        <p>{named ? whoIsHere(invite.members) : names(invite.members)}</p>
      </div>
    </section>
  );
}

function names(members: InvitePreview["members"]) {
  return members.map((member) => member.name).join(", ");
}
