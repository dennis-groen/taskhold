// What a Wi-Fi entry's QR code says, in the format iPhone and Android cameras offer to join from
import type { EntryContent } from "./house-info.api.ts";

type WifiFields = Extract<EntryContent, { kind: "wifi" }>["fields"];

export function wifiPayload({ network, password, security }: WifiFields): string {
  const pass = security === "nopass" ? "" : `P:${escaped(password)};`;
  return `WIFI:T:${security};S:${escaped(network)};${pass};`;
}

/** A backslash before each character the format uses to end or split a field */
const escaped = (value: string) => value.replaceAll(/[\\;,":]/g, (char) => `\\${char}`);
