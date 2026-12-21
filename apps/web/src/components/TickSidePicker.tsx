import { TickSidePicture } from "@/components/TickSidePicture.tsx";
import { PictureChoices, type PictureChoice } from "@/components/PictureChoices.tsx";
import { useTickSide, type TickSide } from "@/lib/tick-side.ts";

// Left on the left and right on the right, where the thumbs are
const CHOICES: PictureChoice<TickSide>[] = [
  { value: "left", label: "Left-handed", picture: <TickSidePicture side="left" /> },
  { value: "right", label: "Right-handed", picture: <TickSidePicture side="right" /> },
];

/** Which edge of every row the round button sits on, under the thumb that taps it */
export function TickSidePicker() {
  const [side, setSide] = useTickSide();
  return <PictureChoices legend="Layout" choices={CHOICES} value={side} onChange={setSide} />;
}
