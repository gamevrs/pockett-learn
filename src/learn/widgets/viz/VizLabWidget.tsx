"use client";

import React from "react";
import { InlineProse } from "@/components/ui/Prose";
import { VizLab } from "@/components/viz/VizLab";
import type { WidgetProps } from "@/learn/widget";
import type { VizLabProps } from "./model";

/** A Visual Lab simulator in a lesson step (props in model.ts). Reports { ran, snapshot, practiceCorrect } for goals. */
export function VizLabWidget({ props, onChange }: WidgetProps<VizLabProps>) {
  return (
    <div className="w-full min-w-0">
      {(props.title || props.task) && (
        <div className="mb-3">
          {props.title && <p className="font-semibold text-ink">{props.title}</p>}
          {props.task && (
            <p className="mt-0.5 text-sm text-ink-2">
              <InlineProse text={props.task} />
            </p>
          )}
        </div>
      )}
      <VizLab slug={props.sim} initialInput={props.input} preRun={props.ops} allow={props.allow} practiceOnly={props.practice} variant="lesson" onState={onChange} />
    </div>
  );
}
