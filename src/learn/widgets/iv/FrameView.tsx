"use client";

import React, { useId } from "react";
import { Caption, CodePane } from "../dsa/ui";
import { roleOf, type CellTone, type PickTarget, type ResolvedFrame, type Role, type TraceLang, type TraceStack, type TreeNode } from "./model";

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

const NO_MARK = () => null;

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
  compare: { fill: "var(--brand-soft)", stroke: "var(--brand)", ink: "var(--ink)" },
  pivot: { fill: "var(--ink)", stroke: "transparent", ink: "var(--bg)" },
  sorted: { fill: "color-mix(in srgb, var(--good) 14%, var(--surface))", stroke: "color-mix(in srgb, var(--good) 55%, transparent)", ink: "var(--ink)" },
};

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
    <div className="overflow-x-auto pb-1">
      <div className="inline-flex min-w-full gap-1" role="list" aria-label="Array">
        {slots.map((i) => {
          const inside = i >= 0 && i < arr.length;
          const inRange = i >= r0 && i <= r1;
          const m = inside ? mark(i) : null;
          const cls = tone({ active: hi.has(i), done: done.has(i), mark: m, role: inside ? roleOf(frame.roles, i) : undefined });
          const body = (
            <span className={`grid h-10 min-w-10 place-items-center whitespace-nowrap rounded-lg border px-1.5 font-mono text-sm tabular-nums motion-safe:transition-colors ${inside ? cls : "border-dashed border-line text-ink-3"}`}>
              {inside ? fmtCell(arr[i]) : ""}
            </span>
          );
          return (
            <div key={i} role="listitem" className={`flex min-w-10 shrink-0 flex-col items-stretch rounded-lg px-0.5 pt-0.5 ${inRange ? "bg-brand-soft" : ""}`}>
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
    </div>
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
  const dense = arr.length > 12;
  return (
    <div className="overflow-x-auto pb-1">
      <div className={`flex min-w-full ${dense ? "gap-0.5" : "gap-1"}`} role="list" aria-label="Array as bars">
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
              className={`flex min-w-0 flex-1 flex-col items-stretch rounded-md px-px pt-0.5 ${dense ? "min-w-[1.35rem]" : "min-w-[1.9rem]"} ${inRange(i, r0, r1) ? "bg-brand-soft" : ""}`}
            >
              <span className={`mb-0.5 text-center font-mono tabular-nums text-ink ${dense ? "text-[0.65rem]" : "text-xs"}`}>{inside ? fmtCell(v) : ""}</span>
              {inside && pickable ? (
                <button type="button" onClick={() => onPick(i)} className="rounded-md ring-2 ring-[var(--brand)]/40" aria-label={`Pick index ${i}, value ${fmtCell(v) || "empty"}`} data-answer>
                  {bar}
                </button>
              ) : (
                bar
              )}
              <span className="mt-0.5 border-t border-[var(--line-strong)] pt-0.5 text-center font-mono text-[0.65rem] text-ink-3">{inside ? i : ""}</span>
              <PointerLabels names={at.get(i) ?? []} />
            </div>
          );
        })}
      </div>
    </div>
  );
}

const inRange = (i: number, r0: number, r1: number) => i >= r0 && i <= r1;

function GridView({ frame, pickable, mark, onPick }: { frame: ResolvedFrame; pickable: boolean; mark: (k: string) => PickMark; onPick: (k: string) => void }) {
  const grid = frame.grid ?? [];
  const cols = Math.max(1, ...grid.map((r) => r.length));
  const tones = new Map<string, CellTone>();
  for (const c of frame.cells ?? []) tones.set(`${c.r},${c.c}`, c.tone);
  return (
    <div className="overflow-x-auto pb-1">
      <div className="grid w-max gap-1" style={{ gridTemplateColumns: `repeat(${cols}, minmax(2.5rem, max-content))` }} role="grid" aria-label="Grid">
        {grid.map((row, r) =>
          row.map((v, c) => {
            const k = `${r},${c}`;
            const t = tones.get(k);
            const cls = `grid h-10 min-w-10 place-items-center whitespace-nowrap rounded-md border px-1 font-mono text-sm tabular-nums motion-safe:transition-colors ${tone({ active: t === "active", done: t === "done", path: t === "path", wall: t === "wall", mark: mark(k) })}`;
            return pickable ? (
              <button key={k} type="button" role="gridcell" className={`${cls} ring-2 ring-[var(--brand)]/30`} onClick={() => onPick(k)} aria-label={`Pick row ${r}, column ${c}`} data-answer>
                {fmtCell(v)}
              </button>
            ) : (
              <span key={k} role="gridcell" className={cls}>
                {fmtCell(v)}
              </span>
            );
          }),
        )}
      </div>
    </div>
  );
}

/**
 * Lay a tree out: binary trees (children carry a side) in order, so a lone right child sits to the right; n-ary
 * trees leaf by leaf with each parent centred over its children. Returns column (x) and depth (y) per node.
 */
