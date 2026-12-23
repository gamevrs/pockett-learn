import type { Lane, LaneItem, TraceLanes } from "../../../../learn/widgets/iv/model.ts";
import { numbersInput } from "../../input.ts";
import { defineSim, type Rng, type VizFrame, type VizQuestion } from "../../types.ts";

/**
 * The idea shared by Iceberg and Delta tables: data files are never changed, a snapshot is a list of file names, and one
 * atomic step decides which snapshot is current. Appends, copy-on-write deletes, compaction, time travel, expiring old
 * snapshots, and the orphan file that a crashed job leaves behind.
 */

const MAX_SNAPSHOTS = 6;
const MAX_FILES = 12;

interface DataFile {
  id: string;
  rows: number;
}
interface Snapshot {
  id: string;
  /** What made it, shown under its name. */
  made: string;
  files: string[];
}
export interface TableState {
  /** Everything in storage, oldest first, listed by a snapshot or not. */
  files: DataFile[];
  /** Oldest first; the last one is current. */
  snapshots: Snapshot[];
  nextFile: number;
  nextSnapshot: number;
}

// ── the table, without frames ──

const current = (s: TableState) => s.snapshots[s.snapshots.length - 1];
const rowsOf = (s: TableState, file: string) => s.files.find((f) => f.id === file)!.rows;
const total = (s: TableState, files: string[]) => files.reduce((n, f) => n + rowsOf(s, f), 0);
const addFile = (s: TableState, rows: number): TableState => ({ ...s, files: [...s.files, { id: `f${s.nextFile}`, rows }], nextFile: s.nextFile + 1 });
const commit = (s: TableState, made: string, files: string[]): TableState => ({ ...s, snapshots: [...s.snapshots, { id: `S${s.nextSnapshot}`, made, files }], nextSnapshot: s.nextSnapshot + 1 });
const newest = (s: TableState) => s.files[s.files.length - 1].id;

/** Goes through the small files in order and fills groups up to the target. Only groups of two or more are worth writing. */
function bins(s: TableState, target: number): string[][] {
  const groups: string[][] = [];
  let group: string[] = [];
  for (const f of current(s).files.filter((id) => rowsOf(s, id) < target)) {
    if (group.length && total(s, group) + rowsOf(s, f) > target) {
      groups.push(group);
      group = [];
    }
    group.push(f);
  }
  groups.push(group);
  return groups.filter((g) => g.length > 1);
}
function compacted(s: TableState, groups: string[][]): TableState {
  let next = s;
  const made: string[] = [];
  for (const g of groups) {
    next = addFile(next, total(s, g));
    made.push(newest(next));
  }
  return commit(next, "compact", [...current(s).files.filter((f) => !groups.some((g) => g.includes(f))), ...made]);
}
/** The files that no kept snapshot lists but a dropped one does: what expiring deletes. */
function onlyIn(dropped: Snapshot[], kept: Snapshot[]): string[] {
  const keep = new Set(kept.flatMap((x) => x.files));
  return [...new Set(dropped.flatMap((x) => x.files))].filter((f) => !keep.has(f));
}
const orphansOf = (s: TableState) => s.files.filter((f) => !s.snapshots.some((x) => x.files.includes(f.id))).map((f) => f.id);

const plural = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;
const list = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
const names = (xs: string[]) => list(xs.map((x) => `**${x}**`));

// ── frames ──

const STORAGE = "Data files in storage";
const LISTS = "Snapshots: lists of files";

