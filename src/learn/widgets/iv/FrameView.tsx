"use client";

import React, { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { Caption, CodePane } from "../dsa/ui";
import { layoutTree } from "./layout";
import { roleOf, type CellTone, type PickTarget, type ResolvedFrame, type Role, type TraceLang, type TraceStack } from "./model";

/**
 * The picture of one resolved iv-trace frame: the array (cells or bars), grid, tree and graph (FrameCanvas), and the
 * stacks, variables and code beside it (FrameAside). Shared by the iv-trace lesson widget (Trace.tsx) and the Visual
 * Lab player (src/components/viz), so both draw frames the same way. Pure view: all state lives in the caller.
 */

export type PickMark = "right" | "wrong" | null;

export interface FramePick {
  /** The picture that takes taps right now, or null when nothing is pickable. */
  on: PickTarget | null;
  /** The right/wrong mark for a cell or node of a picture. */
  mark?: (kind: PickTarget, value: number | string) => PickMark;
  onPick: (value: number | string) => void;
}

/** The array, grid, tree and graph of a frame, stacked. */
export function FrameCanvas({ frame, pick, className = "grid gap-3" }: { frame: ResolvedFrame; pick?: FramePick; className?: string }) {
  const can = (kind: PickTarget) => Boolean(pick && pick.on === kind);
  const mark = (kind: PickTarget) => (v: number | string) => (pick?.mark ? pick.mark(kind, v) : null);
  const onPick = pick?.onPick ?? (() => {});
  return (
    <div className={className}>
      {frame.array && (frame.bars ? <BarsView frame={frame} pickable={can("array")} mark={mark("array")} onPick={onPick} /> : <ArrayView frame={frame} pickable={can("array")} mark={mark("array")} onPick={onPick} />)}
      {frame.grid && <GridView frame={frame} pickable={can("grid")} mark={mark("grid")} onPick={onPick} />}
      {frame.tree && frame.tree.nodes.length > 0 && <TreeView frame={frame} pickable={can("tree")} mark={mark("tree")} onPick={onPick} />}
      {frame.graph && frame.graph.nodes.length > 0 && <GraphView frame={frame} pickable={can("graph")} mark={mark("graph")} onPick={onPick} />}
    </div>
  );
}

/** Whether FrameAside has anything to draw for this frame. */
export function hasAside(frame: ResolvedFrame, withCode = true) {
  return Boolean(frame.stacks?.length) || Boolean(frame.vars && Object.keys(frame.vars).length) || (withCode && Boolean(frame.code?.length));
}

/** Stacks/queues, the variables table and (unless `code` is false) the code pane with the frame's line highlighted. */
export function FrameAside({ frame, lang, code = true, className = "mt-3 flex flex-wrap items-start gap-3" }: { frame: ResolvedFrame; lang: TraceLang; code?: boolean; className?: string }) {
  const hasVars = Boolean(frame.vars && Object.keys(frame.vars).length);
  const hasCode = code && Boolean(frame.code?.length);
  if (!hasAside(frame, code)) return null;
  return (
    <div className={className}>
      {frame.stacks?.map((st, i) => <StackView key={`${st.label}-${i}`} stack={st} />)}
      {hasVars && <VarsView vars={frame.vars!} />}
      {hasCode && <CodePane className="min-w-0 basis-full lg:basis-[24rem] lg:flex-[2_1_24rem]" code={frame.code!.join("\n")} highlight={frame.line ? [frame.line - 1] : []} language={frame.lang ?? lang} />}
    </div>
  );
}

export const fmtCell = (v: unknown) => (v === null || v === undefined ? "" : typeof v === "boolean" ? (v ? "true" : "false") : String(v));

/** Classes for a cell by its state; the pick marks win, then the colour role, then the iv-trace tones. */
function tone(on: { active?: boolean; done?: boolean; path?: boolean; wall?: boolean; mark?: PickMark; role?: Role }) {
  if (on.mark === "right") return "border-[var(--good)] bg-[var(--good)]/15 text-ink";
  if (on.mark === "wrong") return "border-[var(--bad)] bg-[var(--bad)]/10 text-ink";
  if (on.role) return ROLE_CELL[on.role];
  if (on.wall) return "border-transparent bg-ink text-bg";
  if (on.active) return "border-transparent bg-primary text-primary-ink font-semibold";
  if (on.path) return "border-[var(--brand)] bg-brand-soft text-ink";
  if (on.done) return "border-line bg-surface-2 text-ink-3";
  return "border-line bg-surface text-ink";
}

/** Cell classes per colour role (theme tokens only, so light and dark both work). */
const ROLE_CELL: Record<Role, string> = {
  found: "border-transparent bg-[var(--good)] text-bg font-semibold",
  removed: "border-dashed border-[var(--bad)] bg-[var(--bad)]/10 text-ink",
  swap: "border-transparent bg-primary text-primary-ink font-semibold",
  compare: "border-[var(--brand)] bg-brand-soft text-ink",
  pivot: "border-transparent bg-ink text-bg font-semibold",
  sorted: "border-[var(--good)]/40 bg-[var(--good)]/10 text-ink",
};

/** SVG fill, stroke and text colour per colour role, for tree and graph nodes. */
const ROLE_NODE: Record<Role, { fill: string; stroke: string; ink: string; dash?: string }> = {
  found: { fill: "var(--good)", stroke: "transparent", ink: "var(--bg)" },
  removed: { fill: "var(--surface)", stroke: "var(--bad)", ink: "var(--ink)", dash: "1.4 0.9" },
  swap: { fill: "var(--primary)", stroke: "var(--brand)", ink: "var(--primary-ink)" },
  // opaque, so edges never show through the node
  compare: { fill: "color-mix(in srgb, var(--brand) 16%, var(--surface))", stroke: "var(--brand)", ink: "var(--ink)" },
  pivot: { fill: "var(--ink)", stroke: "transparent", ink: "var(--bg)" },
  sorted: { fill: "color-mix(in srgb, var(--good) 14%, var(--surface))", stroke: "color-mix(in srgb, var(--good) 55%, transparent)", ink: "var(--ink)" },
};

/** Smallest on-screen text, in px: SVG labels grow (in viewBox units) on narrow screens so they never drop below it. */
const MIN_TEXT_PX = 11.2;

/** The width of an element in px, kept up to date (null until measured, e.g. while rendering on the server). */
function useWidth<T extends HTMLElement>(): [React.RefObject<T | null>, number | null] {
  const ref = useRef<T>(null);
  const [w, setW] = useState<number | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setW(el.clientWidth);
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

/**
 * A picture that may be wider than the screen: it scrolls sideways inside its own box (never the page), with soft
 * edges and a hint while there is more to see, and keeps the item marked `data-focus` in view as frames change.
 * `children` gets the box's width so the picture can shrink to fit first.
 */
function ScrollBox({ className = "", fade = "var(--surface)", follow, children }: { className?: string; fade?: string; follow?: unknown; children: (width: number | null) => React.ReactNode }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [edge, setEdge] = useState({ left: false, right: false });
  const update = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const left = el.scrollLeft > 2;
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 2;
    setEdge((e) => (e.left === left && e.right === right ? e : { left, right }));
  }, [ref]);
  // the edges change when the content or the box resizes
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    if (el.firstElementChild) ro.observe(el.firstElementChild);
    return () => ro.disconnect();
  }, [ref, update]);
  // a new frame: bring its focused item into view (once per frame, so the learner can still scroll freely)
  useEffect(() => {
    const el = ref.current;
    if (!el || el.scrollWidth <= el.clientWidth + 2) return;
    const f = el.querySelector("[data-focus]");
    if (!f) return;
    const a = el.getBoundingClientRect();
    const b = f.getBoundingClientRect();
    if (b.left < a.left + 8 || b.right > a.right - 8) el.scrollTo({ left: el.scrollLeft + (b.left + b.right) / 2 - (a.left + a.right) / 2, behavior: "instant" });
  }, [ref, follow, width]);
  const more = edge.left || edge.right;
  return (
    <div className="relative min-w-0">
      <div ref={ref} onScroll={update} className={`overflow-x-auto overflow-y-hidden ${more ? "pb-5" : "pb-1"} ${className}`}>
        {children(width)}
      </div>
      {edge.left && <span aria-hidden className="pointer-events-none absolute inset-y-0 left-0 w-6 rounded-l-xl" style={{ background: `linear-gradient(to right, ${fade}, transparent)` }} />}
      {edge.right && <span aria-hidden className="pointer-events-none absolute inset-y-0 right-0 w-6 rounded-r-xl" style={{ background: `linear-gradient(to left, ${fade}, transparent)` }} />}
      {more && <p className="pointer-events-none absolute bottom-0.5 right-2 text-[0.7rem] leading-tight text-ink-3">Scroll sideways for more ↔</p>}
    </div>
  );
}

