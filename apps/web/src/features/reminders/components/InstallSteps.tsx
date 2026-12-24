import { ExportIcon, PlusSquareIcon } from "@/components/icons.ts";

/** Putting taskhold on an iPhone's Home Screen, which is the only place it can notify from */
export function InstallSteps() {
  const steps = [
    <>
      Tap <b>Share</b>{" "}
      <ExportIcon aria-hidden weight="bold" className="inline size-4.5 align-[-3px]" /> in Safari's
      bar.
    </>,
    <>
      Choose <b>Add to Home Screen</b>{" "}
      <PlusSquareIcon aria-hidden weight="bold" className="inline size-4.5 align-[-3px]" />
    </>,
    <>Open taskhold from your Home Screen and turn on the reminder here.</>,
  ];
  return (
    <ol className="divide-y divide-border">
      {steps.map((step, index) => (
        <li key={index} className="flex items-start gap-3 py-3.5 text-[1.0625rem]">
          <span
            aria-hidden
            className="grid size-7 shrink-0 place-items-center rounded-full bg-muted text-sm font-[750]"
          >
            {index + 1}
          </span>
          <span className="pt-0.5">{step}</span>
        </li>
      ))}
    </ol>
  );
}
