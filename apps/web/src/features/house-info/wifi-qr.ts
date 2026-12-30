import type { EntryContent } from "./house-info.api.ts";

type WifiFields = Extract<EntryContent, { kind: "wifi" }>["fields"];

export function wifiPayload({ network, password, security }: WifiFields): string {
  const pass = security === "nopass" ? "" : `P:${escaped(password)};`;
  return `WIFI:T:${security};S:${escaped(network)};${pass};`;
}

const escaped = (value: string) => value.replaceAll(/[\\;,":]/g, (char) => `\\${char}`);
