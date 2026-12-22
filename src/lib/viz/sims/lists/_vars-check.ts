import type { VizTestKit } from "../../testkit.ts";
import type { VizFrame } from "../../types.ts";

/**
 * Test helper for the linked sims (used by their .test.ts files only; the leading "_" keeps it out of the registry):
 * in every frame the vars table must name the same node for a pointer as the badge drawn on the graph.
 */

/** Short badge names, for when several pointers share a node (see badgeText in _linked.ts). */
const SHORT: Record<string, string> = { head: "hd", tail: "tl", front: "frt", back: "bk", top: "top" };

export function checkVarsMatchBadges(t: VizTestKit, frames: VizFrame[], names: string[], what: string): void {
  frames.forEach((f, i) => {
    if (!f.graph) return;
    for (const name of names) {
      const shown = f.vars?.[name];
      if (shown === undefined || shown === "(not kept)") continue;
      const at = Object.entries(f.graph.badges ?? {}).find(([, b]) => b.split(",").some((x) => x === name || x === SHORT[name]));
      if (!at) continue; // cut to one letter, or nowhere to draw it (the ring has no null node)
      const label = f.graph.nodes?.find((n) => n.id === at[0])?.label;
      t.equal(String(shown).split(" ")[0], label, `${what}, frame ${i}: vars ${name} agrees with its badge`);
    }
  });
}