/**
 * The largest cell size (px, from `min` to 40) at which every cell fits `width`: `needs` holds, per cell or column,
 * how many characters its widest text has, so a wide label ("parent", "A-B:4") counts at its real width.
 */
function fitCell(width: number | null, needs: number[], gap: number, extra: number, min: number) {
  if (!width || needs.length === 0) return 40;
  // 12px monospace is about 7.3px a character, plus the cell's padding and border
  const total = (size: number) => needs.reduce((sum, chars) => sum + Math.max(size, chars * 7.3 + 6) + extra, 0) + (needs.length - 1) * gap;
  let size = 40;
  while (size > min && total(size) > width - 6) size--;
  return size;
}

/** Roles that mark the thing the frame is about: a scrolled picture keeps it in view. */
const FOCUS_ROLES: Role[] = ["found", "removed", "swap", "compare", "pivot"];

/** Pointers grouped by index; -1 and n sit just outside the array. Returns the slots to draw. */
function pointerSlots(frame: ResolvedFrame) {
  const arr = frame.array ?? [];
  const at = new Map<number, string[]>();
  for (const [name, i] of Object.entries(frame.pointers ?? {})) at.set(i, [...(at.get(i) ?? []), name]);
  const lo = at.has(-1) ? -1 : 0;
  const hiEnd = at.has(arr.length) ? arr.length : arr.length - 1;
  const slots: number[] = [];
  for (let i = lo; i <= hiEnd; i++) slots.push(i);
  return { at, slots };
}

