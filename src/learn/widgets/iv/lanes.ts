import type { Lane, LaneAxis, LaneItem } from "./model.ts";

/** Geometry of the lanes picture, free of React and the DOM: block numbers, marker places, groups, ticks and packing. */

/** Each block's number in its lane: its own `at`, else one more than the block before it (the first is 0). */
export function blockNumbers(items: readonly LaneItem[]): number[] {
  let n = -1;
  return items.map((it) => (n = it.at ?? n + 1));
}

/** The slot (0-based place in the row) a marker at number `at` points to; items.length is the free slot after the last. */
export function markerSlot(items: readonly LaneItem[], at: number): number {
  const i = blockNumbers(items).findIndex((n) => n >= at);
  return i < 0 ? items.length : i;
}

/** Lanes by group heading, in the order given by `groups` (else by first appearance). Lanes without a group come as they are. */
export function laneGroups(lanes: readonly Lane[], groups?: readonly string[]): { title: string | null; lanes: Lane[] }[] {
  const names: (string | null)[] = groups ? [...groups] : [];
  for (const l of lanes) if (!names.includes(l.group ?? null)) names.push(l.group ?? null);
  return names.map((title) => ({ title, lanes: lanes.filter((l) => (l.group ?? null) === title) }));
}

/** A value as a time of day on a clock axis: 12:00 plus 70 is "13:10". */
function clockText(clock: string, v: number): string {
  const [h, m] = clock.split(":").map(Number);
  const t = (((h * 60 + m + Math.round(v)) % 1440) + 1440) % 1440;
  return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
}

const plainText = (axis: LaneAxis, v: number) => (axis.clock ? clockText(axis.clock, v) : String(v));

/** The axis' ticks as [value, text]: the author's, or about five round numbers. */
export function axisTicks(axis: LaneAxis): [number, string][] {
  if (axis.ticks) return axis.ticks.map((t) => (Array.isArray(t) ? t : [t, plainText(axis, t)]));
  const span = axis.to - axis.from;
  const raw = span / 5;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const steps = axis.clock ? [1, 2, 5, 10, 15, 30, 60, 120, 180, 360, 720, 1440] : [1, 2, 5, 10].map((m) => m * mag);
  const step = steps.find((s) => s >= raw) ?? raw;
  const out: [number, string][] = [];
  for (let k = Math.ceil(axis.from / step - 1e-9); k * step <= axis.to + 1e-9; k++) {
    const v = Number((k * step).toPrecision(10));
    out.push([v, plainText(axis, v)]);
  }
  return out;
}

/**
 * The ticks' texts centred under their ticks on a track `width` px wide (they may stick out by `spill` px). The unit goes
 * after the last one; a text that would run into its neighbour is left out, never the last.
 */
export function tickLabels(axis: LaneAxis, width: number, spill: number): { v: number; label: string; left: number }[] {
  const ticks = axisTicks(axis);
  const all = ticks.map(([v, text], i) => {
    const label = i === ticks.length - 1 && axis.unit ? `${text} ${axis.unit}` : text;
    const w = label.length * 6.9;
    return { v, label, w, left: Math.max(-spill, Math.min(width + spill - w, ((v - axis.from) / (axis.to - axis.from)) * width - w / 2)) };
  });
  const last = all[all.length - 1];
  const out: typeof all = [];
  let end = -Infinity;
  for (const t of all) {
    if (t !== last && (t.left < end + 4 || t.left + t.w + 4 > last.left)) continue;
    out.push(t);
    end = t.left + t.w;
  }
  return out.map(({ v, label, left }) => ({ v, label, left }));
}

/** A value on the axis in words, for screen readers: its tick's text, or the number with the unit. */
export function axisText(axis: LaneAxis, v: number): string {
  const named = axis.ticks?.find((t) => Array.isArray(t) && t[0] === v);
  if (named) return (named as [number, string])[1];
  if (axis.clock) return clockText(axis.clock, v);
  return `${Number(v.toPrecision(10))}${axis.unit ? ` ${axis.unit}` : ""}`;
}

/** Puts each [left, right] extent on the first row where it does not touch another (they may meet, not overlap). */
export function packRows(extents: readonly [number, number][]): { row: number[]; rows: number } {
  const row = extents.map(() => 0);
  const taken: [number, number][][] = [];
  const order = extents.map((_, i) => i).sort((a, b) => extents[a][0] - extents[b][0] || a - b);
  for (const i of order) {
    const [l, r] = extents[i];
    let k = 0;
    while (taken[k]?.some(([a, b]) => l < b - 0.5 && r > a + 0.5)) k++;
    (taken[k] ??= []).push([l, r]);
    row[i] = k;
  }
  return { row, rows: Math.max(1, taken.length) };
}

export interface PlacedBar {
  item: LaneItem;
  /** Left edge and width of the bar itself in px (a moment is a dot, centred on its time). */
  x: number;
  w: number;
  row: number;
  /** Where the label goes: in the bar, or beside it when it does not fit. */
  label: "in" | "right" | "left";
}

/** Diameter of the dot that stands for a moment in time. */
export const DOT = 10;

/** Places a lane's blocks on a track `width` px wide; `labelWidth` is how much room an item's text needs. */
export function placeBars(items: readonly LaneItem[], axis: LaneAxis, width: number, labelWidth: (it: LaneItem) => number): { bars: PlacedBar[]; rows: number } {
  const X = (v: number) => ((v - axis.from) / (axis.to - axis.from)) * width;
  const bars = items.map((item) => {
    const x0 = X(item.at ?? axis.from);
    const w = item.len ? Math.max(6, X((item.at ?? axis.from) + item.len) - x0) : DOT;
    const x = item.len ? x0 : x0 - DOT / 2;
    const text = labelWidth(item);
    const label: PlacedBar["label"] = item.len && w >= text ? "in" : x + w + text <= width ? "right" : x - text >= 0 ? "left" : "right";
    return { item, x, w, label, extent: [label === "left" ? x - text : x, label === "right" ? x + w + text : x + w] as [number, number] };
  });
  const { row, rows } = packRows(bars.map((b) => b.extent));
  return { bars: bars.map(({ item, x, w, label }, i) => ({ item, x, w, label, row: row[i] })), rows };
}
