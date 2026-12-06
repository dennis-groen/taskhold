import { useState } from "react";

import { cn } from "cn";

import { QrCodeIcon } from "@/components/icons.ts";
import { SHEET_BODY, SheetContent, SheetEyebrow } from "@/components/layout/Sheet.tsx";
import { Drawer, DrawerDescription, DrawerTitle } from "@/components/ui/drawer";

import { qrModules } from "../qr-code.ts";
import { wifiPayload } from "../wifi-qr.ts";
import { m } from "@/paraglide/messages.js";

type WifiFields = {
  network: string;
  password: string;
  security: "WPA" | "WEP" | "nopass";
  /** Whether the card shows the password as dots, behind an eye */
  sensitive: boolean;
};

// Around the code, in modules, so cameras can find its edges
const QUIET_ZONE = 4;

/**
 * A Wi-Fi network as a QR code a guest's phone camera joins from, made on this phone so it works
 * offline. The password isn't written out: the sheet is held up for a guest to scan, and whoever
 * needs to type it has it on the card, behind its eye.
 */
export function WifiQrSheet({
  wifi: open,
  onClose,
}: {
  wifi: WifiFields | null;
  onClose: () => void;
}) {
  // Keeps showing the network while the sheet slides away, instead of collapsing as it goes
  const [wifi, setWifi] = useState(open);
  if (open !== null && open !== wifi) setWifi(open);
  return (
    <Drawer open={open !== null} onOpenChange={(isOpen) => !isOpen && onClose()}>
      <SheetContent>
        {wifi && (
          <>
            <SheetEyebrow icon={QrCodeIcon}>{m.house_info_join_wifi()}</SheetEyebrow>
            <div className={cn("flex flex-col items-center overflow-y-auto", SHEET_BODY, "pt-2")}>
              <QrCode
                text={wifiPayload(wifi)}
                label={m.house_info_qr_label({ network: wifi.network })}
              />
              <DrawerTitle className="mt-4 max-w-full text-center font-heading text-2xl break-words">
                {wifi.network}
              </DrawerTitle>
              <DrawerDescription className="mt-1 text-center text-sm text-pretty text-muted-foreground">
                {m.house_info_qr_point()}
                {wifi.security !== "nopass" &&
                  (wifi.password === ""
                    ? m.house_info_qr_no_password()
                    : wifi.sensitive
                      ? m.house_info_qr_tap_eye()
                      : m.house_info_qr_on_card())}
              </DrawerDescription>
            </div>
          </>
        )}
      </SheetContent>
    </Drawer>
  );
}

/** Dark on white in both themes, as cameras expect */
function QrCode({ text, label }: { text: string; label: string }) {
  const modules = qrModules(text);
  const size = modules.length + QUIET_ZONE * 2;
  const path = modules
    .flatMap((row, y) =>
      row.map((dark, x) => (dark ? `M${x + QUIET_ZONE} ${y + QUIET_ZONE}h1v1h-1z` : "")),
    )
    .join("");
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${size} ${size}`}
      shapeRendering="crispEdges"
      className="aspect-square w-full max-w-[18rem] shrink-0 rounded-2xl"
    >
      <rect width={size} height={size} fill="#ffffff" />
      <path d={path} fill="#000000" />
    </svg>
  );
}
