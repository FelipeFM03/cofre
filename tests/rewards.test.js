import test from "node:test";
import assert from "node:assert/strict";
import { calculateMonthlyRewards } from "../modules/rewards.js";

test("rewards healthy financial habits and reaches the highest level", () => {
  const rewards = calculateMonthlyRewards(
    [{ date: "2026-03-08", type: "r" }],
    { rp: 10000, dp: 1000, late: 0 },
    "2026-03",
    false
  );

  assert.equal(rewards.xp, 85);
  assert.equal(rewards.level, "Guardião");
  assert.equal(rewards.maxLevel, true);
  assert.ok(rewards.badges.every(badge => badge.ok));
});

test("an overdue card invoice prevents the on-time achievement", () => {
  const rewards = calculateMonthlyRewards(
    [{ date: "2026-03-08", type: "d" }],
    { rp: 10000, dp: 1000, late: 0 },
    "2026-03",
    true
  );

  assert.equal(rewards.badges.find(badge => badge.name === "Contas em dia").ok, false);
  assert.equal(rewards.xp, 65);
});
