"use client";

import React from "react";
import { ChevronLeft, ChevronRight, Pause, Play, SkipBack, SkipForward } from "lucide-react";

export const SPEEDS = [0.5, 1, 2, 4] as const;

/**
 * Playback controls: start, step back, play/pause, step forward, end, a scrubber and the speed. Every target is at least
 * 40 px. The frame counter is announced politely; the note above carries the real content.
 */
export function Transport({
  at,
  total,
  playing,
  speed,
  onSeek,
  onPlay,
  onSpeed,
  className = "",
}: {
  at: number;
  total: number;
  playing: boolean;
  speed: number;
  onSeek: (to: number) => void;
  onPlay: (on: boolean) => void;
  onSpeed: (s: number) => void;
  className?: string;
}) {
  const last = Math.max(0, total - 1);
  const none = total <= 1;
  const icon = "grid h-10 w-10 shrink-0 place-items-center rounded-full text-ink-2 transition-colors hover:bg-surface-2 hover:text-ink disabled:opacity-35 disabled:hover:bg-transparent";
  return (
    <div className={`grid gap-1.5 ${className}`} role="group" aria-label="Playback">
      <div className="flex items-center gap-2">
        <input
          type="range"
          min={0}
          max={last}
          value={Math.min(at, last)}
          disabled={none}
          onChange={(e) => onSeek(Number(e.target.value))}
          aria-label="Step"
          aria-valuetext={`Step ${at + 1} of ${total}`}
          className="viz-scrub h-10 min-w-0 flex-1 cursor-pointer disabled:cursor-default"
          style={{ ["--pct" as string]: `${last ? (Math.min(at, last) / last) * 100 : 0}%` }}
        />
        <span className="min-w-[4.25rem] text-right font-mono text-xs tabular-nums text-ink-3" aria-live="polite">
          {Math.min(at, last) + 1} / {Math.max(1, total)}
        </span>
      </div>
      <div className="flex items-center gap-0.5 sm:gap-1">
        <button type="button" className={icon} onClick={() => onSeek(0)} disabled={none || at === 0} aria-label="Go to the first step" title="First step">
          <SkipBack className="h-4 w-4" />
        </button>
        <button type="button" className={icon} onClick={() => onSeek(at - 1)} disabled={none || at === 0} aria-label="Step back" title="Step back (←)">
          <ChevronLeft className="h-5 w-5" />
        </button>
        <button
          type="button"
          className="btn btn-primary !h-10 !min-w-[5.5rem] !px-4"
          onClick={() => onPlay(!playing)}
          disabled={none}
          aria-label={playing ? "Pause" : at >= last ? "Replay" : "Play"}
          title={`${playing ? "Pause" : "Play"} (Space)`}
        >
          {playing ? <Pause className="h-4 w-4" fill="currentColor" /> : <Play className="h-4 w-4" fill="currentColor" />}
          <span>{playing ? "Pause" : at >= last && !none ? "Replay" : "Play"}</span>
        </button>
        <button type="button" className={icon} onClick={() => onSeek(at + 1)} disabled={none || at >= last} aria-label="Step forward" title="Step forward (→)">
          <ChevronRight className="h-5 w-5" />
        </button>
        <button type="button" className={icon} onClick={() => onSeek(last)} disabled={none || at >= last} aria-label="Go to the last step" title="Last step">
          <SkipForward className="h-4 w-4" />
        </button>
        <label className="ml-auto flex items-center gap-1.5 text-xs text-ink-3">
          <span className="hidden min-[400px]:inline">Speed</span>
          <select className="input !h-10 !w-[4.5rem] !px-2 font-mono !text-sm" value={speed} onChange={(e) => onSpeed(Number(e.target.value))} aria-label="Playback speed">
            {SPEEDS.map((s) => (
              <option key={s} value={s}>
                {s}×
              </option>
            ))}
          </select>
        </label>
      </div>
    </div>
  );
}
