"use client";

import React, { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { ArrowRight, Check, Flame, Lightbulb, Play, RotateCcw, Sparkles, X, Zap } from "lucide-react";
import type { ConceptContext } from "@/content/foundations";
import type { Step } from "@/learn/types";
import type { Difficulty, TestResult } from "@/engine/types";
import { getWidget } from "@/learn/widgets";
import { ModuleIcon } from "@/learn/module-icons";
import { languageInfo } from "@/engine/languages";
import { loadRuntime, preloadRuntime } from "@/engine/runtimes";
import { completeLesson, currentStreak, useProgress, type CompletionResult } from "@/data/progress/store";
import { Prose } from "@/components/ui/Prose";
import { CodeEditor } from "@/components/workspace/CodeEditor";
import { sound } from "@/lib/sound/sound";
import { haptic } from "@/lib/native/app";
import { NativeShareButton } from "@/components/native/NativeShareButton";
import { fireCelebrationConfetti } from "@/lib/ui/confetti";
import { clearStep, saveStep, savedStep } from "@/learn/position";
import { useEmbed } from "@/components/embed/EmbedContext";
import { postToApp } from "@/lib/embed/host";
import { WidgetCard } from "./WidgetCard";
import { answerText, hasAnswer, initialAnswer, isCorrect, QuestionInput, wrongAnswerHelp, type Answer } from "./QuestionInput";

type Status = "idle" | "correct" | "wrong" | "revealed";

const noopSubscribe = () => () => {};

/**
 * Brilliant-style concept lesson: one step at a time, every step interactive.
 * Where the learner stopped lives in localStorage (see src/learn/position.ts), which the server
 * render cannot see, so the player mounts after hydration instead of flashing step 1 first.
 */
export function LessonPlayer({ ctx }: { ctx: ConceptContext }) {
  const hydrated = useSyncExternalStore(noopSubscribe, () => true, () => false);
  if (!hydrated) return <div className="fixed inset-0 z-[60] grid place-items-center bg-bg text-sm text-ink-3">Loading lesson…</div>;
  return <Player ctx={ctx} />;
}

function Player({ ctx }: { ctx: ConceptContext }) {
  const { lesson, module } = ctx;
  const progress = useProgress();
  const total = lesson.steps.length;
  const [index, setIndex] = useState(() => savedStep(lesson.id, lesson.steps));
  // the step this visit resumed at (0 = a fresh start): drives the "picked up where you left off" note
  const [resumedAt, setResumedAt] = useState(index);
  const [done, setDone] = useState<CompletionResult | null>(null);
  // true while the current step holds work that closing the lesson would throw away
  const [dirty, setDirty] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const step = lesson.steps[index];
  const embed = useEmbed();

  // the phone app's header (its title and progress bar) follows the player; nothing is sent in a browser
  useEffect(() => {
    postToApp({ type: "ready", lessonId: lesson.id, title: lesson.title });
  }, [lesson.id, lesson.title]);
  useEffect(() => {
    if (!done) postToApp({ type: "step", index, total, title: step.title ?? lesson.title });
  }, [index, total, step.title, lesson.title, done]);

  const goTo = (n: number) => {
    setIndex(n);
    setDirty(false);
    saveStep(lesson.id, lesson.steps, n);
  };

  const finish = () => {
    const res = completeLesson(lesson.id, lesson.xp, "");
    clearStep(lesson.id);
    postToApp({ type: "lessonComplete", lessonId: lesson.id, xp: res.xpGained, firstTime: res.firstTime, totalXp: res.totalXp });
    sound.playSuccess();
    haptic("complete");
    if (res.firstTime) fireCelebrationConfetti();
    setDone(res);
  };

  const advance = () => {
    sound.playClick();
    if (index + 1 >= total) finish();
    else goTo(index + 1);
  };

  const startOver = () => {
    goTo(0);
    setResumedAt(0);
  };

  // the browser's own "leave this page?" prompt (tab close, reload, address bar), only when work would be lost
  useEffect(() => {
    if (!dirty || done) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty, done]);

  return (
    <div className="app-safe fixed inset-0 z-[60] flex flex-col bg-bg">
      {/* in the phone app its own header has the way back and draws the step bar (from the step messages), so this one is
          not shown there; it stays in the page, hidden, for the step count it carries */}
      <header className={embed ? "hidden" : "flex h-14 shrink-0 items-center gap-3 border-b border-line bg-surface px-3 sm:px-4"}>
        {!embed && <Link
          href="/learn"
          aria-label="Back to Foundations"
          title="Back to Foundations"
          onClick={(e) => {
            if (dirty && !done) {
              e.preventDefault();
              setConfirmLeave(true);
            }
          }}
          className="relative before:absolute before:-inset-1.5 before:content-[''] grid h-8 w-8 shrink-0 place-items-center rounded-full text-ink-2 hover:bg-surface-2 hover:text-ink"
        >
          <X className="h-4 w-4" />
        </Link>}
        <div className="flex flex-1 items-center gap-1" aria-label={`Step ${Math.min(index + 1, total)} of ${total}`}>
          {lesson.steps.map((_, i) => (
            <span key={i} className={`h-1.5 flex-1 rounded-full transition-colors ${i < index || done ? "bg-primary" : i === index ? "bg-ink-3" : "bg-surface-2"}`} />
          ))}
        </div>
        <NativeShareButton title={lesson.title} path={`/learn/${lesson.id}`} />
        <span className="hidden items-center gap-3 text-xs font-medium tabular-nums text-ink-2 sm:flex">
          <span className="flex items-center gap-1"><Zap className="h-3.5 w-3.5 text-brand" />{progress.xp}</span>
          <span className="flex items-center gap-1"><Flame className="h-3.5 w-3.5 text-brand" />{currentStreak(progress)}</span>
        </span>
      </header>

      {done ? (
        <Completion ctx={ctx} result={done} />
      ) : (
        <StepFrame
          key={`${lesson.id}-${index}`}
          step={step}
          seed={`${lesson.id}-${index}`}
          moduleIcon={module.icon}
          moduleTitle={module.title}
          level={lesson.level}
          lessonTitle={lesson.title}
          first={index === 0}
          last={index === total - 1}
          onContinue={advance}
          onDirty={setDirty}
          resume={resumedAt > 0 && index === resumedAt ? { step: index + 1, total, onStartOver: startOver } : null}
        />
      )}

      {confirmLeave && <LeaveDialog onStay={() => setConfirmLeave(false)} />}
    </div>
  );
}

/** Shown when closing the lesson would throw away code the learner has typed on this step. */
function LeaveDialog({ onStay }: { onStay: () => void }) {
  const stayRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    stayRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onStay();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onStay]);
  return (
    <div className="fixed inset-0 z-[70] grid place-items-center bg-black/50 p-4" role="presentation">
      <div role="alertdialog" aria-modal="true" aria-labelledby="leave-title" aria-describedby="leave-body" className="card pop-in w-full max-w-sm p-5">
        <h2 id="leave-title" className="font-display text-xl">Leave this step?</h2>
        <p id="leave-body" className="mt-2 text-sm text-ink-2">
          The code you wrote on this step isn&apos;t saved. Next time you open the lesson you&apos;ll come back to this step, with the starter code.
        </p>
        <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Link href="/learn" className="btn">Leave anyway</Link>
          <button ref={stayRef} type="button" className="btn btn-primary" onClick={onStay}>Keep working</button>
        </div>
      </div>
    </div>
  );
}

