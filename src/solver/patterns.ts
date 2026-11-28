import {
  GameEvent,
  GameSettings,
  Role,
  ROLE_DEFINITIONS,
  SolverPattern,
} from "../types.ts";
import { ALL_ROLES, GnosiaSolver, SolverOptions } from "./solver.ts";
import { Conclusion } from "./explain.ts";

const EPSILON = 1e-9;

/** CO者1人がそのパターンでどうなっているか */
export type PatternCOPlayer = {
  readonly playerId: string;
  readonly claimedRole: Role;
  // 本物なら true
  readonly isReal: boolean;
  // このパターンで取りうる役職 (本物なら claimedRole のみ)
  readonly roles: ReadonlyArray<Role>;
};

/** CO者のそれぞれが本物か偽物かの組み合わせ1つ分 */
export type PatternCase = {
  readonly coPlayers: ReadonlyArray<PatternCOPlayer>;
  readonly worlds: number;
  // CO者以外で、このパターンだと役職が確定する人物 (乗員を除く)
  readonly definite: ReadonlyArray<{
    readonly playerId: string;
    readonly role: Role;
  }>;
  // このパターンで対象人物が取りうる役職
  readonly targetRoles: ReadonlyArray<Role>;
  // このパターンで結論が成り立つ理由
  readonly reasons: ReadonlyArray<string>;
};

export type PatternExplanation = {
  readonly cases: ReadonlyArray<PatternCase>;
};

type GroupStats = {
  readonly worlds: number;
  readonly prob: (playerId: string, role: Role) => number;
};

/** 役職をCOした人物と、COした役職 (場合分けの軸) */
function getCOClaims(
  events: ReadonlyArray<GameEvent>,
): ReadonlyMap<string, Role> {
  const claims = new Map<string, Role>();
  for (const ev of events) {
    if (ev.type !== "CO") continue;
    claims.set(ev.playerId, ev.claimedRole);
    if (ev.partnerPlayerId) claims.set(ev.partnerPlayerId, ev.claimedRole);
  }
  return claims;
}

function roleCount(settings: GameSettings, role: Role): number {
  const r = settings.roles;
  switch (role) {
    case "GNOSIA":
      return r.gnosiaCount;
    case "ENGINEER":
      return r.hasEngineer ? 1 : 0;
    case "DOCTOR":
      return r.hasDoctor ? 1 : 0;
    case "GUARDIAN_ANGEL":
      return r.hasGuardianAngel ? 1 : 0;
    case "GUARD_DUTY":
      return r.hasGuardDuty ? 2 : 0;
    case "AC_FOLLOWER":
      return r.hasACFollower ? 1 : 0;
    case "BUG":
      return r.hasBug ? 1 : 0;
    case "CREW":
      return 0;
  }
}

function mergeStats(patterns: ReadonlyArray<SolverPattern>): GroupStats {
  const worlds = patterns.reduce((sum, p) => sum + p.worlds, 0);
  return {
    worlds,
    prob: (playerId, role) =>
      patterns.reduce(
        (sum, p) =>
          sum + (p.roleProbabilities[playerId]?.[role] ?? 0) * p.worlds,
        0,
      ) / worlds,
  };
}

/**
 * 確定結論を「CO者のうち誰が本物か」で場合分けして、
 * それぞれの場合で結論が成り立つ理由を求める。
 */
