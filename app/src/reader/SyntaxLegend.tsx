// 句法着色图例：点击色块可同时聚焦多个成分；英语附不规则动词图例与三态汇总入口。
import { href } from "../lib/router";
import { ALL_ROLES, toggleRole } from "../lib/syntaxFocus";
import { useReader } from "./context";
import { JP_ROLE_LABELS, ROLE_LABELS, type RoleId } from "./types";

const EN_ROLES: RoleId[] = ["subj", "pred", "obj", "comp", "mod", "conj"];
const JP_ROLES: RoleId[] = ["subj", "pred", "obj", "comp", "mod"];

export function SyntaxLegend({ onFocus }: { onFocus: (roles: readonly RoleId[]) => void }) {
  const { lang, syntaxOn, irregOn, focus } = useReader();
  const showIrreg = lang === "en" && irregOn;
  if (!syntaxOn && !showIrreg) return null;
  const labels = lang === "ja" ? JP_ROLE_LABELS : ROLE_LABELS;
  const roles = lang === "ja" ? JP_ROLES : EN_ROLES;
  return (
    <div className="rd-legend" role="group" aria-label="句法着色图例（可多选聚焦）">
      {syntaxOn && (
        <>
          <span className="rd-legend-label">句法着色</span>
          <button
            type="button"
            className={`rd-leg-chip${focus.length ? "" : " is-focus"}`}
            aria-pressed={!focus.length}
            onClick={() => onFocus(ALL_ROLES)}
          >
            全部
          </button>
          {roles.map((r) => (
            <button
              key={r}
              type="button"
              className={`rd-leg-chip rd-role-${r}${focus.includes(r) ? " is-focus" : ""}`}
              aria-pressed={focus.includes(r)}
              onClick={() => onFocus(toggleRole(focus, r, roles.length))}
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
      {syntaxOn && <small className="rd-muted">（点色块只看该成分，可多选）</small>}
    </div>
  );
}
