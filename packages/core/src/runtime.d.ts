type TimerId = { readonly timer: unique symbol };

declare function setTimeout(run: (value: undefined) => void, ms?: number): TimerId;
declare function clearTimeout(timer: TimerId | undefined): void;
declare function setInterval(run: () => void, ms: number): TimerId;
declare function clearInterval(timer: TimerId | undefined): void;

declare const performance: { now(): number };

declare class TextEncoder {
  encode(text: string): Uint8Array<ArrayBuffer>;
}

declare class Blob {
  readonly size: number;
  readonly type: string;
}

interface RequestInit {
  method?: string;
  body?: unknown;
  headers?: unknown;
}

interface Response {
  readonly ok: boolean;
  readonly status: number;
  blob(): Promise<Blob>;
  json(): Promise<unknown>;
  text(): Promise<string>;
}
