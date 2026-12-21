import React, { Suspense } from "react";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { SimDetails } from "@/components/viz/SimDetails";
import { VizLab, VizSkeleton } from "@/components/viz/VizLab";
import { SIMS, getSim } from "@/lib/viz/registry";

/** One simulator for the phone app's web view: the same player as /visualize/<slug>, without the site's chrome. */
interface PageProps {
  params: Promise<{ slug: string }>;
}

export function generateStaticParams() {
  return SIMS.map((s) => ({ slug: s.slug }));
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  return { title: getSim(slug)?.title ?? "Simulator not found" };
}

async function Sim({ params }: PageProps) {
  const { slug } = await params;
  const sim = getSim(slug);
  if (!sim) notFound();
  return (
    <>
      <p className="mb-3 text-sm text-ink-2">{sim.summary}</p>
      <VizLab slug={sim.slug} />
      <SimDetails sim={sim} lessonBase="/embed/learn" />
    </>
  );
}

export default function EmbedSimPage({ params }: PageProps) {
  return (
    <div className="mx-auto max-w-6xl px-4 pb-10 pt-4">
      <Suspense fallback={<VizSkeleton />}>
        <Sim params={params} />
      </Suspense>
    </div>
  );
}
