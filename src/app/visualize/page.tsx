import React from "react";
import type { Metadata } from "next";
import { VizHub } from "@/components/viz/VizHub";
import { hubSections } from "@/components/viz/hubData";

export const metadata: Metadata = {
  title: "Visual Lab",
  description: "Watch data structures, algorithms and data systems such as Spark shuffles and Kafka partitions run on your own input, step by step, then practise with questions generated from fresh runs.",
};

export default function VisualizePage() {
  const sections = hubSections();
  return (
    <div className="mx-auto max-w-6xl px-4 pb-20 sm:px-6">
      <section className="border-b border-line py-12 lg:py-16">
        <p className="eyebrow">Visual Lab</p>
        <h1 className="font-display mt-3 text-balance text-[2.5rem] sm:text-[3.25rem]">See algorithms run</h1>
        <p className="mt-4 max-w-2xl text-lg leading-relaxed text-ink-2">
          Pick a structure, an algorithm or a data system, type your own input and run it. Step forward and back through every move, with the pseudo-code line and a
          plain-language note for each step. Then switch to Practice for questions built from fresh random runs.
        </p>
      </section>
      <div className="pt-8">
        <VizHub sections={sections} base="/visualize" />
      </div>
    </div>
  );
}
