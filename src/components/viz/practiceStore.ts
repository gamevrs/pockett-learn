"use client";

import { useSyncExternalStore } from "react";

/**
 * Practice streaks per sim, kept in localStorage ("pockett_viz_practice_v1"). Reads and writes are wrapped in try/catch:
 * private mode, a full quota or a blocked storage just means the streak lives for this page view only.
 */

export interface PracticeStats {
  streak: number;
  best: number;
  correct: number;
  answered: number;
}

const KEY = "pockett_viz_practice_v1";
const EVENT = "pockett-viz-practice";
const EMPTY: PracticeStats = { streak: 0, best: 0, correct: 0, answered: 0 };
let memory: Record<string, PracticeStats> = {};
let cachedRaw: string | null | undefined;
let cachedAll: Record<string, PracticeStats> = {};

function readAll(): Record<string, PracticeStats> {
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(KEY);
  } catch {
    return memory;
  }
  if (raw === cachedRaw) return cachedAll;
  cachedRaw = raw;
  try {
    const parsed = raw ? JSON.parse(raw) : {};
    cachedAll = parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    cachedAll = {};
  }
  return cachedAll;
}

function subscribe(cb: () => void) {
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}

export function usePracticeStats(slug: string): PracticeStats {
  const all = useSyncExternalStore(subscribe, readAll, () => cachedAll);
  return all[slug] ?? EMPTY;
}

/** Record one answered question; returns the new stats. */
export function recordPractice(slug: string, correct: boolean): PracticeStats {
  const all = { ...readAll() };
  const prev = all[slug] ?? EMPTY;
  const streak = correct ? prev.streak + 1 : 0;
  const next = { streak, best: Math.max(prev.best, streak), correct: prev.correct + (correct ? 1 : 0), answered: prev.answered + 1 };
  all[slug] = next;
  memory = all;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    // storage unavailable: keep it in memory for this visit
  }
  window.dispatchEvent(new Event(EVENT));
  return next;
}