function PointerLabels({ names }: { names: string[] }) {
  return (
    <span className="mt-1 flex min-h-5 flex-col items-center text-[0.7rem] font-semibold leading-tight text-brand">
      {names.map((name) => (
        <span key={name} className="whitespace-nowrap">
          ↑{name}
        </span>
      ))}
    </span>
  );
}

function ArrayView({ frame, pickable, mark, onPick }: { frame: ResolvedFrame; pickable: boolean; mark: (i: number) => PickMark; onPick: (i: number) => void }) {
  const arr = frame.array ?? [];
  const hi = new Set(frame.highlight ?? []);
  const done = new Set(frame.done ?? []);
  const [r0, r1] = frame.range ?? [-1, -2];
  const { at, slots } = pointerSlots(frame);
  return (
    <ScrollBox follow={frame}>
      {(width) => {
        // cells shrink (down to 26px, gaps to 2px) to fit a phone; pickable cells stay 40px to tap
        const gap = !pickable && width && slots.length * 48 > width ? 2 : 4;
        const size = pickable ? 40 : fitCell(width, slots.map((i) => (i >= 0 && i < arr.length ? fmtCell(arr[i]).length : 0)), gap, 4, 26);
        const small = size < 36;
        return (
      <div className="inline-flex min-w-full" style={{ gap }} role="list" aria-label="Array">
        {slots.map((i) => {
          const inside = i >= 0 && i < arr.length;
          const inRange = i >= r0 && i <= r1;
          const m = inside ? mark(i) : null;
          const role = inside ? roleOf(frame.roles, i) : undefined;
          const cls = tone({ active: hi.has(i), done: done.has(i), mark: m, role });
          const body = (
            <span
              className={`grid place-items-center whitespace-nowrap rounded-lg border font-mono tabular-nums motion-safe:transition-colors ${small ? "px-1 text-xs" : "px-1.5 text-sm"} ${inside ? cls : "border-dashed border-line text-ink-3"}`}
              style={{ height: size, minWidth: size }}
            >
              {inside ? fmtCell(arr[i]) : ""}
            </span>
          );
          return (
            <div
              key={i}
              role="listitem"
              className={`flex shrink-0 flex-col items-stretch rounded-lg ${small ? "px-px" : "px-0.5"} pt-0.5 ${inRange ? "bg-brand-soft" : ""}`}
              style={{ minWidth: size }}
              data-focus={inside && ((role && FOCUS_ROLES.includes(role)) || hi.has(i)) ? "" : undefined}
            >
              <span className="mb-0.5 text-center font-mono text-[0.7rem] text-ink-3">{inside ? i : ""}</span>
              {inside && pickable ? (
                <button type="button" onClick={() => onPick(i)} className="rounded-lg ring-2 ring-[var(--brand)]/40 ring-offset-1 ring-offset-[var(--surface)]" aria-label={`Pick index ${i}, value ${fmtCell(arr[i]) || "empty"}`} data-answer>
                  {body}
                </button>
              ) : (
                body
              )}
              <PointerLabels names={at.get(i) ?? []} />
            </div>
          );
        })}
      </div>
        );
      }}
    </ScrollBox>
  );
}

