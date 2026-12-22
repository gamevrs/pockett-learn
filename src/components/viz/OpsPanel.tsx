"use client";

import React from "react";
import { Play } from "lucide-react";
import { paramDefault, paramOptions } from "@/lib/viz/run";
import type { VizOp, VizParam } from "@/lib/viz/types";

export type FieldValues = Record<string, Record<string, string | boolean>>;

/**
 * One row per op: its param fields, then the button. Fields the learner has not touched follow the state's defaults
 * (e.g. Delete starts at the root's key). Enter in a field runs the op.
 */
export function OpsPanel({
  ops,
  state,
  fields,
  onField,
  onRun,
  error,
  busyOp,
}: {
  ops: VizOp<unknown>[];
  state: unknown;
  fields: FieldValues;
  onField: (op: string, param: string, value: string | boolean) => void;
  onRun: (op: VizOp<unknown>) => void;
  error: { op: string; message: string } | null;
  busyOp: string | null;
}) {
  return (
    <div className="grid gap-2.5">
      {ops.map((op) => {
        const enabled = op.enabled ? op.enabled(state) : true;
        const err = error?.op === op.id ? error.message : null;
        return (
          <form
            key={op.id}
            className="grid gap-1"
            onSubmit={(e) => {
              e.preventDefault();
              if (enabled) onRun(op);
            }}
          >
            <div className="flex flex-wrap items-center gap-2">
              {(op.params ?? []).map((p) => (
                <ParamField key={p.id} param={p} state={state} value={fields[op.id]?.[p.id]} onChange={(v) => onField(op.id, p.id, v)} disabled={!enabled} />
              ))}
              <button type="submit" className={`btn ${busyOp === op.id ? "btn-primary" : ""} !h-10 min-w-[6.5rem] flex-1 sm:flex-none`} disabled={!enabled} data-op={op.id}>
                <Play className="h-3.5 w-3.5" fill="currentColor" /> {op.label}
              </button>
            </div>
            {err && (
              <p className="text-xs text-bad" role="alert">
                {err}
              </p>
            )}
          </form>
        );
      })}
    </div>
  );
}

function ParamField({ param: p, state, value, onChange, disabled }: { param: VizParam<unknown>; state: unknown; value: string | boolean | undefined; onChange: (v: string | boolean) => void; disabled: boolean }) {
  const shown = value ?? paramDefault(p, state);
  if (p.kind === "toggle") {
    return (
      <label className="flex h-10 cursor-pointer items-center gap-2 rounded-full border border-line bg-surface px-3 text-sm text-ink-2 has-[:checked]:border-[var(--brand)]/60 has-[:checked]:bg-tint has-[:checked]:text-ink">
        <input type="checkbox" className="h-4 w-4 accent-[var(--brand)]" checked={shown === true} onChange={(e) => onChange(e.target.checked)} disabled={disabled} />
        {p.label}
      </label>
    );
  }
  if (p.kind === "choice") {
    const opts = paramOptions(p, state);
    return (
      <label className="flex min-w-0 items-center gap-1.5 text-sm text-ink-3">
        <span className="shrink-0">{p.label}</span>
        <select className="input !h-10 !w-auto min-w-[5rem] !text-sm text-ink" value={String(shown)} onChange={(e) => onChange(e.target.value)} disabled={disabled || opts.length === 0}>
          {opts.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </label>
    );
  }
  return (
    <label className="flex items-center gap-1.5 text-sm text-ink-3">
      <span className="shrink-0">{p.label}</span>
      <input
        className={`input !h-10 font-mono !text-sm ${p.kind === "number" ? "!w-[4.5rem]" : "!w-32"}`}
        value={String(shown)}
        onChange={(e) => onChange(e.target.value)}
        // iOS's numeric keypad has no minus key, so only fields that can't go below 0 use it
        inputMode={p.kind === "number" && p.min !== undefined && p.min >= 0 ? "numeric" : "text"}
        autoComplete="off"
        spellCheck={false}
        disabled={disabled}
        maxLength={p.kind === "text" ? p.maxLength : 6}
      />
    </label>
  );
}
