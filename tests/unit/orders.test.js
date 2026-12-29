// ============================================================================
// tests/unit/orders.test.js
// Testes unitários para o domínio de pedidos
// ============================================================================

import test from "node:test";
import assert from "node:assert/strict";
import { seed, change } from "../../core.js";

test("add item to table reduces stock", () => {
  const s = seed();
  const a = s.users[1];
  s = change(s, a, "open", { initial: 10000 });
  s = change(s, a, "add", { table: 1, product: 6, qty: 2 });
  assert.equal(s.products[5].stock, 30); // 32 - 2
});

test("cancel item restores stock", () => {
  const s = seed();
  const a = s.users[1];
  s = change(s, a, "open", { initial: 10000 });
  s = change(s, a, "add", { table: 1, product: 6, qty: 2 });
  assert.equal(s.products[5].stock, 30);
  s = change(s, a, "cancel", { table: 1, item: s.tables[0].items[0].id });
  assert.equal(s.products[5].stock, 32);
});

test("pay order requires all items sent", () => {
  const s = seed();
  const a = s.users[1];
  s = change(s, a, "open", { initial: 10000 });
  s = change(s, a, "add", { table: 1, product: 6, qty: 2 });
  assert.throws(() => change(s, a, "pay", { table: 1, payments: [{ method: "Pix", value: 1600 }] }));
});

test("pay order succeeds when all items sent", () => {
  const s = seed();
  const a = s.users[1];
  s = change(s, a, "open", { initial: 10000 });
  s = change(s, a, "add", { table: 1, product: 6, qty: 2 });
  s = change(s, a, "send", { table: 1 });
  s = change(s, a, "pay", { table: 1, payments: [{ method: "Pix", value: 1600 }] });
  assert.equal(s.tables[0].items.length, 0);
});

test("create order for delivery", () => {
  const s = seed();
  const a = s.users[1];
  s = change(s, a, "delivery", {
    customer: "Cliente Teste",
    address: "Rua A, 100",
    zone: "Centro",
    method: "Pix",
    items: [{ product: 7, qty: 2 }],
  });
  assert.equal(s.deliveries.length, 1);
  assert.equal(s.deliveries[0].customer, "Cliente Teste");
  assert.equal(s.deliveries[0].amount, 1400 + 500); // 2 * 700 + 500 delivery fee
});
