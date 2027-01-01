export type Secrets = {
  read: () => string | null;
  write: (value: string) => void;
  remove: () => void;
};

export type Session = {
  header: () => string | null;
  keepFrom: (setCookie: string | null) => void;
};

export function createSession(secrets: Secrets): Session {
  const cookies = readSaved(secrets);

  function save() {
    try {
      if (cookies.size === 0) secrets.remove();
      else secrets.write(JSON.stringify([...cookies]));
    } catch {
      return;
    }
  }

  return {
    header: () =>
      cookies.size === 0
        ? null
        : [...cookies].map(([name, value]) => `${name}=${value}`).join("; "),
    keepFrom: (setCookie) => {
      const changes = setCookie ? parseSetCookie(setCookie) : [];
      for (const { name, value, ended } of changes) {
        if (ended) cookies.delete(name);
        else cookies.set(name, value);
      }
      if (changes.length > 0) save();
    },
  };
}

function readSaved(secrets: Secrets): Map<string, string> {
  try {
    const saved: unknown = JSON.parse(secrets.read() ?? "[]");
    return new Map(Array.isArray(saved) ? saved.filter(isPair) : []);
  } catch {
    return new Map();
  }
}

function isPair(entry: unknown): entry is [string, string] {
  return (
    Array.isArray(entry) && entry.length === 2 && entry.every((part) => typeof part === "string")
  );
}

const BETWEEN_COOKIES = /,\s*(?=[^\s;,=]+=)/;

function parseSetCookie(header: string): { name: string; value: string; ended: boolean }[] {
  return header.split(BETWEEN_COOKIES).flatMap((cookie) => {
    const [pair = "", ...attributes] = cookie.split(";");
    const at = pair.indexOf("=");
    if (at < 1) return [];
    return [
      {
        name: pair.slice(0, at).trim(),
        value: pair.slice(at + 1).trim(),
        ended: attributes.some(endsIt),
      },
    ];
  });
}

function endsIt(attribute: string): boolean {
  const [name = "", value = ""] = attribute.split("=").map((part) => part.trim());
  if (name.toLowerCase() === "max-age") return Number(value) <= 0;
  return name.toLowerCase() === "expires" && value.includes(" 1970 ");
}
