import { tagsFor, type Lane, type LaneItem, type TraceLanes } from "../../../../learn/widgets/iv/model.ts";
import { keyHash, keyHashText, recordsInput } from "../../input.ts";
import { defineSim, type Rng, type VizFrame, type VizInput, type VizOp, type VizQuestion, type VizRecord } from "../../types.ts";
import { listed, plural, short } from "./_spark.ts";

/**
 * Data skew: keys of different sizes are hashed to shuffle partitions, one task reads each partition, and the stage ends
 * when the slowest task does. Two cures: salting (cut the hot key itself into parts with different hashes) and the split
 * that adaptive query execution does for joins (cut the big partition), with Spark's own default limits.
 */

/** Megabytes a task gets through per second. Illustrative: the shape of the picture does not depend on it. */
const RATE = 10;
/** Spark 4 defaults of spark.sql.adaptive: skewJoin.skewedPartitionFactor, …ThresholdInBytes, advisoryPartitionSizeInBytes. */
const FACTOR = 5;
const THRESHOLD_MB = 256;
const ADVISORY_MB = 64;
/** A last piece smaller than this share of the target is merged into the one before it (ShufflePartitionsUtil). */
const SMALL_PIECE = 0.2;

interface Chunk {
  id: string;
  /** The key it came from, for the colour. */
  key: string;
  /** What is hashed: the key, or the key with its salt. */
  name: string;
  mb: number;
  from?: string;
}

export interface DataSkewState {
  keys: VizRecord[];
}

interface Task {
  id: string;
  label: string;
  mb: number;
  part: number;
  core: number;
  start: number;
  end: number;
}

// ── the algorithm, without frames ──

const target = (name: string, parts: number) => keyHash(name) % parts;
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const median = (xs: number[]) => {
  const s = xs.slice().sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};
const sizesOf = (chunks: Chunk[], parts: number) => Array.from({ length: parts }, (_, p) => sum(chunks.filter((c) => target(c.name, parts) === p).map((c) => c.mb)));
const chunksOf = (keys: VizRecord[]): Chunk[] => keys.map((r) => ({ id: r.id, key: r.key, name: r.key, mb: r.value }));

/** The limit above which AQE calls a partition skewed, and the size it aims for when it cuts one. */
function aqeLimits(sizes: number[]) {
  const limit = Math.max(THRESHOLD_MB, FACTOR * median(sizes));
  const normal = sizes.filter((s) => s <= limit);
  return { limit, aim: Math.max(ADVISORY_MB, normal.length ? sum(normal) / normal.length : 0) };
}

/** Cuts a partition into pieces of `aim` MB; a small rest joins the last piece. */
function cut(mb: number, aim: number): number[] {
  const out: number[] = [];
  let left = mb;
  while (left > aim + 1e-6) {
    out.push(aim);
    left -= aim;
  }
  if (out.length && left < SMALL_PIECE * aim) out[out.length - 1] += left;
  else out.push(left);
  return out;
}

/** Tasks start in order, each on the core that is free first (the lowest number wins a tie). Empty partitions take no time. */
function schedule(todo: { label: string; mb: number; part: number }[], cores: number): Task[] {
  const free = new Array<number>(cores).fill(0);
  return todo
    .filter((t) => t.mb > 0)
    .map((t, i) => {
      let core = 0;
      for (let c = 1; c < cores; c++) if (free[c] < free[core] - 1e-9) core = c;
      const start = free[core];
      free[core] = start + t.mb / RATE;
      return { ...t, id: `t${i}`, core, start, end: free[core] };
    });
}

const plainTasks = (sizes: number[]) => sizes.map((mb, p) => ({ label: `P${p}`, mb, part: p }));
const endOf = (tasks: Task[]) => Math.max(...tasks.map((t) => t.end));

// ── frames ──

function view(s: DataSkewState): VizFrame {
  const tags = tagsFor(s.keys.map((r) => r.key));
  return {
    lanes: { lanes: [{ id: "keys", label: "Rows per key, in MB", items: s.keys.map((r) => ({ id: r.id, label: `${r.key}:${r.value}`, tag: tags[r.key] })) }] },
    note: `${plural(s.keys.length, "key")}, ${sum(s.keys.map((r) => r.value))} MB in total. All rows of one key go to one shuffle partition.`,
  };
}

