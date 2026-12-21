import React from "react";
import { firstFrame } from "@/lib/viz/run";
import { simsByCategory } from "@/lib/viz/registry";
import type { HubSection } from "./VizHub";
import { VizThumb } from "./VizThumb";

/** Server only: the hub's sections with each card's thumbnail drawn from the sim's first frame. */
export function hubSections(): HubSection[] {
  return simsByCategory().map((c) => ({
    id: c.id,
    title: c.title,
    blurb: c.blurb,
    cards: c.sims.map((s) => ({
      slug: s.slug,
      title: s.title,
      summary: s.summary,
      kind: s.kind,
      haystack: [s.title, s.summary, s.slug, c.title, ...(s.keywords ?? [])].join(" ").toLowerCase(),
      thumb: <VizThumb frame={firstFrame(s)} />,
    })),
  }));
}