/** `currentId` is passed when a snapshot has been written but is not current yet. */
function picture(s: TableState, currentId = current(s).id): TraceLanes {
  const storage: Lane = { id: "storage", label: "Files", sub: "name:rows", group: STORAGE, items: s.files.map((f): LaneItem => ({ id: f.id, label: `${f.id}:${f.rows}` })) };
  const lists = s.snapshots.map((x): Lane => ({ id: x.id, label: x.id, sub: x.made, group: LISTS, items: x.files.map((f) => ({ id: `${x.id}-${f}`, label: f, from: f })) }));
  return { lanes: [storage, ...lists], groups: [STORAGE, LISTS], badges: { [currentId]: "current" } };
}
const varsOf = (s: TableState, currentId = current(s).id) => {
  const now = s.snapshots.find((x) => x.id === currentId)!;
  return { "rows readers see": total(s, now.files), "files they open": now.files.length, "rows in storage": s.files.reduce((n, f) => n + f.rows, 0) };
};
const frame = (s: TableState, note: string, line?: number, marks: Partial<TraceLanes> = {}, currentId?: string): VizFrame => ({
  lanes: { ...picture(s, currentId), ...marks },
  vars: varsOf(s, currentId),
  note,
  ...(line ? { line } : {}),
});
const refs = (snapshot: Snapshot, files: string[]) => files.map((f) => `${snapshot.id}-${f}`);

function view(s: TableState): VizFrame {
  const now = current(s).files;
  const f = s.files[0];
  const legend = f ? ` \`${f.id}:${f.rows}\` is a file named ${f.id} that holds ${plural(f.rows, "row")}.` : "";
  return frame(s, `${current(s).id} is current: ${plural(now.length, "file")}, ${plural(total(s, now), "row")}.${legend}`);
}

const roomFor = (s: TableState, files: number): string | undefined => {
  if (s.snapshots.length >= MAX_SNAPSHOTS) return `Only ${MAX_SNAPSHOTS} snapshots fit here. Expire some old ones first.`;
  if (s.files.length + files > MAX_FILES) return `Only ${MAX_FILES} files fit here. Expire old snapshots or remove orphans first.`;
  return undefined;
};

/** The two last frames of every change: the new snapshot is written, then it becomes current in one step. */
function commitFrames(before: TableState, after: TableState, how: string, end: string, lines: [number, number]): VizFrame[] {
  const next = current(after);
  const old = current(before);
  return [
    frame(after, `Write snapshot **${next.id}**: ${how}. ${old.id} is still current, so readers notice nothing.`, lines[0], { roles: { swap: refs(next, next.files) } }, old.id),
    frame(after, `One atomic step makes **${next.id}** current. ${end}`, lines[1], { active: [next.id] }),
  ];
}

// ── practice ──

/** A random history: always readable, small enough for a phone. */
function history(rng: Rng, steps: number, crash: boolean): TableState {
  let s = start([rng.int(2, 6), rng.int(2, 6)]);
  const crashAt = crash ? rng.int(1, steps - 1) : -1;
  for (let i = 0; i < steps; i++) {
    if (i === crashAt) s = addFile(s, rng.int(1, 9));
    const files = current(s).files;
    const kind = rng.pick(["append", "append", "delete", "delete", "compact"]);
    const groups = bins(s, 12);
    if (kind === "compact" && groups.length) s = compacted(s, groups);
    else if (kind === "delete" && files.some((f) => rowsOf(s, f) > 1)) {
      const f = rng.pick(files.filter((x) => rowsOf(s, x) > 1));
      const next = addFile(s, rowsOf(s, f) - rng.int(1, rowsOf(s, f) - 1));
      s = commit(next, "delete", [...files.filter((x) => x !== f), newest(next)]);
    } else {
      const next = addFile(s, rng.int(1, 9));
      s = commit(next, "append", [...files, newest(next)]);
    }
  }
  return s;
}
const start = (rows: number[]): TableState => {
  let s: TableState = { files: [], snapshots: [], nextFile: 1, nextSnapshot: 1 };
  for (const n of rows) s = addFile(s, n);
  return commit(s, "load", s.files.map((f) => f.id));
};
const dataOf = (s: TableState) => ({ files: Object.fromEntries(s.files.map((f) => [f.id, f.rows])), snapshots: s.snapshots.map((x) => ({ id: x.id, files: x.files })) });

