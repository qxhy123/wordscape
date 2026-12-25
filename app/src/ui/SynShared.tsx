import { Check, X } from "lucide-react";
import { useState } from "react";
import type { SynOpt } from "../atlas/types";

/** 说明文字里用 *词* 标出被讲的词；语言由外层元素的 lang 决定。 */
export function Starred({ text }: { text: string }) {
  return (
    <>
      {text.split(/(\*[^*]+\*)/g).map((part, i) =>
        part.startsWith("*") && part.endsWith("*") && part.length > 2 ? (
          <b key={i}>{part.slice(1, -1)}</b>
        ) : (
          part
        ),
      )}
    </>
  );
}

/** 换一换：哪个词能填进去？揭晓前不露答案（包括 aria 和 title）。 */
export function SynSwapQuestion({
  sentence,
  tr,
  opts,
  why,
  lang,
}: {
  /** 含 ___ 的题面。 */
  sentence: string;
  tr: string;
  opts: SynOpt[];
  why: string;
  lang: "en" | "ja";
}) {
  const [picked, setPicked] = useState<number | null>(null);
  const revealed = picked !== null;
  const correct = opts.filter((o) => o[2] === 1);
  const wrong = opts.filter((o) => o[2] === 0);
  const pickedOpt = picked === null ? undefined : opts[picked];
  const fill = pickedOpt?.[2] === 1 ? pickedOpt[1] : (correct[0]?.[1] ?? "");
  const at = sentence.indexOf("___");
  const before = at >= 0 ? sentence.slice(0, at) : sentence;
  const after = at >= 0 ? sentence.slice(at + 3) : "";

  return (
    <div className="syn-swap">
      <p className="syn-swap-en" lang={lang}>
        {before}
        {revealed ? (
          <mark className="syn-swap-fill">{fill}</mark>
        ) : (
          <span className="syn-swap-blank" role="img" aria-label="空格" />
        )}
        {after}
      </p>
      <div className="syn-opts">
        {opts.map((opt, i) => {
          const ok = opt[2] === 1;
          return (
            <button
              key={`${opt[0]}-${i}`}
              type="button"
              className={`syn-opt${revealed ? (ok ? " is-ok" : " is-no") : ""}${i === picked ? " is-picked" : ""}`}
              onClick={() => setPicked((p) => (p === null ? i : p))}
              aria-disabled={revealed || undefined}
            >
              <span className="syn-opt-form" lang={lang}>
                {opt[1]}
              </span>
              {revealed && (
                <span className="syn-opt-mark">
                  {ok ? (
                    <Check size={14} aria-hidden="true" />
                  ) : (
                    <X size={14} aria-hidden="true" />
                  )}
                  {ok ? "能填" : "不能填"}
                  {i === picked && (
                    <span className="syn-opt-picked">你选的</span>
                  )}
                </span>
              )}
            </button>
          );
        })}
      </div>
      <div className="syn-swap-live" aria-live="polite">
        {revealed && (
          <>
            <p className="syn-swap-tr">{tr}</p>
            <p className="syn-swap-why">{why}</p>
            <p className="syn-sr-only">
              {correct.map((o) => o[1]).join("、")} 能填；
              {wrong.map((o) => o[1]).join("、")} 不能填。
            </p>
          </>
        )}
      </div>
    </div>
  );
}