/**
 * The array as bars: each number is a bar whose height is its value (negative values draw from the same baseline,
 * scaled by the largest magnitude). Value above, index below, pointers under that. Colour roles fill the bar.
 */
function BarsView({ frame, pickable, mark, onPick }: { frame: ResolvedFrame; pickable: boolean; mark: (i: number) => PickMark; onPick: (i: number) => void }) {
  const arr = frame.array ?? [];
  const hi = new Set(frame.highlight ?? []);
  const done = new Set(frame.done ?? []);
  const [r0, r1] = frame.range ?? [-1, -2];
  const { at, slots } = pointerSlots(frame);
  const max = Math.max(1, ...arr.map((v) => (typeof v === "number" ? Math.abs(v) : 0)));
  const dense = arr.length > 10;
  const crowded = arr.length > 14;
  return (
    <ScrollBox follow={frame}>
      {() => (
      <div className={`flex min-w-full ${crowded ? "gap-px" : dense ? "gap-0.5" : "gap-1"}`} role="list" aria-label="Array as bars">
        {slots.map((i) => {
          const inside = i >= 0 && i < arr.length;
          const v = inside ? arr[i] : null;
          const m = inside ? mark(i) : null;
          const role = inside ? roleOf(frame.roles, i) : undefined;
          const state = m ? `mark-${m}` : role ?? (hi.has(i) ? "swap" : done.has(i) ? "done" : "plain");
          const pct = typeof v === "number" ? Math.max(4, (Math.abs(v) / max) * 100) : 0;
          const bar = (
            <span className="relative flex h-36 w-full items-end sm:h-44" aria-hidden>
              {typeof v === "number" && <span className="viz-bar w-full rounded-t-md motion-safe:transition-[height,background-color] motion-safe:duration-200" data-state={state} style={{ height: `${pct}%` }} />}
            </span>
          );
          return (
            <div
              key={i}
              role="listitem"
              aria-label={inside ? `index ${i}: ${fmtCell(v) || "empty"}${role ? `, ${role}` : ""}` : undefined}
              className={`flex min-w-0 flex-1 flex-col items-stretch rounded-md px-px pt-0.5 ${crowded ? "min-w-[1.1rem]" : dense ? "min-w-[1.25rem]" : arr.length > 8 ? "min-w-[1.6rem]" : "min-w-[1.9rem]"} ${inRange(i, r0, r1) ? "bg-brand-soft" : ""}`}
            >
              <span className={`mb-0.5 text-center font-mono tabular-nums text-ink ${dense ? "text-[0.7rem]" : "text-xs"}`}>{inside ? fmtCell(v) : ""}</span>
              {inside && pickable ? (
                <button type="button" onClick={() => onPick(i)} className="rounded-md ring-2 ring-[var(--brand)]/40" aria-label={`Pick index ${i}, value ${fmtCell(v) || "empty"}`} data-answer>
                  {bar}
                </button>
              ) : (
                bar
              )}
              <span className="mt-0.5 border-t border-[var(--line-strong)] pt-0.5 text-center font-mono text-[0.7rem] text-ink-3">{inside ? i : ""}</span>
              <PointerLabels names={at.get(i) ?? []} />
            </div>
          );
        })}
      </div>
      )}
    </ScrollBox>
  );
}

const inRange = (i: number, r0: number, r1: number) => i >= r0 && i <= r1;

