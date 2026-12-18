import type { ColorValue } from "react-native";
import Svg, { Circle, Path, Rect } from "react-native-svg";

/**
 * FinTrack's icons: one drawn set, rounded, on a 24 pt grid. An icon always
 * comes with a word or an accessibility label on the control it sits in.
 */
type Shape = { d: string } | { rect: [number, number, number, number, number] } | { circle: [number, number, number] };

const ICONS = {
  home: [{ d: "M4 11l8-7 8 7v9h-5.5v-5.5h-5V20H4z" }],
  month: [{ rect: [4, 5, 16, 15, 3] }, { d: "M8 3v4M16 3v4M4 10h16" }],
  wealth: [{ d: "M4 17l5-6 4 3.5L20 6M15 6h5v5" }],
  settings: [{ d: "M4 7h9M18 7h2M4 17h2M11 17h9" }, { circle: [15.5, 7, 2.5] }, { circle: [8.5, 17, 2.5] }],
  gear: [
    { d: "M12.220 2h-.440a2 2 0 0 0-2 2v.180a2 2 0 0 1-1 1.730l-.430.250a2 2 0 0 1-2 0l-.150-.080a2 2 0 0 0-2.730.730l-.220.380a2 2 0 0 0 .730 2.730l.150.100a2 2 0 0 1 1 1.720v.510a2 2 0 0 1-1 1.740l-.150.090a2 2 0 0 0-.730 2.730l.220.380a2 2 0 0 0 2.730.730l.150-.080a2 2 0 0 1 2 0l.430.250a2 2 0 0 1 1 1.730V20a2 2 0 0 0 2 2h.440a2 2 0 0 0 2-2v-.180a2 2 0 0 1 1-1.730l.430-.250a2 2 0 0 1 2 0l.150.080a2 2 0 0 0 2.730-.730l.220-.390a2 2 0 0 0-.730-2.730l-.150-.080a2 2 0 0 1-1-1.740v-.500a2 2 0 0 1 1-1.740l.150-.090a2 2 0 0 0 .730-2.730l-.220-.380a2 2 0 0 0-2.730-.730l-.150.080a2 2 0 0 1-2 0l-.430-.250a2 2 0 0 1-1-1.730V4a2 2 0 0 0-2-2z" },
    { circle: [12, 12, 3] },
  ],
  plus: [{ d: "M12 5v14M5 12h14" }],
  info: [{ circle: [12, 12, 8.5] }, { d: "M12 11v5.5M12 7.700h.01" }],
  close: [{ d: "M6 6l12 12M18 6L6 18" }],
  check: [{ d: "M5 12.5l4.5 4.5L19 7.5" }],
  left: [{ d: "M14 6l-6 6 6 6" }],
  right: [{ d: "M10 6l6 6-6 6" }],
  down: [{ d: "M6 10l6 6 6-6" }],
  eye: [{ d: "M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" }, { circle: [12, 12, 3] }],
  eyeOff: [{ d: "M4 4l16 16M9.9 5.8A9 9 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a16 16 0 0 1-3 3.7M14.1 14.2A3 3 0 0 1 9.8 9.9M6.5 7.4A16 16 0 0 0 2.5 12S6 18.5 12 18.5a9 9 0 0 0 3.6-.8" }],
  face: [{ d: "M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2M9 9.5v1.5M15 9.5v1.5M12 9.5v3.5h-1M9 15.5a4.5 4.5 0 0 0 6 0" }],
  trash: [{ d: "M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13" }],
  up: [{ d: "M12 19V5M6 11l6-6 6 6" }],
  arrowDown: [{ d: "M12 5v14M6 13l6 6 6-6" }],
  wallet: [{ d: "M4 7.5A2.5 2.5 0 0 1 6.5 5H18v3M4 7.5V17a2 2 0 0 0 2 2h14V8H6.500A2.5 2.5 0 0 1 4 7.500z" }, { d: "M16 13.5h.01" }],
  refresh: [{ d: "M4 12a8 8 0 1 1 2.5 5.8M4 19v-4h4" }],
  signOut: [{ d: "M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4M10 8l-4 4 4 4M6 12h9" }],
  spark: [{ d: "M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9zM18.5 16.5l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z" }],
  alert: [{ d: "M12 4l9 16H3zM12 10v4.500M12 17.500h.01" }],
  clock: [{ circle: [12, 12, 8.5] }, { d: "M12 7.5V12l3 2" }],
  repeat: [{ d: "M17 3l3 3-3 3M4 11V9a3 3 0 0 1 3-3h13M7 21l-3-3 3-3M20 13v2a3 3 0 0 1-3 3H4" }],
  // The assistant: who is working (database, globe), what they are doing, and the chat's own controls.
  database: [{ d: "M5 6.5C5 5.1 8.1 4 12 4s7 1.1 7 2.5S15.9 9 12 9 5 7.9 5 6.5zM5 6.5v11C5 18.9 8.1 20 12 20s7-1.1 7-2.5v-11M5 12c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5" }],
  globe: [{ circle: [12, 12, 8.5] }, { d: "M3.5 12h17M12 3.5c2.4 2.5 3.5 5.3 3.5 8.5s-1.100 6-3.500 8.500c-2.400-2.500-3.500-5.300-3.500-8.500s1.100-6 3.500-8.500z" }],
  idea: [{ d: "M9.500 18h5M10.500 21h3M12 3a6 6 0 0 0-3.600 10.800c.700.500 1.100 1.300 1.100 2.200h5c0-.900.400-1.700 1.100-2.200A6 6 0 0 0 12 3z" }],
  search: [{ circle: [10.5, 10.5, 6] }, { d: "M15 15l5 5" }],
  sift: [{ d: "M4 6h16M7 12h10M10 18h4" }],
  pen: [{ d: "M4 20h4L19 9l-4-4L4 16zM13 7l4 4" }],
  chart: [{ d: "M5 20V11M12 20V4M19 20v-6" }],
  note: [{ d: "M5 5h14v10h-9l-5 4z" }],
  external: [{ d: "M14 5h5v5M19 5l-8 8M11 6H6.500A1.500 1.500 0 0 0 5 7.500v10A1.500 1.500 0 0 0 6.500 19h10a1.500 1.500 0 0 0 1.500-1.500V13" }],
  share: [{ d: "M12 15V4M8 8l4-4 4 4M6 12v6.500A1.500 1.500 0 0 0 7.500 20h9a1.500 1.500 0 0 0 1.500-1.500V12" }],
  stop: [{ rect: [7, 7, 10, 10, 2.5] }],
  chats: [{ d: "M4 6h16M4 12h16M4 18h10" }],
  compose: [{ d: "M11 5H6.500A1.500 1.500 0 0 0 5 6.500v11A1.500 1.500 0 0 0 6.500 19h11a1.500 1.500 0 0 0 1.500-1.500V13M17.500 4l2.500 2.500-7.500 7.500H10v-2.500z" }],
} satisfies Record<string, Shape[]>;

export type IconName = keyof typeof ICONS;

export function Icon({ name, size = 24, color, strokeWidth = 1.8 }: { name: IconName; size?: number; color: ColorValue; strokeWidth?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" accessible={false}>
      {(ICONS[name] as Shape[]).map((shape, index) =>
        "d" in shape ? (
          <Path key={index} d={shape.d} />
        ) : "rect" in shape ? (
          <Rect key={index} x={shape.rect[0]} y={shape.rect[1]} width={shape.rect[2]} height={shape.rect[3]} rx={shape.rect[4]} />
        ) : (
          <Circle key={index} cx={shape.circle[0]} cy={shape.circle[1]} r={shape.circle[2]} />
        ),
      )}
    </Svg>
  );
}

/** The FinTrack mark: the same drawing as the website's and the app icon. */
export function Logo({ size = 40 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 32 32" accessible={false}>
      <Rect width={32} height={32} rx={9} fill="#2fd6a7" />
      <Path d="M8.5 21.5 13.5 15l4 3.5 6-8" fill="none" stroke="#06231b" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" />
      <Circle cx={23.5} cy={10.5} r={2.1} fill="#06231b" />
    </Svg>
  );
}
