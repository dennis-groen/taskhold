import { Link } from "@tanstack/react-router";

import { MagnifyingGlassIcon } from "@/components/icons.ts";
import { EmptyState } from "@/components/layout/EmptyState.tsx";
import { buttonVariants } from "@/components/ui/button";

/** For an address that isn't a page: an old link, or one typed wrong */
export function NotFoundPage({ inHousehold }: { inHousehold: boolean }) {
  "use no memo";
  return (
    <div className="flex flex-col items-center pt-[max(4rem,18svh)]">
      <h1 className="text-title text-center text-balance">This page isn't here</h1>
      <EmptyState icon={MagnifyingGlassIcon} className="pt-6 pb-5">
        The link may be old, or have a typing mistake in it.
      </EmptyState>
      <Link to={inHousehold ? "/household" : "/lists"} className={buttonVariants({ size: "xl" })}>
        {inHousehold ? "Go to Household" : "Go to Shopping"}
      </Link>
    </div>
  );
}
