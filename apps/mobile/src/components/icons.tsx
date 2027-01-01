import type { ReactNode } from "react";
import Svg, { Circle, Path, Polyline } from "react-native-svg";

type IconProps = { size: number; color: string };

function Strokes({ size, color, children }: IconProps & { children: ReactNode }) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 256 256"
      fill="none"
      stroke={color}
      strokeWidth={24}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {children}
    </Svg>
  );
}

export function CheckIcon(props: IconProps) {
  return (
    <Strokes {...props}>
      <Polyline points="40 144 96 200 224 72" />
    </Strokes>
  );
}

export function CaretLeftIcon(props: IconProps) {
  return (
    <Strokes {...props}>
      <Polyline points="160 208 80 128 160 48" />
    </Strokes>
  );
}

export function CaretDownIcon(props: IconProps) {
  return (
    <Strokes {...props}>
      <Polyline points="208 96 128 176 48 96" />
    </Strokes>
  );
}

export function ClockIcon(props: IconProps) {
  return (
    <Strokes {...props}>
      <Circle cx={128} cy={128} r={96} />
      <Polyline points="128 72 128 128 176 128" />
    </Strokes>
  );
}

export function CloudSlashIcon(props: IconProps) {
  return (
    <Strokes {...props}>
      <Path d="M80 92a60 60 0 1 0-8 120h104a76 76 0 0 0 14-1M232 168a76 76 0 0 0-106-96" />
      <Path d="M48 40 208 216" />
    </Strokes>
  );
}

export function GoogleIcon({ size }: { size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path
        fill="#4285F4"
        d="M23.52 12.27c0-.85-.08-1.67-.22-2.45H12v4.64h6.46a5.52 5.52 0 0 1-2.4 3.62v3h3.88c2.27-2.09 3.58-5.17 3.58-8.81Z"
      />
      <Path
        fill="#34A853"
        d="M12 24c3.24 0 5.96-1.07 7.94-2.9l-3.88-3.02c-1.07.72-2.45 1.15-4.06 1.15-3.13 0-5.78-2.11-6.72-4.95H1.27v3.11A12 12 0 0 0 12 24Z"
      />
      <Path
        fill="#FBBC05"
        d="M5.28 14.28a7.2 7.2 0 0 1 0-4.56V6.61H1.27a12 12 0 0 0 0 10.78l4.01-3.11Z"
      />
      <Path
        fill="#EA4335"
        d="M12 4.77c1.76 0 3.34.61 4.59 1.8l3.44-3.44A11.5 11.5 0 0 0 12 0 12 12 0 0 0 1.27 6.61l4.01 3.11C6.22 6.88 8.87 4.77 12 4.77Z"
      />
    </Svg>
  );
}
