import { Link } from "@tanstack/react-router";

import { PageHeading } from "@/components/layout/PageHeading.tsx";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "cn";
import { m } from "@/paraglide/messages.js";

/** For a list someone deleted, or a link to a list from another household */
export function ListNotFound() {
  return (
    <>
      <PageHeading title={m.shopping_list_gone_title()}>
        {m.shopping_list_gone_detail()}
      </PageHeading>
      <Link to="/lists" className={cn(buttonVariants({ size: "lg" }), "mt-8")}>
        {m.shopping_back_to_lists()}
      </Link>
    </>
  );
}
