import type { WidgetDef, WidgetRegistry } from "@/learn/widget";
import { BITS_WIDGETS } from "./bits";
import { PROGRAMS_WIDGETS } from "./programs";
import { OOP_WIDGETS } from "./oop";
import { PATTERNS_WIDGETS } from "./patterns";
import { COMPUTER_WIDGETS } from "./computer";
import { ASM_WIDGETS } from "./asm";
import { CMEM_WIDGETS } from "./cmem";
import { UNIX_WIDGETS } from "./unix";
import { NET_WIDGETS } from "./net";
import { DSA_WIDGETS } from "./dsa";
import { RELIABILITY_WIDGETS } from "./reliability";
import { TRAFFIC_WIDGETS } from "./traffic";
import { CACHE_WIDGETS } from "./caching";
import { DATA_WIDGETS } from "./data";
import { SHIP_WIDGETS } from "./ship";
import { OBS_WIDGETS } from "./obs";
import { SECURITY_WIDGETS } from "./security";
import { AI_WIDGETS } from "./ai";
import { CPUARCH_WIDGETS } from "./cpuarch";
import { MEMSYS_WIDGETS } from "./memsys";
import { GPU_WIDGETS } from "./gpu";
import { CIRC_WIDGETS } from "./circ";
import { ANALOG_WIDGETS } from "./analog";
import { DIGI_WIDGETS } from "./digi";
import { PCB_WIDGETS } from "./pcb";
import { EMB_WIDGETS } from "./emb";
import { PROD_WIDGETS } from "./prod";
import { SEMI_WIDGETS } from "./semi";
import { CHIP_WIDGETS } from "./chip";
import { EXPLAIN_WIDGETS } from "./explain";
import { IV_WIDGETS } from "./iv";
import { VIZ_WIDGETS } from "./viz";

/** Every widget a concept lesson can use, keyed by WidgetSpec.type. One registry per module. */
export const WIDGETS: WidgetRegistry = {
  ...BITS_WIDGETS,
  ...COMPUTER_WIDGETS,
  ...ASM_WIDGETS,
  ...CMEM_WIDGETS,
  ...UNIX_WIDGETS,
  ...NET_WIDGETS,
  ...PROGRAMS_WIDGETS,
  ...DSA_WIDGETS,
  ...OOP_WIDGETS,
  ...PATTERNS_WIDGETS,
  ...RELIABILITY_WIDGETS,
  ...TRAFFIC_WIDGETS,
  ...CACHE_WIDGETS,
  ...DATA_WIDGETS,
  ...SHIP_WIDGETS,
  ...OBS_WIDGETS,
  ...SECURITY_WIDGETS,
  ...AI_WIDGETS,
  ...CPUARCH_WIDGETS,
  ...MEMSYS_WIDGETS,
  ...GPU_WIDGETS,
  ...CIRC_WIDGETS,
  ...ANALOG_WIDGETS,
  ...DIGI_WIDGETS,
  ...PCB_WIDGETS,
  ...EMB_WIDGETS,
  ...PROD_WIDGETS,
  ...SEMI_WIDGETS,
  ...CHIP_WIDGETS,
  ...EXPLAIN_WIDGETS,
  ...IV_WIDGETS,
  ...VIZ_WIDGETS,
};

export function getWidget(type: string): WidgetDef | undefined {
  return WIDGETS[type];
}