export function explainByPatterns(
  settings: GameSettings,
  events: ReadonlyArray<GameEvent>,
  options: SolverOptions,
  playerId: string,
  conclusion: Conclusion,
): PatternExplanation | undefined {
  const claims = getCOClaims(events);
  const coIds = [...claims.keys()];
  const result = new GnosiaSolver(settings, events).solve({
    ...options,
    patternPlayerIds: coIds,
  });
  if (result.hasContradiction || result.totalPossibleWorlds === 0) {
    return undefined;
  }
  const patterns = result.patterns;
  if (!patterns || patterns.length === 0) return undefined;

  // 本物/偽物の組み合わせでまとめる
  const groups = new Map<string, Array<SolverPattern>>();
  for (const p of patterns) {
    const key = coIds.map((id) => p.assignment[id] === claims.get(id) ? 1 : 0)
      .join("");
    const list = groups.get(key) ?? [];
    list.push(p);
    groups.set(key, list);
  }

  const nameOf = (id: string) =>
    settings.players.find((p) => p.id === id)?.name ?? id;

  const cases = [...groups.values()].map((group): PatternCase => {
    const stats = mergeStats(group);
    const coPlayers = coIds.map((id): PatternCOPlayer => {
      const claimedRole = claims.get(id) ?? "CREW";
      const roles = ALL_ROLES.filter((r) => stats.prob(id, r) > EPSILON);
      return {
        playerId: id,
        claimedRole,
        isReal: roles.length === 1 && roles[0] === claimedRole,
        roles,
      };
    });
    const definite = settings.players.flatMap((p) => {
      if (claims.has(p.id)) return [];
      const role = ALL_ROLES.find((r) => stats.prob(p.id, r) >= 1 - EPSILON);
      return role && role !== "CREW" ? [{ playerId: p.id, role }] : [];
    });
    const targetRoles = ALL_ROLES.filter((r) =>
      stats.prob(playerId, r) > EPSILON
    );
    return {
      coPlayers,
      worlds: stats.worlds,
      definite,
      targetRoles,
      reasons: buildReasons(
        settings,
        events,
        stats,
        claims,
        playerId,
        conclusion,
        nameOf,
      ),
    };
  }).sort((a, b) => b.worlds - a.worlds);

  return { cases };
}

