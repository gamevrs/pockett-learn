"use client";

import React, { useRef } from "react";
import { Caption } from "../dsa/ui";
import { axisText, axisTicks, blockNumbers, laneGroups, markerSlot, packRows, placeBars, tickLabels, type PlacedBar } from "./lanes";
import { lanePickKind, roleOf, type Lane, type LaneAxis, type LaneItem, type LaneMarker, type ResolvedFrame, type Role } from "./model";
import { useGlide } from "./motion";
import { ROLE_WORDS, tagStyle, TagDot, tone, useWidth, type PickMark } from "./shared";

/**
 * Labelled rows of blocks (partitions, executors, consumers), or bars and moments on a shared axis (tasks, event time).
 * Everything is laid out to the measured width, so nothing ever scrolls sideways: rows of blocks wrap, lane names sit
 * above their row on a phone and beside it on a wide screen. Blocks glide to their new place between frames (motion.ts).
 */

/** Width of one character of the 12px monospace labels, and of the 11.2px sans marker labels. */
const CH = 7.3;
const CH_SMALL = 6.3;
const GAP = 4;
const PAD = 6;
/** From this width on, lane names go beside the rows, and groups side by side when the frame asks for columns. */
const WIDE = 480;

const LANE_ROLE: Record<Role, string> = {
  found: "border-[var(--good)] bg-[var(--good)]/15",
  removed: "border-dashed border-[var(--bad)] bg-[var(--bad)]/10",
  swap: "border-[var(--brand)] bg-tint",
  compare: "border-[var(--brand)] bg-brand-soft",
  pivot: "border-ink bg-surface",
  sorted: "border-[var(--good)]/40 bg-[var(--good)]/10",
};

interface Ctx {
  frame: ResolvedFrame;
  /** Which kind takes taps now. */
  tap: "lane" | "item" | null;
  mark: (id: string) => PickMark;
  onPick: (id: string) => void;
  active: Set<string>;
  done: Set<string>;
}

