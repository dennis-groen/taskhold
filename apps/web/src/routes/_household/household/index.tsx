import { createFileRoute, getRouteApi } from "@tanstack/react-router";

import { PaletteIcon, SparkleIcon, UserCircleIcon } from "@/components/icons.ts";
import { SettingLink } from "@/components/layout/SettingRow.tsx";
import { EndDemoButton } from "@/features/demo/components/EndDemoButton.tsx";
import { HouseInfoLink } from "@/features/house-info/components/HouseInfoLink.tsx";
import { HouseholdOverviewPage } from "@/features/households/components/HouseholdOverviewPage.tsx";
import { NotificationsLink } from "@/features/reminders/components/NotificationsLink.tsx";
import { useTheme, type ThemeChoice } from "@/lib/theme.ts";
import { WHATS_NEW } from "@/lib/whats-new.ts";
import { m } from "@/paraglide/messages.js";

const householdRoute = getRouteApi("/_household");

export const Route = createFileRoute("/_household/household/")({
  component: HouseholdRoute,
});

const THEME_NAMES: Record<ThemeChoice, () => string> = {
  light: m.theme_light,
  dark: m.theme_dark,
  system: m.theme_auto,
};

/**
 * The Household page, with a row per page of settings. Add a setting by adding its row here and a
 * route beside this file.
 */
function HouseholdRoute() {
  const { user, demoEndsAt } = householdRoute.useRouteContext();
  const { choice } = useTheme();

  return (
    <HouseholdOverviewPage
      endDemo={demoEndsAt ? <EndDemoButton /> : undefined}
      houseInfo={<HouseInfoLink />}
      settings={
        <>
          <NotificationsLink />
          <SettingLink
            to="/household/appearance"
            icon={PaletteIcon}
            title={m.appearance_title()}
            sub={m.appearance_sub()}
            value={THEME_NAMES[choice]()}
          />
          <SettingLink
            to="/household/whats-new"
            icon={SparkleIcon}
            title={m.whats_new_title()}
            sub={WHATS_NEW[0]?.title ?? m.whats_new_check()}
          />
          <SettingLink
            to="/household/account"
            icon={UserCircleIcon}
            title={m.auth_account()}
            sub={
              <span className="block truncate">
                {demoEndsAt ? m.auth_demo_visitor() : user.email}
              </span>
            }
          />
        </>
      }
    />
  );
}
