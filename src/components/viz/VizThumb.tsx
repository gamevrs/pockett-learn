import React from "react";
import { Boxes } from "lucide-react";
import { layoutTree } from "@/learn/widgets/iv/layout";
import { resolveFrames } from "@/learn/widgets/iv/model";
import type { VizFrame } from "@/lib/viz/types";

/**
 * A small static picture of a sim's first frame for the hub cards: bars, a row of cells, a tree, a graph or a table, drawn as
 * plain SVG with theme colours. No client JavaScript (rendered on the server). Falls back to an icon.
 */
export function VizThumb({ frame }: { frame: VizFrame }) {
  const f = resolveFrames([frame])[0];
  const W = 120;
  const H = 64;
  const box = "block h-16 w-full";
  if (f.array && f.array.length && f.bars) {
    const vals = f.array.map((v) => (typeof v === "number" ? Math.abs(v) : 0));
    const max = Math.max(1, ...vals);
    const gap = 2;
    const bw = (W - 8 - gap * (vals.length - 1)) / vals.length;
    return (
      <svg viewBox={`0 0 ${W} ${H}`} className={box} aria-hidden>
        {vals.map((v, i) => {
          const h = Math.max(3, (v / max) * (H - 10));
          return <rect key={i} x={4 + i * (bw + gap)} y={H - 4 - h} width={bw} height={h} rx={1.5} fill="color-mix(in srgb, var(--ink) 22%, transparent)" />;
        })}
      </svg>
    );
  }
  if (f.tree && f.tree.nodes.length) {
    const { pos, width, depth } = layoutTree(f.tree.nodes);
    const sx = (W - 16) / Math.max(1, width - 1 || 1);
    const sy = (H - 14) / Math.max(1, depth - 1 || 1);
    const X = (x: number) => (width === 1 ? W / 2 : 8 + x * sx);
    const Y = (y: number) => (depth === 1 ? H / 2 : 7 + y * sy);
    return (
      <svg viewBox={`0 0 ${W} ${H}`} className={box} aria-hidden>
        {f.tree.nodes.map((n) => {
          const p = pos.get(n.id);
          const q = n.parent ? pos.get(n.parent) : undefined;
          return p && q ? <line key={`e${n.id}`} x1={X(q.x)} y1={Y(q.y)} x2={X(p.x)} y2={Y(p.y)} stroke="var(--line-strong)" strokeWidth={1.2} /> : null;
        })}
        {f.tree.nodes.map((n) => {
          const p = pos.get(n.id);
          return p ? <circle key={n.id} cx={X(p.x)} cy={Y(p.y)} r={4.2} fill="var(--surface)" stroke="var(--brand)" strokeWidth={1.4} /> : null;
        })}
      </svg>
    );
  }
  if (f.graph && f.graph.nodes.length) {
    const byId = new Map(f.graph.nodes.map((n) => [n.id, n]));
    const X = (x: number) => 8 + (x / 100) * (W - 16);
    const Y = (y: number) => 6 + (y / 100) * (H - 12);
    return (
      <svg viewBox={`0 0 ${W} ${H}`} className={box} aria-hidden>
        {f.graph.edges.map(([a, b], i) => {
          const p = byId.get(a);
          const q = byId.get(b);
          return p && q ? <line key={i} x1={X(p.x)} y1={Y(p.y)} x2={X(q.x)} y2={Y(q.y)} stroke="var(--line-strong)" strokeWidth={1.2} /> : null;
        })}
        {f.graph.nodes.map((n) => (
          <circle key={n.id} cx={X(n.x)} cy={Y(n.y)} r={4} fill="var(--surface)" stroke="var(--brand)" strokeWidth={1.4} />
        ))}
      </svg>
    );
  }
  if (f.array && f.array.length) {
    const n = Math.min(f.array.length, 8);
    const cw = (W - 8 - (n - 1) * 3) / n;
    return (
      <svg viewBox={`0 0 ${W} ${H}`} className={box} aria-hidden>
        {Array.from({ length: n }, (_, i) => (
          <rect key={i} x={4 + i * (cw + 3)} y={H / 2 - cw / 2} width={cw} height={cw} rx={3} fill="var(--surface)" stroke="var(--line-strong)" strokeWidth={1.2} />
        ))}
      </svg>
    );
  }
  if (f.grid && f.grid.length) {
    // a table (DP grids, string alignments): up to 4 rows by 10 columns of cells, marked cells in the accent
    const rows = Math.min(4, f.grid.length);
    const cols = Math.min(10, Math.max(...f.grid.slice(0, rows).map((r) => r.length)));
    const cell = Math.min((W - 8 - (cols - 1) * 2) / cols, (H - 8 - (rows - 1) * 2) / rows, 11);
    const x0 = (W - (cols * cell + (cols - 1) * 2)) / 2;
    const y0 = (H - (rows * cell + (rows - 1) * 2)) / 2;
    const marked = new Set((f.cells ?? []).filter((c) => c.role || c.tone === "active" || c.tone === "path").map((c) => `${c.r},${c.c}`));
    return (
      <svg viewBox={`0 0 ${W} ${H}`} className={box} aria-hidden>
        {Array.from({ length: rows }, (_, r) =>
          Array.from({ length: cols }, (_, c) =>
            c < (f.grid![r]?.length ?? 0) ? (
              <rect
                key={`${r}-${c}`}
                x={x0 + c * (cell + 2)}
                y={y0 + r * (cell + 2)}
                width={cell}
                height={cell}
                rx={2}
                fill={marked.has(`${r},${c}`) ? "color-mix(in srgb, var(--brand) 28%, var(--surface))" : "var(--surface)"}
                stroke={marked.has(`${r},${c}`) ? "var(--brand)" : "var(--line-strong)"}
                strokeWidth={1}
              />
            ) : null,
          ),
        )}
      </svg>
    );
  }
  return (
    <span className="grid h-16 place-items-center text-brand" aria-hidden>
      <Boxes className="h-7 w-7" />
    </span>
  );
}
