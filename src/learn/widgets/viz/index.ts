import type { WidgetRegistry } from "@/learn/widget";
import { checkVizLab } from "@/lib/viz/goals";
import { VizLabWidget } from "./VizLabWidget";

/** The Visual Lab inside lessons. */
export const VIZ_WIDGETS: WidgetRegistry = {
  "viz-lab": { Component: VizLabWidget, check: checkVizLab },
};
