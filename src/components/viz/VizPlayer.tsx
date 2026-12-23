"use client";

import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { Code2, RotateCcw } from "lucide-react";
import { InlineProse } from "@/components/ui/Prose";
import { Tabs, panelDomId, tabDomId } from "@/components/ui/Tabs";
import { Caption } from "@/learn/widgets/dsa/ui";
import { FrameAside, FrameCanvas } from "@/learn/widgets/iv/FrameView";
import { resolveFrames, type ResolvedFrame } from "@/learn/widgets/iv/model";
import type { VizLabState } from "@/lib/viz/goals";
import { codeKey, fieldValue, initFromText, runOp } from "@/lib/viz/run";
import { createRng, freshSeed } from "@/lib/viz/rng";
import type { AnySim, VizOp, VizParams } from "@/lib/viz/types";
import { InputEditor } from "./InputEditor";
import { OpsPanel, type FieldValues } from "./OpsPanel";
import { PracticePanel } from "./PracticePanel";
import { Transport } from "./Transport";
import { VizCode } from "./VizCode";

/** Milliseconds per frame at 1×. */
const BASE_MS = 900;

export interface PreRun {
  op: string;
  params?: Record<string, unknown>;
}

interface Run {
  frames: ResolvedFrame[];
  op: string;
}

interface LogEntry {
  id: number;
  text: string;
  result?: string;
}

const describeParams = (params: VizParams) =>
  Object.values(params)
    .map((v) => (typeof v === "boolean" ? (v ? "on" : "off") : String(v)))
    .join(", ");

/** Apply lesson pre-runs to a fresh state, silently (no frames kept). Ops that refuse are skipped. */
function applyPreRuns(sim: AnySim, state: unknown, pre: PreRun[] = []) {
  let s = state;
  for (const r of pre) {
    const out = runOp(sim, s, r.op, r.params ?? {});
    if (!out.error && sim.kind === "structure") s = out.state;
  }
  return s;
}

/**
 * The Visual Lab player: type an input (or pick a preset, or Random), run an op, and watch it frame by frame with
 * play/pause, steps, a scrubber and speed; the pseudo-code highlights the current line and a note says what is
 * happening and why. Structures keep their state between ops (with a log); algorithms start over from the input.
 * The Practice tab serves generated questions about runs.
 *
 * `variant` "page" is the full two-column layout of /visualize/<slug>; "lesson" is the single column the viz-lab
 * lesson widget uses. Layout is mobile-first: canvas on top, the transport sticky at the bottom of the screen on
 * phones, the code pane folded away behind a button below `lg`.
 */