export default defineSim<TableState, number[]>({
  slug: "table-snapshots",
  title: "Table snapshots",
  category: "data-systems",
  summary: "Commit appends, deletes and compactions to a table of files, travel back in time, and clean up safely.",
  intro:
    "A lakehouse table is a pile of **data files** plus **snapshots**. A snapshot is only a list of file names. Files are never edited: every change writes new files, then a new snapshot, and then makes that snapshot **current** in one atomic step. Readers follow the current snapshot, or an older one if they ask for it.\n\nTry a delete and read the old snapshot. Compact, and see why storage grows before it shrinks. Tick **Crash before commit** to see what a dead job leaves behind.\n\nThe words here are Iceberg's: `expire_snapshots` and `remove_orphan_files` are two of its procedures. In Delta Lake a snapshot is called a **version**, and one command, `VACUUM`, deletes unused files of both kinds once they are old enough. Deletes here copy the surviving rows (**copy-on-write**). Both formats can also store small delete markers instead.",
  kind: "structure",
  keywords: ["iceberg", "delta lake", "hudi", "time travel", "compaction", "optimize", "vacuum", "acid", "commit", "lakehouse", "orphan files", "copy on write"],
  complexity: [
    { label: "Append, commit", value: "O(new rows)", note: "Existing data files are not touched. Only the list grows." },
    { label: "Delete (copy-on-write)", value: "O(rows in the touched files)", note: "The rows that stay are copied to a new file." },
    { label: "Time travel", value: "a normal read", note: "It reads another list. Nothing has to be undone." },
    { label: "Storage", value: "every file any snapshot lists", note: "It shrinks only when old snapshots go." },
  ],
  input: numbersInput({
    label: "Rows in the first files",
    minLen: 1,
    maxLen: 5,
    min: 1,
    max: 9,
    randomLen: [2, 4],
    default: "4, 3",
    presets: [
      { label: "Two files", text: "4, 3" },
      { label: "Five small files", text: "2, 1, 3, 2, 1" },
      { label: "Full files", text: "9, 9, 8" },
      { label: "One file", text: "6" },
    ],
  }),
  init: start,
  view,
  snapshot: (s) => ({ files: s.files.map((f) => `${f.id}:${f.rows}`), snapshots: Object.fromEntries(s.snapshots.map((x) => [x.id, x.files])) }),
  ops: [
    {
      id: "append",
      label: "Append rows",
      params: [
        { id: "rows", label: "Rows", kind: "number", min: 1, max: 9, default: 3 },
        { id: "crash", label: "Crash before commit", kind: "toggle", default: false },
      ],
      run(s, p) {
        const full = roomFor(s, 1);
        if (full) return { frames: [], state: s, error: full };
        const rows = p.rows as number;
        const written = addFile(s, rows);
        const f = newest(written);
        const frames = [frame(written, `Write the ${plural(rows, "new row")} to a new file, **${f}**. No snapshot lists it yet, so no reader can see it.`, 1, { roles: { swap: [f] } })];
        if (p.crash) {
          frames.push(frame(written, `The job dies here. ${current(s).id} is still current and still correct. **${f}** stays behind as an **orphan**: stored, but in no list.`, 1, { roles: { removed: [f] } }));
          return { frames, state: written, result: `crashed, ${f} is an orphan` };
        }
        const next = commit(written, "append", [...current(s).files, f]);
        frames.push(...commitFrames(s, next, `the files of ${current(s).id}, plus ${f}`, `Readers now see ${plural(total(next, current(next).files), "row")}.`, [2, 3]));
        return { frames, state: next, result: `${current(next).id}, ${plural(total(next, current(next).files), "row")}` };
      },
    },
    {
      id: "delete",
      label: "Delete rows",
      params: [
        { id: "file", label: "From file", kind: "choice", options: (s) => current(s).files.map((f) => ({ value: f, label: f })), default: (s) => current(s).files[0] ?? "" },
        { id: "rows", label: "Rows", kind: "number", min: 1, max: 9, default: 1 },
      ],
      enabled: (s) => current(s).files.length > 0,
      run(s, p) {
        const full = roomFor(s, 1);
        if (full) return { frames: [], state: s, error: full };
        const f = p.file as string;
        const has = rowsOf(s, f);
        const gone = Math.min(p.rows as number, has);
        const rest = current(s).files.filter((x) => x !== f);
        const old = refs(current(s), [f]);
        if (gone === has) {
          const next = commit(s, "delete", rest);
          const frames = [
            frame(s, `Every row of **${f}** has to go. No copy is needed: the next snapshot just leaves ${f} out.`, 1, { roles: { removed: [f, ...old] } }),
            ...commitFrames(s, next, `the same list without ${f}`, `${f} itself is still in storage, because ${current(s).id} lists it.`, [3, 4]),
          ];
          return { frames, state: next, result: `${current(next).id}, ${plural(total(next, rest), "row")}` };
        }
        const written = addFile(s, has - gone);
        const copy = newest(written);
        const next = commit(written, "delete", [...rest, copy]);
        const frames = [
          frame(s, `${plural(gone, "row")} of **${f}** must go. A data file is never edited, so ${f} stays as it is.`, 1, { roles: { compare: [f, ...old] } }),
          frame(written, `Copy the other ${plural(has - gone, "row")} of ${f} to a new file, **${copy}**. This is copy-on-write.`, 2, { roles: { swap: [copy], compare: [f] } }),
          ...commitFrames(s, next, `the same list with ${copy} in place of ${f}`, `Readers see ${plural(total(next, current(next).files), "row")}. ${f} is still in storage.`, [3, 4]),
        ];
        return { frames, state: next, result: `${current(next).id}, ${plural(total(next, current(next).files), "row")}` };
      },
    },
    {
      id: "compact",
      label: "Compact",
      params: [{ id: "target", label: "Rows per file, at most", kind: "number", min: 4, max: 20, default: 10 }],
      enabled: (s) => current(s).files.length > 0,
      run(s, p) {
        const target = p.target as number;
        const groups = bins(s, target);
        const small = current(s).files.filter((f) => rowsOf(s, f) < target);
        const first = frame(s, `Look for files under ${target} rows in ${current(s).id}: ${small.length ? names(small) : "there are none"}.`, 1, { roles: { compare: [...small, ...refs(current(s), small)] } });
        if (!groups.length) return { frames: [first, frame(s, `No two of them fit together in ${target} rows, so there is nothing to gain. No new snapshot.`, 2)], state: s, result: "nothing to do" };
        const full = roomFor(s, groups.length);
        if (full) return { frames: [], state: s, error: full };
        const frames = [first];
        let written = s;
        for (const g of groups) {
          written = addFile(written, total(s, g));
          frames.push(frame(written, `Copy ${names(g)} into one file, **${newest(written)}**, with ${g.map((f) => rowsOf(s, f)).join(" + ")} = ${total(s, g)} rows.`, 3, { roles: { swap: [newest(written)], compare: g } }));
        }
        const next = compacted(s, groups);
        const now = varsOf(next);
        frames.push(...commitFrames(s, next, "the new files in place of the small ones", `Same ${plural(now["rows readers see"], "row")}, ${plural(current(s).files.length, "file")} before and ${current(next).files.length} now. But storage holds both copies: ${now["rows in storage"]} rows.`, [4, 5]));
        return { frames, state: next, result: `${current(s).files.length} files to ${current(next).files.length}` };
      },
    },
    {
      id: "read",
      label: "Read",
      params: [{ id: "snapshot", label: "As of", kind: "choice", options: (s) => s.snapshots.map((x) => ({ value: x.id, label: x.id })), default: (s) => s.snapshots[0].id }],
      run(s, p) {
        const x = s.snapshots.find((y) => y.id === p.snapshot)!;
        const n = total(s, x.files);
        const isCurrent = x === current(s);
        const frames = [frame(s, `Read the table as of **${x.id}**: ${x.files.length ? `its list names ${names(x.files)}` : "its list is empty"}.`, 1, { active: [x.id] })];
        x.files.forEach((f, i) => frames.push(frame(s, `Open **${f}** and read its ${plural(rowsOf(s, f), "row")}. ${plural(total(s, x.files.slice(0, i + 1)), "row")} so far.`, 2, { active: [x.id], roles: { found: x.files.slice(0, i + 1).flatMap((g) => [g, ...refs(x, [g])]) } })));
        frames.push(frame(s, `${plural(n, "row")} from ${plural(x.files.length, "file")}. ${isCurrent ? "This is what a normal query sees." : `The table as it was at ${x.id}: later changes do not show.`}`, undefined, { active: [x.id], roles: { found: x.files } }));
        return { frames, state: s, result: `${x.id}: ${plural(n, "row")}` };
      },
    },
    {
      id: "expire",
      label: "Expire snapshots",
      params: [{ id: "keep", label: "Keep newest", kind: "number", min: 1, max: MAX_SNAPSHOTS, default: 1 }],
      run(s, p) {
        const keep = p.keep as number;
        const dropped = s.snapshots.slice(0, Math.max(0, s.snapshots.length - keep));
        const kept = s.snapshots.slice(dropped.length);
        if (!dropped.length) return { frames: [frame(s, `There ${s.snapshots.length === 1 ? "is" : "are"} only ${plural(s.snapshots.length, "snapshot")}, and ${keep} may stay. Nothing expires.`, 1)], state: s, result: "nothing expired" };
        const gone = onlyIn(dropped, kept);
        const shared = [...new Set(dropped.flatMap((x) => x.files))].filter((f) => !gone.includes(f));
        const next: TableState = { ...s, snapshots: kept, files: s.files.filter((f) => !gone.includes(f.id)) };
        const frames = [
          frame(s, `Keep the newest ${keep === 1 ? "snapshot" : `${keep} snapshots`}. ${names(dropped.map((x) => x.id))} will go.`, 1, { roles: { removed: dropped.flatMap((x) => [x.id, ...refs(x, x.files)]) } }),
          frame({ ...s, snapshots: kept }, `${gone.length ? `No list names ${names(gone)} any more.` : "Every file is still on a kept list."}${shared.length ? ` ${names(shared)} must stay: a kept snapshot lists ${shared.length === 1 ? "it" : "them"}.` : ""}`, 3, { roles: { removed: gone, sorted: shared } }),
          frame(next, `${gone.length ? `Delete ${plural(gone.length, "file")}.` : "No file is deleted."} Reading as of ${list(dropped.map((x) => x.id))} is no longer possible.`, 4),
        ];
        return { frames, state: next, result: `${plural(dropped.length, "snapshot")} and ${plural(gone.length, "file")} removed` };
      },
    },
    {
      id: "orphans",
      label: "Remove orphans",
      run(s) {
        const orphans = orphansOf(s);
        const first = frame(s, `Compare storage with every list. ${orphans.length ? `Nobody names ${names(orphans)}.` : "Each file is named by at least one snapshot, so there are no orphans."}`, 2, { roles: { removed: orphans } });
        if (!orphans.length) return { frames: [first], state: s, result: "no orphans" };
        const next = { ...s, files: s.files.filter((f) => !orphans.includes(f.id)) };
        return { frames: [first, frame(next, `Delete ${names(orphans)}. Real tools only touch files that are days old: a job that is still writing has files in no list too.`, 3)], state: next, result: `${plural(orphans.length, "orphan")} removed` };
      },
    },
  ],
  code: {
    append: ["write the rows to a new data file", "write a snapshot: old list + new file", "atomic step: make it current"],
    delete: ["find the files that hold the rows", "copy the rows that stay to a new file", "write a snapshot: old list, files swapped", "atomic step: make it current"],
    compact: ["find the small files on the current list", "group them, each group within the target", "for each group: write one new file", "write a snapshot: groups swapped for new files", "atomic step: make it current"],
    read: ["look up the snapshot's list of files", "for each file on it: read the rows"],
    expire: ["choose the snapshots to drop", "for each file on a dropped list:", "  if no kept list names it:", "    delete the file"],
    orphans: ["for each file in storage:", "  if no list names it:", "    delete the file (if it is old enough)"],
  },
  practice: [
    {
      id: "rows-at",
      label: "Rows in a snapshot",
      generate(rng, d): VizQuestion {
        const s = history(rng, d + 1, d > 1);
        const x = d === 1 ? current(s) : rng.pick(s.snapshots.slice(0, -1));
        return {
          kind: "number",
          prompt: d === 1 ? `Someone runs a normal query on this table. How many rows does it see?` : `Someone reads this table as of **${x.id}**. How many rows do they see?`,
          answer: total(s, x.files),
          explanation: `${x.id} lists ${list(x.files)}: ${x.files.length > 1 ? `${x.files.map((f) => rowsOf(s, f)).join(" + ")} = ` : ""}${plural(total(s, x.files), "row")}. Every other file in storage belongs to another snapshot${d > 1 ? ", or to none" : ""}, and is not read.`,
          frame: { lanes: picture(s), note: `${s.files.length} files in storage, ${s.snapshots.length} snapshots.` },
          data: { ...dataOf(s), ask: x.id },
        };
      },
    },
    {
      id: "expire-count",
      label: "What expiring frees",
      generate(rng, d): VizQuestion {
        const s = history(rng, d + 1, d === 3);
        const keep = d === 1 ? 1 : rng.int(1, 2);
        const cut = s.snapshots.length - keep;
        const gone = onlyIn(s.snapshots.slice(0, cut), s.snapshots.slice(cut));
        const orphans = orphansOf(s);
        return {
          kind: "number",
          prompt: `You expire old snapshots and keep only the newest ${keep === 1 ? "one" : keep}. How many data files can be deleted as a result?`,
          answer: gone.length,
          explanation: `${gone.length ? `${list(gone)} ${gone.length === 1 ? "is" : "are"} listed only by snapshots that go` : "Every file on a dropped list is also on a kept one"}, so the answer is ${gone.length}. A file stays as long as one kept snapshot lists it.${orphans.length ? ` ${list(orphans)} is an orphan: it was never on a list, so expiring snapshots does not find it.` : ""}`,
          frame: { lanes: picture(s), note: `${s.files.length} files in storage, ${s.snapshots.length} snapshots.` },
          data: { ...dataOf(s), keep },
        };
      },
    },
    {
      id: "which-file",
      label: "Which file can go",
      generate(rng, d): VizQuestion {
        const orphanCase = d > 1 && rng.chance(0.4);
        for (let k = 0; ; k++) {
          // after many tries: one delete, which always frees exactly the file it replaced
          const s = k < 80 ? history(rng, d + 1, orphanCase) : commit(addFile(start([5, 4]), 3), "delete", ["f2", "f3"]);
          const crash = orphanCase && k < 80;
          const gone = crash ? orphansOf(s) : onlyIn(s.snapshots.slice(0, -1), s.snapshots.slice(-1));
          if (gone.length !== 1) continue;
          return {
            kind: "pick",
            prompt: crash ? `One job crashed after writing its file and before its commit. Which file in **storage** did it leave behind? Tap it.` : `Only **${current(s).id}** is kept, and the older snapshots expire. Exactly one file can then be deleted. Tap it in **storage**.`,
            answer: gone[0],
            explanation: crash ? `${gone[0]} is in storage, but no snapshot lists it. Readers never see it. It only costs space until orphan files are removed.` : `${gone[0]} is listed by an older snapshot but not by ${current(s).id}. The other old files are still in use by ${current(s).id}.`,
            frame: { lanes: picture(s), note: `${s.files.length} files in storage, ${s.snapshots.length} snapshots.` },
            data: { ...dataOf(s), crash },
          };
        }
      },
    },
  ],
});
