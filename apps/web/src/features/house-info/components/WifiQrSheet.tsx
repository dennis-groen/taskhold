import { useState } from "react";

import { cn } from "cn";

import { EyeIcon, EyeSlashIcon, QrCodeIcon } from "@/components/icons.ts";
import { Sheet, SHEET_BODY, SheetContent, SheetEyebrow } from "@/components/layout/Sheet.tsx";
import { Button } from "@/components/ui/button";
import { DrawerDescription, DrawerTitle } from "@/components/ui/drawer";

import { qrModules } from "@taskhold/core/features/house-info/qr-code.ts";
import { useShown } from "../use-shown.ts";
import { wifiPayload } from "@taskhold/core/features/house-info/wifi-qr.ts";

type WifiFields = {
  network: string;
  password: string;
  security: "WPA" | "WEP" | "nopass";
};

const QUIET_ZONE = 4;

export function WifiQrSheet({
  wifi: open,
  onClose,
}: {
  wifi: WifiFields | null;
  onClose: () => void;
}) {
  const [wifi, setWifi] = useState(open);
  if (open !== null && open !== wifi) setWifi(open);
  return (
    <Sheet open={open !== null} onOpenChange={(isOpen) => !isOpen && onClose()}>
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
    </Sheet>
  );
}

function Password({ children }: { children: string }) {
  const [shown, setShown] = useShown();
  const ShowIcon = shown ? EyeSlashIcon : EyeIcon;
  return (
    <>
      <Button variant="soft" size="xl" className="mt-4" onClick={() => setShown(!shown)}>
        <ShowIcon aria-hidden weight="bold" />
        {shown ? "Hide password" : "Show password"}
      </Button>
      <p
        aria-live="polite"
        className="mt-2 min-h-8 max-w-full text-center text-xl leading-8 font-[650] break-words"
      >
        {shown && children}
      </p>
    </>
  );
}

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
