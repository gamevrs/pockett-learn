import { SIMS } from "./sims/index.gen.ts";
import { VIZ_CATEGORIES } from "./categories.ts";
import type { AnySim } from "./types.ts";

/**
 * Server-side access to every simulator (static imports: fine on the server, too heavy for the browser, which uses
 * loadSim in load.ts). The list itself is generated: see scripts/gen-viz-index.mjs.
 */

export { SIMS };

export function getSim(slug: string): AnySim | undefined {
  return SIMS.find((s) => s.slug === slug);
}

/** Categories that have at least one sim, in hub order, each with its sims sorted by title. */
export function simsByCategory() {
  return VIZ_CATEGORIES.map((c) => ({ ...c, sims: SIMS.filter((s) => s.category === c.id).sort((a, b) => a.title.localeCompare(b.title)) })).filter((c) => c.sims.length > 0);
}
