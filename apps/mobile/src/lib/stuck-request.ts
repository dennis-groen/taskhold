type Connect = (url: string, init?: RequestInit) => Promise<Response>;

const GIVE_UP_AFTER = Temporal.Duration.from({ seconds: 15 });
const BODY_READERS = ["arrayBuffer", "blob", "json", "text"] as const;

export function givingUp(connect: Connect): Connect {
  return async (url, init) => {
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), GIVE_UP_AFTER.total("milliseconds"));
    const done = () => clearTimeout(timer);
    try {
      const response = await connect(url, { ...init, signal: stop.signal });
      return watchingBody(response, done);
    } catch (cause) {
      done();
      throw unreachable(cause);
    }
  };
}

export function unreachable(cause: unknown): TypeError {
  return new TypeError("Couldn't reach taskhold", { cause });
}

function watchingBody(response: Response, done: () => void): Response {
  for (const reader of BODY_READERS) {
    const read: () => Promise<unknown> = response[reader].bind(response);
    const watched = () =>
      read()
        .catch((cause: unknown) => {
          if (!isNonsense(cause)) throw unreachable(cause);
          throw new SyntaxError("The API's answer isn't JSON", { cause });
        })
        .finally(done);
    Object.defineProperty(response, reader, { value: watched });
  }
  return response;
}

function isNonsense(cause: unknown): boolean {
  return (
    typeof cause === "object" && cause !== null && "name" in cause && cause.name === "SyntaxError"
  );
}
