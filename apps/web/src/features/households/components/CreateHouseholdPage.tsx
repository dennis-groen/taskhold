import { getRouteApi, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState, type SubmitEvent, type ReactNode } from "react";

import { FieldError } from "@/components/FieldError.tsx";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { errorMessage } from "@taskhold/core/lib/api.ts";
import { useFieldErrors } from "@/lib/use-field-errors.ts";

import {
  MAX_HOUSEHOLD_NAME,
  suggestHouseholdNames,
} from "@taskhold/core/features/households/household-names.ts";
import { createHousehold } from "@taskhold/core/features/households/households.api.ts";
import { SetupSlab } from "./SetupSlab.tsx";

const routeApi = getRouteApi("/onboarding/create");

export function CreateHouseholdPage({ account }: { account: ReactNode }) {
  const { user } = routeApi.useRouteContext();
  const navigate = useNavigate();
  const nameRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState("");
  const [creating, setCreating] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const errors = useFieldErrors<"name">();

  useEffect(() => nameRef.current?.focus(), []);

  function changeName(next: string) {
    setName(next);
    setFailure(null);
    errors.clear();
  }

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!name.trim()) {
      errors.show({ field: "name", message: "Give your household a name." }, nameRef.current);
      return;
    }
    setCreating(true);
    setFailure(null);
    try {
      await createHousehold(name);
      await navigate({ to: "/invite", search: { created: true } });
    } catch (err) {
      setFailure(errorMessage(err, "Couldn't create the household. Try again."));
      setCreating(false);
    }
  }

  return (
    <>
      <SetupSlab title="Name your household" people={[user]} back="/onboarding" account={account}>
        Everyone who joins sees this name.
      </SetupSlab>

      <form onSubmit={(event) => void submit(event)} noValidate className="mt-6">
        <label htmlFor="household-name" className="text-sm font-[750]">
          Household name
        </label>
        <Input
          ref={nameRef}
          id="household-name"
          name="name"
          value={name}
          onChange={(event) => changeName(event.target.value)}
          maxLength={MAX_HOUSEHOLD_NAME}
          autoComplete="off"
          {...errors.describe("name")}
          className="mt-2 h-12 rounded-xl px-4 text-base md:text-base"
        />
        <FieldError error={errors.messageFor("name")} className="mt-2" />

        <ul aria-label="Suggestions" className="mt-3 flex flex-wrap gap-2">
          {suggestHouseholdNames(user.name).map((suggestion) => (
            <li key={suggestion} className="max-w-full">
              <Button
                variant="chip"
                aria-pressed={name === suggestion}
                onClick={() => changeName(suggestion)}
                className="max-w-full"
              >
                <span className="truncate">{suggestion}</span>
              </Button>
            </li>
          ))}
        </ul>

        <Button type="submit" size="xl" disabled={creating} className="mt-6 w-full">
          {creating && <Spinner />}
          Create household
        </Button>
        {failure && (
          <p role="alert" className="mt-3 text-sm text-destructive">
            {failure}
          </p>
        )}
      </form>
    </>
  );
}