function GridView({ frame, pickable, mark, onPick }: { frame: ResolvedFrame; pickable: boolean; mark: (k: string) => PickMark; onPick: (k: string) => void }) {
  const grid = frame.grid ?? [];
  const cols = Math.max(1, ...grid.map((r) => r.length));
  const tones = new Map<string, CellTone>();
  const roles = new Map<string, Role>();
  for (const c of frame.cells ?? []) {
    if (c.tone) tones.set(`${c.r},${c.c}`, c.tone);
    if (c.role) roles.set(`${c.r},${c.c}`, c.role);
  }
  return (
    <ScrollBox follow={frame}>
      {(width) => {
        // cells shrink (down to 22px, gaps to 2px) to fit a phone; pickable grids keep 40px cells to tap
        const gap = !pickable && width && cols * 44 > width ? 2 : 4;
        const size = pickable ? 40 : fitCell(width, Array.from({ length: cols }, (_, c) => Math.max(0, ...grid.map((row) => fmtCell(row[c]).length))), gap, 0, 22);
        const small = size < 36;
        return (
          <div className="grid w-max" style={{ gap, gridTemplateColumns: `repeat(${cols}, minmax(${size}px, max-content))` }} role="grid" aria-label="Grid">
            {grid.map((row, r) =>
              row.map((v, c) => {
                const k = `${r},${c}`;
                const t = tones.get(k);
                const role = roles.get(k);
                const cls = `grid place-items-center whitespace-nowrap rounded-md border font-mono tabular-nums motion-safe:transition-colors ${small ? "px-0.5 text-xs" : "px-1 text-sm"} ${tone({ active: t === "active", done: t === "done", path: t === "path", wall: t === "wall", mark: mark(k), role })}`;
                // placed explicitly, so a short row (a table with a ragged edge) never shifts the next row's cells
                const style = { height: size, minWidth: size, gridRow: r + 1, gridColumn: c + 1 };
                const focus = (role && FOCUS_ROLES.includes(role)) || t === "active" ? "" : undefined;
                return pickable ? (
                  <button key={k} type="button" role="gridcell" className={`${cls} ring-2 ring-[var(--brand)]/30`} style={style} onClick={() => onPick(k)} aria-label={`Pick row ${r}, column ${c}`} data-answer>
                    {fmtCell(v)}
                  </button>
                ) : (
                  <span key={k} role="gridcell" className={cls} style={style} data-focus={focus}>
                    {fmtCell(v)}
                  </span>
                );
              }),
            )}
          </div>
        );
      }}
    </ScrollBox>
  );
}

function TreeView({ frame, pickable, mark, onPick }: { frame: ResolvedFrame; pickable: boolean; mark: (id: string) => PickMark; onPick: (id: string) => void }) {
  const tree = frame.tree!;
  const { depth } = layoutTree(tree.nodes);
  const active = new Set(tree.active ?? []);
  const done = new Set(tree.done ?? []);
  const lit = (id: string) => active.has(id) || done.has(id) || Boolean(roleOf(tree.roles, id));
  const badged = Object.keys(tree.badges ?? {}).length > 0;
  const U = 12; // one column, in viewBox units
  /**
   * Layout and sizes for a box `cw` px wide. A column is 12 viewBox units; a node whose label needs a pill (e.g.
   * "count (a)") takes several, so neighbours never touch. The svg is drawn at 40-72 px per column (scrolling below
   * 40). Text grows when the scale would put it under MIN_TEXT_PX, and pills widen with it; this settles in a few rounds.
   */
  const fit = (cw: number | null) => {
    let pillFont = PILL_FONT;
    let scale = 4;
    let lay = layoutTree(tree.nodes);
    for (let k = 0; k < 3; k++) {
      // a node takes as many 12-unit columns as its label needs (pills), so one wide node doesn't widen every column
      const f = pillFont;
      lay = layoutTree(tree.nodes, (n) => (nodeWidth(n.label, 4.4, f) + 2.5) / U);
      scale = cw ? Math.min(Math.max(cw, lay.width * 40), lay.width * 72) / (lay.width * U) : 4;
      pillFont = Math.max(PILL_FONT, MIN_TEXT_PX / scale);
    }
    return { ...lay, pillFont, textMin: MIN_TEXT_PX / scale };
  };
  return (
    <ScrollBox follow={frame} className="rounded-xl border border-line bg-surface-2" fade="var(--surface-2)">
      {(cw) => {
        const { pos, width, pillFont, textMin } = fit(cw === null ? null : cw - 2);
        const badgeFont = Math.max(2.5, textMin);
        const LV = 12; // one level
        const W = width * U;
        const H = depth * LV * 1.15 + 2 + (badged ? badgeFont + 0.6 : 0);
        const X = (x: number) => x * U + U / 2;
        const Y = (y: number) => y * LV * 1.15 + LV / 2 + 1;
        return (
      <svg viewBox={`0 0 ${W} ${H}`} className="mx-auto block h-auto" style={{ width: "100%", minWidth: width * 40, maxWidth: width * 72 }} role="img" aria-label="Tree">
        {tree.nodes.map((n) => {
          const p = pos.get(n.id);
          const q = n.parent ? pos.get(n.parent) : undefined;
          if (!p || !q) return null;
          const on = lit(n.id) && lit(n.parent!);
          return <line key={`e-${n.id}`} x1={X(q.x)} y1={Y(q.y)} x2={X(p.x)} y2={Y(p.y)} stroke={on ? "var(--brand)" : "var(--line-strong)"} strokeWidth={on ? 0.9 : 0.6} />;
        })}
        {tree.nodes.map((n) => {
          const p = pos.get(n.id);
          if (!p) return null;
          return (
            <SvgNode
              key={n.id}
              x={X(p.x)}
              y={Y(p.y)}
              r={4.4}
              label={n.label}
              badge={tree.badges?.[n.id]}
              state={{ active: active.has(n.id), done: done.has(n.id), mark: mark(n.id), role: roleOf(tree.roles, n.id) }}
              pickable={pickable}
              onPick={() => onPick(n.id)}
              name={`node ${n.label}`}
              textMin={textMin}
              pillFont={pillFont}
            />
          );
        })}
      </svg>
        );
      }}
    </ScrollBox>
  );
}

