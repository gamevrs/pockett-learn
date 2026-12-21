import React from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Prose } from "@/components/ui/Prose";
import { getConceptContext } from "@/content/foundations";
import { RELATED_LESSONS } from "@/lib/viz/related";
import type { AnySim } from "@/lib/viz/types";

/** Server: "What you're seeing", the complexity table and related lessons under a player. */
export function SimDetails({ sim, lessonBase = "/learn" }: { sim: AnySim; lessonBase?: string }) {
  const related = (RELATED_LESSONS[sim.slug] ?? []).map((id) => getConceptContext(id)).filter((c): c is NonNullable<typeof c> => Boolean(c));
  return (
    <div className="mt-10 grid gap-6 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
      <section className="card p-5 sm:p-6" aria-labelledby="viz-seeing">
        <h2 id="viz-seeing" className="text-lg font-semibold tracking-tight">
          What you&apos;re seeing
        </h2>
        <Prose source={sim.intro} className="mt-2 !text-[0.95rem] !leading-relaxed [&_p:first-child]:!mt-0" />
      </section>
      <div className="grid content-start gap-6">
        <section className="card overflow-hidden" aria-labelledby="viz-cost">
          <h2 id="viz-cost" className="px-5 pt-5 text-lg font-semibold tracking-tight">
            Complexity
          </h2>
          <table className="mt-3 w-full text-sm">
            <tbody>
              {sim.complexity.map((r) => (
                <tr key={r.label} className="border-t border-line align-top">
                  <th scope="row" className="w-[40%] px-5 py-2.5 text-left font-medium text-ink-2">
                    {r.label}
                  </th>
                  <td className="px-5 py-2.5">
                    <span className="font-mono font-semibold text-ink">{r.value}</span>
                    {r.note && <span className="mt-0.5 block text-xs leading-snug text-ink-3">{r.note}</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
        {related.length > 0 && (
          <section className="card p-5" aria-labelledby="viz-related">
            <h2 id="viz-related" className="text-lg font-semibold tracking-tight">
              Related lessons
            </h2>
            <ul className="mt-2 grid gap-1">
              {related.map((c) => (
                <li key={c.lesson.id}>
                  <Link href={`${lessonBase}/${c.lesson.id}`} prefetch={false} className="group flex min-h-11 items-center justify-between gap-3 rounded-lg px-2 py-1.5 text-sm hover:bg-surface-2">
                    <span>
                      <span className="block font-medium text-ink">{c.lesson.title}</span>
                      <span className="block text-xs text-ink-3">{c.module.title}</span>
                    </span>
                    <ArrowRight className="h-4 w-4 shrink-0 text-ink-3 group-hover:text-ink" />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}
