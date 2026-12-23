import React from "react";
import { Boxes } from "lucide-react";
import { layoutTree } from "@/learn/widgets/iv/layout";
import { laneGroups, placeBars } from "@/learn/widgets/iv/lanes";
import { resolveFrames, roleOf } from "@/learn/widgets/iv/model";
import type { VizFrame } from "@/lib/viz/types";

/**
 * A small static picture of a sim's first frame for the hub cards: bars, a row of cells, a tree, a graph, lanes of
 * blocks or a table, drawn as plain SVG with theme colours. No client JavaScript (rendered on the server). Falls back to an icon.
 */
export function VizThumb({ frame }: { frame: VizFrame }) {
  const f = resolveFrames([frame])[0];
  const W = 120;
  const H = 64;
  const box = "block h-16 w-full";
  if (f.lanes && f.lanes.lanes.length) {
    // up to 5 lanes: blocks in their tag colours, or bars and dots at their place on the axis
    const { axis } = f.lanes;
    const lanes = laneGroups(f.lanes.lanes, f.lanes.groups).flatMap((g) => g.lanes).slice(0, 5);
    const lh = Math.min(16, (H - 8 - (lanes.length - 1) * 4) / lanes.length);
    const y0 = (H - (lanes.length * lh + (lanes.length - 1) * 4)) / 2;
    const cw = Math.min(lh - 4, (W - 14) / Math.max(1, ...lanes.map((l) => l.items.length)) - 2);
    const fill = (tag?: number) => (tag ? `var(--tag-${tag})` : "color-mix(in srgb, var(--ink) 30%, transparent)");
    return (
      <svg viewBox={`0 0 ${W} ${H}`} className={box} aria-hidden>
        {lanes.map((l, i) => {
          const y = y0 + i * (lh + 4);
          return (
            <g key={l.id}>
              <rect x={4} y={y} width={W - 8} height={lh} rx={3} fill="var(--surface)" stroke="var(--line-strong)" strokeWidth={1} />
              {axis
                ? placeBars(l.items, axis, W - 14, () => 0).bars.map((b) =>
                    b.item.len ? <rect key={b.item.id} x={7 + b.x} y={y + 3} width={Math.max(2, b.w - 1)} height={lh - 6} rx={1.5} fill={fill(b.item.tag)} /> : <circle key={b.item.id} cx={7 + b.x + b.w / 2} cy={y + lh / 2} r={2.2} fill={fill(b.item.tag)} />,
                  )
                : l.items.map((it, k) => <rect key={it.id} x={7 + k * (cw + 2)} y={y + (lh - cw) / 2} width={cw} height={cw} rx={1.5} fill={fill(it.tag)} />)}
            </g>
          );
        })}
      </svg>
    );
  }
  if (f.tables && f.tables.tables.length) {
    // up to 2 tables side by side: a header line and up to 5 rows, marked rows in the accent
    const tables = f.tables.tables.slice(0, 2);
    const tw = Math.min(72, (W - 8 - (tables.length - 1) * 8) / tables.length);
    const x0 = (W - (tables.length * tw + (tables.length - 1) * 8)) / 2;
    return (
      <svg viewBox={`0 0 ${W} ${H}`} className={box} aria-hidden>
        {tables.map((t, i) => {
          const x = x0 + i * (tw + 8);
          const cols = Math.min(4, t.columns.length);
          const cell = (tw - 6 - (cols - 1) * 3) / cols;
          const rows = t.rows.slice(0, 5);
          return (
            <g key={t.id}>
              <rect x={x} y={5} width={tw} height={H - 10} rx={4} fill="var(--surface)" stroke="var(--line-strong)" strokeWidth={1} />
              <line x1={x} y1={15} x2={x + tw} y2={15} stroke="var(--line-strong)" strokeWidth={1} />
              {rows.map((r, k) =>
                Array.from({ length: cols }, (_, c) => (
                  <rect key={`${r.id}-${c}`} x={x + 3 + c * (cell + 3)} y={19 + k * 8} width={cell} height={4} rx={1} fill={c === 0 && r.tag ? `var(--tag-${r.tag})` : roleOf(f.tables!.roles, r.id) ? "var(--brand)" : "color-mix(in srgb, var(--ink) 22%, transparent)"} />
                )),
              )}
            </g>
          );
        })}
      </svg>
    );
  }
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
