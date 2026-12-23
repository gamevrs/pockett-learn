"use client";

import React, { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowRight, ArrowUp, Check, Flame, X } from "lucide-react";
import { InlineProse } from "@/components/ui/Prose";
import { Segmented } from "@/learn/widgets/dsa/ui";
import { FrameCanvas, FrameAside } from "@/learn/widgets/iv/FrameView";
import { pickTarget } from "@/learn/widgets/iv/model";
import { checkPractice, practiceAnswerText, practiceFrame, type PracticeResponse } from "@/lib/viz/practice";
import { createRng, freshSeed } from "@/lib/viz/rng";
import type { AnySim, VizDifficulty, VizQuestion } from "@/lib/viz/types";
import { recordPractice, usePracticeStats } from "./practiceStore";

const LEVELS: { id: "1" | "2" | "3"; label: string }[] = [
  { id: "1", label: "Easy" },
  { id: "2", label: "Medium" },
  { id: "3", label: "Hard" },
];

interface Current {
  q: VizQuestion;
  label: string;
  /** For order questions: the learner's current arrangement. */
  order?: string[];
}

/**
 * Practice: one generated question at a time, checked instantly, with the reasoning shown after. A streak counts right
 * answers in a row (per sim, kept in localStorage). Questions come from the sim's practice generators with a fresh seed.
 */
