import { useEffect, useState, type ReactNode } from "react";
import { Animated, Easing, Platform, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import Svg, { Circle, Defs, Ellipse, RadialGradient, Stop } from "react-native-svg";
import { useTheme } from "@/lib/theme";

/** Animations run off the JavaScript thread on a phone; the browser build has no such thing. */
export const NATIVE = Platform.OS !== "web";

/** A value that runs from 0 to 1 over and over while `running`. */
export function useLoop(duration: number, running = true): Animated.Value {
  const [value] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (!running) return undefined;
    value.setValue(0);
    const loop = Animated.loop(Animated.timing(value, { toValue: 1, duration, easing: Easing.linear, useNativeDriver: NATIVE }));
    loop.start();
    return () => loop.stop();
  }, [value, duration, running]);
  return value;
}

/** A value that swings 0 → 1 → 0 while `running`, and rests at 0 otherwise. */
export function usePulse(duration: number, running = true): Animated.Value {
  const [value] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (!running) {
      value.setValue(0);
      return undefined;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(value, { toValue: 1, duration: duration / 2, easing: Easing.inOut(Easing.quad), useNativeDriver: NATIVE }),
        Animated.timing(value, { toValue: 0, duration: duration / 2, easing: Easing.inOut(Easing.quad), useNativeDriver: NATIVE }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [value, duration, running]);
  return value;
}

/** Something that fades and rises into place when it first appears. */
export function Appear({ children, delay = 0, style }: { children: ReactNode; delay?: number; style?: StyleProp<ViewStyle> }) {
  const [entered] = useState(() => new Animated.Value(0));
  useEffect(() => {
    Animated.timing(entered, { toValue: 1, duration: 320, delay, easing: Easing.out(Easing.cubic), useNativeDriver: NATIVE }).start();
  }, [entered, delay]);
  return <Animated.View style={[style, { opacity: entered, transform: [{ translateY: entered.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) }] }]}>{children}</Animated.View>;
}

/**
 * The assistant's mark: a small glowing sphere with light moving inside it.
 * It turns slowly at rest, and faster with a breathing glow while the team is working.
 */
