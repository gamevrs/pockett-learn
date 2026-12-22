import { numbersInput } from "../../input.ts";
import { defineSim, type VizFrame, type VizQuestion } from "../../types.ts";

/**
 * Array list (dynamic array): values sit in one block of cells, the first `size` of them in use. Adding at index i
 * shifts everything from i onwards one cell right; removing shifts the rest one cell left. When every cell is in use,
 * an add first moves everything into a new block twice as large, which is why appends are O(1) amortised.
 */

export interface ArrayListState {
  /** The backing array: `slots.length` is the capacity, cells from `size` on are null. */
  slots: (number | null)[];
  size: number;
}

const MIN_CAP = 4;
/** The largest backing array the lab draws (16 cells still fit a phone with a little scrolling). */
const MAX_CAP = 16;

/** The capacity a list of n values starts with: the smallest power of two that holds them, at least 4. */
export function startCapacity(n: number): number {
  let c = MIN_CAP;
  while (c < n) c *= 2;
  return c;
}

export function buildList(values: number[]): ArrayListState {
  const cap = startCapacity(values.length);
  return { slots: [...values, ...Array<null>(cap - values.length).fill(null)], size: values.length };
}

const live = (s: ArrayListState) => s.slots.slice(0, s.size) as number[];

/** Add without frames (practice and tests of the op's final state). */
function addPlain(s: ArrayListState, i: number, x: number): ArrayListState {
  let slots = s.slots.slice();
  if (s.size === slots.length) slots = [...slots, ...Array<null>(slots.length).fill(null)];
  for (let j = s.size - 1; j >= i; j--) slots[j + 1] = slots[j];
  slots[i] = x;
  return { slots, size: s.size + 1 };
}

function removePlain(s: ArrayListState, i: number): ArrayListState {
  const slots = s.slots.slice();
  for (let j = i + 1; j < s.size; j++) slots[j - 1] = slots[j];
  slots[s.size - 1] = null;
  return { slots, size: s.size - 1 };
}

const CODE = {
  add: [
    "add(i, x):",
    "  if size == capacity:",
    "    b = new array with 2 * capacity cells",
    "    copy a[0 .. size - 1] into b; a = b",
    "  for j = size - 1 down to i:",
    "    a[j + 1] = a[j]",
    "  a[i] = x",
    "  size = size + 1",
  ],
  remove: ["remove(i):", "  x = a[i]", "  for j = i + 1 to size - 1:", "    a[j - 1] = a[j]", "  a[size - 1] = empty", "  size = size - 1", "  return x"],
  get: ["get(i):", "  if i < 0 or i >= size: error", "  cell address = start + i * cell size", "  return a[i]"],
  find: ["find(x):", "  for i = 0 to size - 1:", "    if a[i] == x: return i", "  return -1"],
};

type Marks = { found?: number[]; removed?: number[]; swap?: number[]; compare?: number[]; pivot?: number[]; sorted?: number[] };

function frame(slots: (number | null)[], size: number, note: string, marks: Marks = {}, extra: Partial<VizFrame> = {}): VizFrame {
  return {
    array: slots.slice(),
    roles: marks,
    pointers: { size },
    vars: { size, capacity: slots.length },
    note,
    ...extra,
  };
}

const view = (s: ArrayListState): VizFrame =>
  frame(s.slots, s.size, s.size ? `${s.size} of ${s.slots.length} cells in use. The empty cells are spare room for later adds.` : `An empty list with room for ${s.slots.length} values.`);

