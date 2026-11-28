import { GameSettings, ROLE_DEFINITIONS } from "../types.ts";
import { PatternCase, PatternExplanation } from "../solver/patterns.ts";

type PatternExplanationViewProps = {
  readonly explanation: PatternExplanation;
  readonly settings: GameSettings;
};

function sameReasons(cases: ReadonlyArray<PatternCase>): boolean {
  const first = cases[0];
  if (!first) return true;
  const key = first.reasons.join("\n");
  return cases.every((c) => c.reasons.join("\n") === key);
}

/**
 * 確定結論を「CO者の誰が本物か」で場合分けし、
 * それぞれの場合で結論が成り立つ理由を表示する
 */
export function PatternExplanationView(
  { explanation, settings }: PatternExplanationViewProps,
) {
  const nameOf = (id: string) =>
    settings.players.find((p) => p.id === id)?.name ?? id;
  const { cases } = explanation;

  // すべての場合で本物のCO者は共通事項としてまとめる
  const alwaysReal = new Set(
    (cases[0]?.coPlayers ?? []).filter((co) =>
      cases.every((c) =>
        c.coPlayers.some((x) => x.playerId === co.playerId && x.isReal)
      )
    ).map((co) => co.playerId),
  );
  const alwaysRealList = (cases[0]?.coPlayers ?? []).filter((co) =>
    alwaysReal.has(co.playerId)
  );

  if (sameReasons(cases)) {
    return (
      <div className="pattern-explanation">
        <p className="explanation-note">
          CO者の真偽 ({cases.length}{" "}
          パターン) に関係なく、次の理由で成り立ちます。
        </p>
        <ul className="pattern-reasons">
          {(cases[0]?.reasons ?? []).map((r) => <li key={r}>{r}</li>)}
        </ul>
      </div>
    );
  }

  return (
    <div className="pattern-explanation">
      <p className="explanation-note">
        成立する配役を「CO者のうち誰が本物か」で {cases.length}{" "}
        パターンに場合分けすると、どのパターンでも結論が成り立ちます。
        {alwaysRealList.length > 0 && (
          <>
            <br />
            全パターン共通で本物:{" "}
            {alwaysRealList.map((co) =>
              `${nameOf(co.playerId)} (${
                ROLE_DEFINITIONS[co.claimedRole].name
              })`
            ).join("、")}
          </>
        )}
      </p>
      <ol className="pattern-cases">
        {cases.map((c, i) => (
          <li key={i} className="pattern-case">
            <div className="pattern-case-header">
              <span className="pattern-case-label">パターン{i + 1}</span>
              <span className="pattern-case-worlds">{c.worlds} 通り</span>
            </div>
            <div className="pattern-case-roles">
              {c.coPlayers.filter((co) => !alwaysReal.has(co.playerId)).map((
                co,
              ) => (
                <span
                  key={co.playerId}
                  className={`pattern-chip ${
                    co.isReal ? "pattern-chip-real" : "pattern-chip-fake"
                  }`}
                >
                  {nameOf(co.playerId)}: {co.isReal
                    ? `本物の${ROLE_DEFINITIONS[co.claimedRole].name}`
                    : `偽${ROLE_DEFINITIONS[co.claimedRole].name} (${
                      co.roles.map((r) => ROLE_DEFINITIONS[r].name).join("/")
                    })`}
                </span>
              ))}
              {c.definite.map((d) => (
                <span key={d.playerId} className="pattern-chip">
                  {nameOf(d.playerId)}: {ROLE_DEFINITIONS[d.role].name}
                </span>
              ))}
            </div>
            <ul className="pattern-reasons">
              {c.reasons.map((r) => <li key={r}>{r}</li>)}
            </ul>
          </li>
        ))}
      </ol>
    </div>
  );
}
