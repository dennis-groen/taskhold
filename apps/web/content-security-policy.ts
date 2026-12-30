import { createHash } from "node:crypto";

import type { Plugin } from "vite";

const sha256 = (text: string) => `'sha256-${createHash("sha256").update(text).digest("base64")}'`;

const POLICY: Record<string, string[]> = {
  "default-src": ["'self'"],
  "script-src": ["'self'"],
  "style-src": ["'self'", sha256("")],
  "img-src": ["'self'", "data:", "blob:", "https://*.googleusercontent.com"],
  "font-src": ["'self'", "data:"],
  "connect-src": ["'self'", "https://*.ingest.sentry.io", "https://*.ingest.de.sentry.io"],
  "worker-src": ["'self'", "blob:"],
  "object-src": ["'none'"],
  "base-uri": ["'none'"],
  "form-action": ["'self'"],
};

const INLINE_SCRIPT = /<script\b(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g;

export function contentSecurityPolicy(): Plugin {
  return {
    name: "taskhold:content-security-policy",
    apply: "build",
    transformIndexHtml: {
      order: "post",
      handler(html) {
        const hashes = [...html.matchAll(INLINE_SCRIPT)].map(([, body]) => sha256(body ?? ""));
        const directives = { ...POLICY, "script-src": [...POLICY["script-src"], ...hashes] };
        const content = Object.entries(directives)
          .map(([name, sources]) => `${name} ${sources.join(" ")}`)
          .join("; ");
        return {
          html,
          tags: [
            {
              tag: "meta",
              attrs: { "http-equiv": "Content-Security-Policy", content },
              injectTo: "head-prepend",
            },
          ],
        };
      },
    },
  };
}

const SONNER_INSERT_CSS = "function __insertCSS(code) {";

// https://github.com/emilkowalski/sonner/issues/449
export function withoutSonnerInlineStyles(): Plugin {
  return {
    name: "taskhold:without-sonner-inline-styles",
    apply: "build",
    transform(code, id) {
      if (!/[\\/]sonner[\\/]dist[\\/]index\.m?js$/.test(id)) return null;
      if (!code.includes(SONNER_INSERT_CSS)) {
        this.error(
          `sonner no longer injects its CSS with "${SONNER_INSERT_CSS}"; update content-security-policy.ts`,
        );
      }
      return { code: code.replace(SONNER_INSERT_CSS, `${SONNER_INSERT_CSS} return;`), map: null };
    },
  };
}