/** The frames of add(i, x): an optional grow-and-copy, the shifts right, then the write. */
function addFrames(s: ArrayListState, i: number, x: number): VizFrame[] {
  const frames: VizFrame[] = [];
  let slots = s.slots.slice();
  const n = s.size;
  const where = i === 0 ? "the front" : i === n ? "the back" : `index ${i}`;
  frames.push(frame(slots, n, `Add ${x} at ${where}. ${n - i === 0 ? "Nothing sits at or after that index, so nothing has to move." : `${n - i} value${n - i === 1 ? "" : "s"} from index ${i} on must shift right first.`}`, {}, { line: 1 }));
  if (n === slots.length) {
    const old = slots;
    frames.push(frame(old, n, `All ${n} cells are full, so there is no room to shift into. Make a new array twice as big.`, {}, { line: 2 }));
    slots = Array<number | null>(old.length * 2).fill(null);
    frames.push(frame(slots, n, `A new array of ${slots.length} cells. The old values still have to be copied over, one by one.`, {}, { line: 3, vars: { size: n, capacity: slots.length, old: old.join(" ") } }));
    for (let j = 0; j < n; j++) {
      slots = slots.slice();
      slots[j] = old[j];
      frames.push(frame(slots, n, `Copy ${old[j]} into new cell ${j}.`, { swap: [j] }, { line: 4, vars: { size: n, capacity: slots.length, old: old.join(" ") } }));
    }
    frames.push(frame(slots, n, `Copied ${n} values. That cost O(n) once, but the next ${slots.length - n - 1} adds will find room straight away.`, {}, { line: 4 }));
  }
  for (let j = n - 1; j >= i; j--) {
    const v = slots[j];
    slots = slots.slice();
    slots[j + 1] = v;
    frames.push(frame(slots, n, `Move ${v} from index ${j} to ${j + 1}${j === i ? `: index ${i} is now free to overwrite` : ". Work from the back so nothing is overwritten before it moves"}.`, { swap: [j + 1], compare: j === i ? [] : [j] }, { line: 6 }));
  }
  slots = slots.slice();
  slots[i] = x;
  frames.push(frame(slots, n, `Write ${x} into index ${i}.`, { swap: [i] }, { line: 7 }));
  const grew = n === s.slots.length;
  const shifted = `${n - i} value${n - i === 1 ? "" : "s"} shifted${grew ? `, on top of the ${n} copies into the bigger array` : ""}`;
  const cost =
    n - i > 0
      ? `${shifted}. The nearer the front you add, the more there is to shift: O(n - i) for index i.`
      : grew
        ? `Nothing shifted, but this add copied all ${n} values into the bigger array: O(n) this time, O(1) amortised over many adds.`
        : "No value moved, so this add was O(1).";
  frames.push(frame(slots, n + 1, `Size is now ${n + 1}. ${cost}`, { sorted: [i] }, { line: 8 }));
  return frames;
}

function removeFrames(s: ArrayListState, i: number): VizFrame[] {
  const frames: VizFrame[] = [];
  let slots = s.slots.slice();
  const n = s.size;
  const x = slots[i] as number;
  frames.push(frame(slots, n, `Remove the value at index ${i}: ${x}. ${n - 1 - i === 0 ? "It is the last value, so nothing has to move." : `${n - 1 - i} value${n - 1 - i === 1 ? "" : "s"} after it must shift left to close the gap.`}`, { removed: [i] }, { line: 2 }));
  for (let j = i + 1; j < n; j++) {
    const v = slots[j];
    slots = slots.slice();
    slots[j - 1] = v;
    frames.push(frame(slots, n, `Move ${v} from index ${j} to ${j - 1}.${j === i + 1 ? ` That overwrites ${x}.` : ""}`, { swap: [j - 1], compare: [j] }, { line: 4 }));
  }
  slots = slots.slice();
  slots[n - 1] = null;
  frames.push(frame(slots, n, n - 1 === i ? `Clear cell ${i}: ${x} is gone.` : `Clear cell ${n - 1}: its value already moved one cell left.`, { swap: [n - 1] }, { line: 5 }));
  frames.push(frame(slots, n - 1, `Size is now ${n - 1}. The capacity stays ${slots.length}: the spare cell is kept for the next add.`, {}, { line: 6 }));
  return frames;
}

const list = (a: number[]) => a.join(", ");

// ── practice helpers ──

type PlainOp = { op: "add"; i: number; x: number } | { op: "remove"; i: number };
const opText = (o: PlainOp) => (o.op === "add" ? `add(${o.i}, ${o.x})` : `remove(${o.i})`);

function applyPlain(values: number[], ops: PlainOp[]): number[] {
  return ops.reduce((s, o) => (o.op === "add" ? addPlain(s, o.i, o.x) : removePlain(s, o.i)), buildList(values)).slots.filter((v): v is number => v !== null);
}

