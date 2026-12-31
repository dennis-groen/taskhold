import { useQuery } from "@tanstack/react-query";

import { HouseLineIcon } from "@/components/icons.ts";
import { SettingLink } from "@/components/layout/SettingRow.tsx";

import { houseInfoQuery } from "@taskhold/core/features/house-info/house-info.queries.ts";

export function HouseInfoLink() {
  const { data } = useQuery(houseInfoQuery());
  const count = data?.entries.length;
  return (
    <SettingLink
      to="/household/info"
      icon={HouseLineIcon}
      title="House info"
      sub="Wi-Fi, door codes, who to call"
      value={count === undefined || count === 0 ? undefined : count}
    />
  );
}