export function LanesView({ frame, pickable, mark, onPick }: { frame: ResolvedFrame; pickable: boolean; mark: (id: string) => PickMark; onPick: (id: string) => void }) {
  const g = frame.lanes!;
  const root = useRef<HTMLDivElement>(null);
  const [box, measured] = useWidth<HTMLDivElement>();
  // only a change of lanes or blocks moves things, not a pick being answered or a badge coming on
  useGlide(root, JSON.stringify([g.lanes, g.groups, g.axis]));
  const width = measured ?? 300;
  const ctx: Ctx = { frame, tap: pickable ? lanePickKind(frame) : null, mark, onPick, active: new Set(g.active ?? []), done: new Set(g.done ?? []) };
  const groups = laneGroups(g.lanes, g.groups);
  const columns = Boolean(g.columns) && !g.axis && groups.length > 1 && width >= WIDE ? Math.min(groups.length, 3) : 1;
  // names go beside the rows where there is room, and on a phone too when they are all short ("Map 0")
  const names = Math.max(0, ...g.lanes.map((l) => Math.max(l.label.length * 7.6, (l.sub?.length ?? 0) * CH_SMALL)));
  const short = names <= 64 && !g.axis && columns === 1;
  const beside = short || (columns === 1 && width >= WIDE);
  const nameWidth = !beside ? 0 : short ? 64 : Math.min(168, Math.max(96, names));
  const track = Math.floor((width - (columns - 1) * 16) / columns - (beside ? nameWidth + 12 : 0)) - 2 * PAD - 2;
  const lines = (g.markers ?? []).filter((m) => m.lane === undefined);
  return (
    <div className="rounded-xl border border-line bg-surface-2 p-2.5 sm:p-3">
      <div ref={box}>
        <div ref={root} className="relative" role="group" aria-label={g.axis ? `Lanes from ${axisText(g.axis, g.axis.from)} to ${axisText(g.axis, g.axis.to)}` : "Lanes"}>
          {g.lanes.length === 0 && groups.length === 0 && <p className="py-3 text-center text-sm text-ink-3">No lanes yet</p>}
          {g.axis && lines.length > 0 && <LineLabels lines={lines} axis={g.axis} track={track} inset={beside ? nameWidth + 12 : 0} />}
          <div className="grid gap-x-4 gap-y-3" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
            {groups.map((group) => (
              <div key={group.title ?? ""} className="min-w-0" role={group.title ? "group" : undefined} aria-label={group.title ?? undefined}>
                {group.title && <Caption className="!mb-1.5">{group.title}</Caption>}
                {group.lanes.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-[var(--line-strong)] px-2.5 py-2 text-xs text-ink-3">Nothing here right now</p>
                ) : (
                  <div className="grid gap-2">
                    {group.lanes.map((l) => (
                      <LaneRow key={l.id} lane={l} ctx={ctx} track={track} nameWidth={nameWidth} />
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
          {g.axis && <Ticks axis={g.axis} track={track} inset={beside ? nameWidth + 12 : 0} />}
        </div>
      </div>
    </div>
  );
}

const laneBadge = (frame: ResolvedFrame, id: string) => frame.lanes?.badges?.[id] ?? "";

function LaneRow({ lane, ctx, track, nameWidth }: { lane: Lane; ctx: Ctx; track: number; nameWidth: number }) {
  const g = ctx.frame.lanes!;
  const beside = nameWidth > 0;
  const role = roleOf(g.roles, lane.id);
  const m = ctx.mark(lane.id);
  const tap = ctx.tap === "lane";
  const badge = laneBadge(ctx.frame, lane.id);
  const markers = (g.markers ?? []).filter((x) => x.lane === lane.id);
  const count = `${lane.items.length} ${lane.items.length === 1 ? "block" : "blocks"}`;
  const cls = m === "right" ? "border-[var(--good)] bg-[var(--good)]/15" : m === "wrong" ? "border-[var(--bad)] bg-[var(--bad)]/10" : role ? LANE_ROLE[role] : ctx.active.has(lane.id) ? "border-[var(--brand)] bg-tint" : ctx.done.has(lane.id) ? "border-line bg-transparent" : "border-line bg-surface";
  const body = (
    <>
      <div className={`flex min-w-0 gap-x-2 ${beside ? "flex-col justify-center" : "mb-1 flex-wrap items-baseline"}`}>
        <span className={`min-w-0 text-[0.8rem] font-semibold leading-snug ${ctx.done.has(lane.id) ? "text-ink-3" : "text-ink"}`}>{lane.label}</span>
        {lane.sub && <span className="min-w-0 text-[0.7rem] leading-snug text-ink-3">{lane.sub}</span>}
        {role && <span className="sr-only">({ROLE_WORDS[role]})</span>}
        {badge && <span className={`w-fit rounded-[0.6rem] bg-brand-soft px-2 text-[0.7rem] font-semibold leading-[1.15rem] text-ink ${beside ? "mt-0.5" : "ml-auto whitespace-nowrap"}`}>{badge}</span>}
      </div>
      <div className={`min-w-0 rounded-lg border motion-safe:transition-colors ${cls} ${tap && !m ? "ring-2 ring-[var(--brand)]/40" : ""}`} style={{ padding: PAD }}>
        {g.axis ? <BarTrack lane={lane} axis={g.axis} markers={[...(g.markers ?? []).filter((x) => x.lane === undefined), ...markers]} ctx={ctx} track={track} /> : <BlockTrack lane={lane} markers={markers} ctx={ctx} track={track} />}
      </div>
    </>
  );
  const layout = beside ? "grid items-stretch gap-3" : "block";
  const style = beside ? { gridTemplateColumns: `${nameWidth}px minmax(0, 1fr)` } : undefined;
  if (!tap)
    return (
      <div className={layout} style={style} data-flip-lane={lane.id} data-lane={lane.id}>
        {body}
      </div>
    );
  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={`Pick ${lane.label}, ${count}${lane.items.length ? `: ${lane.items.map((it) => it.label).join(", ")}` : ""}`}
      className={`${layout} min-h-11 cursor-pointer rounded-lg`}
      style={style}
      data-flip-lane={lane.id}
      data-lane={lane.id}
      data-answer
      onClick={() => ctx.onPick(lane.id)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          ctx.onPick(lane.id);
        }
      }}
    >
      {body}
    </div>
  );
}

/** A block's colours: a pick mark or role wins, then active and done, then its tag. */
function blockLook(it: LaneItem, ctx: Ctx): { cls: string; style?: React.CSSProperties; words: string } {
  const g = ctx.frame.lanes!;
  const role = roleOf(g.roles, it.id);
  const m = ctx.mark(it.id);
  const active = ctx.active.has(it.id);
  const done = ctx.done.has(it.id);
  const plain = !m && !role && !active && !done;
  return { cls: tone({ mark: m, role, active, done }), style: plain && it.tag ? tagStyle(it.tag) : undefined, words: role ? `, ${ROLE_WORDS[role]}` : done ? ", done" : active ? ", active" : "" };
}

// ── rows of blocks ──

function BlockTrack({ lane, markers, ctx, track }: { lane: Lane; markers: LaneMarker[]; ctx: Ctx; track: number }) {
  const g = ctx.frame.lanes!;
  const all = g.lanes.flatMap((l) => l.items);
  const tap = ctx.tap === "item";
  const numbers = blockNumbers(lane.items);
  // one width for every block of the picture, so numbers and places line up from lane to lane
  const text = Math.max(1, ...all.map((it) => it.label.length * CH + (it.tag ? 12 : 0)));
  const under = Math.max(0, ...all.map((it) => (g.badges?.[it.id]?.length ?? 0) * CH_SMALL));
  const cell = Math.min(track, Math.ceil(Math.max(tap ? 44 : 34, text + 14, under + 4)));
  const perLine = Math.max(1, Math.floor((track + GAP) / (cell + GAP)));
  const at = markers.map((m) => ({ ...m, slot: markerSlot(lane.items, m.at) }));
  const free = at.some((m) => m.slot === lane.items.length);
  const slots = lane.items.length + (free ? 1 : 0);
  if (slots === 0)
    return (
      <p className="flex items-center text-xs text-ink-3" style={{ minHeight: tap ? 40 : 32 }}>
        empty
      </p>
    );
  const rows = Array.from({ length: Math.ceil(slots / perLine) }, (_, r) => ({ from: r * perLine, to: Math.min(slots, (r + 1) * perLine) }));
  const next = numbers.length ? numbers[numbers.length - 1] + 1 : Math.max(0, ...markers.map((m) => m.at));
  return (
    <div className="grid gap-1" role={ctx.tap === "lane" ? "presentation" : "list"} aria-label={ctx.tap === "lane" ? undefined : `${lane.label} blocks`}>
      {rows.map((row) => (
        <div key={row.from} role="presentation">
          <div className="flex" style={{ gap: GAP }} role="presentation">
            {Array.from({ length: row.to - row.from }, (_, k) => {
              const i = row.from + k;
              const it = lane.items[i];
              const number = g.numbered && <span className="block text-center font-mono text-[0.7rem] leading-4 text-ink-3">{it ? numbers[i] : next}</span>;
              if (!it)
                return (
                  <span key="free" className="shrink-0" style={{ width: cell }} role="listitem" aria-label={`free place ${next}`}>
                    {number}
                    <span className="block rounded-md border border-dashed border-[var(--line-strong)]" style={{ height: tap ? 40 : 32 }} />
                  </span>
                );
              return <Block key={it.id} item={it} number={number} n={numbers[i]} cell={cell} lane={lane} ctx={ctx} />;
            })}
          </div>
          <Arrows markers={at.filter((m) => m.slot >= row.from && m.slot < row.to).map((m) => ({ ...m, x: (m.slot - row.from) * (cell + GAP) + cell / 2 }))} track={track} />
        </div>
      ))}
    </div>
  );
}

function Block({ item: it, number, n, cell, lane, ctx }: { item: LaneItem; number: React.ReactNode; n: number; cell: number; lane: Lane; ctx: Ctx }) {
  const g = ctx.frame.lanes!;
  const tap = ctx.tap === "item";
  const look = blockLook(it, ctx);
  const badge = g.badges?.[it.id];
  const name = `${it.label}${g.numbered ? `, number ${n}` : ""}${badge ? `, ${badge}` : ""}${look.words}`;
  const face = (
    <span className={`flex w-full items-center justify-center gap-1 overflow-hidden whitespace-nowrap rounded-md border font-mono text-xs tabular-nums motion-safe:transition-colors ${look.cls} ${tap && !ctx.mark(it.id) ? "ring-2 ring-[var(--brand)]/40" : ""}`} style={{ height: tap ? 40 : 32, ...look.style }}>
      {it.tag && <TagDot tag={it.tag} />}
      {it.label}
    </span>
  );
  return (
    <span role={ctx.tap === "lane" ? "presentation" : "listitem"} aria-label={ctx.tap === "lane" || tap ? undefined : name} className="block shrink-0" style={{ width: cell }} data-flip={it.id} data-flip-from={it.from}>
      {number}
      {tap ? (
        <button type="button" className="block w-full rounded-md" onClick={() => ctx.onPick(it.id)} aria-label={`Pick ${name} in ${lane.label}`} data-answer>
          {face}
        </button>
      ) : (
        face
      )}
      {badge && <span className="block whitespace-nowrap text-center font-mono text-[0.7rem] font-semibold leading-4 text-brand">{badge}</span>}
    </span>
  );
}

/** Arrows under a row of blocks: the arrow sits under the block, its text runs to the side that has room. */
function Arrows({ markers, track }: { markers: (LaneMarker & { x: number })[]; track: number }) {
  if (!markers.length) return null;
  const placed = markers.map((m) => {
    const w = (m.label.length + 1) * CH_SMALL + 6;
    const right = m.x - 5 + w <= track || m.x + 5 - w < 0;
    return { ...m, right, extent: (right ? [m.x - 5, m.x - 5 + w] : [m.x + 5 - w, m.x + 5]) as [number, number] };
  });
  const { row, rows } = packRows(placed.map((p) => p.extent));
  return (
    <div className="relative" style={{ height: rows * 15 + 2 }} role="presentation">
      {placed.map((p, i) => (
        <span key={p.label} role="listitem" className="absolute whitespace-nowrap text-[0.7rem] font-semibold leading-[15px] text-brand" style={{ top: row[i] * 15 + 1, ...(p.right ? { left: p.x - 5 } : { right: track - p.x - 5 }) }}>
          {p.right ? `↑ ${p.label}` : `${p.label} ↑`}
          <span className="sr-only"> at {p.at}</span>
        </span>
      ))}
    </div>
  );
}

// ── bars and moments on an axis ──

const px = (axis: LaneAxis, track: number, v: number) => ((v - axis.from) / (axis.to - axis.from)) * track;

function BarTrack({ lane, axis, markers, ctx, track }: { lane: Lane; axis: LaneAxis; markers: LaneMarker[]; ctx: Ctx; track: number }) {
  const g = ctx.frame.lanes!;
  const tap = ctx.tap === "item";
  const badge = (it: LaneItem) => g.badges?.[it.id];
  const labelWidth = (it: LaneItem) => (it.label.length + (badge(it) ? badge(it)!.length + 1 : 0)) * CH + (it.tag && it.len ? 12 : 0) + 10;
  const { bars, rows } = placeBars(lane.items, axis, track, labelWidth);
  const own = markers.filter((m) => m.lane !== undefined);
  const H = tap ? 40 : 26;
  const names = own.length ? 15 : 0;
  const lines = markers.map((m) => px(axis, track, m.at));
  return (
    <div className="relative" style={{ height: rows * H + (rows - 1) * GAP + names }} role={ctx.tap === "lane" ? "presentation" : "list"} aria-label={ctx.tap === "lane" ? undefined : `${lane.label} blocks`}>
      {axisTicks(axis).map(([v]) => (
        <span key={v} aria-hidden className="absolute -inset-y-[6px] w-px bg-[var(--line)]" style={{ left: px(axis, track, v) }} />
      ))}
      {bars.map((b) => (
        <Bar key={b.item.id} bar={b} top={names + b.row * (H + GAP)} height={H} badge={badge(b.item)} lines={lines} textWidth={labelWidth(b.item)} axis={axis} lane={lane} ctx={ctx} />
      ))}
      {markers.map((m) => (
        <span key={m.label} className="pointer-events-none absolute -inset-y-[6px] w-0 border-l-2 border-[var(--brand)]" style={{ left: px(axis, track, m.at) - 1 }} aria-hidden={m.lane === undefined || undefined}>
          {m.lane !== undefined && (
            <span className={`absolute top-1 whitespace-nowrap text-[0.7rem] font-semibold leading-[15px] text-brand ${px(axis, track, m.at) + m.label.length * CH_SMALL + 8 > track ? "right-1.5" : "left-1"}`}>
              {m.label}
              <span className="sr-only"> at {axisText(axis, m.at)}</span>
            </span>
          )}
        </span>
      ))}
      {bars.length === 0 && <p className="relative w-fit bg-surface pr-2 text-xs leading-[26px] text-ink-3">empty</p>}
    </div>
  );
}

function Bar({ bar, top, height, badge, lines, textWidth, axis, lane, ctx }: { bar: PlacedBar; top: number; height: number; badge?: string; /** Where the vertical lines are, in px. */ lines: number[]; textWidth: number; axis: LaneAxis; lane: Lane; ctx: Ctx }) {
  const it = bar.item;
  const tap = ctx.tap === "item";
  const look = blockLook(it, ctx);
  const moment = !it.len;
  const name = `${it.label}, ${moment ? `at ${axisText(axis, it.at!)}` : `from ${axisText(axis, it.at!)} to ${axisText(axis, it.at! + it.len!)}`}${badge ? `, ${badge}` : ""}${look.words}`;
  // a line that crosses the text passes behind it
  const from = bar.label === "in" ? bar.x : bar.label === "right" ? bar.x + bar.w : bar.x - textWidth;
  const crossed = lines.some((x) => x > from && x < from + textWidth);
  const text = (
    <span className={`whitespace-nowrap ${crossed ? `relative z-[2] px-0.5 ${bar.label === "in" ? "bg-inherit" : "bg-surface"}` : ""}`}>
      {it.label}
      {badge && <span className="font-semibold"> {badge}</span>}
    </span>
  );
  const plainDot = moment && !look.style && !ctx.mark(it.id) && look.cls.includes("bg-surface ");
  const shape = moment ? (
    <span className={`relative z-[2] block h-2.5 w-2.5 rounded-full border ${look.cls} ${plainDot ? "!border-ink-2 !bg-ink-2" : ""}`} style={look.style && it.tag ? { background: `var(--tag-${it.tag})`, borderColor: `var(--tag-${it.tag})` } : undefined} />
  ) : (
    <span className={`flex h-full w-full items-center gap-1 overflow-hidden rounded-md border px-1 motion-safe:transition-colors ${bar.label === "in" ? "" : "!px-0"} ${look.cls} ${tap && !ctx.mark(it.id) ? "ring-2 ring-[var(--brand)]/40" : ""}`} style={look.style}>
      {bar.label === "in" && it.tag && <TagDot tag={it.tag} />}
      {bar.label === "in" && text}
    </span>
  );
  const outside = bar.label !== "in" && <span className={`absolute top-1/2 -translate-y-1/2 text-ink ${crossed ? "z-[2]" : ""} ${bar.label === "right" ? "left-full pl-1" : "right-full pr-1"} ${moment && tap ? "underline decoration-dotted underline-offset-4" : ""}`}>{text}</span>;
  const cls = "absolute flex items-center font-mono text-xs tabular-nums motion-safe:transition-[width] motion-safe:duration-300";
  const style = { left: bar.x, top, width: bar.w, height };
  if (!tap)
    return (
      <span role={ctx.tap === "lane" ? "presentation" : "listitem"} aria-label={ctx.tap === "lane" ? undefined : name} className={cls} style={style} data-flip={it.id} data-flip-from={it.from}>
        {shape}
        {outside}
      </span>
    );
  return (
    <button type="button" className={`${cls} rounded-md`} style={style} data-flip={it.id} data-flip-from={it.from} onClick={() => ctx.onPick(it.id)} aria-label={`Pick ${name} in ${lane.label}`} data-answer>
      {shape}
      {outside}
    </button>
  );
}

/** The names of the lines that run through every lane, above the first lane. */
function LineLabels({ lines, axis, track, inset }: { lines: LaneMarker[]; axis: LaneAxis; track: number; inset: number }) {
  const placed = lines.map((m) => {
    const w = m.label.length * CH_SMALL + 8;
    const x = px(axis, track, m.at);
    const left = Math.max(0, Math.min(track - w, x - w / 2));
    return { ...m, x, left, extent: [left, left + w] as [number, number] };
  });
  const { row, rows } = packRows(placed.map((p) => p.extent));
  return (
    <div className="relative mb-1" style={{ height: rows * 16 + 4, marginLeft: inset + PAD + 1, width: track }}>
      {placed.map((p, i) => (
        <React.Fragment key={p.label}>
          <span className="absolute whitespace-nowrap px-1 text-[0.7rem] font-semibold leading-4 text-brand" style={{ left: p.left, top: (rows - 1 - row[i]) * 16 }}>
            {p.label}
            <span className="sr-only"> at {axisText(axis, p.at)}</span>
          </span>
          <span aria-hidden className="absolute bottom-0 w-0 border-l-2 border-[var(--brand)]" style={{ left: p.x - 1, height: row[i] * 16 + 4 }} />
        </React.Fragment>
      ))}
    </div>
  );
}

function Ticks({ axis, track, inset }: { axis: LaneAxis; track: number; inset: number }) {
  const shown = tickLabels(axis, track, PAD);
  return (
    <div className="relative mt-1 h-4" style={{ marginLeft: inset + PAD + 1, width: track }} aria-hidden>
      {shown.map((t) => (
        <span key={t.v} className="absolute whitespace-nowrap font-mono text-[0.7rem] leading-4 text-ink-3" style={{ left: t.left }}>
          {t.label}
        </span>
      ))}
    </div>
  );
}
