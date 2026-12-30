import { zValidator } from "@hono/zod-validator";
import type { ValidationTargets } from "hono";
import type { ZodType } from "zod";

import type { ApiErrorBody } from "./errors.ts";

const validators = new WeakMap<object, { target: keyof ValidationTargets; schema: ZodType }>();

export function validatedBy(handler: object) {
  return validators.get(handler);
}

export const validate = <Target extends keyof ValidationTargets, Schema extends ZodType>(
  target: Target,
  schema: Schema,
) => {
  const handler = zValidator(target, schema, (result, c) =>
    result.success
      ? undefined
      : c.json(
          {
            error: {
              code: "INVALID_REQUEST",
              message: result.error.issues[0]?.message ?? "Check the request and try again.",
            },
          } satisfies ApiErrorBody,
          400,
        ),
  );
  validators.set(handler, { target, schema });
  return handler;
};
