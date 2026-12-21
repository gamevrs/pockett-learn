import React, { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { ChevronLeft } from "lucide-react";
import { SimDetails } from "@/components/viz/SimDetails";
import { VizLab, VizSkeleton } from "@/components/viz/VizLab";
import { categoryTitle } from "@/lib/viz/categories";
import { SIMS, getSim } from "@/lib/viz/registry";

interface PageProps {
  params: Promise<{ slug: string }>;
}

export function generateStaticParams() {
  return SIMS.map((s) => ({ slug: s.slug }));
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const sim = getSim(slug);
  if (!sim) return { title: "Simulator not found" };
  return { title: `${sim.title} · Visual Lab`, description: sim.summary };
}

async function Sim({ params }: PageProps) {
  const { slug } = await params;
  const sim = getSim(slug);
  if (!sim) notFound();
  return (
    <>
      <header className="pb-6 pt-6 sm:pt-10">
        <Link href={`/visualize#${sim.category}`} className="inline-flex min-h-10 items-center gap-1 text-sm text-ink-3 hover:text-ink">
          <ChevronLeft className="h-4 w-4" /> Visual Lab · {categoryTitle(sim.category)}
        </Link>
        <h1 className="font-display mt-1 text-[2rem] leading-tight sm:text-[2.6rem]">{sim.title}</h1>
        <p className="mt-2 max-w-2xl text-ink-2">{sim.summary}</p>
      </header>
      <VizLab slug={sim.slug} />
      <SimDetails sim={sim} />
    </>
  );
}

export default function SimPage({ params }: PageProps) {
  return (
    <div className="mx-auto max-w-6xl px-4 pb-16 sm:px-6">
      <Suspense fallback={<div className="pt-24"><VizSkeleton /></div>}>
        <Sim params={params} />
      </Suspense>
    </div>
  );
}
