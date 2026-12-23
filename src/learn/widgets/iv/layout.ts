import type { TreeNode } from "./model.ts";

/**
 * Lay a tree out: binary trees (children carry a side) in order, so a lone right child sits to the right; n-ary
 * trees leaf by leaf with each parent centred over its children. Returns column (x) and depth (y) per node.
 *
 * `span` gives a leaf more than one column (a wide label, e.g. a 2-4 tree's "20 | 30 | 45"), so only the wide nodes
 * take more room instead of every column growing to the widest label. With the default (1) a leaf's x is its column.
 */
export function layoutTree(nodes: TreeNode[], span: (n: TreeNode) => number = () => 1) {
  const ids = new Set(nodes.map((n) => n.id));
  const kids = new Map<string, TreeNode[]>();
  for (const n of nodes) if (n.parent && ids.has(n.parent)) kids.set(n.parent, [...(kids.get(n.parent) ?? []), n]);
  const roots = nodes.filter((n) => !n.parent || !ids.has(n.parent));
  const binary = nodes.some((n) => n.side);
  const pos = new Map<string, { x: number; y: number }>();
  let col = 0;
  const seen = new Set<string>();
  // a parent wider than its children together gets the extra room, split evenly around them
  const widen = (n: TreeNode, ch: TreeNode[], from: number) => {
    const w = Math.max(1, span(n));
    if (col - from >= w) return;
    const pad = (w - (col - from)) / 2;
    const shift = (id: string) => {
      const p = pos.get(id);
      if (p) pos.set(id, { ...p, x: p.x + pad });
      for (const c of kids.get(id) ?? []) shift(c.id);
    };
    for (const c of ch) shift(c.id);
    col = from + w;
  };
  const place = (n: TreeNode, depth: number) => {
    if (seen.has(n.id)) return; // a cycle in bad data: draw each node once
    seen.add(n.id);
    const ch = kids.get(n.id) ?? [];
    if (binary) {
      // Leaves take one column each and a parent sits over its children, so a full tree is as wide as its leaves
      // (a 15-node segment tree needs 8 columns, not 15). A lone child sits half a column to its side of the parent,
      // with half a column of slack after it, so neighbouring subtrees never touch.
      const left = ch.find((c) => c.side === "L");
      const right = ch.find((c) => c.side !== "L" && c !== left);
      if (!left && !right) {
        const w = Math.max(1, span(n));
        pos.set(n.id, { x: col + (w - 1) / 2, y: depth });
        col += w;
        return;
      }
      const from = col;
      if (left) place(left, depth + 1);
      if (!left) col += 0.5;
      if (right) place(right, depth + 1);
      widen(n, ch, from);
      const lx = left ? pos.get(left.id)?.x : undefined;
      const rx = right ? pos.get(right.id)?.x : undefined;
      const x = lx !== undefined && rx !== undefined ? (lx + rx) / 2 : lx !== undefined ? lx + 0.5 : rx !== undefined ? rx - 0.5 : col++;
      pos.set(n.id, { x, y: depth });
      if (!right) col += 0.5;
      return;
    }
    if (ch.length === 0) {
      const w = Math.max(1, span(n));
      pos.set(n.id, { x: col + (w - 1) / 2, y: depth });
      col += w;
      return;
    }
    const from = col;
    for (const c of ch) place(c, depth + 1);
    widen(n, ch, from);
    const xs = ch.map((c) => pos.get(c.id)?.x ?? 0);
    pos.set(n.id, { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: depth });
  };
  for (const r of roots) place(r, 0);
  const width = Math.max(1, col);
  const depth = Math.max(0, ...[...pos.values()].map((p) => p.y)) + 1;
  return { pos, width, depth, kids };
}

/** A graph node's outline: centre, half width and half height. A circle has hw === hh; a pill (rounded ends) has hw > hh. */
export type NodeBox = { x: number; y: number; hw: number; hh: number };

/** Distance from a node's centre to its outline along the unit direction (ux, uy). Circle: hh. Pill: rectangle with semicircle ends. */
export function outlineDist(hw: number, hh: number, ux: number, uy: number) {
  const c = Math.max(0, hw - hh);
  const ax = Math.abs(ux);
  const ay = Math.abs(uy);
  if (ay > 1e-9 && ax * hh <= c * ay) return hh / ay; // leaves through the flat top or bottom
  return c * ax + Math.sqrt(Math.max(0, hh * hh - c * c * ay * ay)); // leaves through a round end
}

/**
 * Where a straight edge from node `a` to node `b` is drawn. A directed edge starts at the source's outline and stops
 * `gap` short of the target's outline, so the arrowhead is not hidden under a wide pill; an undirected edge runs
 * centre to centre (the nodes are drawn over it). `mid` is the middle of the visible part, for the edge's label.
 * If the nodes are so close that less than `minLen` would show, it falls back to a short stub that ends `gap` short of
 * a circle of the target's half height.
 */
export function edgeEnds(a: NodeBox, b: NodeBox, directed: boolean, gap = 0.6, minLen = 2) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const from = outlineDist(a.hw, a.hh, ux, uy);
  let start = 0;
  let end = len;
  let seen = from;
  if (directed) {
    end = len - outlineDist(b.hw, b.hh, -ux, -uy) - gap;
    start = from;
    if (end - start < minLen) {
      end = len - b.hh - gap;
      start = Math.min(from, Math.max(0, end - minLen));
    }
    seen = start;
  } else {
    // the visible part of a centre-to-centre line runs outline to outline
    const to = len - outlineDist(b.hw, b.hh, -ux, -uy);
    if (to - seen < minLen) seen = 0;
    return { x1: a.x, y1: a.y, x2: b.x, y2: b.y, mid: { x: a.x + ux * ((seen + (seen === 0 ? len : to)) / 2), y: a.y + uy * ((seen + (seen === 0 ? len : to)) / 2) } };
  }
  // draw from slightly inside the source (hidden under it), so the round cap does not stick out
  const begin = a.hw === a.hh ? 0 : Math.max(0, start - 0.5); // a circle: from its centre, as always
  const m = a.hw === a.hh && b.hw === b.hh ? len / 2 : (start + end) / 2; // two circles: the label stays mid-way between the centres, as always
  return { x1: a.x + ux * begin, y1: a.y + uy * begin, x2: a.x + ux * end, y2: a.y + uy * end, mid: { x: a.x + ux * m, y: a.y + uy * m } };
}
