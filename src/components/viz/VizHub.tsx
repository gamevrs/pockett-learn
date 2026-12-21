"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Search } from "lucide-react";

export interface HubCard {
  slug: string;
  title: string;
  summary: string;
  kind: "structure" | "algorithm";
  /** Lowercased text the search matches: title, summary, keywords, category. */
  haystack: string;
  thumb: React.ReactNode;
}

export interface HubSection {
  id: string;
  title: string;
  blurb: string;
  cards: HubCard[];
}

/** The hub's search box and category sections. Cards link to `${base}/<slug>`. */
export function VizHub({ sections, base }: { sections: HubSection[]; base: string }) {
  const [q, setQ] = useState("");
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = sections.map((s) => ({ ...s, cards: s.cards.filter((c) => words.every((w) => c.haystack.includes(w))) })).filter((s) => s.cards.length > 0);
  const total = sections.reduce((n, s) => n + s.cards.length, 0);
  return (
    <div>
      <label className="relative block max-w-md">
        <span className="sr-only">Search simulators</span>
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-3" aria-hidden />
        <input className="input !h-11 !rounded-full !pl-10" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search ${total} simulators`} autoComplete="off" />
      </label>
      {shown.length === 0 && <p className="mt-10 text-ink-2">Nothing matches “{q}”. Try a structure or an algorithm name, like heap or Dijkstra.</p>}
      {shown.map((s) => (
        <section key={s.id} id={s.id} className="mt-12 scroll-mt-24" aria-labelledby={`cat-${s.id}`}>
          <div className="max-w-2xl">
            <h2 id={`cat-${s.id}`} className="font-display text-[1.75rem]">
              {s.title}
            </h2>
            <p className="mt-1 text-ink-2">{s.blurb}</p>
          </div>
          <ul className="mt-5 grid grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {s.cards.map((c) => (
              <li key={c.slug}>
                <Link href={`${base}/${c.slug}`} prefetch={false} className="pop-card group flex h-full flex-col overflow-hidden" data-viz-card={c.slug}>
                  <div className="border-b border-line bg-surface-2 px-4 py-3">{c.thumb}</div>
                  <div className="flex flex-1 flex-col p-4">
                    <div className="flex items-start justify-between gap-3">
                      <h3 className="font-semibold tracking-tight text-ink group-hover:underline">{c.title}</h3>
                      <span className="chip shrink-0">{c.kind === "structure" ? "Structure" : "Algorithm"}</span>
                    </div>
                    <p className="mt-1 text-sm leading-relaxed text-ink-2">{c.summary}</p>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
