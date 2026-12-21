"use client";

import React, { useState } from "react";
import { CodeBlock } from "@/components/ui/Prose";
import { CODE_SURFACE } from "@/learn/widgets/dsa/ui";
import { blankIsRight, parseBlanks } from "@/learn/blanks";
import type { Question } from "@/learn/types";

type Blanks = Extract<Question, { type: "blanks" }>;

/**
 * A code snippet with blanks. Without a word bank each blank is a small text box in the code; with `options` the
 * learner taps a chip to fill the selected blank (the first empty one by default) and taps a filled blank to empty
 * it. After checking, right blanks turn green and wrong ones red.
 */
export function BlanksInput({ question, answer, onAnswer, locked, status }: { question: Blanks; answer: string[]; onAnswer: (a: string[]) => void; locked: boolean; status: "idle" | "correct" | "wrong" | "revealed" }) {
  const parsed = parseBlanks(question.code);
  const values = Array.from({ length: parsed.slots }, (_, i) => answer[i] ?? "");
  const bank = question.options;
  const [selected, setSelected] = useState<number | null>(null);
  const firstEmpty = values.findIndex((v) => !v);
  const target = selected !== null && !values[selected] ? selected : firstEmpty;
  const shown = status === "revealed" ? question.answers.map((a) => a[0] ?? "") : values;
  const set = (i: number, v: string) => onAnswer(values.map((x, j) => (j === i ? v : x)));
  const lang = question.language && question.language !== "text" ? question.language : null;

  // a chip is used up once as many blanks hold its text as the bank lists it
  const used = (opt: string, at: number) => {
    const same = bank!.slice(0, at + 1).filter((o) => o === opt).length;
    return values.filter((v) => v === opt).length >= same;
  };

  const slotTone = (i: number) => {
    if (status === "revealed") return "border-[#c5ee8a]/70 bg-[#c5ee8a]/15 text-[#e5e5e5]";
    if (status === "wrong" || status === "correct") return blankIsRight(question.answers[i], values[i]) ? "border-[#4ade80] bg-[#4ade80]/15 text-[#e5e5e5]" : "border-[#f87171] bg-[#f87171]/15 text-[#e5e5e5]";
    return "border-white/30 bg-white/[0.07] text-[#e5e5e5]";
  };

  const slot = (i: number) => {
    const width = `${Math.max(3, ...question.answers[i].map((a) => a.length), shown[i].length) + 1.5}ch`;
    if (!bank) {
      return (
        <input
          key={`s${i}`}
          value={shown[i]}
          disabled={locked}
          onChange={(e) => set(i, e.target.value)}
          aria-label={`Blank ${i + 1}`}
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          className={`mx-0.5 inline-block h-8 rounded-md border px-1.5 align-middle font-mono text-[0.9em] outline-none focus:border-[#c5ee8a] focus:ring-2 focus:ring-[#c5ee8a]/30 ${slotTone(i)}`}
          style={{ width }}
        />
      );
    }
    const isTarget = !locked && target === i;
    return (
      <button
        key={`s${i}`}
        type="button"
        disabled={locked}
        onClick={() => {
          if (values[i]) set(i, "");
          setSelected(i);
        }}
        aria-label={values[i] ? `Blank ${i + 1}: ${values[i]}. Tap to clear` : `Blank ${i + 1}, empty${isTarget ? ", selected" : ""}`}
        className={`mx-0.5 inline-grid h-8 min-w-[3.5ch] place-items-center rounded-md border px-1.5 align-middle font-mono text-[0.9em] ${slotTone(i)} ${isTarget ? "!border-[#c5ee8a] ring-2 ring-[#c5ee8a]/30" : ""} ${shown[i] ? "" : "border-dashed"}`}
        style={{ minWidth: width }}
        data-answer
      >
        {shown[i] || "\u00a0"}
      </button>
    );
  };

  return (
    <div className="grid gap-3">
      <div className={`${CODE_SURFACE} overflow-x-auto`}>
        <pre className="min-w-max px-3 py-2.5 font-mono text-[13px] leading-[2.35]">
          {parsed.lines.map((parts, li) => (
            <div key={li} className="whitespace-pre">
              {parts.map((p, pi) =>
                typeof p === "string" ? lang ? <CodeBlock key={pi} code={p} language={lang} /> : <code key={pi}>{p}</code> : <React.Fragment key={pi}>{slot(p.slot)}</React.Fragment>,
              )}
              {parts.length === 1 && parts[0] === "" ? " " : null}
            </div>
          ))}
        </pre>
      </div>
      {bank && !locked && (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Word bank">
          {bank.map((opt, i) => {
            const gone = used(opt, i);
            return (
              <button
                key={`${opt}-${i}`}
                type="button"
                disabled={gone || target < 0}
                onClick={() => {
                  set(target, opt);
                  setSelected(null);
                }}
                className="min-h-10 rounded-lg border border-line bg-surface px-3 font-mono text-sm text-ink transition-colors hover:border-[var(--line-strong)] disabled:opacity-35"
                data-answer
              >
                {opt}
              </button>
            );
          })}
        </div>
      )}
      {bank && !locked && <p className="text-xs text-ink-3">Tap a word to fill the highlighted blank; tap a filled blank to empty it.</p>}
    </div>
  );
}
