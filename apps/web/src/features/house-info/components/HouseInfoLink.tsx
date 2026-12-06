import { useQuery } from "@tanstack/react-query";

import { HouseLineIcon } from "@/components/icons.ts";
import { SettingLink } from "@/components/layout/SettingRow.tsx";

import { houseInfoQuery } from "../house-info.queries.ts";
import { m } from "@/paraglide/messages.js";

/** The Household page's way into House info, with how many entries it holds once they've loaded */
export function HouseInfoLink() {
  const { data } = useQuery(houseInfoQuery());
  const count = data?.entries.length;
  return (
    <SettingLink
      to="/household/info"
      icon={HouseLineIcon}
      title={m.house_info_title()}
      sub={m.house_info_link_sub()}
      value={count === undefined || count === 0 ? undefined : count}
    />
  );
}