/** Total element copies (resize copies plus shifts) to append n values one by one to an empty list. */
function appendCopies(n: number) {
  let cap = MIN_CAP;
  let copies = 0;
  let grows = 0;
  for (let size = 0; size < n; size++) {
    if (size === cap) {
      copies += size;
      cap *= 2;
      grows++;
    }
  }
  return { cap, copies, grows };
}

export default defineSim<ArrayListState, number[]>({
  slug: "array-list",
  title: "Array list",
  category: "lists",
  summary: "Add and remove anywhere in a growable array, and watch shifts and capacity doubling.",
  intro:
    "An array list keeps its values side by side in one block of cells, so `get(i)` is a single address calculation. The **size** arrow marks the first unused cell; cells after it are spare capacity.\n\nAdding at an index shifts every later value one cell right, and removing shifts them back left, so work near the front costs O(n). When every cell is full, an add first copies everything into a new array **twice as big**. Filled cells were just **written**; outlined cells are about to move.",
  kind: "structure",
  keywords: ["dynamic array", "arraylist", "vector", "resize", "amortized", "capacity"],
  complexity: [
    { label: "Get / set by index", value: "O(1)", note: "One address calculation." },
    { label: "Add or remove at the back", value: "O(1) amortised", note: "A resize copies n values, but doubling makes resizes rare: n appends cost O(n) in total." },
    { label: "Add or remove at index i", value: "O(n - i)", note: "Every value after i shifts by one cell." },
    { label: "Find a value", value: "O(n)", note: "A scan from the front." },
    { label: "Space", value: "O(n)", note: `The array never shrinks: it stays under twice the largest size reached, with ${MIN_CAP} cells at least.` },
  ],
  input: numbersInput({
    label: "Starting values",
    minLen: 0,
    maxLen: 12,
    min: 0,
    max: 99,
    randomLen: [3, 8],
    default: "12, 7, 30, 4",
    presets: [
      { label: "Full: next add resizes", text: "12, 7, 30, 4" },
      { label: "Room to spare", text: "5, 18, 9, 21, 3" },
      { label: "One value", text: "42" },
      { label: "Duplicates", text: "8, 3, 8, 8, 1" },
      { label: "Empty list", text: "" },
    ],
  }),
  init: (values) => buildList(values),
  view,
  snapshot: (s) => live(s),
  ops: [
    {
      id: "add-back",
      label: "Add at back",
      params: [{ id: "x", label: "Value", kind: "number", min: 0, max: 99, default: 25 }],
      code: "add",
      run(s, p) {
        if (s.size >= MAX_CAP) return { frames: [], state: s, error: `This lab stops at ${MAX_CAP} values. Remove one first.` };
        return { frames: addFrames(s, s.size, p.x as number), state: addPlain(s, s.size, p.x as number), result: s.size === s.slots.length ? `added, grew to ${s.slots.length * 2}` : "added" };
      },
    },
    {
      id: "add-front",
      label: "Add at front",
      params: [{ id: "x", label: "Value", kind: "number", min: 0, max: 99, default: 25 }],
      code: "add",
      run(s, p) {
        if (s.size >= MAX_CAP) return { frames: [], state: s, error: `This lab stops at ${MAX_CAP} values. Remove one first.` };
        return { frames: addFrames(s, 0, p.x as number), state: addPlain(s, 0, p.x as number), result: s.size === s.slots.length ? `added, grew to ${s.slots.length * 2}` : `added, ${s.size} shifted` };
      },
    },
    {
      id: "add-at",
      label: "Add at index",
      params: [
        { id: "i", label: "Index", kind: "number", min: 0, max: MAX_CAP, default: (s) => Math.floor(s.size / 2) },
        { id: "x", label: "Value", kind: "number", min: 0, max: 99, default: 25 },
      ],
      code: "add",
      run(s, p) {
        const i = p.i as number;
        if (i > s.size) return { frames: [], state: s, error: `Index ${i} is past the end: use 0 to ${s.size}, so the values stay side by side.` };
        if (s.size >= MAX_CAP) return { frames: [], state: s, error: `This lab stops at ${MAX_CAP} values. Remove one first.` };
        return { frames: addFrames(s, i, p.x as number), state: addPlain(s, i, p.x as number), result: s.size === s.slots.length ? `added, grew to ${s.slots.length * 2}` : `added, ${s.size - i} shifted` };
      },
    },
    {
      id: "remove-back",
      label: "Remove at back",
      code: "remove",
      enabled: (s) => s.size > 0,
      run: (s) => ({ frames: removeFrames(s, s.size - 1), state: removePlain(s, s.size - 1), result: `removed ${s.slots[s.size - 1]}` }),
    },
    {
      id: "remove-front",
      label: "Remove at front",
      code: "remove",
      enabled: (s) => s.size > 0,
      run: (s) => ({ frames: removeFrames(s, 0), state: removePlain(s, 0), result: `removed ${s.slots[0]}, ${s.size - 1} shifted` }),
    },
    {
      id: "remove-at",
      label: "Remove at index",
      params: [{ id: "i", label: "Index", kind: "number", min: 0, max: MAX_CAP - 1, default: (s) => Math.max(0, Math.floor((s.size - 1) / 2)) }],
      code: "remove",
      enabled: (s) => s.size > 0,
      run(s, p) {
        const i = p.i as number;
        if (i >= s.size) return { frames: [], state: s, error: `Index ${i} is not in use: use 0 to ${s.size - 1}.` };
        return { frames: removeFrames(s, i), state: removePlain(s, i), result: `removed ${s.slots[i]}, ${s.size - 1 - i} shifted` };
      },
    },
    {
      id: "get",
      label: "Get",
      params: [{ id: "i", label: "Index", kind: "number", min: 0, max: MAX_CAP - 1, default: 0 }],
      enabled: (s) => s.size > 0,
      run(s, p) {
        const i = p.i as number;
        if (i >= s.size) {
          return { frames: [frame(s.slots, s.size, `Index ${i} is not below size ${s.size}, so get refuses: ${i < s.slots.length ? "that cell is spare capacity, not part of the list" : "there is no such cell"}.`, {}, { line: 2 })], state: s, result: "out of range" };
        }
        return {
          frames: [
            frame(s.slots, s.size, `Index ${i} is below size ${s.size}, so it is in range.`, {}, { line: 2 }),
            frame(s.slots, s.size, `Cell ${i} is ${i} cells after the start, so its address is computed directly. No other cell is looked at.`, { compare: [i] }, { line: 3 }),
            frame(s.slots, s.size, `get(${i}) = ${s.slots[i]}, in O(1) whatever the size.`, { found: [i] }, { line: 4 }),
          ],
          state: s,
          result: `get(${i}) = ${s.slots[i]}`,
        };
      },
    },
    {
      id: "find",
      label: "Find",
      params: [{ id: "x", label: "Value", kind: "number", min: 0, max: 99, default: (s) => (s.size ? (s.slots[s.size - 1] as number) : 7) }],
      enabled: (s) => s.size > 0,
      run(s, p) {
        const x = p.x as number;
        const frames: VizFrame[] = [];
        for (let i = 0; i < s.size; i++) {
          if (s.slots[i] === x) {
            frames.push(frame(s.slots, s.size, `a[${i}] is ${x}: found at index ${i} after ${i + 1} comparison${i ? "s" : ""}.`, { found: [i], sorted: Array.from({ length: i }, (_, k) => k) }, { line: 3 }));
            return { frames, state: s, result: `found at ${i}` };
          }
          frames.push(frame(s.slots, s.size, `a[${i}] is ${s.slots[i]}, not ${x}. Values are not in any order, so keep scanning.`, { compare: [i], sorted: Array.from({ length: i }, (_, k) => k) }, { line: 3 }));
        }
        frames.push(frame(s.slots, s.size, `Checked all ${s.size} values: ${x} is not in the list.`, {}, { line: 4 }));
        return { frames, state: s, result: "not found" };
      },
    },
  ],
  code: CODE,
  practice: [
    {
      id: "shifts",
      label: "Values moved by an add or remove",
      generate(rng, difficulty): VizQuestion {
        const n = rng.int(4, difficulty === 1 ? 6 : 10);
        const values = Array.from({ length: n }, () => rng.int(1, 60));
        const s = buildList(values);
        const add = difficulty === 1 ? true : rng.chance(0.5);
        const i = add ? rng.int(0, n - 1) : rng.int(0, n - 2);
        const full = s.size === s.slots.length;
        // hard: count resize copies too (only when the add finds the array full)
        const countCopies = difficulty === 3 && add;
        const shifts = add ? n - i : n - 1 - i;
        const answer = shifts + (countCopies && full ? n : 0);
        const what = add ? `add(${i}, 50)` : `remove(${i})`;
        return {
          kind: "number",
          prompt: countCopies
            ? `The list [${list(values)}] has capacity ${s.slots.length}. How many value copies does **${what}** make in total, counting any resize copies and every shift?`
            : `The list is [${list(values)}]. How many existing values move one cell for **${what}**?`,
          answer,
          explanation: `${add ? `Adding at ${i} shifts every value from index ${i} to ${n - 1} right: ${shifts}.` : `Removing at ${i} shifts every value after it, indexes ${i + 1} to ${n - 1}, left: ${shifts}.`}${countCopies ? (full ? ` The array is full (${n} of ${s.slots.length}), so ${n} values are copied into a bigger one first: ${n} + ${shifts} = ${answer}.` : ` The array has spare cells (${n} of ${s.slots.length}), so there is no resize: ${answer}.`) : ""}`,
          frame: view(s),
          data: { values, op: add ? "add" : "remove", i, countCopies },
        };
      },
    },
    {
      id: "capacity",
      label: "Capacity after appends",
      generate(rng, difficulty): VizQuestion {
        const n = difficulty === 1 ? rng.int(5, 9) : difficulty === 2 ? rng.int(9, 17) : rng.int(17, 40);
        const { cap, copies, grows } = appendCopies(n);
        if (difficulty === 3) {
          return {
            kind: "number",
            prompt: `An empty array list starts with capacity ${MIN_CAP} and doubles when full. You append ${n} values one at a time. How many resize copies happen in total?`,
            answer: copies,
            explanation: `A resize copies every value already there. The array is full at sizes ${Array.from({ length: grows }, (_, k) => MIN_CAP * 2 ** k).join(", ")}, so the copies add up to ${copies}: less than 2n, which is why appends are O(1) amortised.`,
            data: { n, ask: "copies" },
          };
        }
        const options = [...new Set([cap, cap / 2, cap * 2, n, n + 1].filter((c) => c >= MIN_CAP))].sort((a, b) => a - b).map(String);
        return {
          kind: "choice",
          prompt: `An empty array list starts with capacity ${MIN_CAP} and doubles when full. What is its capacity after ${n} appends?`,
          options,
          answer: options.indexOf(String(cap)),
          explanation: `Capacity only changes when an add finds every cell full, and then it doubles: ${MIN_CAP}${Array.from({ length: grows }, (_, k) => ` → ${MIN_CAP * 2 ** (k + 1)}`).join("")}. ${cap} is the first power of two from ${MIN_CAP} up that holds ${n} values.`,
          data: { n, ask: "capacity" },
        };
      },
    },
    {
      id: "after-ops",
      label: "List after a few ops",
      generate(rng, difficulty): VizQuestion {
        const values = Array.from({ length: rng.int(3, 5) }, () => rng.int(1, 40));
        const count = difficulty === 1 ? 1 : difficulty === 2 ? 2 : 3;
        const ops: PlainOp[] = [];
        let size = values.length;
        for (let k = 0; k < count; k++) {
          if (size > 1 && rng.chance(0.45)) {
            ops.push({ op: "remove", i: rng.int(0, size - 1) });
            size--;
          } else {
            ops.push({ op: "add", i: rng.int(0, size), x: rng.int(50, 99) });
            size++;
          }
        }
        const after = applyPlain(values, ops);
        return {
          kind: "text",
          prompt: `Start with [${list(values)}] and run ${ops.map((o) => `**${opText(o)}**`).join(", then ")}. Type the list afterwards, values separated by spaces.`,
          answer: [after.join(" ")],
          explanation: `add(i, x) puts x at index i and pushes the rest right; remove(i) takes index i out and pulls the rest left. Indexes always refer to the list as it is at that moment. Result: ${after.join(" ")}.`,
          data: { values, ops },
        };
      },
    },
  ],
});

