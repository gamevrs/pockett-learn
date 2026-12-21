"use client";

import React, { Suspense, use } from "react";
import { loadSim } from "@/lib/viz/load";
import { VizPlayer } from "./VizPlayer";

type PlayerProps = Omit<React.ComponentProps<typeof VizPlayer>, "sim">;

function Loaded({ slug, ...rest }: PlayerProps & { slug: string }) {
  const sim = use(loadSim(slug));
  if (!sim) return <p className="rounded-xl border border-dashed border-[var(--line-strong)] p-4 text-sm text-ink-3">The simulator “{slug}” isn&apos;t available.</p>;
  return <VizPlayer sim={sim} {...rest} />;
}

/** A Visual Lab player for a sim slug: loads just that sim's code, with a quiet placeholder while it arrives. */
export function VizLab(props: PlayerProps & { slug: string }) {
  return (
    <Suspense fallback={<VizSkeleton />}>
      <Loaded {...props} />
    </Suspense>
  );
}

export function VizSkeleton() {
  return (
    <div className="grid gap-4" aria-busy="true" aria-label="Loading the simulator">
      <div className="h-10 w-48 rounded-full bg-surface-2" />
      <div className="h-72 rounded-2xl border border-line bg-surface" />
    </div>
  );
}
