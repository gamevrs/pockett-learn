import React from "react";
import { CODE_SURFACE, CodePane } from "@/learn/widgets/dsa/ui";
import type { TraceLang } from "@/learn/widgets/iv/model";

/**
 * The player's pseudo-code pane. Plain pseudo-code ("text") wraps long lines with a hanging indent, so a listing fits
 * the narrow side column instead of being cut off; real code keeps the highlighted, unwrapped CodePane.
 */
export function VizCode({ code, line, lang }: { code: string[]; line?: number; lang: TraceLang }) {
  if (lang !== "text") return <CodePane code={code.join("\n")} highlight={line ? [line - 1] : []} language={lang} />;
  return (
    <div className={`min-w-0 overflow-hidden ${CODE_SURFACE}`}>
      <pre className="whitespace-pre-wrap py-2 font-mono text-[12.5px] leading-[1.6]">
        {code.map((text, i) => {
          const indent = text.length - text.trimStart().length;
          const on = line === i + 1;
          return (
            <div
              key={i}
              className={`break-words border-l-2 pr-3 ${on ? "border-[#c5ee8a] bg-[#c5ee8a]/[0.12]" : "border-transparent"}`}
              style={{ paddingLeft: `calc(0.625rem + ${indent + 2}ch)`, textIndent: "-2ch" }}
              aria-current={on ? "step" : undefined}
            >
              <code className="text-[#e5e5e5]">{text.trimStart() || " "}</code>
            </div>
          );
        })}
      </pre>
    </div>
  );
}
