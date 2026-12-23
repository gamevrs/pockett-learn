import type { Difficulty, LanguageId, TestCase } from "../engine/types.ts";

/**
 * Foundations: concept lessons made of small interactive steps (Brilliant-style). One idea per
 * step, every step asks the learner to *do* something: flip bits, step through code, build an
 * object, wire up a pattern, answer a question, or write a few lines that get checked.
 *
 * Plain serializable data (like projects). Widgets are referenced by `type` and rendered from
 * the registry in src/learn/widgets.
 */

export interface WidgetSpec {
  /** Key in the widget registry, e.g. "bits", "trace", "observer". */
  type: string;
  props?: Record<string, unknown>;
  /** Keep the widget playable after the question is answered (e.g. "predict, then try it"). */
  live?: boolean;
  /**
   * Show the widget only once the question is answered, then playable: "predict first, then
   * check it yourself". Use with choice/number/text questions whose answer the widget would reveal.
   */
  after?: boolean;
}

/**
 * Every question can carry a `hint`: one or two sentences shown after a wrong answer, so "Not quite."
 * is never the whole message. Point at the idea or the first move, never at the answer itself. Without
 * one the player falls back to something generic (see wrongAnswerHelp in QuestionInput.tsx).
 */
/** How a blanks question highlights its code; "text" is plain. */
export type BlanksLanguage = "python" | "javascript" | "sql" | "shell" | "cpp" | "go" | "rust" | "csharp" | "yaml" | "text";
export const BLANKS_LANGUAGES: readonly BlanksLanguage[] = ["python", "javascript", "sql", "shell", "cpp", "go", "rust", "csharp", "yaml", "text"];

interface QuestionBase {
  hint?: string;
}

export type Question = QuestionBase &
  (
    /**
     * One correct option (answer = index) or several (answer = indexes, all must be picked).
     * `feedback` maps an option index to the explanation shown when that WRONG option is picked
     * ("That's the number of bytes, not bits."); options without an entry fall back to `hint`.
     */
    | { type: "choice"; options: string[]; answer: number | number[]; feedback?: Record<number, string> }
    | { type: "number"; answer: number; tolerance?: number; unit?: string }
    /** Accepted answers, compared trimmed and case-insensitively. */
    | { type: "text"; answer: string[]; placeholder?: string }
    /** Put the items in the right order (items are listed here in the correct order; shown shuffled). */
    | { type: "order"; items: string[] }
    /** Get the step's widget into a target state; the widget's `check(state, goal)` decides. */
    | { type: "widget"; goal: Record<string, unknown>; prompt?: string }
    /**
     * Fill in the blanks of a code snippet (src/learn/blanks.ts). `code` marks blanks with `___` (numbered left to right)
     * or `{{0}}`, `{{1}}`…; `answers[i]` lists the accepted text for blank i (compared ignoring spacing around operators: case
     * matters in code). With `options` (a word bank, distractors welcome) the learner taps chips instead of typing.
     * A `hint` is required.
     */
    | { type: "blanks"; code: string; language?: BlanksLanguage; answers: string[][]; options?: string[] }
  );

export type Step =
  /** Read and play: an explanation, optionally with a widget to explore freely. */
  | { kind: "explain"; title?: string; body: string; widget?: WidgetSpec }
  /** A question, optionally about a widget. `explanation` is shown after answering. */
  | { kind: "question"; title?: string; body?: string; widget?: WidgetSpec; question: Question; explanation: string }
  /** Write code that is checked by tests (same engines and check format as projects). */
  | {
      kind: "code";
      title?: string;
      body: string;
      language: LanguageId;
      starter: string;
      solution: string;
      tests: TestCase[];
      hints?: string[];
      /** Python only: Pyodide packages to load before the code runs, e.g. ["pandas"] (loaded once per page). */
      packages?: string[];
      /**
       * Hidden source that runs before the learner's code. SQL: the schema and seed rows (like Project.setup).
       * Python: code run in the same namespace first (its output is hidden, the learner's line numbers stay
       * correct), e.g. building a DataFrame the learner then works on. Not supported for JavaScript.
       */
      setup?: string;
    }
  /** Closing summary of the lesson's key ideas. */
  | { kind: "recap"; title?: string; points: string[] };

export interface ConceptLesson {
  /** Globally unique, prefixed "fnd-". Used as the progress key. */
  id: string;
  title: string;
  /** One line for lesson lists. */
  summary: string;
  minutes: number;
  xp: number;
  /**
   * Optional difficulty tier (Beginner < Intermediate < Advanced < Professional). When a module's lessons
   * carry levels the hub shows a divider before each new level; levels never go backwards within a module.
   */
  level?: Difficulty;
  steps: Step[];
}

export interface Module {
  id: string;
  /** Which part of the track it belongs to (Track.parts[].id). */
  part: string;
  title: string;
  blurb: string;
  /** Lucide icon name key from src/learn/module-icons.ts. */
  icon: string;
  lessons: ConceptLesson[];
}

export interface TrackPart {
  id: string;
  title: string;
  blurb: string;
}

export interface Track {
  slug: string;
  title: string;
  tagline: string;
  /** Parts group modules into parallel paths; modules are listed in part order. */
  parts: TrackPart[];
  modules: Module[];
}

/** The parts that have at least one module. A part announced before its lessons exist stays hidden everywhere. */
export function visibleParts(track: Track): TrackPart[] {
  return track.parts.filter((p) => track.modules.some((m) => m.part === p.id));
}

export function trackLessons(track: Track): ConceptLesson[] {
  return track.modules.flatMap((m) => m.lessons);
}