export function layoutTree(nodes: TreeNode[]) {
  const ids = new Set(nodes.map((n) => n.id));
  const kids = new Map<string, TreeNode[]>();
  for (const n of nodes) if (n.parent && ids.has(n.parent)) kids.set(n.parent, [...(kids.get(n.parent) ?? []), n]);
  const roots = nodes.filter((n) => !n.parent || !ids.has(n.parent));
  const binary = nodes.some((n) => n.side);
  const pos = new Map<string, { x: number; y: number }>();
  let col = 0;
  const seen = new Set<string>();
  const place = (n: TreeNode, depth: number) => {
    if (seen.has(n.id)) return; // a cycle in bad data: draw each node once
    seen.add(n.id);
    const ch = kids.get(n.id) ?? [];
    if (binary) {
      // Leaves take one column each and a parent sits over its children, so a full tree is as wide as its leaves
      // (a 15-node segment tree needs 8 columns, not 15). A lone child sits half a column to its side of the parent,
      // with half a column of slack after it, so neighbouring subtrees never touch.
      const left = ch.find((c) => c.side === "L");
      const right = ch.find((c) => c.side !== "L" && c !== left);
      if (!left && !right) {
        pos.set(n.id, { x: col++, y: depth });
        return;
      }
      if (left) place(left, depth + 1);
      if (!left) col += 0.5;
      if (right) place(right, depth + 1);
      const lx = left ? pos.get(left.id)?.x : undefined;
      const rx = right ? pos.get(right.id)?.x : undefined;
      const x = lx !== undefined && rx !== undefined ? (lx + rx) / 2 : lx !== undefined ? lx + 0.5 : rx !== undefined ? rx - 0.5 : col++;
      pos.set(n.id, { x, y: depth });
      if (!right) col += 0.5;
      return;
    }
    if (ch.length === 0) {
      pos.set(n.id, { x: col++, y: depth });
      return;
    }
    for (const c of ch) place(c, depth + 1);
    const xs = ch.map((c) => pos.get(c.id)?.x ?? 0);
    pos.set(n.id, { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: depth });
  };
  for (const r of roots) place(r, 0);
  const width = Math.max(1, col);
  const depth = Math.max(0, ...[...pos.values()].map((p) => p.y)) + 1;
  return { pos, width, depth, kids };
}

function TreeView({ frame, pickable, mark, onPick }: { frame: ResolvedFrame; pickable: boolean; mark: (id: string) => PickMark; onPick: (id: string) => void }) {
  const tree = frame.tree!;
  const { pos, width, depth } = layoutTree(tree.nodes);
  const active = new Set(tree.active ?? []);
  const done = new Set(tree.done ?? []);
  const lit = (id: string) => active.has(id) || done.has(id) || Boolean(roleOf(tree.roles, id));
  // one column in viewBox units: 12, or wider when a node label needs a pill (e.g. "count (a)") so neighbours never touch
  const U = Math.max(12, ...tree.nodes.map((n) => nodeWidth(n.label, 4.4) + 2.5));
  const LV = 12; // one level
  const badged = Object.keys(tree.badges ?? {}).length > 0;
  const W = width * U;
  const H = depth * LV * 1.15 + 2 + (badged ? 3 : 0);
  const X = (x: number) => x * U + U / 2;
  const Y = (y: number) => y * LV * 1.15 + LV / 2 + 1;
  return (
    <div className="overflow-x-auto rounded-xl border border-line bg-surface-2">
      <svg viewBox={`0 0 ${W} ${H}`} className="mx-auto block h-auto" style={{ width: "100%", minWidth: (width * 40 * U) / 12, maxWidth: (width * 72 * U) / 12, maxHeight: depth * 90 }} role="img" aria-label="Tree">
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
            />
          );
        })}
      </svg>
    </div>
  );
}

/** Labels longer than this are drawn in a pill instead of a circle. */
const PILL_AFTER = 3;
const PILL_FONT = 2.8;
/** Width in viewBox units of a node with this label: the circle, or a pill wide enough for the text (monospace). */
function nodeWidth(label: string, r: number) {
  return label.length > PILL_AFTER ? Math.max(2 * r, label.length * 0.62 * PILL_FONT + 2.6) : 2 * r;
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
}) {
  const role = !state.mark && state.role ? ROLE_NODE[state.role] : null;
  const fill = state.mark === "right" ? "var(--good)" : state.mark === "wrong" ? "var(--bad)" : role ? role.fill : state.active ? "var(--primary)" : state.done ? "var(--surface-2)" : "var(--surface)";
  const stroke = state.mark ? "transparent" : role ? role.stroke : state.active ? "var(--brand)" : pickable ? "var(--brand)" : "var(--line-strong)";
  const ink = state.mark ? "var(--bg)" : role ? role.ink : state.active ? "var(--primary-ink)" : state.done ? "var(--ink-3)" : "var(--ink)";
  const pill = label.length > PILL_AFTER;
  const size = pill ? PILL_FONT : label.length > 2 ? 3 : 3.6;
  const w = nodeWidth(label, r);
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
        <text x={x} y={y + r + 2.9} textAnchor="middle" fontSize={2.5} fontWeight={600} fontFamily="var(--font-mono)" fill="var(--brand)" paintOrder="stroke" stroke="var(--surface-2)" strokeWidth={0.9}>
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
  const byId = new Map(g.nodes.map((n) => [n.id, n]));
  const active = new Set(g.active ?? []);
  const done = new Set(g.done ?? []);
  const lit = new Set((g.activeEdges ?? []).map(([a, b]) => (g.directed ? `${a}>${b}` : [a, b].sort().join("|"))));
  const R = 4.6;
  return (
    <div className="overflow-hidden rounded-xl border border-line bg-surface-2">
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
                <text x={(x1 + x2) / 2} y={(y1 + y2) / 2 - 1.2} textAnchor="middle" fontSize={3} fontWeight={700} fontFamily="var(--font-mono)" fill={on ? "var(--brand)" : "var(--ink-2)"} paintOrder="stroke" stroke="var(--surface-2)" strokeWidth={1.2}>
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
            label={n.id}
            badge={g.badges?.[n.id]}
            state={{ active: active.has(n.id), done: done.has(n.id), mark: mark(n.id), role: roleOf(g.roles, n.id) }}
            pickable={pickable}
            onPick={() => onPick(n.id)}
            name={`node ${n.id}`}
          />
        ))}
      </svg>
    </div>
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