function buildReasons(
  settings: GameSettings,
  events: ReadonlyArray<GameEvent>,
  stats: GroupStats,
  claims: ReadonlyMap<string, Role>,
  target: string,
  conclusion: Conclusion,
  nameOf: (id: string) => string,
): ReadonlyArray<string> {
  const t = nameOf(target);
  const isSure = (id: string, role: Role) =>
    stats.prob(id, role) >= 1 - EPSILON;
  const realEngineerJudges = (judgement: "HUMAN" | "GNOSIA") =>
    events.flatMap((ev) =>
      ev.type === "INVESTIGATION" && ev.targetId === target &&
        ev.result === judgement && isSure(ev.investigatorId, "ENGINEER")
        ? [ev.investigatorId]
        : []
    );
  const realDoctorJudges = (judgement: "HUMAN" | "GNOSIA") =>
    events.flatMap((ev) =>
      ev.type === "DOCTOR_REPORT" && ev.targetId === target &&
        ev.result === judgement && isSure(ev.reporterId, "DOCTOR")
        ? [ev.reporterId]
        : []
    );
  const disappeared = events.some((ev) =>
    ev.type === "DISAPPEARANCE" && ev.disappearedPlayerIds.includes(target)
  );

  /** その役職の枠が対象以外で埋まっていることの説明 */
  const slotFilled = (role: Role): string | undefined => {
    const count = roleCount(settings, role);
    if (count === 0) return undefined;
    const name = ROLE_DEFINITIONS[role].name;
    const sure: Array<string> = [];
    const maybe: Array<string> = [];
    for (const p of settings.players) {
      if (p.id === target) continue;
      const pr = stats.prob(p.id, role);
      if (pr >= 1 - EPSILON) sure.push(nameOf(p.id));
      else if (pr > EPSILON) maybe.push(nameOf(p.id));
    }
    if (sure.length >= count) {
      return `${name}枠 (${count}人) は ${sure.join("・")} で埋まっている`;
    }
    if (maybe.length > 0 && maybe.length <= 4) {
      const rest = count - sure.length;
      return `${name}枠 (${count}人) は ${
        sure.length > 0 ? `${sure.join("・")} と ` : ""
      }${maybe.join("・")} のうち${rest}人 で埋まっている`;
    }
    return undefined;
  };

  /** 対象がその敵役職ではない理由 */
  const notRole = (role: Role): string => {
    const name = ROLE_DEFINITIONS[role].name;
    if (role === "GNOSIA") {
      for (const e of realEngineerJudges("HUMAN")) {
        return `本物のエンジニア ${
          nameOf(e)
        } が ${t} を人間と判定 → グノーシアではない`;
      }
      for (const d of realDoctorJudges("HUMAN")) {
        return `本物のドクター ${
          nameOf(d)
        } が ${t} を人間と判定 → グノーシアではない`;
      }
      if (disappeared) return `${t} は消滅した → グノーシアではない`;
    }
    const slot = slotFilled(role);
    if (slot) return `${slot} → ${t} は${name}ではない`;
    return `このパターンの他の制約から ${t} は${name}ではない`;
  };

  const claimed = claims.get(target);
  const realCOReason = (): string | undefined => {
    if (claimed === undefined || !isSure(target, claimed)) return undefined;
    return `このパターンでは ${t} が本物の${ROLE_DEFINITIONS[claimed].name}`;
  };
  const fakeCOReason = (): string | undefined => {
    if (claimed === undefined || stats.prob(target, claimed) > EPSILON) {
      return undefined;
    }
    return `${t} は${
      ROLE_DEFINITIONS[claimed].name
    }COしているが偽物 → 嘘のCOをするのは敵陣営だけ`;
  };
  const blackReasons = (): ReadonlyArray<string> => [
    ...realEngineerJudges("GNOSIA").map((e) =>
      `本物のエンジニア ${nameOf(e)} が ${t} をグノーシアと判定`
    ),
    ...realDoctorJudges("GNOSIA").map((d) =>
      `本物のドクター ${nameOf(d)} が ${t} をグノーシアと判定`
    ),
  ];
  const enemyRoles: ReadonlyArray<Role> = ["GNOSIA", "AC_FOLLOWER", "BUG"];
  const notEnemyReasons = (): ReadonlyArray<string> => {
    const real = realCOReason();
    if (real) return [real];
    return enemyRoles.filter((r) => roleCount(settings, r) > 0).map(notRole);
  };

  switch (conclusion.kind) {
    case "NOT_ENEMY":
      return notEnemyReasons();
    case "ENEMY": {
      const reasons = [...blackReasons()];
      const fake = fakeCOReason();
      if (fake) reasons.push(fake);
      return reasons.length > 0
        ? reasons
        : [`このパターンの他の制約から ${t} は敵陣営`];
    }
    case "ROLE": {
      const role = conclusion.role;
      const name = ROLE_DEFINITIONS[role].name;
      if (role === "GNOSIA") {
        const reasons = [...blackReasons()];
        if (reasons.length === 0) {
          const fake = fakeCOReason();
          if (fake) reasons.push(fake);
          for (const r of ["AC_FOLLOWER", "BUG"] as const) {
            if (roleCount(settings, r) > 0) reasons.push(notRole(r));
          }
        }
        return reasons.length > 0
          ? reasons
          : [`このパターンの他の制約から ${t} はグノーシア`];
      }
      if (role === "AC_FOLLOWER" || role === "BUG") {
        const reasons: Array<string> = [];
        const fake = fakeCOReason();
        if (fake) reasons.push(fake);
        if (role === "AC_FOLLOWER") reasons.push(notRole("GNOSIA"));
        return reasons;
      }
      if (claimed === role) {
        // COした役職で確定している場合は「偽物 (敵陣営) ではありえない」ことが理由
        const coCount = [...claims.values()].filter((r) => r === role).length;
        if (role === "GUARD_DUTY") {
          return [
            `${name}になれるのは${name}COした人だけ → ${name}枠 (${
              roleCount(settings, role)
            }人) はCOした${coCount}人で埋まる`,
          ];
        }
        if (
          !settings.allowHiddenRoles && coCount <= roleCount(settings, role)
        ) {
          return [
            `${name}をCOしたのは ${t} だけで、潜伏なしの設定なので本物`,
          ];
        }
        return [
          `${t} は${name}COしている → 敵陣営でなければ本物`,
          ...enemyRoles.filter((r) => roleCount(settings, r) > 0).map(notRole),
        ];
      }
      const real = realCOReason();
      if (real) return [real];
      const reasons = [...notEnemyReasons()];
      const others =
        (ALL_ROLES.filter((r) =>
          r !== role && r !== "CREW" && !enemyRoles.includes(r)
        )).flatMap((r) => {
          const s = slotFilled(r);
          return s ? [`${s} → ${t} は${ROLE_DEFINITIONS[r].name}ではない`] : [];
        });
      reasons.push(...others);
      if (reasons.length === 0) {
        reasons.push(`このパターンの他の制約から ${t} は${name}`);
      }
      return reasons;
    }
  }
}