function runStage(s: DataSkewState, parts: number, cores: number, how: "plain" | "salt" | "aqe", salts = 1) {
  const tags = tagsFor(s.keys.map((r) => r.key));
  const frames: VizFrame[] = [];
  const total = sum(s.keys.map((r) => r.value));
  let waiting = chunksOf(s.keys);
  const placed: Chunk[] = [];
  const L = how === "salt" ? { hash: 3, tasks: 4 } : { hash: 2, tasks: how === "aqe" ? 6 : 3 };

  const item = (c: Chunk): LaneItem => ({ id: c.id, label: `${c.name}:${short(c.mb)}`, tag: tags[c.key], ...(c.from ? { from: c.from } : {}) });
  const picture = (marks: Partial<TraceLanes>): TraceLanes => {
    const sizes = sizesOf(placed, parts);
    return {
      lanes: [
        { id: "keys", label: "Keys", sub: "MB", items: waiting.map(item) },
        ...sizes.map((_, p): Lane => ({ id: `p${p}`, label: `P${p}`, items: placed.filter((c) => target(c.name, parts) === p).map(item) })),
      ],
      ...marks,
      badges: { ...Object.fromEntries(sizes.flatMap((mb, p) => (mb > 0 ? [[`p${p}`, `${short(mb)} MB`]] : []))), ...marks.badges },
    };
  };
  const show = (note: string, marks: Partial<TraceLanes> = {}, extra: Partial<VizFrame> = {}) => frames.push({ lanes: picture(marks), note, ...extra });

  // 1. keys to partitions
  show(`${plural(s.keys.length, "key")} to spread over ${parts} shuffle partitions. The hash looks at the key, never at how many rows it has.`, {}, { line: 1 });
  if (how === "salt") {
    const hot = waiting.reduce((a, b) => (b.mb > a.mb ? b : a));
    show(`**${hot.key}** is the biggest key, ${hot.mb} MB. Salting gives each of its rows one of ${salts} endings.`, { roles: { compare: [hot.id] } }, { line: 1 });
    waiting = waiting.flatMap((c) => (c === hot ? Array.from({ length: salts }, (_, i): Chunk => ({ id: `${c.id}-${i}`, key: c.key, name: `${c.key}${i}`, mb: c.mb / salts, from: c.id })) : [c]));
    show(`One key became ${salts} keys of ${short(hot.mb / salts)} MB. For a join, the matching rows of the other table are copied once per ending.`, { roles: { swap: waiting.filter((c) => c.key === hot.key).map((c) => c.id) } }, { line: 2 });
  }
  while (waiting.length) {
    const c = waiting[0];
    const p = target(c.name, parts);
    waiting = waiting.slice(1);
    placed.push(c);
    show(`hash(${c.name}) = ${keyHashText(c.name)} = ${keyHash(c.name)}, and ${keyHash(c.name)} % ${parts} = ${p}. All ${short(c.mb)} MB of **${c.name}** go to P${p}.`, { roles: { swap: [c.id] }, active: [`p${p}`] }, { line: L.hash });
  }
  const sizes = sizesOf(placed, parts);
  const biggest = Math.max(...sizes);
  const empty = sizes.filter((x) => x === 0).length;
  const big = sizes.indexOf(biggest);
  show(`The partitions hold ${listed(sizes.map((x) => short(x)))} MB. ${empty ? `${plural(empty, "partition is", "partitions are")} empty. ` : ""}P${big} is the biggest.`, { roles: { compare: [`p${big}`] } }, { line: L.hash });

  // 2. AQE looks at the sizes
  let todo = plainTasks(sizes);
  let split = 0;
  if (how === "aqe") {
    const mid = median(sizes);
    const { limit, aim } = aqeLimits(sizes);
    const skewed = sizes.flatMap((mb, p) => (mb > limit ? [p] : []));
    split = skewed.length;
    show(`Before the join runs, AQE reads the sizes. The median is ${short(mid)} MB, so a partition counts as skewed above ${FACTOR} × ${short(mid)} = ${short(FACTOR * mid)} MB, and never below ${THRESHOLD_MB} MB.`, {}, { line: 3 });
    if (skewed.length) {
      todo = sizes.flatMap((mb, p) => (skewed.includes(p) ? cut(mb, aim).map((piece, i) => ({ label: `P${p}${"abcdefghijklmnopqrstuvwxyz"[i]}`, mb: piece, part: p })) : [{ label: `P${p}`, mb, part: p }]));
      show(`${listed(skewed.map((p) => `P${p}`))} ${skewed.length === 1 ? "is" : "are"} above ${short(limit)} MB. AQE cuts ${skewed.length === 1 ? "it" : "them"} into pieces of about ${short(aim)} MB: ${listed(skewed.map((p) => `${cut(sizes[p], aim).length} tasks for P${p}`))}.`, { roles: { found: skewed.map((p) => `p${p}`) } }, { line: 4 });
    } else {
      show(`No partition is above ${short(limit)} MB, so AQE does not split anything. ${biggest > 2 * mid ? "The stage can still be lopsided." : "The sizes are fine as they are."}`, { roles: { compare: [`p${big}`] } }, { line: 4 });
    }
  }

  // 3. the tasks on the cores
  const tasks = schedule(todo, cores);
  const end = endOf(tasks);
  const axisTo = Math.max(10, Math.ceil(end / 10) * 10);
  const tagOf = (part: number) => {
    const keys = [...new Set(placed.filter((c) => target(c.name, parts) === part).map((c) => c.key))];
    return keys.length === 1 ? tags[keys[0]] : undefined;
  };
  const timeline = (n: number, marks: Partial<TraceLanes>): TraceLanes => ({
    axis: { from: 0, to: axisTo, unit: "s" },
    lanes: Array.from({ length: cores }, (_, c): Lane => ({
      id: `c${c}`,
      label: `Core ${c}`,
      items: tasks.slice(0, n).filter((t) => t.core === c).map((t): LaneItem => ({ id: t.id, label: t.label, tag: tagOf(t.part), at: t.start, len: t.end - t.start })),
    })),
    ...marks,
  });
  const show2 = (n: number, note: string, marks: Partial<TraceLanes> = {}, extra: Partial<VizFrame> = {}) => frames.push({ lanes: timeline(n, marks), note, ...extra });
  const first = tasks.filter((t) => t.start === 0).length;
  show2(first, `One task per ${split ? "partition or piece" : "partition"}, one task per core at a time. At ${RATE} MB a second, ${first === 1 ? "one task starts" : `${first} tasks start`} at once.`, { roles: { swap: tasks.slice(0, first).map((t) => t.id) } }, { line: L.tasks });
  for (let i = first; i < tasks.length; i++) {
    const t = tasks[i];
    show2(i + 1, `Core ${t.core} is free at ${short(t.start)} s and takes ${t.label}: ${short(t.mb)} MB, so ${short(t.end - t.start)} s.`, { roles: { swap: [t.id] } }, { line: L.tasks });
  }
  const last = tasks.reduce((a, b) => (b.end > a.end + 1e-9 ? b : a));
  const busy = total / RATE / (cores * end);
  const ideal = total / RATE / cores;
  const bad = end > 1.5 * ideal && last.end - last.start > ideal;
  show2(
    tasks.length,
    `The stage ends at ${short(end)} s, when ${last.label} does. ${bad ? `The other cores wait for it: only ${Math.round(busy * 100)}% of the core time was used.` : `The cores were busy ${Math.round(busy * 100)}% of the time.`}`,
    { roles: bad ? { removed: [last.id], sorted: tasks.filter((t) => t !== last).map((t) => t.id) } : { sorted: tasks.map((t) => t.id) }, markers: [{ at: end, label: "stage ends" }] },
    { vars: { "stage time": `${short(end)} s`, "cores busy": `${Math.round(busy * 100)}%`, tasks: tasks.length } },
  );
  return { frames, end, tasks };
}

