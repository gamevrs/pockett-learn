import { SIM_LOADERS } from "./sims/loaders.gen.ts";
import type { AnySim } from "./types.ts";

/** Client-side: load one simulator's module on demand. The promise is cached so React's `use` sees the same one. */
const cache = new Map<string, Promise<AnySim | null>>();

export function loadSim(slug: string): Promise<AnySim | null> {
  let p = cache.get(slug);
  if (!p) {
    const loader = SIM_LOADERS[slug];
    p = loader ? loader().then((m) => m.default) : Promise.resolve(null);
    cache.set(slug, p);
  }
  return p;
}

export function hasSim(slug: string): boolean {
  return slug in SIM_LOADERS;
}