export function VizPlayer({
  sim,
  initialInput,
  preRun,
  allow,
  practiceOnly,
  variant = "page",
  onState,
}: {
  sim: AnySim;
  initialInput?: string;
  preRun?: PreRun[];
  /** Op ids to offer (default: all). */
  allow?: string[];
  /** Practice generator ids to offer (default: all). */
  practiceOnly?: string[];
  variant?: "page" | "lesson";
  /** Reported after every change (the lesson widget's goal state). */
  onState?: (s: VizLabState) => void;
}) {
  const startText = initialInput ?? sim.input.default;
  // the state the input builds (algorithms always run from it; structures reset to it, plus the lesson's pre-runs)
  const [base, setBase] = useState<unknown>(() => {
    const r = initFromText(sim, startText);
    const d = r.ok ? r : initFromText(sim, sim.input.default);
    return d.ok ? d.state : null;
  });
  const [text, setText] = useState(startText);
  const [inputError, setInputError] = useState<string | null>(null);
  const [state, setState] = useState<unknown>(() => applyPreRuns(sim, base, preRun));
  const [run, setRun] = useState<Run | null>(null);
  const [at, setAt] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [fields, setFields] = useState<FieldValues>({});
  const [opError, setOpError] = useState<{ op: string; message: string } | null>(null);
  const [log, setLog] = useState<LogEntry[]>([]);
  const [ran, setRan] = useState<string[]>([]);
  const [practiceCorrect, setPracticeCorrect] = useState(0);
  const [tab, setTab] = useState<"explore" | "practice">("explore");
  const [codeOpen, setCodeOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const logId = useRef(0);
  const idBase = useId();

  const ops = sim.ops.filter((o) => !allow || allow.includes(o.id));
  const viewFrame = useMemo(() => resolveFrames([sim.view(state)])[0], [sim, state]);
  const frames = run?.frames ?? [viewFrame];
  const frame = frames[Math.min(at, frames.length - 1)];
  const last = frames.length - 1;
  const listing = frame.code ?? sim.code[ops[0] ? codeKey(ops[0], {}) : ""] ?? [];

  const report = (next: Partial<VizLabState>) => {
    onState?.({ ran, snapshot: sim.snapshot ? sim.snapshot(state) : null, practiceCorrect, ...next });
  };

  // the lesson widget needs a state to check before anything runs
  useEffect(() => {
    report({});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // playback: one frame per tick; stops at the end
  useEffect(() => {
    if (!playing) return;
    if (at >= last) {
      const t = setTimeout(() => setPlaying(false), 0);
      return () => clearTimeout(t);
    }
    const t = setTimeout(() => setAt((a) => Math.min(a + 1, last)), BASE_MS / speed);
    return () => clearTimeout(t);
  }, [playing, at, last, speed]);

  const seek = (to: number) => {
    setPlaying(false);
    setAt(Math.max(0, Math.min(last, to)));
  };
  const play = (on: boolean) => {
    if (on && at >= last) setAt(0);
    setPlaying(on && last > 0);
  };

  // Space plays/pauses, ← → step, when the player (or the page around it) has focus and no field is being typed in
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (tab !== "explore" || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.key !== " " && e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      const t = e.target as HTMLElement | null;
      const inside = t && rootRef.current?.contains(t);
      // focus on the page around the player (body, or <main> after a click on the canvas) counts as the player's
      const around = t && rootRef.current && t.contains(rootRef.current);
      if (t && !inside && !around) return;
      if (t?.closest("input, textarea, select, [contenteditable='true'], [role='slider'], [role='radiogroup'], [role='tablist']")) return;
      if (e.key === " " && t?.closest("button, a")) return;
      e.preventDefault();
      if (e.key === " ") play(!playing);
      else seek(at + (e.key === "ArrowLeft" ? -1 : 1));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const applyInput = (t: string) => {
    setText(t);
    const r = initFromText(sim, t);
    if (!r.ok) {
      setInputError(r.error);
      return;
    }
    setInputError(null);
    const s = r.state;
    setBase(s);
    setState(s);
    setRun(null);
    setAt(0);
    setPlaying(false);
    setOpError(null);
    setLog([]);
    report({ snapshot: sim.snapshot ? sim.snapshot(s) : null });
  };

  const reset = () => {
    const s = applyPreRuns(sim, base, preRun);
    setState(s);
    setRun(null);
    setAt(0);
    setPlaying(false);
    setOpError(null);
    setLog([]);
    report({ snapshot: sim.snapshot ? sim.snapshot(s) : null });
  };

  const runIt = (op: VizOp<unknown>) => {
    const from = sim.kind === "structure" ? state : base;
    const entered = fields[op.id] ?? {};
    const given = Object.fromEntries((op.params ?? []).filter((p) => entered[p.id] !== undefined).map((p) => [p.id, fieldValue(p, from, entered[p.id])]));
    const out = runOp(sim, from, op.id, given);
    if (out.error) {
      setOpError({ op: op.id, message: out.error });
      return;
    }
    setOpError(null);
    setRun({ frames: resolveFrames(out.frames), op: op.id });
    setAt(0);
    setPlaying(out.frames.length > 1);
    const nextState = sim.kind === "structure" ? out.state : from;
    setState(nextState);
    // a structure's field values are one-shot: after Insert 45, the box falls back to its default
    const nextRan = [...ran, op.id];
    setRan(nextRan);
    setLog((l) => [{ id: ++logId.current, text: `${op.label}${Object.keys(out.params).length ? ` ${describeParams(out.params)}` : ""}`, result: out.result }, ...l].slice(0, 30));
    report({ ran: nextRan, snapshot: sim.snapshot ? sim.snapshot(nextState) : null });
  };

  const onPractice = (ok: boolean) => {
    if (!ok) return;
    const n = practiceCorrect + 1;
    setPracticeCorrect(n);
    report({ practiceCorrect: n });
  };

  const lesson = variant === "lesson";
  const hasInput = sim.input.kind !== "none";
  const tabs = [
    { id: "explore" as const, label: "Explore" },
    { id: "practice" as const, label: "Practice" },
  ];

  const controls = (
    <section className={`${lesson ? "" : "card"} grid gap-4 ${lesson ? "" : "p-4 sm:p-5"}`} aria-label="Input and operations">
      {hasInput && <InputEditor sim={sim} text={text} error={inputError} onText={applyInput} onRandom={() => applyInput(sim.input.random(createRng(freshSeed())))} />}
      <div className="grid gap-2">
        <div className="flex items-center justify-between gap-2">
          <Caption className="!mb-0">{sim.kind === "structure" ? "Operations" : "Run"}</Caption>
          <button type="button" className="btn btn-ghost btn-sm !h-10 !px-3" onClick={reset} title={sim.kind === "structure" ? "Back to the structure the input builds" : "Clear the run"}>
            <RotateCcw className="h-3.5 w-3.5" /> Reset
          </button>
        </div>
        <OpsPanel
          ops={ops}
          state={sim.kind === "structure" ? state : base}
          fields={fields}
          onField={(op, p, v) => setFields((f) => ({ ...f, [op]: { ...f[op], [p]: v } }))}
          onRun={runIt}
          error={opError}
          busyOp={playing ? (run?.op ?? null) : null}
        />
      </div>
    </section>
  );

  const code = listing.length > 0 && (
    <section className={lesson ? "" : "lg:block"} aria-label="Pseudo-code">
      <button type="button" className={`btn btn-ghost !h-10 w-full justify-between !px-3 ${lesson ? "" : "lg:hidden"}`} onClick={() => setCodeOpen((o) => !o)} aria-expanded={codeOpen}>
        <span className="inline-flex items-center gap-2">
          <Code2 className="h-4 w-4" /> Pseudo-code
        </span>
        <span className="text-xs text-ink-3">{codeOpen ? "Hide" : "Show"}</span>
      </button>
      <div className={`${codeOpen ? "mt-2 block" : "hidden"} ${lesson ? "" : "lg:mt-0 lg:block"}`}>
        <VizCode code={listing} line={run ? frame.line : undefined} lang={frame.lang ?? sim.lang ?? "text"} />
      </div>
    </section>
  );

  const logView = sim.kind === "structure" && !lesson && (
    <section className="card p-4" aria-label="Operation log">
      <Caption className="!mb-1.5">Log</Caption>
      {log.length === 0 ? (
        <p className="text-sm text-ink-3">Operations you run show up here, newest first.</p>
      ) : (
        <ol className="grid max-h-48 gap-1 overflow-y-auto font-mono text-[0.8rem]">
          {log.map((e) => (
            <li key={e.id} className="flex justify-between gap-3 rounded-md px-1.5 py-1 odd:bg-surface-2">
              <span className="text-ink">{e.text}</span>
              {e.result && <span className="truncate text-ink-3">{e.result}</span>}
            </li>
          ))}
        </ol>
      )}
    </section>
  );

  const stage = (
    <section className={`${lesson ? "" : "card p-3 sm:p-5"} min-w-0`} aria-label="Animation">
      <div className="min-h-[9rem]">
        <FrameCanvas frame={frame} />
      </div>
      <div className="mt-3 flex min-h-11 items-start rounded-xl border border-line bg-surface-2 px-3.5 py-2.5 text-sm leading-relaxed text-ink-2 [&_code]:font-mono" aria-live="polite" data-viz-note>
        {/* one flex item, so bold or code in a note stays inside its sentence */}
        <span className="min-w-0">
          <InlineProse text={frame.note} />
        </span>
      </div>
      <FrameAside frame={frame} lang={sim.lang ?? "text"} code={false} />
    </section>
  );

  const transport = (
    <Transport
      at={at}
      total={frames.length}
      playing={playing}
      speed={speed}
      onSeek={seek}
      onPlay={play}
      onSpeed={setSpeed}
      className={lesson ? "" : "lg:rounded-2xl lg:border lg:border-line lg:bg-surface lg:p-3 lg:shadow-[var(--shadow)]"}
    />
  );

  return (
    <div ref={rootRef} className="min-w-0" data-viz-player={sim.slug}>
      <Tabs
        items={tabs}
        value={tab}
        onChange={setTab}
        idBase={idBase}
        label="Mode"
        className="mb-3 inline-flex rounded-full border border-line bg-surface-2 p-0.5"
        tabClassName={(on) => `min-h-10 rounded-full px-4 text-sm font-medium transition-colors ${on ? "bg-surface text-ink shadow-[0_0_0_1px_var(--line-strong)]" : "text-ink-3 hover:text-ink"}`}
      />
      <div role="tabpanel" id={panelDomId(idBase, tab)} aria-labelledby={tabDomId(idBase, tab)}>
        {tab === "practice" ? (
          <div className={lesson ? "" : "card p-4 sm:p-6"}>
            <PracticePanel sim={sim} only={practiceOnly} onAnswered={onPractice} />
          </div>
        ) : lesson ? (
          <div className="grid gap-4">
            {stage}
            {transport}
            {controls}
            {code}
          </div>
        ) : (
          // phones: one column, transport last and sticky; lg: canvas + transport left, controls, code and log right
          <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(18rem,22rem)] lg:items-start">
            <div className="order-1 min-w-0 max-lg:contents lg:grid lg:gap-3">
              {stage}
              <div className="order-5 max-lg:sticky max-lg:bottom-0 max-lg:z-20 max-lg:-mx-4 max-lg:border-t max-lg:border-line max-lg:bg-surface/95 max-lg:px-4 max-lg:pb-[max(0.5rem,env(safe-area-inset-bottom))] max-lg:pt-1.5 max-lg:backdrop-blur-md sm:max-lg:-mx-6 sm:max-lg:px-6" data-viz-transport>
                {transport}
              </div>
            </div>
            <div className="order-2 min-w-0 max-lg:contents lg:grid lg:gap-4">
              <div className="order-2 min-w-0">{controls}</div>
              <div className="order-3 min-w-0">{code}</div>
              <div className="order-4 min-w-0">{logView}</div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
