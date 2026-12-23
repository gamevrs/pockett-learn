"use client";

import { useLayoutEffect, useRef, type RefObject } from "react";

interface Spot {
  x: number;
  y: number;
}

const EASE = "cubic-bezier(0.22, 0.8, 0.3, 1)";
const MOVE_MS = 380;
const FADE_MS = 200;

/** Where an element is laid out inside `root`, ignoring transforms (so an animation still running doesn't count). */
function spotIn(root: HTMLElement, el: HTMLElement): Spot {
  let x = 0;
  let y = 0;
  for (let e: HTMLElement | null = el; e && e !== root; e = e.offsetParent as HTMLElement | null) {
    x += e.offsetLeft;
    y += e.offsetTop;
  }
  return { x, y };
}

/**
 * Glides blocks to their new places when `layout` changes (a string that names what is where). Inside `ref` (which must be positioned), a block is any element
 * with data-flip="<id>", and a lane any element with data-flip-lane="<id>". A block that was there before moves from its
 * old place, a new one with data-flip-from="<id>" comes out of that block's old place, and other new ones fade in.
 * Nothing moves at first, on a resize, or when the learner prefers reduced motion.
 */
export function useGlide(ref: RefObject<HTMLElement | null>, layout: string) {
  const last = useRef<{ layout: string; blocks: Map<string, Spot>; lanes: Map<string, Spot> } | null>(null);
  useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return;
    const laneEls = [...root.querySelectorAll<HTMLElement>("[data-flip-lane]")];
    const blockEls = [...root.querySelectorAll<HTMLElement>("[data-flip]")];
    const lanes = new Map(laneEls.map((el) => [el.dataset.flipLane!, spotIn(root, el)]));
    const blocks = new Map(blockEls.map((el) => [el.dataset.flip!, spotIn(root, el)]));
    const before = last.current;
    last.current = { layout, blocks, lanes };
    if (!before || before.layout === layout || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const glide = (el: HTMLElement, dx: number, dy: number, z: number) => {
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
      el.animate([{ transform: `translate(${dx}px, ${dy}px)`, zIndex: z }, { transform: "none", zIndex: z }], { duration: MOVE_MS, easing: EASE });
    };
    // a lane that moved carries its blocks along, so each block only makes up the rest of its own way
    const shift = new Map<string, Spot>();
    for (const el of laneEls) {
      const id = el.dataset.flipLane!;
      const was = before.lanes.get(id);
      const now = lanes.get(id)!;
      if (!was) continue;
      const d = { x: was.x - now.x, y: was.y - now.y };
      shift.set(id, d);
      glide(el, d.x, d.y, 1);
    }
    for (const el of blockEls) {
      const now = blocks.get(el.dataset.flip!)!;
      const was = before.blocks.get(el.dataset.flip!) ?? before.blocks.get(el.dataset.flipFrom ?? "");
      if (!was) {
        el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: FADE_MS, easing: "ease-out" });
        continue;
      }
      const lane = shift.get(el.closest<HTMLElement>("[data-flip-lane]")?.dataset.flipLane ?? "") ?? { x: 0, y: 0 };
      glide(el, was.x - now.x - lane.x, was.y - now.y - lane.y, 2);
    }
  });
}
