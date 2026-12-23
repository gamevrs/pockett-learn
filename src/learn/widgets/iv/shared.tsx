"use client";

import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Role } from "./model";

/** What every picture of FrameView shares: cell colours per state and role, the sideways-scrolling box, width measuring. */

export type PickMark = "right" | "wrong" | null;

export const fmtCell = (v: unknown) => (v === null || v === undefined ? "" : typeof v === "boolean" ? (v ? "true" : "false") : String(v));

/** Classes for a cell by its state; the pick marks win, then the colour role, then the iv-trace tones. */
export function tone(on: { active?: boolean; done?: boolean; path?: boolean; wall?: boolean; mark?: PickMark; role?: Role }) {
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
export const ROLE_CELL: Record<Role, string> = {
  found: "border-transparent bg-[var(--good)] text-bg font-semibold",
  removed: "border-dashed border-[var(--bad)] bg-[var(--bad)]/10 text-ink",
  swap: "border-transparent bg-primary text-primary-ink font-semibold",
  compare: "border-[var(--brand)] bg-brand-soft text-ink",
  pivot: "border-transparent bg-ink text-bg font-semibold",
  sorted: "border-[var(--good)]/40 bg-[var(--good)]/10 text-ink",
};

/** The width of an element in px, kept up to date (null until measured, e.g. while rendering on the server). */
export function useWidth<T extends HTMLElement>(): [React.RefObject<T | null>, number | null] {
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
export function ScrollBox({ className = "", fade = "var(--surface)", follow, children }: { className?: string; fade?: string; follow?: unknown; children: (width: number | null) => React.ReactNode }) {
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

/** Roles that mark the thing the frame is about: a scrolled picture keeps it in view. */
export const FOCUS_ROLES: Role[] = ["found", "removed", "swap", "compare", "pivot"];

/** Colour roles in words, for screen readers (lanes and tables). */
export const ROLE_WORDS: Record<Role, string> = {
  found: "match",
  removed: "being removed",
  swap: "just written",
  compare: "being looked at",
  pivot: "reference",
  sorted: "settled",
};

/** A tagged block's tint: the tag's colour, thin enough for normal ink on top in both themes. */
export function tagStyle(tag: number): React.CSSProperties {
  return { background: `color-mix(in srgb, var(--tag-${tag}) 14%, var(--surface))`, borderColor: `color-mix(in srgb, var(--tag-${tag}) 50%, var(--surface))` };
}

/** The small solid square that says which tag a block or row has, whatever its role colours are doing. */
export function TagDot({ tag, className = "" }: { tag: number; className?: string }) {
  return <span aria-hidden className={`h-2 w-2 shrink-0 rounded-[2px] ${className}`} style={{ background: `var(--tag-${tag})` }} />;
}