// ── input and practice ──

const NAMES = ["arena", "club", "hall", "park", "zoo", "dome"];
const base = recordsInput({
  label: "Rows per key (key:MB)",
  minLen: 1,
  maxLen: 6,
  min: 10,
  max: 800,
  maxKeys: 6,
  maxKeyLen: 5,
  randomKeys: NAMES,
  default: "arena:640, club:60, hall:70, park:40, zoo:80, dome:50",
  presets: [
    { label: "No skew", text: "arena:90, club:60, hall:70, park:40, zoo:80, dome:50" },
    { label: "Too small for AQE", text: "arena:240, club:20, hall:30, park:20, zoo:40, dome:10" },
    { label: "Two hot keys", text: "arena:600, club:20, hall:30, park:20, zoo:500, dome:10" },
    { label: "Everything is one key", text: "arena:640" },
  ],
});
/** Each key once (its size is the whole key), and random inputs that usually have one hot key. */
const input: VizInput<VizRecord[]> = {
  ...base,
  random(rng) {
    const keys = rng.shuffle(NAMES).slice(0, rng.int(4, 6));
    const hot = rng.chance(0.8) ? rng.pick(keys) : "";
    return keys.map((k) => `${k}:${10 * (k === hot ? rng.int(30, 80) : rng.int(2, 12))}`).join(", ");
  },
  parse(text) {
    const out = base.parse(text);
    if (!out.ok) return out;
    const twice = out.value.find((r, i) => out.value.some((x, j) => j < i && x.key === r.key));
    return twice ? { ok: false, error: `“${twice.key}” is listed twice. Write each key once, with all of its MB.` } : out;
  },
};

