import { memo, type ReactNode } from "react";
import { Linking, Platform, ScrollView, StyleSheet, Text, View } from "react-native";
import { NUM } from "@/components/ui";
import { maskDigits } from "@/lib/assistant";
import { useTheme, type Theme } from "@/lib/theme";

/**
 * A small, safe renderer for the assistant's answers: headings, paragraphs,
 * lists (one level of nesting), tables, quotes, rules, code, bold, italic and
 * links. Everything becomes plain text views, and only http(s) links can be
 * opened. The same rules as the website's (`frontend/src/components/Markdown.jsx`).
 */

export const MONO = Platform.select({ ios: "Menlo", android: "monospace", default: "ui-monospace, Menlo, Consolas, monospace" });

const INLINE = /(\*\*[^*\n]+?\*\*|`[^`\n]+`|\[[^\]\n]+\]\(https?:\/\/[^\s)]+\)|\*[^*\s][^*\n]*?\*|https?:\/\/[^\s<>()]+[^\s<>().,;:!?'"])/;

function openLink(url: string): void {
  if (/^https?:\/\//i.test(url)) void Linking.openURL(url).catch(() => {});
}

type Look = { theme: Theme; hidden: boolean };

function inline(text: string, look: Look, keyBase: string): ReactNode[] {
  const out: ReactNode[] = [];
  // A pattern of its own per call: bold and italic call back into this function.
  const pattern = new RegExp(INLINE.source, "g");
  let last = 0;
  let k = 0;
  for (let m = pattern.exec(text); m; m = pattern.exec(text)) {
    if (m.index > last) out.push(maskDigits(text.slice(last, m.index), look.hidden));
    const t = m[0];
    const key = `${keyBase}-${k}`;
    if (t.startsWith("**")) {
      out.push(
        <Text key={key} style={{ fontWeight: "700" }}>
          {inline(t.slice(2, -2), look, key)}
        </Text>,
      );
    } else if (t.startsWith("`")) {
      out.push(
        <Text key={key} style={{ fontFamily: MONO, fontSize: 14, backgroundColor: look.theme.surface2 }}>
          {maskDigits(t.slice(1, -1), look.hidden)}
        </Text>,
      );
    } else if (t.startsWith("[")) {
      const cut = t.lastIndexOf("](");
      const url = t.slice(cut + 2, -1);
      out.push(
        <Text key={key} accessibilityRole="link" onPress={() => openLink(url)} style={{ color: look.theme.accentText, textDecorationLine: "underline" }}>
          {maskDigits(t.slice(1, cut), look.hidden)}
        </Text>,
      );
    } else if (t.startsWith("http")) {
      out.push(
        <Text key={key} accessibilityRole="link" onPress={() => openLink(t)} style={{ color: look.theme.accentText, textDecorationLine: "underline" }}>
          {t.replace(/^https?:\/\/(www\.)?/, "")}
        </Text>,
      );
    } else {
      out.push(
        <Text key={key} style={{ fontStyle: "italic" }}>
          {inline(t.slice(1, -1), look, key)}
        </Text>,
      );
    }
    k += 1;
    last = m.index + t.length;
  }
  if (last < text.length) out.push(maskDigits(text.slice(last), look.hidden));
  return out;
}

const isRow = (line: string | undefined) => /^\s*\|.*\|\s*$/.test(line ?? "");
const isDivider = (line: string | undefined) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(line ?? "");
const bullet = (line: string | undefined) => (line ?? "").match(/^(\s*)[-*•]\s+(.*)$/);
const numbered = (line: string | undefined) => (line ?? "").match(/^(\s*)\d+[.)]\s+(.*)$/);
const cells = (line: string) =>
  line
    .trim()
    .replace(/^\||\|$/g, "")
    .split("|")
    .map((cell) => cell.trim());