export function PracticePanel({ sim, only, onAnswered }: { sim: AnySim; only?: string[]; onAnswered?: (correct: boolean) => void }) {
  const gens = sim.practice.filter((g) => !only || only.includes(g.id));
  const [kind, setKind] = useState<string>("all");
  const [level, setLevel] = useState<"1" | "2" | "3">("1");
  const [cur, setCur] = useState<Current | null>(null);
  const [response, setResponse] = useState<PracticeResponse | undefined>(undefined);
  const [result, setResult] = useState<boolean | null>(null);
  const stats = usePracticeStats(sim.slug);
  const blockRef = useRef<HTMLDivElement>(null);
  const asked = useRef(false);

  // A new question the learner asked for (never the first render): keep its top in view, and focus the typed-answer input only
  // with a mouse or keyboard. On a phone, focusing opens the keyboard and scrolls the page past the question text and picture.
  useEffect(() => {
    if (!asked.current) return;
    asked.current = false;
    const block = blockRef.current;
    if (!block) return;
    if (block.getBoundingClientRect().top < (parseFloat(getComputedStyle(block).scrollMarginTop) || 0)) block.scrollIntoView({ block: "start", behavior: "instant" });
    if (!isTouch()) block.querySelector<HTMLInputElement>("input:not([disabled])")?.focus({ preventScroll: true });
  }, [cur]);

  const next = (k = kind, l = level) => {
    asked.current = true;
    const pool = k === "all" ? gens : gens.filter((g) => g.id === k);
    const rng = createRng(freshSeed());
    const gen = rng.pick(pool);
    const q = gen.generate(rng, Number(l) as VizDifficulty);
    setCur({ q, label: gen.label, order: q.kind === "order" ? q.options?.slice() : undefined });
    setResponse(q.kind === "order" ? q.options?.slice() : undefined);
    setResult(null);
  };

  const submit = (r: PracticeResponse | undefined = response) => {
    if (!cur || result !== null || r === undefined || (typeof r === "string" && !r.trim())) return;
    const ok = checkPractice(cur.q, r);
    setResult(ok);
    recordPractice(sim.slug, ok);
    onAnswered?.(ok);
  };

  if (!gens.length) return <p className="text-sm text-ink-3">This simulator has no practice questions yet.</p>;

  const q = cur?.q;
  const frame = q ? practiceFrame(q) : null;
  const target = frame && q?.kind === "pick" ? pickTarget(frame) : null;
  const done = result !== null;

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-2">
        {gens.length > 1 && (
          <select
            className="input !h-10 min-w-0 max-w-full basis-full !text-sm sm:!w-auto sm:basis-auto sm:flex-none"
            value={kind}
            onChange={(e) => {
              setKind(e.target.value);
              if (cur) next(e.target.value, level);
            }}
            aria-label="Question type"
          >
            <option value="all">All question types</option>
            {gens.map((g) => (
              <option key={g.id} value={g.id}>
                {g.label}
              </option>
            ))}
          </select>
        )}
        <Segmented
          label="Difficulty"
          value={level}
          options={LEVELS}
          onChange={(v) => {
            setLevel(v);
            if (cur) next(kind, v);
          }}
        />
        <span className="ml-auto inline-flex h-10 items-center gap-1.5 rounded-full border border-line bg-surface px-3 text-sm tabular-nums text-ink-2" title={`Best streak ${stats.best}; ${stats.correct} of ${stats.answered} right`} aria-live="polite">
          <Flame className={`h-4 w-4 ${stats.streak > 0 ? "text-brand" : "text-ink-3"}`} />
          <span className="font-semibold text-ink">{stats.streak}</span>
          <span className="text-xs text-ink-3">streak · best {stats.best}</span>
        </span>
      </div>

      {!q ? (
        <div className="rounded-xl border border-dashed border-[var(--line-strong)] p-5 text-sm text-ink-2">
          <p>
            Each question is built from a fresh random input, so you can practise as long as you like. Answer one, read why, then take the next. Right answers in a row build your
            streak.
          </p>
          <button type="button" className="btn btn-primary mt-4 !h-11 !px-5" onClick={() => next()} data-practice-start>
            Start practising <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      ) : (
        <div ref={blockRef} className="grid scroll-mt-20 gap-3" data-practice-question={q.kind}>
          <p className="eyebrow">{cur?.label}</p>
          <p className="text-[1.02rem] leading-relaxed text-ink [&_code]:rounded [&_code]:bg-surface-2 [&_code]:px-1 [&_code]:font-mono [&_code]:text-[0.9em]">
            <InlineProse text={q.prompt} />
          </p>

          {frame && (
            <div className="min-w-0">
              <FrameCanvas
                frame={frame}
                pick={
                  q.kind === "pick"
                    ? {
                        on: done ? null : target,
                        mark: (_k, v) => (!done ? null : String(v) === String(q.answer) ? "right" : String(v) === String(response) ? "wrong" : null),
                        onPick: (v) => {
                          setResponse(v);
                          submit(v);
                        },
                      }
                    : undefined
                }
              />
              <FrameAside frame={frame} lang={sim.lang ?? "text"} code={false} />
            </div>
          )}

          <Answer q={q} cur={cur!} response={response} done={done} setResponse={setResponse} setOrder={(order) => setCur({ ...cur!, order })} onSubmit={() => submit()} />

          {done ? (
            <div className={`pop-in rounded-xl border p-4 text-sm ${result ? "border-[var(--brand)]/40 bg-tint" : "border-[var(--bad)]/30 bg-[var(--bad)]/[0.05]"}`} role="status">
              <p className="flex items-center gap-2 font-semibold text-ink">
                {result ? <Check className="h-4 w-4 text-good" strokeWidth={3} /> : <X className="h-4 w-4 text-bad" strokeWidth={3} />}
                {result ? "Right." : `Not quite. The answer: ${practiceAnswerText(q)}`}
              </p>
              <p className="mt-1.5 leading-relaxed text-ink-2 [&_code]:font-mono">
                <InlineProse text={q.explanation} />
              </p>
              <button type="button" className="btn btn-primary mt-3 !h-11 !px-5" onClick={() => next()} ref={focusNext}>
                Next question <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          ) : (
            q.kind !== "pick" && (
              <div>
                <button type="button" className="btn btn-primary !h-11 !px-6" onClick={() => submit()} disabled={response === undefined || (typeof response === "string" && !response.trim())}>
                  Check
                </button>
              </div>
            )
          )}
        </div>
      )}
    </div>
  );
}

const isTouch = () => window.matchMedia("(pointer: coarse)").matches;

