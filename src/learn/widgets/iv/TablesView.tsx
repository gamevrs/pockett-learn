"use client";

import React from "react";
import { roleOf, rowText, type ResolvedFrame, type Role, type TableCell, type TraceTable } from "./model";
import { FOCUS_ROLES, ROLE_WORDS, ScrollBox, TagDot, type PickMark } from "./shared";

/** Small named tables with stable rows: row and cell roles, crossed-out rows, NULL written out, rows to tap. */

/** Rows are wide, so their role is a tint with a coloured edge rather than the solid fill a single cell gets. */
const ROW_ROLE: Record<Role, { bg: string; edge: string }> = {
  found: { bg: "bg-[var(--good)]/15", edge: "var(--good)" },
  removed: { bg: "bg-[var(--bad)]/10", edge: "var(--bad)" },
  swap: { bg: "bg-primary/45 dark:bg-primary/25", edge: "var(--brand)" },
  compare: { bg: "bg-brand-soft", edge: "var(--brand)" },
  pivot: { bg: "bg-ink/10", edge: "var(--ink)" },
  sorted: { bg: "bg-[var(--good)]/[0.07]", edge: "color-mix(in srgb, var(--good) 45%, transparent)" },
};

const CELL_ROLE: Record<Role, string> = {
  found: "bg-[var(--good)] text-bg font-semibold",
  removed: "bg-[var(--bad)]/15 text-ink line-through decoration-[var(--bad)]",
  swap: "bg-primary text-primary-ink font-semibold",
  compare: "bg-brand-soft text-ink ring-1 ring-[var(--brand)]",
  pivot: "bg-ink text-bg font-semibold",
  sorted: "bg-[var(--good)]/15 text-ink",
};

export function TablesView({ frame, pickable, mark, onPick }: { frame: ResolvedFrame; pickable: boolean; mark: (id: string) => PickMark; onPick: (id: string) => void }) {
  const g = frame.tables!;
  return (
    <div className="flex min-w-0 flex-wrap items-start gap-3">
      {g.tables.map((t) => (
        <OneTable key={t.id} table={t} frame={frame} pickable={pickable} mark={mark} onPick={onPick} />
      ))}
    </div>
  );
}

/** Whether a column holds numbers only (then it lines up on the right). */
const isNumeric = (t: TraceTable, c: number) => t.rows.some((r) => typeof r.cells[c] === "number") && t.rows.every((r) => r.cells[c] === null || typeof r.cells[c] === "number");

/** A column name that may break after an underscore, so "valid_from" takes two short lines on a phone. */
const breakable = (name: string) => name.split("_").map((part, i) => <React.Fragment key={i}>{i > 0 && <>_<wbr /></>}{part}</React.Fragment>);

function Value({ v }: { v: TableCell }) {
  if (v === null) return <span className="font-sans text-[0.7rem] font-medium italic opacity-75">NULL</span>;
  if (v === "") return <span className="text-ink-3">&apos;&apos;</span>;
  return <>{String(v)}</>;
}