/** Labels longer than this are drawn in a pill instead of a circle. */
const PILL_AFTER = 3;
const PILL_FONT = 2.8;
/** Width in viewBox units of a node with this label: the circle, or a pill wide enough for the text (monospace). */
function nodeWidth(label: string, r: number, font = PILL_FONT) {
  return label.length > PILL_AFTER ? Math.max(2 * r, label.length * 0.62 * font + 2.6) : 2 * r;
}

/** One circle (or a pill, for a long label) with a label, used by the tree and the graph. */
function SvgNode({
  x,
  y,
  r,
  label,
  badge,
  state,
  pickable,
  onPick,
  name,
  textMin = 0,
  pillFont = PILL_FONT,
}: {
  x: number;
  y: number;
  r: number;
  label: string;
  badge?: string;
  state: { active?: boolean; done?: boolean; mark?: PickMark; role?: Role };
  pickable: boolean;
  onPick: () => void;
  name: string;
  /** Smallest font in viewBox units (MIN_TEXT_PX on screen). */
  textMin?: number;
  /** Font of a pill's label, in viewBox units. */
  pillFont?: number;
}) {
  const role = !state.mark && state.role ? ROLE_NODE[state.role] : null;
  const fill = state.mark === "right" ? "var(--good)" : state.mark === "wrong" ? "var(--bad)" : role ? role.fill : state.active ? "var(--primary)" : state.done ? "var(--surface-2)" : "var(--surface)";
  const stroke = state.mark ? "transparent" : role ? role.stroke : state.active ? "var(--brand)" : pickable ? "var(--brand)" : "var(--line-strong)";
  const ink = state.mark ? "var(--bg)" : role ? role.ink : state.active ? "var(--primary-ink)" : state.done ? "var(--ink-3)" : "var(--ink)";
  const pill = label.length > PILL_AFTER;
  const size = Math.max(pill ? pillFont : label.length > 2 ? 3 : 3.6, textMin);
  const w = nodeWidth(label, r, pillFont);
  const badgeFont = Math.max(2.5, textMin);
  const dash = pickable && !state.mark ? "1.4 0.9" : role?.dash;
  const shape = { fill, stroke, strokeWidth: pickable || role ? 0.8 : 0.55, strokeDasharray: dash, className: "motion-safe:transition-colors" };
  const g = (
    <>
      {pill ? <rect x={x - w / 2 - r * 0.55} y={y - r * 1.55} width={w + r * 1.1} height={r * 3.1} fill="transparent" /> : <circle cx={x} cy={y} r={r * 1.55} fill="transparent" />}
      {pill ? <rect x={x - w / 2} y={y - r} width={w} height={2 * r} rx={r} {...shape} /> : <circle cx={x} cy={y} r={r} {...shape} />}
      <text x={x} y={y + size * 0.36} textAnchor="middle" fontSize={size} fontWeight={700} fontFamily="var(--font-mono)" fill={ink}>
        {label}
      </text>
      {badge && (
        <text x={x} y={y + r + 0.4 + badgeFont} textAnchor="middle" fontSize={badgeFont} fontWeight={600} fontFamily="var(--font-mono)" fill="var(--brand)" paintOrder="stroke" stroke="var(--surface-2)" strokeWidth={0.9}>
          {badge}
        </text>
      )}
    </>
  );
  if (!pickable) return <g>{g}</g>;
  return (
    <g
      role="button"
      tabIndex={0}
      aria-label={`Pick ${name}`}
      className="cursor-pointer outline-none"
      onClick={onPick}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onPick();
        }
      }}
      data-answer
    >
      {g}
    </g>
  );
}

