import React from "react";
import type { Metadata } from "next";
import { VizHub } from "@/components/viz/VizHub";
import { hubSections } from "@/components/viz/hubData";

export const metadata: Metadata = {
  title: "Visual Lab",
};

/** The Visual Lab hub for the phone app's web view: the search and the cards, no page heading (the app draws it). */
export default function EmbedVisualizePage() {
  return (
    <div className="mx-auto max-w-6xl px-4 pb-10 pt-4">
      <VizHub sections={hubSections()} base="/embed/visualize" />
    </div>
  );
}
