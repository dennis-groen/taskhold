import { Link, getRouteApi, useNavigate } from "@tanstack/react-router";
import { useRef, useState } from "react";

import { BackLink } from "@/components/BackLink.tsx";
import { ClipboardTextIcon, PencilSimpleIcon } from "@/components/icons.ts";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Spinner } from "@/components/ui/spinner";
import { UserAvatar } from "@/components/UserAvatar.tsx";
import { errorMessage } from "@/lib/api.ts";
import { notify } from "@/lib/feedback.ts";

import { InviteCodeSlots } from "./InviteCodeSlots.tsx";
import { acceptInvite, lookUpInvite, type InvitePreview } from "../households.api.ts";
import { INVITE_CODE_LENGTH, extractInviteCode } from "../invite-code.ts";
import { m } from "@/paraglide/messages.js";

const routeApi = getRouteApi("/onboarding/join");

export function JoinHouseholdPage() {
  const navigate = useNavigate();
  const initialLookup = routeApi.useLoaderData();
  const { code: initialCode } = routeApi.useSearch();

  const [code, setCode] = useState(initialCode ?? "");
  const [lookup, setLookup] = useState(initialLookup);
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);
  // Drops answers for a code that has been edited since the lookup started
  const latestCode = useRef(code);

  async function changeCode(next: string) {
    setCode(next);
    setJoinError(null);
    latestCode.current = next;

    if (next.length < INVITE_CODE_LENGTH) {
      setLookup({ status: "idle" });
      return;
    }
    setLookup({ status: "loading" });
    const result = await lookUpInvite(next);
    if (latestCode.current === next) setLookup(result);
  }

  async function join() {
    setJoining(true);
    setJoinError(null);
    try {
      await acceptInvite(code);
      await navigate({ to: "/lists" });
      if (invite) notify(m.households_welcome({ household: invite.householdName }));
    } catch (err) {
      setJoinError(errorMessage(err, m.households_join_failed()));
      setJoining(false);
    }
  }

  const invite = lookup.status === "found" ? lookup.invite : null;

  async function paste() {
    try {
      const text = await navigator.clipboard.readText();
      const pasted = extractInviteCode(text);
      if (pasted) await changeCode(pasted.toUpperCase());
    } catch {
      // Reading the clipboard was refused; the field still takes a paste
    }
  }

  return (
    <>
      <BackLink to="/onboarding" />
      <header className="mt-2 rounded-[1.75rem] bg-(--home-slab) px-5 pt-5 pb-6 text-(--home-on)">
        <h1 className="text-[2rem] leading-none font-[850] tracking-[-0.02em] [font-stretch:125%]">
          {m.households_your_household()}
        </h1>
        <p className="mt-2 text-[0.9375rem] text-pretty opacity-85">{m.households_join_intro()}</p>
      </header>

      <Field className="mt-6" data-invalid={lookup.status === "error" ? true : undefined}>
        <FieldLabel htmlFor="invite-code">{m.households_invite_code()}</FieldLabel>
        <InviteCodeSlots
          id="invite-code"
          value={code}
          onChange={(next) => void changeCode(next)}
          invalid={lookup.status === "error"}
        />
        {lookup.status === "error" && (
          <>
            <FieldError>{lookup.message}</FieldError>
            <div className="flex gap-2">
              <Button variant="secondary" size="lg" onClick={() => void changeCode("")}>
                <PencilSimpleIcon />
                {m.households_edit_code()}
              </Button>
              <Button variant="secondary" size="lg" onClick={() => void paste()}>
                <ClipboardTextIcon />
                {m.households_paste()}
              </Button>
            </div>
          </>
        )}
        {lookup.status === "idle" && (
          <FieldDescription>{m.households_code_where()}</FieldDescription>
        )}
        {lookup.status === "loading" && (
          <FieldDescription className="flex items-center gap-2">
            <Spinner className="size-3.5" aria-label={m.common_loading()} />
            {m.households_looking_up()}
          </FieldDescription>
        )}
      </Field>

      {invite && (
        <section
          aria-live="polite"
          className="mt-6 rounded-[1.375rem] bg-card p-4 shadow-card transition-[opacity,translate] duration-300 ease-(--ease-out) starting:translate-y-1 starting:opacity-0 motion-reduce:transition-none sm:p-5"
        >
          <h2 className="font-heading text-xl font-bold tracking-[-0.02em]">
            {invite.householdName}
          </h2>
          <div className="mt-3 flex items-center gap-3">
            <div className="flex -space-x-2 *:rounded-full *:ring-2 *:ring-card">
              {invite.members.slice(0, 4).map((member, index) => (
                <UserAvatar key={index} name={member.name} image={member.image} size="sm" />
              ))}
            </div>
            <p className="text-sm text-muted-foreground">{whoIsHere(invite.members)}</p>
          </div>
        </section>
      )}

      <Button
        size="xl"
        disabled={!invite || joining}
        onClick={() => void join()}
        className="mt-6 w-full bg-foreground text-background hover:bg-foreground/90"
      >
        {joining && <Spinner aria-label={m.common_loading()} />}
        <span className="truncate">
          {invite
            ? m.households_join_named({ household: invite.householdName })
            : m.households_join()}
        </span>
      </Button>
      {joinError && (
        <p role="alert" className="mt-3 text-sm text-destructive">
          {joinError}
        </p>
      )}
      <Link
        to="/onboarding/create"
        className="mt-3 flex min-h-11 items-center justify-center rounded-xl text-[0.9375rem] font-[650] text-muted-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/80 active:opacity-60"
      >
        {m.households_start_instead()}
      </Link>
    </>
  );
}

function firstName(name: string) {
  return name.trim().split(/\s+/)[0] ?? name;
}

function whoIsHere(members: InvitePreview["members"]) {
  const [first, second] = members;
  if (!first) return m.households_here_nobody();
  if (!second) return m.households_here_one({ name: first.name });
  const names = { first: firstName(first.name), second: firstName(second.name) };
  if (members.length === 2) return m.households_here_two(names);
  return m.households_here_more({ ...names, others: members.length - 2 });
}
