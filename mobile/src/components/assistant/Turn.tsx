import { memo, useEffect, useMemo, useState } from "react";
import { Animated, Linking, Platform, Pressable, Share, StyleSheet, Text, View } from "react-native";
import Svg, { Circle, Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { DataTable, Markdown, MONO } from "@/components/assistant/Markdown";
import { Appear, Orb, useLoop, usePulse } from "@/components/assistant/Orb";
import { Columns, Donut, LineChart } from "@/components/charts";
import { Icon, type IconName } from "@/components/Icon";
import { NUM, useMoney } from "@/components/ui";
import { duration, maskDigits, modelName, plainNumber, type AgentKey, type Chart, type ModelInfo, type Step, type Turn } from "@/lib/assistant";
import { useTheme, type Theme } from "@/lib/theme";

/**
 * One answer from the assistant: what the team did to get it (live while it
 * happens, kept afterwards), any charts, the written answer, and suggested
 * next questions.
 */

export const AGENTS: Record<AgentKey, { name: string; icon: IconName }> = {
  coordinator: { name: "Coordinator", icon: "spark" },
  analyst: { name: "Data analyst", icon: "database" },
  researcher: { name: "Market researcher", icon: "globe" },
  helper: { name: "Helper", icon: "pen" },
};

/** The names as they fit under the small marks of the team strip. */
const SHORT: Record<AgentKey, string> = { coordinator: "Coordinator", analyst: "Analyst", researcher: "Researcher", helper: "Helper" };

const KIND_ICON: Record<Step["kind"], IconName> = { thinking: "idea", agent: "spark", sql: "database", search: "search", sift: "sift", write: "pen", chart: "chart", note: "note" };

/** Each member of the team has a colour of its own, used for its marks and never for words. */
export function toneOf(agent: AgentKey, theme: Theme): string {
  return agent === "analyst" ? theme.series[0] : agent === "researcher" ? theme.series[6] : agent === "helper" ? theme.text2 : theme.accent;
}

/** A colour at a fraction of its strength, for the patch behind an icon. */
export function soft(color: string, alpha = 0.16): string {
  const hex = /^#([0-9a-f]{6})$/i.exec(color);
  if (!hex) return color;
  const n = parseInt(hex[1], 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${alpha})`;
}

/** A clock that ticks only while something is running. */
function useNow(active: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return undefined;
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, [active]);
  return now;
}

export function ModelChip({ id, models }: { id: string | undefined; models?: ModelInfo[] | null }) {
  const theme = useTheme();
  const name = modelName(id, models);
  if (!name) return null;
  return (
    <View style={[styles.chip, { backgroundColor: theme.surface2, borderColor: theme.border }]}>
      <Text numberOfLines={1} maxFontSizeMultiplier={1.2} style={[{ color: theme.text2, fontSize: 11, fontWeight: "500" }, NUM]}>
        {name}
      </Text>
    </View>
  );
}

// ---------------------------------------------------------------------------- the trace

/** Working: an arc going round. Done: a tick. Did not work: a cross. Stopped: a square. */
function StatusMark({ status, tone }: { status: Step["status"]; tone: string }) {
  const theme = useTheme();
  const running = status === "running";
  const spin = useLoop(900, running);
  if (running) {
    return (
      <Animated.View accessibilityLabel="Working" style={[styles.mark, { transform: [{ rotate: spin.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "360deg"] }) }] }]}>
        <Svg width={18} height={18} viewBox="0 0 18 18">
          <Circle cx={9} cy={9} r={7} stroke={soft(tone, 0.25)} strokeWidth={2} fill="none" />
          <Circle cx={9} cy={9} r={7} stroke={tone} strokeWidth={2} fill="none" strokeLinecap="round" strokeDasharray="14 44" />
        </Svg>
      </Animated.View>
    );
  }
  if (status === "error") {
    return (
      <View accessibilityLabel="Did not work" style={[styles.mark, { backgroundColor: theme.criticalSoft }]}>
        <Icon name="close" size={11} color={theme.down} strokeWidth={2.6} />
      </View>
    );
  }
  if (status === "stopped") {
    return (
      <View accessibilityLabel="Stopped" style={[styles.mark, { backgroundColor: theme.surface3 }]}>
        <View style={{ width: 6, height: 6, borderRadius: 1.5, backgroundColor: theme.text3 }} />
      </View>
    );
  }
  return (
    <View accessibilityLabel="Done" style={[styles.mark, { backgroundColor: theme.accentSoft }]}>
      <Icon name="check" size={12} color={theme.accentText} strokeWidth={2.6} />
    </View>
  );
}

const SQL_WORDS =
  /\b(select|from|where|group by|order by|having|limit|with|as|and|or|not|in|is|null|join|left|right|inner|outer|on|case|when|then|else|end|distinct|between|like|ilike|desc|asc|union|all|over|partition by|interval|filter|true|false)\b/gi;

/** A query, with its keywords and its quoted text set apart. */
function Sql({ sql }: { sql: string }) {
  const theme = useTheme();
  const parts = useMemo(() => {
    const out: (string | { text: string; kind: "word" | "string" })[] = [];
    // Quoted text first, so a keyword inside quotes is left alone.
    sql.split(/('(?:[^']|'')*'?)/g).forEach((chunk, i) => {
      if (i % 2) {
        out.push({ text: chunk, kind: "string" });
        return;
      }
      let last = 0;
      const words = new RegExp(SQL_WORDS.source, "gi");
      for (let m = words.exec(chunk); m; m = words.exec(chunk)) {
        if (m.index > last) out.push(chunk.slice(last, m.index));
        out.push({ text: m[0], kind: "word" });
        last = m.index + m[0].length;
      }
      if (last < chunk.length) out.push(chunk.slice(last));
    });
    return out;
  }, [sql]);
  return (
    <View style={[styles.sql, { backgroundColor: theme.surface2, borderColor: theme.border }]}>
      <Text selectable style={{ color: theme.text, fontFamily: MONO, fontSize: 12.5, lineHeight: 18 }}>
        {parts.map((part, i) =>
          typeof part === "string" ? (
            part
          ) : (
            <Text key={i} style={part.kind === "word" ? { color: theme.accentText, fontWeight: "600" } : { color: theme.text2 }}>
              {part.text}
            </Text>
          ),
        )}
      </Text>
    </View>
  );
}

function cellText(value: unknown): string {
  if (value === null || value === undefined) return "–";
  if (typeof value === "number") return plainNumber(value, Number.isInteger(value) ? 0 : 2);
  if (typeof value === "boolean") return value ? "yes" : "no";
  return String(value);
}

/** The rows a query found. */
function ResultPreview({ detail, hidden }: { detail: NonNullable<Step["detail"]>; hidden: boolean }) {
  const theme = useTheme();
  const { columns, rows, row_count: count, truncated } = detail;
  if (!Array.isArray(columns)) return null;
  if (!count) return <Text style={[styles.note, { color: theme.text3 }]}>The query ran and found nothing.</Text>;
  const shown = rows ?? [];
  const right = columns.map((_, j) => shown.every((row) => row[j] === null || typeof row[j] === "number"));
  return (
    <>
      <DataTable head={columns} rows={shown.map((row) => row.map(cellText))} right={right} hidden={hidden} />
      <Text style={[styles.note, { color: theme.text3 }]}>
        {count === 1 ? "1 row" : `${count} rows`}
        {truncated ? " (there were more; only the first ones were read)" : ""}
        {shown.length < count ? `, first ${shown.length} shown` : ""}
      </Text>
    </>
  );
}

function hostOf(url: string): string {
  const match = /^https?:\/\/([^/?#]+)/i.exec(url);
  return match ? match[1].replace(/^www\./, "") : "";
}

/** The pages a search drew on. Each opens in the phone's browser. */
function Sources({ sources }: { sources: { title?: string; url: string }[] | undefined }) {
  const theme = useTheme();
  const shown = (sources ?? []).filter((source) => hostOf(source.url));
  if (!shown.length) return null;
  return (
    <View style={{ gap: 6 }}>
      {shown.map((source, i) => (
        <Pressable
          key={i}
          onPress={() => void Linking.openURL(source.url).catch(() => {})}
          accessibilityRole="link"
          style={({ pressed }) => [styles.source, { backgroundColor: theme.surface2, borderColor: theme.border, opacity: pressed ? 0.65 : 1 }]}
        >
          <Icon name="external" size={15} color={theme.text2} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text numberOfLines={1} style={{ color: theme.text, fontSize: 14 }}>
              {source.title || hostOf(source.url)}
            </Text>
            <Text numberOfLines={1} style={{ color: theme.text3, fontSize: 12 }}>
              {hostOf(source.url)}
            </Text>
          </View>
        </Pressable>
      ))}
    </View>
  );
}

function hasBody(step: Step): boolean {
  const d = step.detail ?? {};
  return Boolean(d.text || d.sql || d.error || d.report || d.sources?.length || Array.isArray(d.columns));
}

type StepProps = { step: Step; kids?: Step[]; models?: ModelInfo[] | null; now: number; nested?: boolean; hidden: boolean; last: boolean };

const StepRow = memo(function StepRow({ step, kids, models, now, nested = false, hidden, last }: StepProps) {
  const theme = useTheme();
  const running = step.status === "running";
  const isAgent = step.kind === "agent";
  const d = step.detail ?? {};
  // A query is shown while it is being written and run; everything else opens when tapped.
  const [chosen, setChosen] = useState<boolean | null>(null);
  const expandable = hasBody(step);
  const open = expandable && (chosen ?? (running && step.kind === "sql"));
  const tone = toneOf(step.agent, theme);
  const agent = AGENTS[step.agent] ?? AGENTS.coordinator;
  const icon = isAgent ? agent.icon : (KIND_ICON[step.kind] ?? "spark");
  const elapsed = step.ms ?? (running && step.t0 ? now - step.t0 : null);
  const ticker = running && !open && step.kind === "thinking" && d.text ? d.text.replace(/\s+/g, " ").slice(-110) : "";
  const breath = usePulse(1500, running);

  return (
    <Appear>
      <View style={{ flexDirection: "row", gap: 10 }}>
        <View style={{ alignItems: "center", width: 18 }}>
          <StatusMark status={step.status} tone={tone} />
          {/* The line that ties one step to the next. */}
          {!last || kids?.length ? <View style={{ flex: 1, width: 1.5, marginTop: 4, marginBottom: -6, borderRadius: 1, backgroundColor: theme.borderStrong }} /> : null}
        </View>
        <View style={{ flex: 1, minWidth: 0, paddingBottom: last ? 0 : 12 }}>
          <Pressable
            onPress={() => setChosen(!open)}
            disabled={!expandable}
            accessibilityRole={expandable ? "button" : undefined}
            accessibilityState={expandable ? { expanded: open } : undefined}
            hitSlop={4}
            style={({ pressed }) => [{ flexDirection: "row", alignItems: "flex-start", gap: 8, opacity: pressed ? 0.6 : 1 }]}
          >
            <View style={[isAgent ? styles.agentIcon : styles.stepIcon, isAgent && { backgroundColor: soft(tone) }]}>
              <Icon name={icon} size={isAgent ? 16 : 15} color={isAgent ? tone : theme.text3} strokeWidth={isAgent ? 2 : 1.8} />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              {isAgent ? (
                // The model's name moves under the agent's when the two do not fit side by side.
                <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: 6, rowGap: 2, minHeight: 26 }}>
                  <Text style={{ color: theme.text, fontSize: 15, fontWeight: "600" }}>
                    {step.agent_name}
                  </Text>
                  <ModelChip id={step.model} models={models} />
                </View>
              ) : null}
              <Animated.Text
                numberOfLines={open ? undefined : isAgent ? 3 : 2}
                style={{
                  color: isAgent ? theme.text2 : theme.text,
                  fontSize: 14,
                  lineHeight: 20,
                  opacity: breath.interpolate({ inputRange: [0, 1], outputRange: [1, 0.55] }),
                }}
              >
                {step.title}
              </Animated.Text>
              {isAgent && d.summary && !running ? <Text style={[{ color: theme.text3, fontSize: 12, lineHeight: 17 }, NUM]}>{d.summary}</Text> : null}
              {ticker ? (
                <Text numberOfLines={2} style={{ color: theme.text3, fontSize: 12.5, lineHeight: 17, fontStyle: "italic", marginTop: 2 }}>
                  {maskDigits(ticker, hidden)}
                </Text>
              ) : null}
            </View>
            {elapsed !== null ? <Text style={[{ color: theme.text3, fontSize: 12, lineHeight: isAgent ? 26 : 20 }, NUM]}>{duration(elapsed)}</Text> : null}
            {expandable ? (
              <View style={{ height: isAgent ? 26 : 20, justifyContent: "center" }}>
                <Icon name={open ? "down" : "right"} size={15} color={theme.text3} strokeWidth={2} />
              </View>
            ) : null}
          </Pressable>

          {open ? (
            <View style={{ gap: 8, marginTop: 8 }}>
              {d.text ? (
                <Text selectable style={{ color: theme.text2, fontSize: 13.5, lineHeight: 20 }}>
                  {maskDigits(d.text, hidden)}
                </Text>
              ) : null}
              {d.sql ? <Sql sql={d.sql} /> : null}
              {d.error ? (
                <View style={{ flexDirection: "row", gap: 6 }}>
                  <Icon name="alert" size={15} color={theme.down} />
                  <Text style={{ color: theme.text2, fontSize: 13, lineHeight: 18, flex: 1 }}>
                    {d.error}
                    {step.status === "error" && nested ? " The analyst will try another way." : ""}
                  </Text>
                </View>
              ) : null}
              <ResultPreview detail={d} hidden={hidden} />
              {d.report ? (
                <View style={[styles.report, { borderColor: theme.border }]}>
                  <Markdown text={d.report} hidden={hidden} small />
                </View>
              ) : null}
              <Sources sources={d.sources} />
            </View>
          ) : null}

          {kids?.length ? (
            <View style={{ marginTop: 12 }}>
              {kids.map((kid, i) => (
                <StepRow key={kid.id} step={kid} models={models} now={now} nested hidden={hidden} last={i === kids.length - 1} />
              ))}
            </View>
          ) : null}
        </View>
      </View>
    </Appear>
  );
});

/** A dot that runs along the line to a specialist while it is working. */
function Flow({ active, color }: { active: boolean; color: string }) {
  const theme = useTheme();
  const [width, setWidth] = useState(0);
  const run = useLoop(1100, active);
  return (
    <View onLayout={(event) => setWidth(event.nativeEvent.layout.width)} style={{ flex: 1, height: 2, borderRadius: 1, marginTop: 18, marginHorizontal: -14, backgroundColor: active ? soft(color, 0.35) : theme.borderStrong, overflow: "hidden" }}>
      {active && width > 0 ? (
        <Animated.View style={{ width: 16, height: 2, borderRadius: 1, backgroundColor: color, transform: [{ translateX: run.interpolate({ inputRange: [0, 1], outputRange: [-16, width] }) }] }} />
      ) : null}
    </View>
  );
}

function Member({ agent, model, active, models }: { agent: AgentKey; model: string | undefined; active: boolean; models?: ModelInfo[] | null }) {
  const theme = useTheme();
  const tone = toneOf(agent, theme);
  const ring = useLoop(1400, active);
  return (
    <View style={{ width: 92, alignItems: "center", gap: 5 }}>
      <View style={{ width: 38, height: 38, alignItems: "center", justifyContent: "center" }}>
        {active ? (
          <Animated.View
            style={[
              StyleSheet.absoluteFill,
              { borderRadius: 19, borderWidth: 2, borderColor: tone, opacity: ring.interpolate({ inputRange: [0, 1], outputRange: [0.7, 0] }), transform: [{ scale: ring.interpolate({ inputRange: [0, 1], outputRange: [1, 1.55] }) }] },
            ]}
          />
        ) : null}
        <View style={{ width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center", backgroundColor: soft(tone, active ? 0.24 : 0.12), borderWidth: 1, borderColor: active ? tone : theme.border }}>
          <Icon name={AGENTS[agent].icon} size={18} color={active ? tone : theme.text2} strokeWidth={2} />
        </View>
      </View>
      <Text numberOfLines={1} maxFontSizeMultiplier={1.2} style={{ color: active ? theme.text : theme.text2, fontSize: 12, fontWeight: "600" }}>
        {SHORT[agent]}
      </Text>
      <Text numberOfLines={1} maxFontSizeMultiplier={1.2} style={[{ color: theme.text3, fontSize: 11, marginTop: -3 }, NUM]}>
        {model ? modelName(model, models) : " "}
      </Text>
    </View>
  );
}

/** Who is on the job right now: the coordinator, and each specialist it has called. */
function TeamStrip({ steps, models, writing }: { steps: Step[]; models?: ModelInfo[] | null; writing: boolean }) {
  const theme = useTheme();
  const order = (["coordinator", "analyst", "researcher"] as const).filter((agent) => agent === "coordinator" || steps.some((step) => step.agent === agent));
  const busy = (agent: AgentKey) => steps.some((step) => step.agent === agent && step.status === "running") || (agent === "coordinator" && writing);
  const modelOf = (agent: AgentKey) => steps.find((step) => step.agent === agent)?.model;
  return (
    <View style={{ flexDirection: "row", justifyContent: "center", alignItems: "flex-start", paddingBottom: 14, marginBottom: 14, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.borderStrong }} accessible={false} importantForAccessibility="no-hide-descendants">
      {order.map((agent, i) => (
        <View key={agent} style={{ flexDirection: "row", flex: i > 0 ? 1 : undefined, maxWidth: i > 0 ? 150 : undefined }}>
          {i > 0 ? <Flow active={busy(agent)} color={toneOf(agent, theme)} /> : null}
          <Member agent={agent} model={modelOf(agent)} active={busy(agent)} models={models} />
        </View>
      ))}
    </View>
  );
}

function nowDoing(steps: Step[], hasText: boolean): string {
  const running = steps.filter((step) => step.status === "running");
  const agents = running.filter((step) => step.kind === "agent");
  const leaf = [...running].reverse().find((step) => step.kind !== "agent");
  const names = [...new Set(agents.map((agent) => agent.agent_name))];
  if (names.length > 1) return `${names.join(" and ")} are working`;
  if (agents.length > 1) return `${names[0]} is working on ${agents.length} questions`;
  if (agents.length === 1) return leaf && leaf.agent === agents[0].agent ? `${agents[0].agent_name} · ${leaf.title}` : `${agents[0].agent_name} is on it`;
  if (leaf) return `${leaf.agent_name} · ${leaf.title}`;
  if (hasText) return "Coordinator · Writing the answer";
  return steps.length ? "Coordinator · Deciding the next step" : "Coordinator · Reading your question";
}

/** A band of light that travels along the top edge of the panel while the team is working. */
function Sweep({ width }: { width: number }) {
  const theme = useTheme();
  const run = useLoop(2200);
  const band = Math.max(120, width * 0.45);
  if (width <= 0) return null;
  return (
    <View pointerEvents="none" style={{ position: "absolute", top: 0, left: 0, right: 0, height: 2, overflow: "hidden" }}>
      <Animated.View style={{ width: band, height: 2, transform: [{ translateX: run.interpolate({ inputRange: [0, 1], outputRange: [-band, width] }) }] }}>
        <Svg width={band} height={2}>
          <Defs>
            <LinearGradient id="sweep" x1="0" y1="0" x2="1" y2="0">
              <Stop offset="0" stopColor={theme.accent} stopOpacity={0} />
              <Stop offset="0.5" stopColor={theme.accent} stopOpacity={1} />
              <Stop offset="1" stopColor={theme.series[0]} stopOpacity={0} />
            </LinearGradient>
          </Defs>
          <Rect width={band} height={2} fill="url(#sweep)" />
        </Svg>
      </Animated.View>
    </View>
  );
}

function Activity({ turn, live, models, hidden }: { turn: Turn; live: boolean; models?: ModelInfo[] | null; hidden: boolean }) {
  const theme = useTheme();
  const steps = turn.steps;
  const now = useNow(live);
  const [chosen, setChosen] = useState<boolean | null>(null);
  const [width, setWidth] = useState(0);
  const open = chosen ?? live;
  const breath = usePulse(1600, live);
  const tree = useMemo(() => {
    const kids: Record<string, Step[]> = {};
    for (const step of steps) if (step.parent) (kids[step.parent] ??= []).push(step);
    return { top: steps.filter((step) => !step.parent), kids };
  }, [steps]);

  if (!live && steps.length === 0) return null;

  const specialists = [...new Set(steps.filter((step) => step.kind === "agent").map((step) => step.agent_name))];
  const elapsed = live ? now - (turn.startedAt ?? now) : (turn.ms ?? null);
  const summary = live
    ? nowDoing(steps, Boolean(turn.text))
    : [turn.stopped ? "Stopped" : turn.error ? "Did not finish" : "Worked", elapsed ? `for ${duration(elapsed)}` : ""].filter(Boolean).join(" ") +
      (specialists.length ? ` · asked the ${specialists.join(" and the ").toLowerCase()}` : " · answered directly");

  return (
    <View
      onLayout={(event) => setWidth(Math.round(event.nativeEvent.layout.width))}
      style={[styles.activity, { backgroundColor: theme.surface, borderColor: live ? soft(theme.accent, 0.45) : theme.border }]}
      accessibilityLabel="How the answer was worked out"
    >
      {live ? <Sweep width={width} /> : null}
      <Pressable onPress={() => setChosen(!open)} accessibilityRole="button" accessibilityState={{ expanded: open }} style={({ pressed }) => [styles.activityHead, { opacity: pressed ? 0.7 : 1 }]}>
        <Orb size={22} active={live} />
        <Animated.Text
          numberOfLines={2}
          accessibilityLiveRegion="polite"
          style={{ flex: 1, color: live ? theme.text : theme.text2, fontSize: 14, lineHeight: 19, fontWeight: live ? "600" : "400", opacity: breath.interpolate({ inputRange: [0, 1], outputRange: [1, 0.6] }) }}
        >
          {summary}
        </Animated.Text>
        {live && elapsed !== null ? <Text style={[{ color: theme.text3, fontSize: 12 }, NUM]}>{duration(Math.max(elapsed, 0))}</Text> : null}
        <Icon name={open ? "down" : "right"} size={16} color={theme.text3} strokeWidth={2} />
      </Pressable>
      {open ? (
        <View style={{ paddingHorizontal: 14, paddingBottom: 14 }}>
          <TeamStrip steps={steps} models={models} writing={live && Boolean(turn.text)} />
          {tree.top.map((step, i) => (
            <StepRow key={step.id} step={step} kids={tree.kids[step.id]} models={models} now={now} hidden={hidden} last={i === tree.top.length - 1} />
          ))}
          {live && tree.top.length === 0 ? <Text style={[styles.note, { color: theme.text3, textAlign: "center" }]}>Getting the team together…</Text> : null}
        </View>
      ) : null}
    </View>
  );
}

// --------------------------------------------------------------------------- charts

function AnswerChart({ chart }: { chart: Chart }) {
  const theme = useTheme();
  const money = useMoney();
  const unit = chart.unit ?? "number";
  const format = (value: number) => (unit === "currency" ? money.round(value) : money.hidden ? "••••" : unit === "percent" ? `${plainNumber(value)}%` : plainNumber(value));
  const series = chart.series.map((s, i) => ({ label: s.name, color: theme.series[i % theme.series.length], values: s.values }));
  const count = chart.labels.length;

  let body;
  if (chart.kind === "donut") {
    let parts = chart.labels.map((name, i) => ({ name, value: Math.max(Number(chart.series[0]?.values[i]) || 0, 0), other: false })).sort((a, b) => b.value - a.value);
    if (parts.length > 8) parts = [...parts.slice(0, 7), { name: "Everything else", value: parts.slice(7).reduce((sum, part) => sum + part.value, 0), other: true }];
    body = <Donut parts={parts.map((part, i) => ({ name: part.name, value: part.value, color: part.other ? theme.seriesOther : theme.series[i] }))} format={format} />;
  } else if (chart.kind === "line") {
    // Up to five names along the bottom, evenly spread, always with the first and the last.
    const wanted = Math.min(5, count);
    const ticks = [...new Set(Array.from({ length: wanted }, (_, i) => (wanted === 1 ? 0 : Math.round((i * (count - 1)) / (wanted - 1)))))].map((index) => ({ index, label: chart.labels[index] ?? "" }));
    body = <LineChart height={170} series={series.map((s, i) => ({ ...s, area: series.length === 1 && i === 0 }))} caption={(index) => chart.labels[index] ?? ""} format={format} ticks={ticks} />;
  } else {
    body = <Columns height={170} groups={chart.labels.map((label, i) => ({ label, values: series.map((s) => Number(s.values[i]) || 0) }))} series={series} format={format} />;
  }

  return (
    <View style={[styles.chart, { backgroundColor: theme.surface, borderColor: theme.border }]}>
      <Text accessibilityRole="header" style={{ color: theme.text, fontSize: 16, fontWeight: "600", marginBottom: 10 }}>
        {chart.title}
      </Text>
      {body}
    </View>
  );
}

// ------------------------------------------------------------------------- the turn

function Caret() {
  const theme = useTheme();
  const blink = usePulse(900);
  return <Animated.View style={{ width: 8, height: 16, borderRadius: 2, marginTop: 6, backgroundColor: theme.accent, opacity: blink.interpolate({ inputRange: [0, 1], outputRange: [1, 0.15] }) }} />;
}

type Props = {
  turn: Turn;
  /** The answer is still being worked out. */
  live?: boolean;
  models?: ModelInfo[] | null;
  isAdmin?: boolean;
  /** The newest answer in the chat: the only one that offers follow-up questions. */
  isLast?: boolean;
  canAsk: boolean;
  onAsk: (question: string) => void;
  onRetry?: () => void;
};

function TurnView({ turn, live = false, models, isAdmin = false, isLast = false, canAsk, onAsk, onRetry }: Props) {
  const theme = useTheme();
  const { hidden } = useMoney();
  const usedModels = useMemo(() => {
    const ids = turn.usage ? Object.keys(turn.usage) : [...new Set(turn.steps.map((step) => step.model))];
    return ids.map((id) => modelName(id, models)).filter(Boolean);
  }, [turn.usage, turn.steps, models]);
  // The share sheet (which has Copy in it) exists on a phone; a browser may not have one.
  const canShare = Platform.OS !== "web" || (typeof navigator !== "undefined" && "share" in navigator);

  return (
    <View style={{ gap: 14 }}>
      <Activity turn={turn} live={live} models={models} hidden={hidden} />

      {turn.charts.map((chart, i) => (
        <Appear key={i}>
          <AnswerChart chart={chart} />
        </Appear>
      ))}

      {turn.text ? (
        <View>
          <Markdown text={turn.text} hidden={hidden} />
          {live ? <Caret /> : null}
        </View>
      ) : null}

      {!live && turn.error ? (
        <View style={[styles.problem, { backgroundColor: theme.criticalSoft }]} accessibilityRole="alert">
          <Icon name="alert" size={18} color={theme.down} />
          <Text style={{ color: theme.text, fontSize: 15, lineHeight: 21, flex: 1 }}>{turn.error}</Text>
          {onRetry ? (
            <Pressable onPress={onRetry} disabled={!canAsk} accessibilityRole="button" hitSlop={8} style={{ opacity: canAsk ? 1 : 0.4 }}>
              <Text style={{ color: theme.accentText, fontSize: 15, fontWeight: "600" }}>Try again</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      {!live && turn.stopped ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <View style={{ width: 8, height: 8, borderRadius: 2, backgroundColor: theme.text3 }} />
          <Text style={{ color: theme.text2, fontSize: 14 }}>You stopped this answer{turn.text ? " part-way." : " before it was written."}</Text>
        </View>
      ) : null}

      {!live && turn.text && !turn.error ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          {canShare ? (
            <Pressable
              onPress={() => void Share.share({ message: turn.text }).catch(() => {})}
              accessibilityRole="button"
              accessibilityLabel="Copy or share the answer"
              hitSlop={8}
              style={({ pressed }) => [styles.footAction, { backgroundColor: theme.surface2, borderColor: theme.border, opacity: pressed ? 0.6 : 1 }]}
            >
              <Icon name="share" size={15} color={theme.text2} />
              <Text style={{ color: theme.text2, fontSize: 13, fontWeight: "500" }}>Share</Text>
            </Pressable>
          ) : null}
          <Text numberOfLines={1} style={[{ color: theme.text3, fontSize: 12.5, flex: 1 }, NUM]}>
            {[turn.ms ? duration(turn.ms) : "", usedModels.join(", "), isAdmin && turn.cost ? `about $${turn.cost < 0.01 ? turn.cost.toFixed(3) : turn.cost.toFixed(2)}` : ""].filter(Boolean).join(" · ")}
          </Text>
        </View>
      ) : null}

      {!live && isLast && turn.followups.length > 0 ? (
        <View style={{ gap: 8 }}>
          {turn.followups.map((question, i) => (
            <Appear key={question} delay={i * 70}>
              <Pressable
                onPress={() => onAsk(question)}
                disabled={!canAsk}
                accessibilityRole="button"
                style={({ pressed }) => [styles.followup, { backgroundColor: theme.surface, borderColor: theme.border, opacity: !canAsk ? 0.5 : pressed ? 0.65 : 1 }]}
              >
                <Icon name="spark" size={16} color={theme.accentText} />
                <Text style={{ color: theme.text, fontSize: 15, lineHeight: 20, flex: 1 }}>{question}</Text>
                <Icon name="right" size={16} color={theme.text3} strokeWidth={2} />
              </Pressable>
            </Appear>
          ))}
        </View>
      ) : null}
    </View>
  );
}

export const AssistantTurn = memo(TurnView);

const styles = StyleSheet.create({
  chip: { height: 20, paddingHorizontal: 7, borderRadius: 10, borderWidth: 1, justifyContent: "center" },
  mark: { width: 18, height: 18, borderRadius: 9, alignItems: "center", justifyContent: "center", marginTop: 1 },
  stepIcon: { width: 20, height: 20, alignItems: "center", justifyContent: "center" },
  agentIcon: { width: 26, height: 26, borderRadius: 13, alignItems: "center", justifyContent: "center" },
  sql: { borderRadius: 12, borderWidth: 1, padding: 10 },
  note: { fontSize: 12.5, lineHeight: 17 },
  source: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 12, minHeight: 48, borderRadius: 12, borderWidth: 1 },
  report: { borderLeftWidth: 2, paddingLeft: 10 },
  activity: { borderRadius: 20, borderWidth: 1, overflow: "hidden" },
  activityHead: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14, minHeight: 50, paddingVertical: 10 },
  chart: { borderRadius: 20, borderWidth: 1, padding: 16 },
  problem: { flexDirection: "row", alignItems: "center", gap: 10, padding: 14, borderRadius: 16 },
  footAction: { flexDirection: "row", alignItems: "center", gap: 6, height: 32, paddingHorizontal: 12, borderRadius: 16, borderWidth: 1 },
  followup: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14, paddingVertical: 12, minHeight: 48, borderRadius: 16, borderWidth: 1 },
});
