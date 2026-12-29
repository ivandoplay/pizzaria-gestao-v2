// ============================================================================
// tests/unit/cash.test.js
// Testes unitários para o domínio de caixa
// ============================================================================

import test from "node:test";
import assert from "node:assert/strict";
import { seed, change, shiftSummary } from "../../core.js";

test("open shift sets initial balance", () => {
  const s = seed();
  const a = s.users[1];
  s = change(s, a, "open", { initial: 5000 });
  assert.equal(s.shift.initial, 5000);
  assert.equal(s.shift.actor, a.name);
});

test("close shift calculates difference", () => {
  const s = seed();
  const a = s.users[1];
  s = change(s, a, "open", { initial: 10000 });
  s = change(s, a, "add", { table: 1, product: 6, qty: 2 });
  s = change(s, a, "send", { table: 1 });
  s = change(s, a, "pay", { table: 1, payments: [{ method: "Pix", value: 1600 }] });
  s = change(s, a, "close", { counted: 11000 });
  assert.equal(s.shifts[0].difference, 0);
});

test("cash move records sangria and reforço", () => {
  const s = seed();
  const a = s.users[1];
  s = change(s, a, "open", { initial: 10000 });
  s = change(s, a, "move", { kind: "Sangria", value: 1000, reason: "teste" });
  s = change(s, a, "move", { kind: "Reforço", value: 500, reason: "teste" });
  const summary = shiftSummary(s);
  assert.equal(summary.withdraw, 1000);
  assert.equal(summary.reinforce, 500);
});