// A cell that is only a figure (maybe with a currency, sign or percent) lines up on the right.
const numeric = (cell: string) => /^[-+−–]?\s*[\d\s.,']+\s*(%|[A-Za-z]{0,4}|kr)?$/.test(cell) && /\d/.test(cell);
/** What a cell looks like once its markdown marks are gone, to judge how wide its column should be. */
const bare = (cell: string) => cell.replace(/\*\*|`/g, "").replace(/\[([^\]]+)\]\([^)]+\)/g, "$1");

/**
 * A table that scrolls sideways when it is wider than the screen. A column is
 * as wide as its longest cell needs, within limits, and columns share any room left over.
 */
export function DataTable({ head, rows, right, hidden, rich = false }: { head: string[]; rows: string[][]; right: boolean[]; hidden: boolean; rich?: boolean }) {
  const theme = useTheme();
  const look = { theme, hidden };
  const widths = head.map((title, j) => {
    const longest = Math.max(bare(title).length, ...rows.map((row) => bare(row[j] ?? "").length));
    return Math.max(56, Math.min(190, Math.round(longest * 7.6) + 22));
  });
  const cell = (text: string, j: number, key: string, header: boolean) => (
    <Text
      key={key}
      numberOfLines={header ? 2 : 4}
      style={[
        { flexBasis: widths[j], flexGrow: 1, flexShrink: 0, paddingHorizontal: 9, textAlign: right[j] ? "right" : "left" },
        header ? { color: theme.text2, fontSize: 12, fontWeight: "600", lineHeight: 16 } : { color: theme.text, fontSize: 14, lineHeight: 19 },
        right[j] && NUM,
      ]}
    >
      {rich ? inline(text, look, key) : maskDigits(text, hidden)}
    </Text>
  );
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} bounces={false} style={[styles.table, { borderColor: theme.border, backgroundColor: theme.surface }]} contentContainerStyle={{ minWidth: "100%" }}>
      <View style={{ minWidth: "100%" }}>
        <View style={[styles.tableRow, { backgroundColor: theme.surface2 }]}>{head.map((title, j) => cell(title, j, `h${j}`, true))}</View>
        {rows.map((row, i) => (
          <View key={i} style={[styles.tableRow, { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.borderStrong }]}>
            {head.map((_, j) => cell(row[j] ?? "", j, `c${i}-${j}`, false))}
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

function MarkdownView({ text, hidden = false, small = false }: { text: string; hidden?: boolean; small?: boolean }) {
  const theme = useTheme();
  const look = { theme, hidden };
  const body = small ? { color: theme.text2, fontSize: 14, lineHeight: 20 } : { color: theme.text, fontSize: 16, lineHeight: 24 };
  const lines = String(text || "")
    .replace(/\r/g, "")
    .split("\n");
  const blocks: ReactNode[] = [];
  const breaks = (parts: string[], key: string) => parts.map((part, j) => [j > 0 ? "\n" : null, ...inline(part, look, `${key}-${j}`)]);
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i += 1;
      continue;
    }

    if (/^\s*```/.test(line)) {
      const code: string[] = [];
      i += 1;
      while (i < lines.length && !/^\s*```/.test(lines[i])) {
        code.push(lines[i]);
        i += 1;
      }
      i += 1;
      blocks.push(
        <ScrollView key={`c${i}`} horizontal showsHorizontalScrollIndicator={false} style={[styles.code, { backgroundColor: theme.surface2 }]}>
          <Text selectable style={{ color: theme.text, fontFamily: MONO, fontSize: 13, lineHeight: 19 }}>
            {maskDigits(code.join("\n"), hidden)}
          </Text>
        </ScrollView>,
      );
      continue;
    }

    const heading = line.match(/^(#{1,4})\s+(.*)$/);
    if (heading) {
      const big = heading[1].length <= 2;
      blocks.push(
        <Text key={`h${i}`} accessibilityRole="header" style={{ color: theme.text, fontSize: big ? 19 : 17, lineHeight: big ? 25 : 23, fontWeight: "700", letterSpacing: -0.2, marginTop: blocks.length ? 6 : 0 }}>
          {inline(heading[2].replace(/\s+#+\s*$/, ""), look, `h${i}`)}
        </Text>,
      );
      i += 1;
      continue;
    }

    if (/^\s*([-*_])\s*\1\s*\1[\s\-*_]*$/.test(line)) {
      blocks.push(<View key={`r${i}`} style={{ height: StyleSheet.hairlineWidth, backgroundColor: theme.borderStrong, marginVertical: 4 }} />);
      i += 1;
      continue;
    }

    if (isRow(line) && isDivider(lines[i + 1])) {
      const head = cells(line);
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length && isRow(lines[i])) {
        rows.push(cells(lines[i]));
        i += 1;
      }
      const right = head.map((_, j) => rows.length > 0 && rows.every((row) => !row[j] || numeric(row[j])));
      blocks.push(<DataTable key={`t${i}`} head={head} rows={rows} right={right} hidden={hidden} rich />);
      continue;
    }

    if (/^\s*>\s?/.test(line)) {
      const quote: string[] = [];
      while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
        quote.push(lines[i].replace(/^\s*>\s?/, ""));
        i += 1;
      }
      blocks.push(
        <View key={`q${i}`} style={[styles.quote, { borderLeftColor: theme.accent }]}>
          <Text selectable style={[body, { color: theme.text2 }]}>
            {breaks(quote, `q${i}`)}
          </Text>
        </View>,
      );
      continue;
    }

    if (bullet(line) || numbered(line)) {
      const ordered = Boolean(numbered(line));
      const match = ordered ? numbered : bullet;
      const baseIndent = (match(line) as RegExpMatchArray)[1].length;
      const items: { text: string; children: string[] }[] = [];
      while (i < lines.length) {
        const own = match(lines[i]);
        const any = bullet(lines[i]) || numbered(lines[i]);
        const next = bullet(lines[i + 1]) || numbered(lines[i + 1]);
        if (own && own[1].length <= baseIndent + 1) {
          items.push({ text: own[2], children: [] });
        } else if (any && items.length && any[1].length > baseIndent + 1) {
          items[items.length - 1].children.push(any[2]);
        } else if (lines[i].trim() && /^\s{2,}\S/.test(lines[i]) && items.length && !any) {
          items[items.length - 1].text += ` ${lines[i].trim()}`; // a wrapped line of the same item
        } else if (!lines[i].trim() && (match(lines[i + 1]) || (next && next[1].length > baseIndent + 1))) {
          // a blank line between items of one list
        } else {
          break;
        }
        i += 1;
      }
      blocks.push(
        <View key={`l${i}`} style={{ gap: 6 }}>
          {items.map((item, j) => (
            <View key={j} style={{ gap: 4 }}>
              <View style={styles.item}>
                <Text style={[body, NUM, { color: theme.text2, width: ordered ? 24 : 16 }]}>{ordered ? `${j + 1}.` : "•"}</Text>
                <Text selectable style={[body, { flex: 1 }]}>
                  {inline(item.text, look, `li${i}-${j}`)}
                </Text>
              </View>
              {item.children.map((child, n) => (
                <View key={n} style={[styles.item, { marginLeft: ordered ? 24 : 16 }]}>
                  <Text style={[body, { color: theme.text3, width: 16 }]}>–</Text>
                  <Text selectable style={[body, { flex: 1 }]}>
                    {inline(child, look, `li${i}-${j}-${n}`)}
                  </Text>
                </View>
              ))}
            </View>
          ))}
        </View>,
      );
      continue;
    }

    const para: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^(#{1,4})\s/.test(lines[i]) &&
      !bullet(lines[i]) &&
      !numbered(lines[i]) &&
      !/^\s*```/.test(lines[i]) &&
      !/^\s*>\s?/.test(lines[i]) &&
      !(isRow(lines[i]) && isDivider(lines[i + 1]))
    ) {
      para.push(lines[i]);
      i += 1;
    }
    if (para.length === 0) {
      para.push(lines[i]); // never stand still on a line no rule claimed
      i += 1;
    }
    blocks.push(
      <Text key={`p${i}`} selectable style={body}>
        {breaks(para, `p${i}`)}
      </Text>,
    );
  }
  return <View style={{ gap: small ? 8 : 12 }}>{blocks}</View>;
}

export const Markdown = memo(MarkdownView);

const styles = StyleSheet.create({
  table: { borderRadius: 14, borderWidth: 1, flexGrow: 0 },
  tableRow: { flexDirection: "row", paddingVertical: 9, paddingHorizontal: 4 },
  code: { borderRadius: 12, padding: 12, flexGrow: 0 },
  quote: { borderLeftWidth: 3, paddingLeft: 12, paddingVertical: 2 },
  item: { flexDirection: "row", alignItems: "flex-start" },
});