const GY = 0.62;

function GraphView({ frame, pickable, mark, onPick }: { frame: ResolvedFrame; pickable: boolean; mark: (id: string) => PickMark; onPick: (id: string) => void }) {
  const g = frame.graph!;
  const uid = useId().replace(/:/g, "");
  const [box, cw] = useWidth<HTMLDivElement>();
  const byId = new Map(g.nodes.map((n) => [n.id, n]));
  const active = new Set(g.active ?? []);
  const done = new Set(g.done ?? []);
  const lit = new Set((g.activeEdges ?? []).map(([a, b]) => (g.directed ? `${a}>${b}` : [a, b].sort().join("|"))));
  const R = 4.6;
  // on a narrow screen the 100-unit-wide picture is small: grow the text so it stays readable
  const scale = cw ? Math.min(cw - 2, 544) / 100 : 5;
  const textMin = MIN_TEXT_PX / scale;
  const pillFont = Math.max(PILL_FONT, textMin);
  const labelFont = Math.max(3, textMin);
  return (
    <div ref={box} className="overflow-hidden rounded-xl border border-line bg-surface-2">
      <svg viewBox={`0 0 100 ${100 * GY}`} className="mx-auto block h-auto w-full max-w-[34rem]" role="img" aria-label="Graph">
        <defs>
          {["n", "a"].map((k) => (
            <marker key={k} id={`${uid}-${k}`} viewBox="0 0 6 6" refX="5.4" refY="3" markerWidth="4" markerHeight="4" orient="auto-start-reverse">
              <path d="M0,0 L6,3 L0,6 z" fill={k === "a" ? "var(--brand)" : "var(--line-strong)"} />
            </marker>
          ))}
        </defs>
        {g.edges.map(([a, b, w], i) => {
          const na = byId.get(a);
          const nb = byId.get(b);
          if (!na || !nb) return null;
          const on = lit.has(g.directed ? `${a}>${b}` : [a, b].sort().join("|"));
          if (a === b) return <SelfLoop key={`${a}-${b}-${i}`} x={na.x} y={na.y * GY} r={R} on={on} directed={Boolean(g.directed)} label={w} font={labelFont} />;
          const x1 = na.x;
          const y1 = na.y * GY;
          const x2 = nb.x;
          const y2 = nb.y * GY;
          const len = Math.hypot(x2 - x1, y2 - y1) || 1;
          // directed edges stop at the circle's edge so the arrowhead shows
          const cut = g.directed ? R + 0.6 : 0;
          const ex = x2 - ((x2 - x1) / len) * cut;
          const ey = y2 - ((y2 - y1) / len) * cut;
          return (
            <g key={`${a}-${b}-${i}`}>
              <line x1={x1} y1={y1} x2={ex} y2={ey} stroke={on ? "var(--brand)" : "var(--line-strong)"} strokeWidth={on ? 1.2 : 0.6} strokeLinecap="round" markerEnd={g.directed ? `url(#${uid}-${on ? "a" : "n"})` : undefined} />
              {w !== undefined && w !== null && (
                <text x={(x1 + x2) / 2} y={(y1 + y2) / 2 - 1.2} textAnchor="middle" fontSize={labelFont} fontWeight={700} fontFamily="var(--font-mono)" fill={on ? "var(--brand)" : "var(--ink-2)"} paintOrder="stroke" stroke="var(--surface-2)" strokeWidth={1.2}>
                  {w}
                </text>
              )}
            </g>
          );
        })}
        {g.nodes.map((n) => (
          <SvgNode
            key={n.id}
            x={n.x}
            y={n.y * GY}
            r={R}
            label={n.label ?? n.id}
            badge={g.badges?.[n.id]}
            state={{ active: active.has(n.id), done: done.has(n.id), mark: mark(n.id), role: roleOf(g.roles, n.id) }}
            pickable={pickable}
            onPick={() => onPick(n.id)}
            name={`node ${n.label ?? n.id}`}
            textMin={textMin}
            pillFont={pillFont}
          />
        ))}
      </svg>
    </div>
  );
}

/**
 * An edge from a node to itself: a small loop above the node (below it for nodes near the top), with the arrowhead
 * coming back into the node on a directed graph and the label beyond the loop.
 */