export function Orb({ size = 28, active = false }: { size?: number; active?: boolean }) {
  const theme = useTheme();
  const spin = useLoop(active ? 2600 : 9000);
  const breath = usePulse(1700, active);
  const [teal, blue, violet] = [theme.accent, theme.series[0], theme.series[6]];
  const glow = size * 1.9;
  const turn = spin.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "360deg"] });
  // One set of gradient names per orb size is enough: every orb of a size looks the same.
  const id = `orb${size}${theme.dark ? "d" : "l"}`;
  return (
    <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }} accessible={false} importantForAccessibility="no-hide-descendants">
      <Animated.View
        pointerEvents="none"
        style={{
          position: "absolute",
          width: glow,
          height: glow,
          opacity: breath.interpolate({ inputRange: [0, 1], outputRange: [active ? 0.55 : 0.4, 1] }),
          transform: [{ scale: breath.interpolate({ inputRange: [0, 1], outputRange: [1, 1.18] }) }],
        }}
      >
        <Svg width={glow} height={glow}>
          <Defs>
            <RadialGradient id={`${id}g`} cx="50%" cy="50%" r="50%">
              <Stop offset="0.35" stopColor={teal} stopOpacity={theme.dark ? 0.5 : 0.35} />
              <Stop offset="0.7" stopColor={blue} stopOpacity={0.12} />
              <Stop offset="1" stopColor={blue} stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Circle cx={glow / 2} cy={glow / 2} r={glow / 2} fill={`url(#${id}g)`} />
        </Svg>
      </Animated.View>
      <View style={{ width: size, height: size, borderRadius: size / 2, overflow: "hidden", backgroundColor: teal }}>
        <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ rotate: turn }] }]}>
          <Svg width={size} height={size} viewBox="0 0 100 100">
            <Defs>
              <RadialGradient id={`${id}a`} cx="50%" cy="50%" r="50%">
                <Stop offset="0" stopColor={violet} stopOpacity={0.95} />
                <Stop offset="1" stopColor={violet} stopOpacity={0} />
              </RadialGradient>
              <RadialGradient id={`${id}b`} cx="50%" cy="50%" r="50%">
                <Stop offset="0" stopColor={blue} stopOpacity={0.95} />
                <Stop offset="1" stopColor={blue} stopOpacity={0} />
              </RadialGradient>
            </Defs>
            <Ellipse cx={74} cy={66} rx={52} ry={46} fill={`url(#${id}a)`} />
            <Ellipse cx={22} cy={78} rx={44} ry={40} fill={`url(#${id}b)`} />
          </Svg>
        </Animated.View>
        {/* The light on the sphere stays where it is while the colours turn under it. */}
        <Svg width={size} height={size} viewBox="0 0 100 100" style={StyleSheet.absoluteFill}>
          <Defs>
            <RadialGradient id={`${id}h`} cx="34%" cy="28%" r="46%">
              <Stop offset="0" stopColor="#ffffff" stopOpacity={0.85} />
              <Stop offset="0.5" stopColor="#ffffff" stopOpacity={0.18} />
              <Stop offset="1" stopColor="#ffffff" stopOpacity={0} />
            </RadialGradient>
            <RadialGradient id={`${id}s`} cx="50%" cy="50%" r="50%">
              <Stop offset="0.72" stopColor="#000000" stopOpacity={0} />
              <Stop offset="1" stopColor="#001410" stopOpacity={0.4} />
            </RadialGradient>
          </Defs>
          <Circle cx={50} cy={50} r={50} fill={`url(#${id}s)`} />
          <Circle cx={50} cy={50} r={50} fill={`url(#${id}h)`} />
        </Svg>
      </View>
    </View>
  );
}

/**
 * Soft light behind the top of the Assistant screen: three patches of colour
 * that drift slowly. Drawn once as gradients; only their position is animated.
 */
export function Aurora({ width, height = 420 }: { width: number; height?: number }) {
  const theme = useTheme();
  const drift = usePulse(16000);
  const sway = usePulse(23000);
  const strength = theme.dark ? 1 : 0.6;
  const patch = (key: string, color: string, opacity: number, size: number, left: number, top: number, move: Animated.Value, dx: number, dy: number) => (
    <Animated.View
      key={key}
      style={{
        position: "absolute",
        left,
        top,
        width: size,
        height: size,
        transform: [{ translateX: move.interpolate({ inputRange: [0, 1], outputRange: [0, dx] }) }, { translateY: move.interpolate({ inputRange: [0, 1], outputRange: [0, dy] }) }],
      }}
    >
      <Svg width={size} height={size}>
        <Defs>
          <RadialGradient id={`aurora${key}`} cx="50%" cy="50%" r="50%">
            <Stop offset="0" stopColor={color} stopOpacity={opacity * strength} />
            <Stop offset="0.55" stopColor={color} stopOpacity={opacity * strength * 0.35} />
            <Stop offset="1" stopColor={color} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Circle cx={size / 2} cy={size / 2} r={size / 2} fill={`url(#aurora${key})`} />
      </Svg>
    </Animated.View>
  );
  if (width <= 0) return null;
  return (
    <View pointerEvents="none" style={{ position: "absolute", top: 0, left: 0, width, height, overflow: "hidden" }} accessible={false} importantForAccessibility="no-hide-descendants">
      {patch("a", theme.accent, 0.3, width * 1.1, -width * 0.45, -width * 0.55, drift, 40, 24)}
      {patch("b", theme.series[0], 0.26, width * 1.0, width * 0.4, -width * 0.5, sway, -46, 30)}
      {patch("c", theme.series[6], 0.2, width * 0.9, width * 0.05, -width * 0.2, drift, -20, -26)}
    </View>
  );
}
