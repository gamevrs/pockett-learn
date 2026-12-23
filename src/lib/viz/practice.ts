import { nodeLabel, pickTarget, resolveFrames, traceProblems, type ResolvedFrame } from "../../learn/widgets/iv/model.ts";
import type { VizQuestion } from "./types.ts";

/** Checking and describing generated practice questions (the contract is VizQuestion in types.ts). */

/** What the learner gave: an option index (choice), typed text (number, text), a tapped index or id (pick), a list (order). */
export type PracticeResponse = number | string | string[];

/** Text answers: case-insensitive, and runs of spaces, commas and semicolons count as one space ("1, 2,3" = "1 2 3"). */
export function normalizeText(s: string): string {
  return s.trim().toLowerCase().replace(/[\s,;]+/g, " ").trim();
}

export function checkPractice(q: VizQuestion, response: PracticeResponse | undefined): boolean {
  if (response === undefined) return false;
  switch (q.kind) {
    case "choice":
      return Number(response) === q.answer;
    case "number": {
      const n = Number(String(response).replace(/[,_\s]/g, ""));
      return String(response).trim() !== "" && Number.isFinite(n) && n === q.answer;
    }
    case "text": {
      const accepted = Array.isArray(q.answer) ? q.answer : [String(q.answer)];
      return typeof response === "string" && accepted.some((a) => normalizeText(a) === normalizeText(response));
    }
    case "pick":
      return String(response) === String(q.answer);
    case "order":
      return Array.isArray(response) && Array.isArray(q.answer) && response.length === q.answer.length && response.every((v, i) => v === (q.answer as string[])[i]);
  }
}

/** The right answer in words, for the feedback line. */
export function practiceAnswerText(q: VizQuestion): string {
  switch (q.kind) {
    case "choice":
      return q.options?.[q.answer as number] ?? String(q.answer);
    case "text":
      return Array.isArray(q.answer) ? q.answer[0] : String(q.answer);
    case "order":
      return (q.answer as string[]).join(" → ");
    case "pick": {
      if (typeof q.answer === "number") return `index ${q.answer}`;
      // a node id reads as its label (BST ids are "n3", list ids can repeat a value with a suffix)
      const f = q.frame ? resolveFrames([q.frame])[0] : null;
      const m = /^(\d+),(\d+)$/.exec(String(q.answer));
      if (f?.grid && m) return `row ${m[1]}, column ${m[2]}`;
      return f ? nodeLabel(f, String(q.answer)) : String(q.answer);
    }
    default:
      return String(q.answer);
  }
}

/** The question's frame, resolved, with the pick attached for pick questions. */
export function practiceFrame(q: VizQuestion): ResolvedFrame | null {
  if (!q.frame) return null;
  const f = resolveFrames([q.frame])[0];
  return q.kind === "pick" ? { ...f, pick: { prompt: q.prompt, answer: q.answer as number | string } } : f;
}

/** Problems with a generated question (empty when it is fine). Used by scripts/test-viz.mjs on every generator. */
export function questionProblems(q: VizQuestion): string[] {
  const out: string[] = [];
  if (!q || typeof q !== "object") return ["generate() must return a question object"];
  if (typeof q.prompt !== "string" || !q.prompt.trim()) out.push("question without a prompt");
  if (typeof q.explanation !== "string" || q.explanation.trim().length < 12) out.push("question needs an explanation of at least a short sentence");
  if (!["choice", "number", "text", "pick", "order"].includes(q.kind)) out.push(`unknown kind "${q.kind}"`);
  if (q.kind === "choice") {
    if (!q.options || q.options.length < 2) out.push("choice needs at least 2 options");
    else if (new Set(q.options).size !== q.options.length) out.push(`choice options repeat: ${q.options.join(" | ")}`);
    if (!Number.isInteger(q.answer) || (q.answer as number) < 0 || (q.answer as number) >= (q.options?.length ?? 0)) out.push(`choice answer ${q.answer} is not an option index`);
  }
  if (q.kind === "number" && (typeof q.answer !== "number" || !Number.isFinite(q.answer))) out.push("number answer must be a finite number");
  if (q.kind === "text" && !(Array.isArray(q.answer) ? q.answer.length > 0 && q.answer.every((a) => typeof a === "string" && a.trim()) : typeof q.answer === "string" && q.answer.trim())) out.push("text answer must be a non-empty string or list of strings");
  if (q.kind === "order") {
    if (!Array.isArray(q.answer) || q.answer.length < 2) out.push("order answer must list at least 2 items");
    else if (!q.options || [...q.options].sort().join("\u0000") !== [...q.answer].sort().join("\u0000")) out.push("order options must be the answer's items, shuffled");
    else if (new Set(q.answer).size !== q.answer.length) out.push("order items must be distinct");
  }
  if (q.frame) for (const p of traceProblems({ frames: [q.frame] })) out.push(`frame: ${p}`);
  if (q.kind === "pick") {
    const f = practiceFrame(q);
    if (!f) out.push("pick questions need a frame to tap on");
    else {
      const target = pickTarget(f);
      if (!target) out.push(`pick answer ${JSON.stringify(q.answer)} is not an array index, node, lane, block or table row shown in the frame`);
      else for (const p of traceProblems({ frames: [f] })) out.push(`pick: ${p}`);
    }
  }
  return out;
}
