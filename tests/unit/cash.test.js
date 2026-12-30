// ============================================================================
// tests/unit/cash.test.js
// Testes unitários para o domínio de caixa
// ============================================================================

import test from "node:test";
import assert from "node:assert/strict";
import { seed, change, shiftSummary } from "../../core.js";

test("open shift sets initial balance", () => {
  let s = seed();
  const a = s.users[1];
  s = change(s, a, "open", { initial: 5000 });
  assert.equal(s.shift.initial, 5000);
  assert.equal(s.shift.actor, a.name);
});

test("close shift calculates difference", () => {
  let s = seed();
  const a = s.users[1];
  s = change(s, a, "open", { initial: 10000 });
  s = change(s, a, "add", { table: 1, product: 6, qty: 2 });
  s = change(s, a, "send", { table: 1 });
  s = change(s, a, "pay", { table: 1, payments: [{ method: "Pix", value: 1600 }] });
  s = change(s, a, "close", { counted: 10000 });
  assert.equal(s.shifts[0].difference, 0);
});

test("cash move records sangria and reforço", () => {
  let s = seed();
  const a = s.users[1];
  s = change(s, a, "open", { initial: 10000 });
  s = change(s, a, "move", { kind: "Sangria", value: 1000, reason: "teste" });
  s = change(s, a, "move", { kind: "Reforço", value: 500, reason: "teste" });
  const summary = shiftSummary(s);
  assert.equal(summary.withdraw, 1000);
  assert.equal(summary.reinforce, 500);
});

test("close shift is blocked while a courier delivery is still out", () => {
  let state = seed();
  const cashier = state.users[1];
  state = change(state, cashier, "open", { initial: 5000 });
  state.deliveries.push({ id: 880, status: "out", driver: state.users[3].id });
  assert.throws(() => change(state, cashier, "close", { counted: 5000 }), /Entregas em andamento/);
  assert.ok(state.shift);
});

test("cash received by a driver must be remitted before closing the shift", () => {
  let state = seed();
  const admin = state.users[0];
  const cashier = state.users[1];
  const driver = state.users[3];
  state = change(state, cashier, "open", { initial: 5000 });
  state = change(state, cashier, "delivery", {
    customer: "Cliente de teste",
    address: "Rua de teste, 10",
    zone: "Centro",
    method: "Dinheiro",
    items: [{ product: 7, qty: 1 }],
  });
  const deliveryId = state.deliveries[0].id;
  state = change(state, cashier, "dispatch", { id: deliveryId, driver: driver.id });
  state = change(state, driver, "delivered", { id: deliveryId, method: "Dinheiro", received: state.deliveries[0].amount });
  assert.throws(() => change(state, cashier, "close", { counted: 5000 }), /dinheiro de entregadores sem repasse/i);
  state = change(state, admin, "remit", { id: state.sales[0].id });
  state = change(state, cashier, "close", { counted: 5000 + state.sales[0].amount });
  assert.equal(state.shift, null);
  assert.equal(state.shifts.at(-1).counted, 5000 + state.sales[0].amount);
});

test("cash move rejects zero, negative, invalid kind and blank reason", () => {
  let state = seed();
  const cashier = state.users[1];
  state = change(state, cashier, "open", { initial: 5000 });
  for (const payload of [
    { kind: "Sangria", value: 0, reason: "teste" },
    { kind: "Sangria", value: -1, reason: "teste" },
    { kind: "Outro", value: 100, reason: "teste" },
    { kind: "Reforço", value: 100, reason: "   " },
  ]) {
    assert.throws(() => change(state, cashier, "move", payload));
  }
});