function StepFrame({
  step,
  seed,
  moduleIcon,
  moduleTitle,
  level,
  lessonTitle,
  first,
  last,
  onContinue,
  onDirty,
  resume,
}: {
  step: Step;
  seed: string;
  moduleIcon: string;
  moduleTitle: string;
  level?: Difficulty;
  lessonTitle: string;
  first: boolean;
  last: boolean;
  onContinue: () => void;
  /** Tells the player whether leaving now would lose typed code. */
  onDirty: (dirty: boolean) => void;
  /** Set when this visit picked the lesson up part-way: offers to begin again. */
  resume: { step: number; total: number; onStartOver: () => void } | null;
}) {
  const [answer, setAnswer] = useState<Answer>(() => (step.kind === "question" ? initialAnswer(step.question, seed) : null));
  const [widgetState, setWidgetState] = useState<unknown>(undefined);
  const [status, setStatus] = useState<Status>("idle");
  const [attempts, setAttempts] = useState(0);
  const [code, setCode] = useState(() => (step.kind === "code" ? step.starter : ""));
  const [codeResult, setCodeResult] = useState<{ results: TestResult[]; stdout: string; error: string | null } | null>(null);
  const [running, setRunning] = useState(false);
  // what the engine is doing during a slow first run ("Loading pandas…")
  const [runStatus, setRunStatus] = useState<string | null>(null);
  const [hintsShown, setHintsShown] = useState(0);
  const primaryRef = useRef<() => void>(() => {});

  useEffect(() => {
    if (step.kind === "code") preloadRuntime(step.language);
  }, [step]);

  // typed code that has not passed yet is the one thing closing the lesson would lose
  const dirty = step.kind === "code" && status !== "correct" && code !== step.starter;
  useEffect(() => {
    onDirty(dirty);
  }, [dirty, onDirty]);

  const answered = status === "correct" || status === "revealed";
  // editing after a miss clears the "Not quite" so the learner can just check again
  const onAnswer = (a: Answer) => {
    setAnswer(a);
    if (status === "wrong") setStatus("idle");
  };
  const onWidget = (state: unknown) => {
    setWidgetState(state);
    if (status === "wrong") setStatus("idle");
  };
  const isQuestion = step.kind === "question";
  const isCode = step.kind === "code";
  const widgetDef = (step.kind === "explain" || step.kind === "question") && step.widget ? getWidget(step.widget.type) : undefined;

  const check = () => {
    if (step.kind !== "question") return;
    const q = step.question;
    const ok = q.type === "widget" ? Boolean(widgetDef?.check?.(widgetState, q.goal)) : isCorrect(q, answer);
    setAttempts((n) => n + 1);
    postToApp({ type: "answer", correct: ok });
    if (ok) {
      sound.playSuccess();
      haptic("correct");
      setStatus("correct");
    } else {
      sound.playError();
      haptic("wrong");
      setStatus("wrong");
    }
  };

  const runCode = async () => {
    if (step.kind !== "code" || running) return;
    setRunning(true);
    try {
      const rt = await loadRuntime(step.language);
      const graded = await rt.grade(code, step.tests, { packages: step.packages, setup: step.setup, onStatus: setRunStatus });
      const error = graded.error ? `${graded.error.type}: ${graded.error.message}${graded.error.line ? ` (line ${graded.error.line})` : ""}` : null;
      setCodeResult({ results: graded.results, stdout: graded.stdout, error });
      setAttempts((n) => n + 1);
      postToApp({ type: "answer", correct: graded.allPassed });
      if (graded.allPassed) {
        sound.playSuccess();
        haptic("correct");
        setStatus("correct");
      } else {
        sound.playError();
        haptic("wrong");
        setStatus("wrong");
      }
    } catch (e) {
      setCodeResult({ results: [], stdout: "", error: (e as Error).message });
      setStatus("wrong");
    } finally {
      setRunning(false);
      setRunStatus(null);
    }
  };

  const canCheck = isQuestion ? (step.question.type === "widget" ? widgetState !== undefined : hasAnswer(step.question, answer)) : true;
  const primary = (() => {
    if (answered || step.kind === "explain" || step.kind === "recap") return { label: last ? "Finish lesson" : "Continue", run: onContinue, disabled: false };
    if (status === "wrong" && isQuestion) return { label: "Try again", run: () => setStatus("idle"), disabled: false };
    if (isCode) return { label: running ? "Checking…" : "Run & check", run: () => void runCode(), disabled: running };
    return { label: "Check", run: check, disabled: !canCheck };
  })();
  useEffect(() => {
    primaryRef.current = primary.disabled ? () => {} : primary.run;
  });
  useEffect(() => {
    /*
     * Enter submits: Check, then Continue. Space (or a click) still toggles/selects. Exceptions, which own their Enter:
     *  - text fields (the answer box, a terminal, a widget's input), where Enter means "send this"
     *  - the code editor (Enter = newline; Ctrl+Enter runs it)
     *  - buttons that do something (close, hints, Step/Send/Move up, the action bar), which keep their native "Enter presses me"
     *  - widgets on explain steps, which own all their keys
     * Everything else on a question step (an answer option, a bit switch, a slider, the page itself) submits.
     */
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Enter" || e.repeat || e.isComposing || e.defaultPrevented || e.shiftKey || e.ctrlKey || e.altKey || e.metaKey) return;
      const t = e.target as HTMLElement;
      if (t.closest(".monaco-editor, [contenteditable='true'], [role='textbox'], [role='alertdialog']")) return;
      const tag = t.tagName;
      if (tag === "TEXTAREA" || tag === "SELECT") return;
      const inWidget = Boolean(t.closest("[data-widget]"));
      const inQuestionStep = Boolean(t.closest("[data-step-kind='question']"));
      // a widget you are only playing with (an explain step) owns all of its keys
      if (inWidget && !inQuestionStep) return;
      // a text field inside a widget (terminal, "value to write") owns Enter; the answer box below the question submits
      if (tag === "INPUT" && inWidget && !["checkbox", "radio", "range", "button", "submit"].includes((t as HTMLInputElement).type)) return;
      const buttonLike = tag === "BUTTON" || tag === "A" || tag === "SUMMARY" || t.matches("[role='button']");
      // controls that hold an answer (an option, a bit switch, a checkbox) submit; buttons that DO something (Step, Send, Move up,
      // close, hints, the action bar) keep their native Enter
      const holdsAnswer = t.matches("[data-answer], [aria-pressed], [aria-checked], [role='switch'], [role='checkbox'], [role='radio'], [role='option']");
      if (buttonLike && !holdsAnswer) return;
      e.preventDefault();
      primaryRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const failing = codeResult?.results.find((r) => !r.passed);
  // after a wrong answer: the question's hint / per-option feedback, or a generic nudge that restates the goal
  const help = status === "wrong" && step.kind === "question" ? wrongAnswerHelp(step.question, answer, goalOf(step)) : "";
  const wide = isCode;

  return (
    <>
      <main className="min-h-0 flex-1 overflow-y-auto" data-step-kind={step.kind}>
        <div className={`rise mx-auto w-full px-4 pb-40 pt-8 sm:px-6 sm:pt-12 ${wide ? "max-w-4xl" : "max-w-2xl"}`}>
          {resume && (
            <div role="status" className="mb-6 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-xl border border-line bg-surface px-4 py-2.5 text-sm">
              <span className="text-ink-2">
                Picked up where you left off: step {resume.step} of {resume.total}.
              </span>
              <button type="button" className="font-medium underline underline-offset-2 hover:text-ink" onClick={resume.onStartOver}>
                Start over
              </button>
            </div>
          )}
          {(first || resume) && (
            <p className="mb-6 flex flex-wrap items-center gap-x-2 gap-y-1.5 text-xs font-medium text-ink-3">
              <ModuleIcon icon={moduleIcon} className="h-3.5 w-3.5" /> {moduleTitle} · {lessonTitle}
              {level && (
                <span data-lesson-level-chip className="rounded-full border border-line bg-surface-2 px-2 py-0.5 text-ink-2">
                  {level}
                </span>
              )}
            </p>
          )}
          {step.kind !== "recap" && step.title && <h1 className="font-display text-[1.75rem] leading-tight sm:text-[2.1rem]">{step.title}</h1>}

          {step.kind === "recap" ? (
            <div>
              <span className="grid h-11 w-11 place-items-center rounded-full bg-tint text-brand">
                <Sparkles className="h-5 w-5" />
              </span>
              <h1 className="font-display mt-4 text-[1.75rem] sm:text-[2.1rem]">{step.title ?? "What you learned"}</h1>
              <ul className="mt-6 grid gap-3">
                {step.points.map((p) => (
                  <li key={p} className="flex gap-3 rounded-xl border border-line bg-surface p-4">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-brand" strokeWidth={2.5} />
                    <Prose source={p} className="!text-[0.95rem] [&_p]:!m-0" />
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <>
              {"body" in step && step.body && <Prose source={step.body} className="mt-4 !text-[1rem] !leading-relaxed" />}

              {widgetDef && "widget" in step && step.widget && step.widget.after && !answered && (
                <p className="mt-6 rounded-xl border border-dashed border-[var(--line-strong)] p-4 text-sm text-ink-3">
                  Answer first, then you can try it yourself here.
                </p>
              )}
              {widgetDef && "widget" in step && step.widget && (!step.widget.after || answered) && (
                <WidgetCard className={step.widget.after ? "pop-in" : ""}>
                  <widgetDef.Component
                    props={step.widget.props ?? {}}
                    onChange={onWidget}
                    revealed={answered && !step.widget.live && !step.widget.after}
                    status={status}
                    goal={step.kind === "question" && step.question.type === "widget" ? step.question.goal : undefined}
                  />
                </WidgetCard>
              )}
              {"widget" in step && step.widget && !widgetDef && (
                <p className="mt-6 rounded-xl border border-dashed border-[var(--line-strong)] p-4 text-sm text-ink-3">Widget “{step.widget.type}” isn&apos;t available.</p>
              )}

              {step.kind === "question" && (
                <div className="mt-6" data-question>
                  <QuestionInput question={step.question} answer={answer} onAnswer={onAnswer} locked={answered} status={status} />
                </div>
              )}

              {step.kind === "code" && (
                <div className="mt-6 grid grid-cols-1 gap-3">
                  <div className="card h-[300px] overflow-hidden sm:h-[340px]">
                    <div className="flex h-9 items-center justify-between border-b border-line px-3 font-mono text-xs text-ink-3">
                      <span>{languageInfo(step.language).fileName}</span>
                      <button type="button" onClick={() => setCode(step.starter)} className="flex items-center gap-1 rounded-full px-2 py-0.5 hover:bg-surface-2 hover:text-ink">
                        <RotateCcw className="h-3 w-3" /> Reset
                      </button>
                    </div>
                    <div className="h-[calc(100%-2.25rem)]">
                      <CodeEditor value={code} onChange={setCode} onRun={() => void runCode()} onSubmit={() => void runCode()} language={languageInfo(step.language).monaco} errorLine={null} revealKey={seed} />
                    </div>
                  </div>
                  {running && runStatus && (
                    <p className="px-1 text-sm text-ink-3" aria-live="polite">
                      {runStatus}
                    </p>
                  )}
                  {codeResult && (
                    <div className="card p-4 text-sm">
                      <ul className="grid grid-cols-1 gap-1.5">
                        {codeResult.results.map((r) => (
                          <li key={r.testId} className="flex items-start gap-2">
                            {r.passed ? <Check className="mt-0.5 h-4 w-4 shrink-0 text-good" /> : <X className="mt-0.5 h-4 w-4 shrink-0 text-bad" />}
                            <span className="min-w-0 wrap-break-word">
                              {r.description}
                              {!r.passed && r.error && <span className="block font-mono text-xs text-bad">{r.error}</span>}
                            </span>
                          </li>
                        ))}
                      </ul>
                      {codeResult.error && <p className="mt-2 wrap-break-word font-mono text-xs text-bad">{codeResult.error}</p>}
                      {codeResult.stdout && <pre className="mt-3 max-h-40 overflow-auto rounded-lg bg-surface-2 p-3 font-mono text-xs text-ink-2">{codeResult.stdout}</pre>}
                    </div>
                  )}
                  {step.hints && step.hints.length > 0 && (
                    <div className="grid gap-2">
                      {step.hints.slice(0, hintsShown).map((h, i) => (
                        <p key={i} className="rounded-xl border border-line bg-surface-2 p-3 text-sm text-ink-2">
                          <Lightbulb className="mr-1.5 inline h-3.5 w-3.5 text-brand" />
                          {h}
                        </p>
                      ))}
                      {hintsShown < step.hints.length && (
                        <button type="button" className="btn btn-sm btn-ghost w-fit" onClick={() => setHintsShown((n) => n + 1)}>
                          <Lightbulb className="h-3.5 w-3.5" /> {hintsShown === 0 ? "Show a hint" : "Another hint"}
                        </button>
                      )}
                    </div>
                  )}
                  {attempts >= 2 && status !== "correct" && (
                    <button type="button" className="btn btn-sm btn-ghost w-fit" onClick={() => setCode(step.solution)}>
                      Use the reference solution
                    </button>
                  )}
                </div>
              )}

              {step.kind === "question" && answered && (
                <div className={`pop-in mt-6 rounded-xl border p-4 ${status === "correct" ? "border-[var(--brand)]/40 bg-tint" : "border-line bg-surface"}`}>
                  {status === "revealed" && step.question.type !== "widget" && (
                    <p className="mb-2 text-sm">
                      <span className="text-ink-3">Answer: </span>
                      <span className="font-medium">{answerText(step.question)}</span>
                    </p>
                  )}
                  <Prose source={step.explanation} className="!text-[0.95rem] [&_p:first-child]:!mt-0 [&_p:last-child]:!mb-0" />
                </div>
              )}
            </>
          )}
        </div>
      </main>

      {/* action bar */}
      <div
        className={`shrink-0 border-t pb-[env(safe-area-inset-bottom)] ${
          status === "correct" ? "border-brand/40 bg-tint" : status === "wrong" ? "border-bad/30 bg-surface" : "border-line bg-surface"
        }`}
      >
        <div className={`mx-auto flex w-full items-center gap-3 px-4 py-3.5 sm:px-6 ${wide ? "max-w-4xl" : "max-w-2xl"}`}>
          <div className="min-w-0 flex-1">
            {status === "correct" && (
              <p className="flex items-center gap-2 font-semibold">
                <span className="grid h-7 w-7 place-items-center rounded-full bg-primary text-primary-ink">
                  <Check className="h-4 w-4" strokeWidth={3} />
                </span>
                {isCode ? "All checks pass." : "Correct."}
              </p>
            )}
            {status === "wrong" && (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <p className="flex items-center gap-2 font-semibold">
                  <span className="grid h-7 w-7 place-items-center rounded-full bg-bad/15 text-bad">
                    <X className="h-4 w-4" strokeWidth={3} />
                  </span>
                  Not quite.
                </p>
                {isCode && failing && <span className="truncate text-sm text-ink-2">{failing.description}</span>}
                {isQuestion && attempts >= 2 && (
                  <button type="button" className="text-sm font-medium text-ink-2 underline underline-offset-2 hover:text-ink" onClick={() => setStatus("revealed")}>
                    Show answer
                  </button>
                )}
              </div>
            )}
            {help && (
              <p role="status" data-wrong-help className="mt-1.5 flex gap-2 text-sm text-ink-2">
                <Lightbulb className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand" />
                <span>{help}</span>
              </p>
            )}
            {status === "revealed" && <p className="text-sm text-ink-2">Here&apos;s the answer. It&apos;ll stick next time.</p>}
            {/* after two misses the way out stays available, even after "Try again" */}
            {status === "idle" && isQuestion && attempts >= 2 && (
              <button type="button" className="text-sm font-medium text-ink-2 underline underline-offset-2 hover:text-ink" onClick={() => setStatus("revealed")}>
                Show answer
              </button>
            )}
          </div>
          <button type="button" className="btn btn-primary !h-11 shrink-0 !px-6" onClick={primary.run} disabled={primary.disabled}>
            {isCode && !answered && status !== "wrong" && <Play className="h-3.5 w-3.5" fill="currentColor" />}
            {primary.label}
            {(answered || step.kind === "explain" || step.kind === "recap") && <ArrowRight className="h-4 w-4" />}
          </button>
          {isCode && status === "wrong" && (
            <button type="button" className="btn !h-11 shrink-0" onClick={() => void runCode()} disabled={running}>
              <Play className="h-3.5 w-3.5" fill="currentColor" /> Run again
            </button>
          )}
        </div>
      </div>
    </>
  );
}

/** The sentence that says what to do on a question step, for restating the goal after a miss. */
function goalOf(step: Step): string | undefined {
  if (step.kind !== "question") return undefined;
  const q = step.question;
  const task = step.widget?.props?.task;
  const raw = (q.type === "widget" && q.prompt) || (typeof task === "string" && task) || step.body || "";
  const plain = raw.replace(/```[\s\S]*?```|~~~[\s\S]*?~~~/g, " ").replace(/\s+/g, " ").trim();
  if (!plain) return undefined;
  const sentences = plain.split(/(?<=[.!?])\s+/).filter(Boolean);
  // the sentence that carries the ask usually has a bold target in it ("make **13**"); otherwise the last one
  const pick = [...sentences].reverse().find((x) => /\*\*/.test(x)) ?? sentences[sentences.length - 1];
  const clean = pick.replace(/\*\*|__/g, "");
  return clean.length > 220 ? `${clean.slice(0, 217)}…` : clean;
}

function Completion({ ctx, result }: { ctx: ConceptContext; result: CompletionResult }) {
  const { lesson, next } = ctx;
  const embed = useEmbed();
  return (
    <main className="min-h-0 flex-1 overflow-y-auto">
      <div className="pop-in mx-auto flex w-full max-w-md flex-col items-center px-4 py-16 text-center">
        <span className="grid h-16 w-16 place-items-center rounded-full bg-primary text-primary-ink">
          <Check className="h-8 w-8" strokeWidth={2.5} />
        </span>
        <h1 className="font-display mt-6 text-[2rem]">Lesson complete</h1>
        <p className="mt-2 text-ink-2">{lesson.title}</p>
        <div className="mt-8 grid w-full grid-cols-2 gap-3">
          <div className="card p-4">
            <p className="text-xs text-ink-3">XP earned</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums">+{result.xpGained}</p>
          </div>
          <div className="card p-4">
            <p className="text-xs text-ink-3">Streak</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums">
              {result.streak} {result.streak === 1 ? "day" : "days"}
            </p>
          </div>
        </div>
        {result.leveledUp && <p className="mt-4 text-sm text-brand">Level up: you&apos;re now a {result.rank}.</p>}
        <div className="mt-10 flex w-full flex-col gap-3">
          {next ? (
            <Link href={`/learn/${next.id}`} className="btn btn-primary !h-12 w-full !text-base">
              Next: {next.title} <ArrowRight className="h-4 w-4" />
            </Link>
          ) : (
            <Link href="/projects" className="btn btn-primary !h-12 w-full !text-base">
              Put it to work in a project <ArrowRight className="h-4 w-4" />
            </Link>
          )}
          {embed ? (
            // the lesson's own way out: the phone app closes the lesson and shows where the learner came from
            <button type="button" onClick={() => postToApp({ type: "close" })} className="btn !h-12 w-full">
              Back to Foundations
            </button>
          ) : (
            <Link href="/learn" className="btn !h-12 w-full">
              Back to Foundations
            </Link>
          )}
        </div>
      </div>
    </main>
  );
}