/** Keyboard users land on "Next question"; on touch there is no need, and it must not scroll the explanation away. */
function focusNext(el: HTMLButtonElement | null) {
  if (el && !isTouch()) el.focus({ preventScroll: true });
}

function Answer({
  q,
  cur,
  response,
  done,
  setResponse,
  setOrder,
  onSubmit,
}: {
  q: VizQuestion;
  cur: Current;
  response: PracticeResponse | undefined;
  done: boolean;
  setResponse: (r: PracticeResponse) => void;
  setOrder: (o: string[]) => void;
  onSubmit: () => void;
}) {
  if (q.kind === "pick") return done ? null : <p className="text-xs text-ink-3">Tap your answer in the picture.</p>;
  if (q.kind === "choice") {
    return (
      <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Options">
        {(q.options ?? []).map((opt, i) => {
          const on = response === i;
          const right = done && i === q.answer;
          const wrong = done && on && i !== q.answer;
          return (
            <button
              key={opt}
              type="button"
              role="radio"
              aria-checked={on}
              disabled={done}
              onClick={() => setResponse(i)}
              className={`flex min-h-12 items-center gap-3 rounded-xl border px-4 py-2.5 text-left text-[0.95rem] transition-colors ${
                right ? "border-[var(--brand)] bg-tint" : wrong ? "border-bad/60 bg-bad/[0.06]" : on ? "border-ink bg-surface" : "border-line bg-surface hover:border-[var(--line-strong)]"
              }`}
            >
              <span className={`grid h-5 w-5 shrink-0 place-items-center rounded-full border ${on || right ? "border-transparent bg-ink text-bg" : "border-[var(--line-strong)]"}`}>{(on || right) && <Check className="h-3 w-3" strokeWidth={3} />}</span>
              <span className="min-w-0 font-mono">{opt}</span>
            </button>
          );
        })}
      </div>
    );
  }
  if (q.kind === "order") {
    const items = cur.order ?? q.options ?? [];
    const move = (from: number, to: number) => {
      if (to < 0 || to >= items.length) return;
      const nextItems = items.slice();
      [nextItems[from], nextItems[to]] = [nextItems[to], nextItems[from]];
      setOrder(nextItems);
      setResponse(nextItems);
    };
    return (
      <ol className="grid gap-1.5" aria-label="Put these in order">
        {items.map((item, i) => (
          <li key={item} className="flex min-h-11 items-center gap-2 rounded-xl border border-line bg-surface py-0.5 pl-3 pr-1">
            <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-surface-2 font-mono text-xs text-ink-2">{i + 1}</span>
            <span className="min-w-0 flex-1 font-mono text-[0.95rem]">{item}</span>
            {!done && (
              <span className="flex shrink-0">
                <button type="button" onClick={() => move(i, i - 1)} disabled={i === 0} aria-label={`Move ${item} up`} className="grid h-10 w-10 place-items-center rounded-full text-ink-2 hover:bg-surface-2 disabled:opacity-30">
                  <ArrowUp className="h-4 w-4" />
                </button>
                <button type="button" onClick={() => move(i, i + 1)} disabled={i === items.length - 1} aria-label={`Move ${item} down`} className="grid h-10 w-10 place-items-center rounded-full text-ink-2 hover:bg-surface-2 disabled:opacity-30">
                  <ArrowDown className="h-4 w-4" />
                </button>
              </span>
            )}
          </li>
        ))}
      </ol>
    );
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
    >
      <input
        className="input !h-12 max-w-sm !rounded-xl font-mono !text-lg"
        value={typeof response === "string" ? response : ""}
        onChange={(e) => setResponse(e.target.value)}
        // the same keyboard for every question: iOS's numeric keypad has no minus key, and switching to another one only for
        // negative answers would give them away
        inputMode="text"
        placeholder={q.kind === "number" ? "A number" : "Your answer"}
        autoComplete="off"
        spellCheck={false}
        disabled={done}
        aria-label="Your answer"
      />
    </form>
  );
}
