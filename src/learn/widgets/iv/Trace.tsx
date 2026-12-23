"use client";

import React, { useEffect, useState } from "react";
import { Check, ChevronLeft, ChevronRight, RotateCcw, Target } from "lucide-react";
import type { WidgetProps } from "@/learn/widget";
import { InlineProse } from "@/components/ui/Prose";
import { FrameAside, FrameCanvas } from "./FrameView";
import { checkTrace, nodeLabel, pickNoun, pickTarget, resolveFrames, type PickTarget, type ResolvedFrame, type TraceProps, type TraceState } from "./model";

export { checkTrace };

/**
 * A generic step-through for interview algorithms: an array with pointers and a shaded window, a grid, a tree, a
 * graph, lanes of blocks, small tables, stacks and queues, a variables table and pseudo-code, all driven by frames in the lesson data (see
 * model.ts). Back / Next (or ← →) move between frames. A frame with a `pick` stops the trace until the learner
 * taps the right cell, node, lane, block or row ("predict the next step"); wrong taps are explained inline and can be retried.
 */
export function Trace({ props, onChange, status, revealed }: WidgetProps<TraceProps>) {
  const frames = resolveFrames(props.frames ?? []);
  const last = Math.max(0, frames.length - 1);
  const [at, setAt] = useState(0);
  const [seen, setSeen] = useState(0);
  // frames whose pick was answered correctly, and the last wrong tap per frame (for the red mark)
  const [solved, setSolved] = useState<Record<number, true>>({});
  const [miss, setMiss] = useState<Record<number, string | number>>({});
  const [choice, setChoice] = useState<number | string | undefined>(undefined);
  const gaveUp = status === "revealed";
  const pickFrames = frames.map((f, i) => (f.pick ? i : -1)).filter((i) => i >= 0);

  const frame = frames[Math.min(at, last)];
  const target = frame ? pickTarget(frame) : null;
  const waiting = Boolean(frame?.pick) && !solved[at] && !gaveUp && !revealed;

  const report = (next: { at: number; seen: number; solved: Record<number, true>; choice?: number | string }) => {
    const answered = pickFrames.filter((i) => next.solved[i]).length;
    onChange?.({
      frame: next.at,
      seenAll: next.seen >= last,
      picked: answered === pickFrames.length,
      answered,
      picks: pickFrames.length,
      ...(next.choice !== undefined ? { choice: next.choice } : {}),
    } satisfies TraceState);
  };

  const go = (to: number) => {
    const t = Math.max(0, Math.min(last, to));
    if (t > at && waiting) return;
    const s = Math.max(seen, t);
    setAt(t);
    setSeen(s);
    report({ at: t, seen: s, solved, choice });
  };
  const reset = () => {
    setAt(0);
    setMiss({});
    report({ at: 0, seen, solved, choice });
  };
  const tap = (value: number | string) => {
    if (!frame?.pick || solved[at] || gaveUp) return;
    setChoice(value);
    if (String(value) === String(frame.pick.answer)) {
      const s = { ...solved, [at]: true as const };
      setSolved(s);
      report({ at, seen, solved: s, choice: value });
    } else {
      setMiss({ ...miss, [at]: value });
      report({ at, seen, solved, choice: value });
    }
  };

  // a one-frame trace is seen as soon as it is shown
  useEffect(() => {
    if (last === 0 && pickFrames.length === 0) onChange?.({ frame: 0, seenAll: true, picked: true, answered: 0, picks: 0 } satisfies TraceState);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ← and → step through the trace, unless the learner is typing somewhere
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return;
      const t = e.target as HTMLElement | null;
      if (t?.closest("input, textarea, select, [contenteditable='true'], .monaco-editor, [role='slider'], [role='radiogroup']")) return;
      e.preventDefault();
      go(e.key === "ArrowLeft" ? at - 1 : at + 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (!frame) return <p className="text-sm text-ink-3">This trace has no frames.</p>;

  const answer = frame.pick?.answer;
  const showAnswer = Boolean(frame.pick) && (solved[at] || gaveUp);
  const wrong = miss[at];
  const mark = (kind: PickTarget, value: number | string): "right" | "wrong" | null => {
    if (target !== kind || !frame.pick) return null;
    if (showAnswer && String(value) === String(answer)) return "right";
    if (!solved[at] && wrong !== undefined && String(value) === String(wrong)) return "wrong";
    return null;
  };

  return (
    <div className="w-full min-w-0">
      {(props.title || props.ask) && (
        <div className="mb-3">
          {props.title && <p className="font-semibold text-ink">{props.title}</p>}
          {props.ask && (
            <p className="mt-0.5 text-sm text-ink-2">
              <InlineProse text={props.ask.prompt} />
            </p>
          )}
        </div>
      )}

      {frame.pick && (
        <div
          className={`mb-3 flex min-h-11 items-start gap-2 rounded-xl border px-3.5 py-2.5 text-sm ${
            solved[at] ? "border-[var(--good)]/40 bg-[var(--good)]/[0.07]" : "border-[var(--brand)]/50 bg-tint"
          }`}
          aria-live="polite"
        >
          {solved[at] ? <Check className="mt-0.5 h-4 w-4 shrink-0 text-good" /> : <Target className="mt-0.5 h-4 w-4 shrink-0 text-brand" />}
          <span className="min-w-0 text-ink">
            <InlineProse text={frame.pick.prompt} />
            <span className="block text-xs text-ink-3">
              {solved[at]
                ? "Right. Press Next to see it happen."
                : gaveUp
                  ? `The answer is marked: ${describe(frame, answer)}.`
                  : wrong !== undefined
                    ? `Not ${describe(frame, wrong)}. Look at the note${frame.code?.length ? " and the highlighted line" : ""}, then tap again.`
                    : `Tap the ${pickNoun(frame)} to answer; Next unlocks once you get it.`}
            </span>
          </span>
        </div>
      )}

      <FrameCanvas frame={frame} pick={{ on: waiting ? target : null, mark: (kind, v) => mark(kind, v), onPick: tap }} />

      {/* the note and the controls sit right under the picture, so a phone shows both without scrolling */}
      <div className="mt-3 flex min-h-11 items-start gap-2 rounded-xl border border-line bg-surface-2 px-3.5 py-2.5 text-sm text-ink-2" aria-live="polite">
        <span>
          <InlineProse text={frame.note} />
        </span>
      </div>

      <div className="mt-3 flex items-center gap-2">
        <button type="button" className="btn !h-10 !px-3" onClick={() => go(at - 1)} disabled={at === 0} aria-label="Previous step">
          <ChevronLeft className="h-4 w-4" /> <span className="hidden min-[380px]:inline">Back</span>
        </button>
        <span className="min-w-[4.5rem] text-center font-mono text-sm tabular-nums text-ink-2" aria-live="polite">
          {at + 1} / {frames.length}
        </span>
        <button
          type="button"
          className={`btn ${at < last && !waiting ? "btn-primary" : ""} !h-10 flex-1 sm:flex-none sm:!px-5`}
          onClick={() => go(at + 1)}
          disabled={at >= last || waiting}
          title={waiting ? "Answer the question above first" : undefined}
        >
          {at >= last ? "End" : "Next"} <ChevronRight className="h-4 w-4" />
        </button>
        <button type="button" className="btn btn-ghost ml-auto !h-10 !w-10 !p-0" onClick={reset} disabled={at === 0} aria-label="Back to the start" title="Back to the start">
          <RotateCcw className="h-4 w-4" />
        </button>
      </div>

      <FrameAside frame={frame} lang={props.lang ?? "python"} />
    </div>
  );
}

function describe(frame: ResolvedFrame, v: number | string | undefined) {
  if (v === undefined) return "";
  const target = pickTarget(frame);
  if (target === "array") return `index ${v}`;
  if (target === "grid") return `square (${v})`;
  if (target === "lanes" || target === "tables") return nodeLabel(frame, String(v));
  return String(v);
}
