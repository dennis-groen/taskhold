import { errorMessage } from "./api.ts";
import { platform, type ToastAction } from "./platform.ts";

export function offerUndo(
  message: string,
  onUndo: () => void,
  { detail, onCommit }: { detail?: string; onCommit?: () => void } = {},
): void {
  let settled = false;
  platform().showToast({
    kind: "action",
    message,
    detail,
    action: {
      label: "Undo",
      onClick: () => {
        if (settled) return;
        settled = true;
        onUndo();
      },
    },
    onClose: () => {
      if (settled) return;
      settled = true;
      onCommit?.();
    },
  });
}

export function notify(message: string, detail?: string): void {
  platform().showToast({ kind: "notice", message, detail });
}

export function inform(message: string, detail?: string): void {
  platform().showToast({ kind: "notice", message, detail, tone: "info" });
}

export function notifyAction(message: string, action: ToastAction, detail?: string): void {
  platform().showToast({ kind: "action", message, detail, action });
}

export function changeFailed(err: unknown, fallback: string): void {
  platform().showToast({ kind: "failure", message: errorMessage(err, fallback), tone: "error" });
}