const partsParam = { id: "parts", label: "Shuffle partitions", kind: "choice" as const, options: ["4", "6", "8"].map((v) => ({ value: v, label: v })), default: "4" };
const coresParam = { id: "cores", label: "Cores", kind: "choice" as const, options: ["3", "4", "6"].map((v) => ({ value: v, label: v })), default: "4" };
const op = (id: "plain" | "salt" | "aqe", label: string): VizOp<DataSkewState> => ({
  id,
  label,
  params: [partsParam, coresParam, ...(id === "salt" ? [{ id: "salts", label: "Salts", kind: "choice" as const, options: ["2", "4", "8"].map((v) => ({ value: v, label: v })), default: "4" }] : [])],
  run(s, p) {
    const { frames, end } = runStage(s, Number(p.parts), Number(p.cores), id, id === "salt" ? Number(p.salts) : 1);
    return { frames, state: s, result: `stage takes ${short(end)} s` };
  },
});

/** Partition sizes for a question: mostly even, one of them big. */
function questionSizes(rng: Rng, n: number, hot: number, lo = 4, hi = 12): number[] {
  const sizes = Array.from({ length: n }, () => 10 * rng.int(lo, hi));
  sizes[rng.int(0, n - 1)] = hot;
  return sizes;
}
const sizeLanes = (sizes: number[]): TraceLanes => ({
  lanes: sizes.map((mb, p): Lane => ({ id: `p${p}`, label: `P${p}`, items: [{ id: `b${p}`, label: `${mb} MB` }] })),
});

