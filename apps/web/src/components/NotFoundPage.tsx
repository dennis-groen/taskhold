import { Link } from "@tanstack/react-router";

import { MagnifyingGlassIcon } from "@/components/icons.ts";
import { buttonVariants } from "@/components/ui/button";

/** For an address that isn't a page: an old link, or one typed wrong */
export function NotFoundPage({ inHousehold }: { inHousehold: boolean }) {
  "use no memo";
  return (
    <div className="flex flex-col items-center pt-[max(4rem,18svh)]">
      <span
        aria-hidden
        className="grid size-14 place-items-center rounded-full bg-area-tint text-area-fg"
      >
        <MagnifyingGlassIcon className="size-7" />
      </span>
      <h1 className="mt-5 text-center text-title text-balance">This page isn't here</h1>
      <p className="mt-2 mb-6 text-center text-pretty text-muted-foreground">
        The link may be old, or have a typing mistake in it.
      </p>
      <Link to={inHousehold ? "/household" : "/lists"} className={buttonVariants({ size: "xl" })}>
        {inHousehold ? "Go to Household" : "Go to Shopping"}
      </Link>
    </div>
  );
}
