import { assert, assertEquals } from "@std/assert";
import { GameEvent, GameSettings } from "../types.ts";
import { explainByPatterns } from "./patterns.ts";

const settings: GameSettings = {
  players: [
    { "id": "player", "name": "主人公" },
    { "id": "setsu", "name": "セツ" },
    { "id": "gina", "name": "ジナ" },
    { "id": "sq", "name": "SQ" },
    { "id": "raqio", "name": "ラキオ" },
    { "id": "stella", "name": "ステラ" },
    { "id": "shigemichi", "name": "しげみち" },
    { "id": "chipie", "name": "シピ" },
    { "id": "comet", "name": "コメット" },
    { "id": "jonas", "name": "ジョナス" },
    { "id": "kukrushka", "name": "ククルシカ" },
    { "id": "otome", "name": "オトメ" },
    { "id": "remnan", "name": "レムナン" },
    { "id": "sha_ming", "name": "沙明" },
    { "id": "yuriko", "name": "夕里子" },
  ],
  roles: {
    "gnosiaCount": 3,
    "hasEngineer": true,
    "hasDoctor": true,
    "hasGuardianAngel": true,
    "hasGuardDuty": true,
    "hasACFollower": true,
    "hasBug": false,
  },
  allowHiddenRoles: false,
};

const events: ReadonlyArray<GameEvent> = [
  {
    "id": "e0",
    "type": "CO",
    "playerId": "player",
    "claimedRole": "ENGINEER",
    "day": 1,
  },
  {
    "id": "e1",
    "type": "CO",
    "playerId": "gina",
    "claimedRole": "ENGINEER",
    "day": 1,
  },
  {
    "id": "e2",
    "type": "CO",
    "playerId": "raqio",
    "claimedRole": "ENGINEER",
    "day": 1,
  },
  {
    "id": "e3",
    "type": "CO",
    "playerId": "chipie",
    "claimedRole": "DOCTOR",
    "day": 1,
  },
  {
    "id": "e4",
    "type": "CO",
    "playerId": "setsu",
    "partnerPlayerId": "kukrushka",
    "claimedRole": "GUARD_DUTY",
    "day": 1,
  },
  { "id": "e5", "type": "VOTE", "frozenPlayerId": "jonas", "day": 1 },
  {
    "id": "e6",
    "type": "DISAPPEARANCE",
    "disappearedPlayerIds": ["setsu"],
    "day": 1,
  },
  {
    "id": "e7",
    "type": "INVESTIGATION",
    "investigatorId": "player",
    "targetId": "comet",
    "result": "HUMAN",
    "day": 2,
  },
  {
    "id": "e8",
    "type": "INVESTIGATION",
    "investigatorId": "gina",
    "targetId": "sha_ming",
    "result": "HUMAN",
    "day": 2,
  },
  {
    "id": "e9",
    "type": "INVESTIGATION",
    "investigatorId": "raqio",
    "targetId": "sq",
    "result": "GNOSIA",
    "day": 2,
  },
  {
    "id": "e10",
    "type": "DOCTOR_REPORT",
    "reporterId": "chipie",
    "targetId": "jonas",
    "result": "HUMAN",
    "day": 2,
  },
  { "id": "e11", "type": "VOTE", "frozenPlayerId": "raqio", "day": 2 },
  {
    "id": "e12",
    "type": "DISAPPEARANCE",
    "disappearedPlayerIds": ["yuriko"],
    "day": 2,
  },
  {
    "id": "e13",
    "type": "INVESTIGATION",
    "investigatorId": "player",
    "targetId": "stella",
    "result": "HUMAN",
    "day": 3,
  },
  {
    "id": "e14",
    "type": "INVESTIGATION",
    "investigatorId": "gina",
    "targetId": "stella",
    "result": "HUMAN",
    "day": 3,
  },
  {
    "id": "e15",
    "type": "DOCTOR_REPORT",
    "reporterId": "chipie",
    "targetId": "raqio",
    "result": "HUMAN",
    "day": 3,
  },
  { "id": "e16", "type": "VOTE", "frozenPlayerId": "shigemichi", "day": 3 },
  {
    "id": "e17",
    "type": "DISAPPEARANCE",
    "disappearedPlayerIds": ["comet"],
    "day": 3,
  },
  {
    "id": "e18",
    "type": "INVESTIGATION",
    "investigatorId": "player",
    "targetId": "remnan",
    "result": "GNOSIA",
    "day": 4,
  },
  {
    "id": "e19",
    "type": "INVESTIGATION",
    "investigatorId": "gina",
    "targetId": "comet",
    "result": "HUMAN",
    "day": 4,
  },
  {
    "id": "e20",
    "type": "DOCTOR_REPORT",
    "reporterId": "chipie",
    "targetId": "shigemichi",
    "result": "GNOSIA",
    "day": 4,
  },
];

Deno.test("ステラの人間陣営確定を、真エンジニアごとの場合分けで説明する", () => {
  const explanation = explainByPatterns(settings, events, {}, "stella", {
    kind: "NOT_ENEMY",
  });
  assert(explanation);
  assertEquals(explanation.cases.length, 3);
  const raqioReal = explanation.cases.find((c) =>
    c.coPlayers.some((co) => co.playerId === "raqio" && co.isReal)
  );
  assert(raqioReal);
  assertEquals(raqioReal.reasons, [
    "グノーシア枠 (3人) は SQ・しげみち と 主人公・ジナ のうち1人 で埋まっている → ステラ はグノーシアではない",
    "AC主義者枠 (1人) は 主人公・ジナ のうち1人 で埋まっている → ステラ はAC主義者ではない",
  ]);
  const ginaReal = explanation.cases.find((c) =>
    c.coPlayers.some((co) => co.playerId === "gina" && co.isReal)
  );
  assert(ginaReal);
  assertEquals(ginaReal.reasons, [
    "本物のエンジニア ジナ が ステラ を人間と判定 → グノーシアではない",
    "AC主義者枠 (1人) は ラキオ で埋まっている → ステラ はAC主義者ではない",
  ]);
});

Deno.test("唯一のドクターCOは潜伏なし設定なので本物と説明する", () => {
  const explanation = explainByPatterns(settings, events, {}, "chipie", {
    kind: "ROLE",
    role: "DOCTOR",
  });
  assert(explanation);
  for (const c of explanation.cases) {
    assertEquals(c.reasons, [
      "ドクターをCOしたのは シピ だけで、潜伏なしの設定なので本物",
    ]);
  }
});