function OneTable({ table: t, frame, pickable, mark, onPick }: { table: TraceTable; frame: ResolvedFrame; pickable: boolean; mark: (id: string) => PickMark; onPick: (id: string) => void }) {
  const g = frame.tables!;
  const done = new Set(g.done ?? []);
  const struck = new Set(g.struck ?? []);
  const numeric = t.columns.map((_, c) => isNumeric(t, c));
  const badges = t.rows.some((r) => g.badges?.[r.id]);
  const cellRole = (row: string, c: number) => g.cells?.find((m) => m.row === row && (m.col === c || m.col === t.columns[c]))?.role;
  return (
    <div className="min-w-0 max-w-full flex-[1_1_auto] overflow-hidden rounded-xl border border-line bg-surface" data-table={t.id}>
      <p className="flex flex-wrap items-baseline gap-x-2 border-b border-line bg-surface-2 px-2.5 py-1.5">
        <span className="font-mono text-xs font-semibold text-ink">{t.title}</span>
        {t.sub && <span className="text-[0.7rem] text-ink-3">{t.sub}</span>}
      </p>
      <ScrollBox follow={frame}>
        {() => (
          <table className="w-full border-collapse font-mono text-xs tabular-nums sm:text-[0.8rem]" aria-label={`Table ${t.title}${t.sub ? `, ${t.sub}` : ""}`}>
            <thead>
              <tr>
                {t.columns.map((name, c) => (
                  <th key={name} scope="col" className={`border-b border-line px-1.5 py-1.5 align-bottom text-[0.7rem] font-semibold leading-tight text-ink-3 first:pl-2.5 last:pr-2.5 sm:px-2.5 ${numeric[c] ? "text-right" : "text-left"}`}>
                    {breakable(name)}
                  </th>
                ))}
                {badges && (
                  <th className="border-b border-line p-0">
                    <span className="sr-only">Note</span>
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {t.rows.length === 0 && (
                <tr>
                  <td colSpan={t.columns.length} className="px-2.5 py-2.5 text-center font-sans text-xs text-ink-3">
                    No rows yet
                  </td>
                </tr>
              )}
              {t.rows.map((r) => {
                const role = roleOf(g.roles, r.id);
                const m = mark(r.id);
                const gone = struck.has(r.id);
                const edge = m === "right" ? "var(--good)" : m === "wrong" ? "var(--bad)" : role ? ROW_ROLE[role].edge : pickable ? "var(--brand)" : null;
                const bg = m === "right" ? "bg-[var(--good)]/15" : m === "wrong" ? "bg-[var(--bad)]/10" : role ? ROW_ROLE[role].bg : "";
                const state = [role && ROLE_WORDS[role], gone && "crossed out", done.has(r.id) && "greyed out"].filter(Boolean).join(", ");
                return (
                  <tr
                    key={r.id}
                    data-row={r.id}
                    className={`border-b border-line last:border-b-0 motion-safe:transition-colors ${bg} ${gone || done.has(r.id) ? "text-ink-3" : "text-ink"} ${pickable ? "cursor-pointer hover:bg-brand-soft" : ""}`}
                    // the shadow draws the edge without shifting the cells
                    style={edge ? { boxShadow: `inset 3px 0 0 ${edge}` } : undefined}
                    onClick={pickable ? () => onPick(r.id) : undefined}
                  >
                    {r.cells.map((v, c) => {
                      const cr = cellRole(r.id, c);
                      const inner = (
                        <>
                          {c === 0 && r.tag && <TagDot tag={r.tag} className="mr-1.5 inline-block align-baseline" />}
                          <span className={`${cr ? `-mx-1 rounded px-1 ${CELL_ROLE[cr]}` : ""} ${gone && !cr ? "line-through" : ""}`}>
                            <Value v={v} />
                          </span>
                          {cr && <span className="sr-only"> ({ROLE_WORDS[cr]})</span>}
                          {c === 0 && state && <span className="sr-only"> ({state})</span>}
                        </>
                      );
                      return (
                        <td key={c} data-focus={cr && FOCUS_ROLES.includes(cr) ? "" : undefined} className={`whitespace-nowrap px-1.5 first:pl-2.5 last:pr-2.5 sm:px-2.5 ${pickable ? "h-11" : "py-1.5"} ${numeric[c] ? "text-right" : "text-left"}`}>
                          {pickable && c === 0 ? (
                            // the row takes the tap; this button gives it to the keyboard and to screen readers
                            <button type="button" className="min-h-10 w-full min-w-6 [text-align:inherit]" aria-label={`Pick the row ${rowText(r)}${state ? `, ${state}` : ""}`} data-answer>
                              {inner}
                            </button>
                          ) : (
                            inner
                          )}
                        </td>
                      );
                    })}
                    {badges && <td className="whitespace-nowrap py-1.5 pl-1 pr-2.5 text-right font-sans text-[0.7rem] font-semibold text-brand">{g.badges?.[r.id] ?? ""}</td>}
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </ScrollBox>
    </div>
  );
}
