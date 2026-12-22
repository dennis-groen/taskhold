// When a page whose data takes a moment shows its skeleton (router.tsx)

export const PAGE_PENDING = {
  /** A page that loads faster than this never shows one */
  defaultPendingMs: 300,
  /**
   * The page takes over from its skeleton as soon as its data arrives. The router's own default
   * keeps a skeleton up for at least 500 ms, which held back pages that were ready.
   */
  defaultPendingMinMs: 0,
} as const;
