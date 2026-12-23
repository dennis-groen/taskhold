import { useState } from "react";

import { cn } from "cn";

import { EyeIcon, EyeSlashIcon, QrCodeIcon } from "@/components/icons.ts";
import { SHEET_BODY, SheetContent, SheetEyebrow } from "@/components/layout/Sheet.tsx";
import { Button } from "@/components/ui/button";
import { Drawer, DrawerDescription, DrawerTitle } from "@/components/ui/drawer";

import { qrModules } from "../qr-code.ts";
import { useShown } from "../use-shown.ts";
import { wifiPayload } from "../wifi-qr.ts";

type WifiFields = {
  network: string;
  password: string;
  security: "WPA" | "WEP" | "nopass";
};

// Around the code, in modules, so cameras can find its edges
const QUIET_ZONE = 4;

/**
 * A Wi-Fi network as a QR code a guest's phone camera joins from, made on this phone so it works
 * offline. The sheet is held up for a guest to scan, so the password is only written out once Show
 * password is tapped, for a phone that can't scan or a laptop.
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
            <SheetEyebrow icon={QrCodeIcon}>Join the Wi-Fi</SheetEyebrow>
            <div className={cn("flex flex-col items-center overflow-y-auto", SHEET_BODY, "pt-2")}>
              <QrCode text={wifiPayload(wifi)} label={`QR code to join ${wifi.network}`} />
              <DrawerTitle className="mt-4 max-w-full text-center font-heading text-2xl break-words">
                {wifi.network}
              </DrawerTitle>
              <DrawerDescription className="mt-1 text-center text-sm text-pretty text-muted-foreground">
                Point a phone's camera at the code to join.
                {wifi.security !== "nopass" &&
                  wifi.password === "" &&
                  " It has no password saved yet: add it with the pencil on the card, or the code won't join."}
              </DrawerDescription>
              {wifi.security !== "nopass" && wifi.password !== "" && (
                <Password>{wifi.password}</Password>
              )}
            </div>
          </>
        )}
      </SheetContent>
    </Drawer>
  );
}

/** The password to type, once asked for. It starts hidden each time the sheet opens. */
function Password({ children }: { children: string }) {
  const [shown, setShown] = useShown();
  const ShowIcon = shown ? EyeSlashIcon : EyeIcon;
  return (
    <>
      <Button variant="soft" size="xl" className="mt-4" onClick={() => setShown(!shown)}>
        <ShowIcon aria-hidden weight="bold" />
        {shown ? "Hide password" : "Show password"}
      </Button>
      {/* Its room is kept, so the code doesn't move under a camera when the password shows */}
      <p
        aria-live="polite"
        className="mt-2 min-h-8 max-w-full text-center text-xl leading-8 font-[650] break-words"
      >
        {shown && children}
      </p>
    </>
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
