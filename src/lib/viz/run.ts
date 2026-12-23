import type { AnySim, VizFrame, VizOp, VizOption, VizParam, VizParams, VizParamValue } from "./types.ts";

/**
 * Running ops: fills in param defaults, checks param values, calls the op and tidies its frames (code listing and
 * language attached, at least one frame, a frame cap). The player, the lesson widget, the validator and the tests
 * all go through here, so an op behaves the same everywhere.
 */

/** More frames than this are cut off (with a note) so a huge input can't freeze a phone. */
export const MAX_FRAMES = 1500;

export function findOp(sim: AnySim, opId: string): VizOp<unknown> | undefined {
  return sim.ops.find((o) => o.id === opId);
}

export function paramOptions<S>(p: Extract<VizParam<S>, { kind: "choice" }>, state: S): VizOption[] {
  return typeof p.options === "function" ? p.options(state) : p.options;
}

/** The value a param starts with for this state. */
export function paramDefault<S>(p: VizParam<S>, state: S): VizParamValue {
  switch (p.kind) {
    case "number": {
      const d = typeof p.default === "function" ? p.default(state) : p.default;
      return d ?? p.min ?? 0;
    }
    case "text":
      return (typeof p.default === "function" ? p.default(state) : p.default) ?? "";
    case "choice": {
      const d = typeof p.default === "function" ? p.default(state) : p.default;
      return d ?? paramOptions(p, state)[0]?.value ?? "";
    }
    case "toggle":
      return p.default ?? false;
  }
}

/**
 * The value a field shows and sends: what the learner entered, or the param's default when nothing was entered or the
 * picked option is gone (its file was deleted, its snapshot expired).
 */
export function fieldValue<S>(p: VizParam<S>, state: S, entered: string | boolean | undefined): VizParamValue {
  if (entered === undefined) return paramDefault(p, state);
  if (p.kind === "choice" && !paramOptions(p, state).some((o) => o.value === String(entered))) return paramDefault(p, state);
  return entered;
}

export function defaultParams<S>(op: VizOp<S>, state: S): VizParams {
  return Object.fromEntries((op.params ?? []).map((p) => [p.id, paramDefault(p, state)]));
}

export type ParamCheck = { ok: true; params: VizParams } | { ok: false; error: string };

/**
 * Fill defaults and check the values: numbers inside min..max (whole numbers), choices among the options, toggles
 * boolean, text within maxLength. Strings for number params (from a text field) are converted. Unknown keys are an error.
 * A param left out (undefined) takes its default; "" is kept for text params, so an op must accept or refuse empty text.
 */
export function resolveParams<S>(op: VizOp<S>, state: S, given: Record<string, unknown> = {}): ParamCheck {
  const specs = op.params ?? [];
  for (const k of Object.keys(given)) if (!specs.some((p) => p.id === k)) return { ok: false, error: `${op.label} has no “${k}” setting.` };
  const out: VizParams = {};
  for (const p of specs) {
    // missing means "use the default". An empty string is a value for a text param (Build from an empty list), but
    // for a number param it is a cleared field, which falls back to the default too.
    const g = given[p.id];
    const raw = g === undefined || (g === "" && p.kind !== "text") ? paramDefault(p, state) : g;
    if (p.kind === "number") {
      const v = typeof raw === "string" ? Number(raw.trim()) : raw;
      if (typeof v !== "number" || !Number.isFinite(v) || !Number.isInteger(v)) return { ok: false, error: `${p.label} must be a whole number.` };
      if ((p.min !== undefined && v < p.min) || (p.max !== undefined && v > p.max)) return { ok: false, error: `${p.label} must be between ${p.min ?? "−∞"} and ${p.max ?? "∞"}.` };
      out[p.id] = v;
    } else if (p.kind === "choice") {
      const opts = paramOptions(p, state);
      if (!opts.some((o) => o.value === String(raw))) return { ok: false, error: opts.length ? `${p.label} must be one of ${opts.map((o) => o.label).join(", ")}.` : `There is nothing to choose for ${p.label} yet.` };
      out[p.id] = String(raw);
    } else if (p.kind === "toggle") {
      if (typeof raw !== "boolean") return { ok: false, error: `${p.label} must be on or off.` };
      out[p.id] = raw;
    } else {
      const v = String(raw);
      if (p.maxLength !== undefined && v.length > p.maxLength) return { ok: false, error: `${p.label} must be at most ${p.maxLength} characters.` };
      out[p.id] = v;
    }
  }
  return { ok: true, params: out };
}

export function codeKey(op: VizOp<unknown>, params: VizParams): string {
  return typeof op.code === "function" ? op.code(params) : (op.code ?? op.id);
}

export interface OpRun<S> {
  frames: VizFrame[];
  state: S;
  result?: string;
  error?: string;
  /** The params actually used (defaults filled in). */
  params: VizParams;
}

/**
 * Run one op. Structures pass their kept state; algorithms pass `sim.init(input)`. Returns `error` (and the state
 * unchanged, no frames) when the op is unknown, disabled, given bad params or refuses.
 */
export function runOp<S>(sim: AnySim, state: S, opId: string, given: Record<string, unknown> = {}): OpRun<S> {
  const op = findOp(sim, opId);
  if (!op) return { frames: [], state, error: `Unknown operation “${opId}”.`, params: {} };
  if (op.enabled && !op.enabled(state)) return { frames: [], state, error: `${op.label} can't run right now.`, params: {} };
  const checked = resolveParams(op, state, given);
  if (!checked.ok) return { frames: [], state, error: checked.error, params: {} };
  const out = op.run(state, checked.params);
  if (out.error) return { frames: [], state, error: out.error, params: checked.params };
  let frames = out.frames.length ? out.frames.slice() : [{ ...sim.view(out.state as S), note: out.result ?? `${op.label} done.` }];
  if (frames.length > MAX_FRAMES) frames = [...frames.slice(0, MAX_FRAMES - 1), { ...frames[frames.length - 1], note: `(Animation shortened to ${MAX_FRAMES} steps.) ${frames[frames.length - 1].note}` }];
  const listing = sim.code[codeKey(op, checked.params)];
  if (listing && frames[0].code === undefined) frames[0] = { ...frames[0], code: listing, lang: frames[0].lang ?? sim.lang ?? "text" };
  return { frames, state: out.state as S, result: out.result, params: checked.params };
}

/** Parse the input text and build the starting state, or say why the text is not valid. */
export function initFromText<S>(sim: AnySim, text: string): { ok: true; state: S } | { ok: false; error: string } {
  const parsed = sim.input.parse(text);
  if (!parsed.ok) return parsed;
  return { ok: true, state: sim.init(parsed.value) as S };
}

/** The frame shown before anything runs (and the hub thumbnail): the view of the default input. */
export function firstFrame(sim: AnySim): VizFrame {
  const init = initFromText(sim, sim.input.default);
  if (!init.ok) return { note: init.error };
  return sim.view(init.state);
}
