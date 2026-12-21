"use client";

import React, { useId } from "react";
import { Shuffle } from "lucide-react";
import type { AnySim } from "@/lib/viz/types";

/**
 * The input field: the learner's own text, a presets menu and Random. The text is applied as soon as it parses;
 * while it doesn't, the error says why and the last good input stays on screen.
 */
export function InputEditor({ sim, text, error, onText, onRandom }: { sim: AnySim; text: string; error: string | null; onText: (t: string) => void; onRandom: () => void }) {
  const id = useId();
  const input = sim.input;
  if (input.kind === "none") return null;
  // presets are chosen by index: a preset's text may be empty (an empty tree)
  const presetIndex = input.presets.findIndex((p) => p.text === text);
  const field = `input w-full font-mono !text-[0.9rem] ${error ? "!border-[var(--bad)]" : ""}`;
  return (
    <div className="grid gap-2">
      <div className="flex items-end justify-between gap-2">
        <label htmlFor={`${id}-in`} className="text-sm font-medium text-ink">
          {input.label}
        </label>
      </div>
      {input.multiline ? (
        <textarea
          id={`${id}-in`}
          className={`${field} !h-auto min-h-[5.5rem] resize-y py-2 leading-relaxed`}
          value={text}
          onChange={(e) => onText(e.target.value)}
          placeholder={input.placeholder}
          spellCheck={false}
          autoComplete="off"
          aria-invalid={Boolean(error)}
          aria-describedby={`${id}-help`}
          rows={3}
        />
      ) : (
        <input
          id={`${id}-in`}
          className={field}
          value={text}
          onChange={(e) => onText(e.target.value)}
          placeholder={input.placeholder}
          spellCheck={false}
          autoComplete="off"
          inputMode={input.kind === "numbers" ? "text" : undefined}
          aria-invalid={Boolean(error)}
          aria-describedby={`${id}-help`}
        />
      )}
      <p id={`${id}-help`} className={`text-xs leading-snug ${error ? "text-bad" : "text-ink-3"}`} aria-live="polite">
        {error ?? input.help}
      </p>
      <div className="flex gap-2">
        {input.presets.length > 0 && (
          <select className="input !h-10 min-w-0 flex-1 !text-sm" value={String(presetIndex)} onChange={(e) => Number(e.target.value) >= 0 && onText(input.presets[Number(e.target.value)].text)} aria-label="Presets">
            <option value="-1">Presets…</option>
            {input.presets.map((p, i) => (
              <option key={p.label} value={String(i)}>
                {p.label}
              </option>
            ))}
          </select>
        )}
        <button type="button" className="btn !h-10 shrink-0" onClick={onRandom}>
          <Shuffle className="h-4 w-4" /> Random
        </button>
      </div>
    </div>
  );
}
