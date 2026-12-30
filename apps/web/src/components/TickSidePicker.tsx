import { TickSidePicture } from "@/components/TickSidePicture.tsx";
import { PictureChoices, type PictureChoice } from "@/components/PictureChoices.tsx";
import { useTickSide, type TickSide } from "@/lib/tick-side.ts";

const CHOICES: PictureChoice<TickSide>[] = [
  { value: "left", label: "Left-handed", picture: <TickSidePicture side="left" /> },
  { value: "right", label: "Right-handed", picture: <TickSidePicture side="right" /> },
];

export function TickSidePicker() {
  const [side, setSide] = useTickSide();
  return <PictureChoices legend="Layout" choices={CHOICES} value={side} onChange={setSide} />;
}
