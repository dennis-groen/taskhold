import { ThemePicture } from "@/components/ThemePicture.tsx";
import { PictureChoices, type PictureChoice } from "@/components/PictureChoices.tsx";
import { useTheme, type ThemeChoice } from "@/lib/theme.ts";

const CHOICES: PictureChoice<ThemeChoice>[] = [
  { value: "light", label: "Light", picture: <ThemePicture choice="light" /> },
  { value: "dark", label: "Dark", picture: <ThemePicture choice="dark" /> },
  { value: "system", label: "Auto", picture: <ThemePicture choice="system" /> },
];

/** Light, dark, or Auto: follow the device's setting, which is where everyone starts */
export function ThemePicker() {
  const { choice, setChoice } = useTheme();
  return <PictureChoices legend="Theme" choices={CHOICES} value={choice} onChange={setChoice} />;
}
