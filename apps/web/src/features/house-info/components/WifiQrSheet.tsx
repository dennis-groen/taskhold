import { cn } from "cn";

import { QrCodeIcon } from "@/components/icons.ts";
import { SHEET_BODY, SheetContent, SheetEyebrow } from "@/components/layout/Sheet.tsx";
import { Drawer, DrawerDescription, DrawerTitle } from "@/components/ui/drawer";

import { qrModules } from "../qr-code.ts";
import { wifiPayload } from "../wifi-qr.ts";

type WifiFields = { network: string; password: string; security: "WPA" | "WEP" | "nopass" };

// Around the code, in modules, so cameras can find its edges
const QUIET_ZONE = 4;

/**
 * A Wi-Fi network as a QR code a guest's phone camera joins from, made on this phone so it works
 * offline. Opening it shows the password, so it says so plainly under the code.
 */
export function WifiQrSheet({ wifi, onClose }: { wifi: WifiFields | null; onClose: () => void }) {
  return (
    <Drawer open={wifi !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent>
        {wifi && (
          <>
            <SheetEyebrow icon={QrCodeIcon}>Join the Wi-Fi</SheetEyebrow>
            <div className={cn("flex flex-col items-center overflow-y-auto", SHEET_BODY, "pt-2")}>
              <QrCode text={wifiPayload(wifi)} label={`QR code to join ${wifi.network}`} />
              <DrawerTitle className="mt-4 font-heading text-2xl break-all">
                {wifi.network}
              </DrawerTitle>
              <DrawerDescription className="mt-1 text-center text-sm text-muted-foreground">
                Point a phone's camera at the code to join.
              </DrawerDescription>
              {wifi.security !== "nopass" && wifi.password && (
                <p className="mt-3 rounded-2xl bg-muted px-4 py-2 text-center text-base break-all">
                  <span className="sr-only">Password: </span>
                  {wifi.password}
                </p>
              )}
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
      className="aspect-square w-full max-w-[18rem] rounded-2xl"
    >
      <rect width={size} height={size} fill="#ffffff" />
      <path d={path} fill="#000000" />
    </svg>
  );
}