function SelfLoop({ x, y, r, on, directed, label, font }: { x: number; y: number; r: number; on: boolean; directed: boolean; label?: number | string; font: number }) {
  const up = y > r * 3.2 ? -1 : 1; // room above? loop upward, else downward
  const spread = 0.62; // radians either side of straight up/down where the loop leaves and re-enters the node
  const sx = x - r * Math.sin(spread);
  const ex = x + r * Math.sin(spread);
  const sy = y + up * r * Math.cos(spread);
  const reach = r * 2.6;
  const c2 = { x: x + r * 1.5, y: y + up * reach };
  const d = `M ${sx} ${sy} C ${x - r * 1.5} ${y + up * reach}, ${c2.x} ${c2.y}, ${ex} ${sy}`;
  const colour = on ? "var(--brand)" : "var(--line-strong)";
  // the arrowhead is drawn by hand along the curve's end tangent (a marker on a tight curve can point the wrong way)
  const len = Math.hypot(ex - c2.x, sy - c2.y) || 1;
  const [ux, uy] = [(ex - c2.x) / len, (sy - c2.y) / len];
  const head = on ? 2.1 : 1.7;
  const tip = { x: ex, y: sy };
  const back = { x: tip.x - ux * head, y: tip.y - uy * head };
  const arrow = `${tip.x},${tip.y} ${back.x - uy * head * 0.55},${back.y + ux * head * 0.55} ${back.x + uy * head * 0.55},${back.y - ux * head * 0.55}`;
  return (
    <g>
      <path d={d} fill="none" stroke={colour} strokeWidth={on ? 1.2 : 0.6} strokeLinecap="round" />
      {directed && <polygon points={arrow} fill={colour} />}
      {label !== undefined && label !== null && (
        <text x={x} y={y + up * (reach * 0.78) + (up < 0 ? -1.2 : font + 0.2)} textAnchor="middle" fontSize={font} fontWeight={700} fontFamily="var(--font-mono)" fill={on ? "var(--brand)" : "var(--ink-2)"} paintOrder="stroke" stroke="var(--surface-2)" strokeWidth={1.2}>
          {label}
        </text>
      )}
    </g>
  );
}

function StackView({ stack }: { stack: TraceStack }) {
  const kind = stack.kind ?? "stack";
  const items = kind === "stack" ? [...stack.items].reverse() : stack.items;
  return (
    <div className="min-w-[7rem] rounded-xl border border-line bg-surface p-2.5">
      <Caption className="!mb-1.5">
        {stack.label}
        {stack.label.toLowerCase() !== kind && <span className="font-normal normal-case tracking-normal"> ({kind})</span>}
      </Caption>
      {items.length === 0 ? (
        <p className="font-mono text-xs text-ink-3">empty</p>
      ) : kind === "stack" ? (
        <ol className="grid gap-1">
          {items.map((v, i) => (
            <li key={i} className={`flex items-center justify-between gap-2 rounded-md border px-2 py-1 font-mono text-sm ${i === 0 ? "border-[var(--brand)]/50 bg-tint" : "border-line bg-surface-2"}`}>
              <span>{fmtCell(v)}</span>
              {i === 0 && <span className="font-sans text-[0.7rem] text-ink-3">top</span>}
            </li>
          ))}
        </ol>
      ) : (
        <ol className="flex flex-wrap gap-1">
          {items.map((v, i) => (
            <li key={i} className={`rounded-md border px-2 py-1 font-mono text-sm ${i === 0 ? "border-[var(--brand)]/50 bg-tint" : "border-line bg-surface-2"}`}>
              {fmtCell(v)}
            </li>
          ))}
          <li className="self-center px-1 text-[0.7rem] text-ink-3">{kind === "queue" ? "← front" : "← root"}</li>
        </ol>
      )}
    </div>
  );
}

function VarsView({ vars }: { vars: Record<string, string | number | boolean | null> }) {
  return (
    <div className="min-w-[8rem] flex-1 rounded-xl border border-line bg-surface p-2.5 lg:max-w-[16rem]">
      <Caption className="!mb-1.5">Variables</Caption>
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 font-mono text-sm">
        {Object.entries(vars).map(([k, v]) => (
          <React.Fragment key={k}>
            <dt className="text-ink-3">{k}</dt>
            <dd className="min-w-0 break-words text-ink">{v === null ? "null" : fmtCell(v)}</dd>
          </React.Fragment>
        ))}
      </dl>
    </div>
  );
}
