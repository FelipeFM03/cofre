import test from "node:test";
import assert from "node:assert/strict";
import { formatBRL, parseMoney, shiftMonth } from "../modules/money.js";

test("parses Brazilian currency into integer cents", () => {
  assert.equal(parseMoney("1.234,56"), 123456);
  assert.equal(parseMoney("-R$ 9,90"), -990);
  assert.ok(Number.isNaN(parseMoney("inválido")));
});

test("formats currency and shifts months across year boundaries", () => {
  assert.equal(formatBRL(-123456), "-R$ 1.234,56");
  assert.equal(shiftMonth("2026-01", -1), "2025-12");
  assert.equal(shiftMonth("2026-12", 1), "2027-01");
});
