import React from "react";
import { Activity, Atom, Binary, Bot, Boxes, CalendarClock, CircuitBoard, Code, Cpu, Database, Gauge, Layers, LifeBuoy, ListTree, MemoryStick, Microchip, Network, Package, Puzzle, Rocket, Rows3, Server, ShieldCheck, SquareTerminal, Table2, TrafficCone, Warehouse, Workflow, Zap, type LucideIcon } from "lucide-react";

const ICONS: Record<string, LucideIcon> = {
  binary: Binary,
  cpu: Cpu,
  code: Code,
  boxes: Boxes,
  puzzle: Puzzle,
  circuit: CircuitBoard,
  microchip: Microchip,
  memory: MemoryStick,
  terminal: SquareTerminal,
  network: Network,
  tree: ListTree,
  database: Database,
  gauge: Gauge,
  rocket: Rocket,
  activity: Activity,
  lifebuoy: LifeBuoy,
  cone: TrafficCone,
  shield: ShieldCheck,
  bot: Bot,
  zap: Zap,
  package: Package,
  atom: Atom,
  workflow: Workflow,
  table: Table2,
  warehouse: Warehouse,
  server: Server,
  rows: Rows3,
  calendar: CalendarClock,
  layers: Layers,
};

export function ModuleIcon({ icon, className = "h-5 w-5" }: { icon: string; className?: string }) {
  const Icon = ICONS[icon] ?? Binary;
  return <Icon className={className} aria-hidden />;
}