export default defineSim<DataSkewState, VizRecord[]>({
  slug: "data-skew",
  title: "Data skew",
  category: "data-systems",
  summary: "Watch one hot key hold up a whole stage, then fix it with salting or an adaptive split.",
  intro:
    "Ticket scans are grouped by venue. `arena:640` means the arena has 640 MB of rows. Every row of a venue goes to the shuffle partition its key hashes to, and one task reads each partition. The stage is only over when the **last** task is, so one crowded partition makes everybody wait. That is **data skew**, and the slow task is a **straggler**.\n\nTry more partitions first: it does not help, because a single key is never divided. **Salting** adds an ending to the hot key (`arena0`, `arena1`…), so its rows hash to different partitions. **AQE**, Spark's adaptive query execution, can cut a skewed partition by itself. It does that for joins, with the limits shown here, which are Spark's defaults.\n\nSpeeds are made up (10 MB a second). Left out: AQE also merges small partitions, and copying the other side of the join takes time too.",
  kind: "algorithm",
  keywords: ["skew", "straggler", "salting", "aqe", "adaptive query execution", "hot key", "spark", "partition", "stage"],
  complexity: [
    { label: "Stage time", value: "≥ biggest partition", note: "More cores or more partitions cannot beat the largest single key." },
    { label: "Salted key", value: "size ÷ salts", note: "The price: a second aggregation, or salts copies of the other join side." },
    { label: "AQE calls it skewed", value: "> 256 MB and > 5 × median", note: "Both must hold. Then it aims for pieces of 64 MB or the average normal partition." },
  ],
  input,
  init: (keys) => ({ keys }),
  view,
  ops: [op("plain", "Run as it is"), op("salt", "Salt the hot key"), op("aqe", "Let AQE split")],
  code: {
    plain: ["for each key:", "  its rows go to partition hash(key) % n", "one task per partition, on the next free core"],
    salt: ["pick the hot key", "add a number from 0 to salts - 1 to each of its rows", "rows go to partition hash(key + salt) % n", "one task per partition, on the next free core"],
    aqe: ["for each key:", "  its rows go to partition hash(key) % n", "limit = max(256 MB, 5 * median size)", "cut every partition above the limit", "  into pieces of max(64 MB, average normal size)", "one task per partition or piece"],
  },
  practice: [
    {
      id: "stage-end",
      label: "When the stage ends",
      generate(rng, d): VizQuestion {
        const cores = d === 1 ? 2 : 3;
        const sizes = questionSizes(rng, d === 1 ? 3 : d === 2 ? 4 : 6, 10 * rng.int(20, 60));
        const tasks = schedule(plainTasks(sizes), cores);
        const end = endOf(tasks);
        return {
          kind: "number",
          prompt: `${cores} cores, ${RATE} MB a second each. Tasks start in the order P0, P1, …, always on the core that is free first. After how many seconds does the stage end?`,
          answer: Math.round(end),
          explanation: `Core by core: ${Array.from({ length: cores }, (_, c) => tasks.filter((t) => t.core === c)).map((ts, c) => `Core ${c} runs ${ts.map((t) => t.label).join(", ") || "nothing"} until ${short(ts.length ? ts[ts.length - 1].end : 0)} s`).join("; ")}. The last one decides: ${short(end)} s.`,
          frame: { lanes: sizeLanes(sizes), note: `${sizes.length} shuffle partitions, one task each.` },
          data: { sizes, cores },
        };
      },
    },
    {
      id: "aqe-splits",
      label: "Would AQE split it",
      generate(rng, d): VizQuestion {
        const n = d === 3 ? 6 : 5;
        // the straggler that AQE leaves alone, far above the median but under 256 MB, needs small neighbours
        const sizes = rng.chance(0.3) ? questionSizes(rng, n, 10 * rng.int(18, 25), 1, 3) : questionSizes(rng, n, 10 * rng.pick(d === 1 ? [15, 20, 70, 80] : [22, 25, 28, 30, 38, 45, 60, 70]));
        const biggest = Math.max(...sizes);
        const mid = median(sizes);
        const overFactor = biggest > FACTOR * mid;
        const overBytes = biggest > THRESHOLD_MB;
        const answer = overFactor && overBytes ? 0 : overFactor ? 1 : overBytes ? 2 : 3;
        return {
          kind: "choice",
          prompt: "A join is about to read these partitions. AQE's defaults call a partition skewed when it is bigger than **5 × the median** and bigger than **256 MB**. What happens to the biggest one?",
          options: ["Both are true: it is split", "Over 5 × the median, but not over 256 MB: left alone", "Over 256 MB, but not over 5 × the median: left alone", "Neither is true: left alone"],
          answer,
          explanation: `The median is ${short(mid)} MB, and 5 × ${short(mid)} = ${short(FACTOR * mid)}. The biggest partition has ${biggest} MB: ${overFactor ? "above" : "not above"} that, and ${overBytes ? "above" : "not above"} 256.`,
          frame: { lanes: sizeLanes(sizes), note: `${n} shuffle partitions of one side of the join.` },
          data: { sizes },
        };
      },
    },
    {
      id: "salt-size",
      label: "The hot key after salting",
      generate(rng, d): VizQuestion {
        const salts = d === 1 ? rng.pick([2, 4]) : rng.pick([4, 5, 8]);
        const part = 10 * rng.int(4, d === 1 ? 12 : 25);
        const hot = part * salts;
        const others = Array.from({ length: d + 1 }, () => 10 * rng.int(3, 9));
        const ask = d === 3 ? "copies" : "size";
        const rows = rng.int(2, 9);
        return ask === "size"
          ? {
              kind: "number",
              prompt: `The key **arena** has ${hot} MB, the other keys have ${listed(others.map(String))} MB. You salt arena with ${salts} salts. How many MB does each salted key get, if the rows spread evenly?`,
              answer: part,
              explanation: `${hot} ÷ ${salts} = ${part} MB. Only the salted key shrinks. The others keep their size, because their rows still have to meet.`,
              data: { hot, salts, ask, rows },
            }
          : {
              kind: "number",
              prompt: `You salt the big side of a join with ${salts} salts on **every** row. The small side has ${rows * 100} rows. How many rows must the small side have after it is prepared?`,
              answer: rows * 100 * salts,
              explanation: `A big row can carry any of the ${salts} salts, so each small row is needed once per salt: ${rows * 100} × ${salts} = ${rows * 100 * salts}. That is why you salt only the hot keys, and with a small number.`,
              data: { hot, salts, ask, rows },
            };
      },
    },
  ],
});
