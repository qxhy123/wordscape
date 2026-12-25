// 句法着色图例：点击色块单独聚焦某一成分；英语附不规则动词图例与三态汇总入口。
import { href } from "../lib/router";
import { useReader } from "./context";
import { JP_ROLE_LABELS, ROLE_LABELS, type RoleId } from "./types";

const EN_ROLES: RoleId[] = ["subj", "pred", "obj", "comp", "mod", "conj"];
const JP_ROLES: RoleId[] = ["subj", "pred", "obj", "comp", "mod"];

export function SyntaxLegend({ onFocus }: { onFocus: (role: RoleId | null) => void }) {
  const { lang, syntaxOn, irregOn, focus } = useReader();
  const showIrreg = lang === "en" && irregOn;
  if (!syntaxOn && !showIrreg) return null;
  const labels = lang === "ja" ? JP_ROLE_LABELS : ROLE_LABELS;
  return (
    <div className="rd-legend" role="group" aria-label="句法着色图例与单成分聚焦">
      {syntaxOn && (
        <>
          <span className="rd-legend-label">句法着色</span>
          {(lang === "ja" ? JP_ROLES : EN_ROLES).map((r) => (
            <button
              key={r}
              type="button"
              className={`rd-leg-chip rd-role-${r}${focus === r ? " is-focus" : ""}`}
              aria-pressed={focus === r}
              onClick={() => onFocus(focus === r ? null : r)}
            >
              {labels[r]}
            </button>
          ))}
        </>
      )}
      {showIrreg && (
        <>
          <span className="rd-leg-chip rd-irreg-chip">不规则动词</span>
          <a className="rd-legend-link" href={href({ page: "irregular" })} title="查看跨四册不规则动词三态汇总">
            三态汇总 →
          </a>
        </>
      )}
      {syntaxOn && <small className="rd-muted">（点色块可单独聚焦该成分）</small>}
    </div>
  );
}
