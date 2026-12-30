// ============================================================================
// tests/unit/orders.test.js
// Testes unitários para o domínio de pedidos
// ============================================================================

import test from "node:test";
import assert from "node:assert/strict";
import { seed, change } from "../../core.js";

test("add item to table reduces stock", () => {
  let s = seed();
  const a = s.users[1];
  s = change(s, a, "open", { initial: 10000 });
  s = change(s, a, "add", { table: 1, product: 6, qty: 2 });
  assert.equal(s.products[5].stock, 30); // 32 - 2
});

test("cancel item restores stock", () => {
  let s = seed();
  const a = s.users[1];
  s = change(s, a, "open", { initial: 10000 });
  s = change(s, a, "add", { table: 1, product: 6, qty: 2 });
  assert.equal(s.products[5].stock, 30);
  s = change(s, a, "cancel", { table: 1, item: s.tables[0].items[0].id });
  assert.equal(s.products[5].stock, 32);
  const audit = s.audit.at(-1);
  assert.equal(audit.action, "cancel");
  assert.match(audit.detail.name, /Coca-Cola/);
  assert.equal(audit.detail.qty, 2);
  assert.equal(audit.detail.sent, false);
});

test("cancelling an unsent item does not create a kitchen cancellation ticket", () => {
  let s = seed();
  const a = s.users[1];
  s = change(s, a, "open", { initial: 10000 });
  s = change(s, a, "add", { table: 1, product: 6, qty: 1 });
  s = change(s, a, "cancel", { table: 1, item: s.tables[0].items[0].id, reason: "Cliente mudou" });
  assert.equal(s.jobs.length, 0);
  assert.equal(s.tables[0].items.length, 0);
});

test("cancelling an item already sent creates a kitchen cancellation ticket", () => {
  let s = seed();
  const a = s.users[1];
  s = change(s, a, "open", { initial: 10000 });
  s = change(s, a, "add", { table: 1, product: 6, qty: 2 });
  s = change(s, a, "send", { table: 1 });
  assert.equal(s.jobs.at(-1).lines[0], "CONSUMO NO LOCAL");
  const itemId = s.tables[0].items[0].id;
  s = change(s, a, "cancel", { table: 1, item: itemId, reason: "Cliente desistiu" });
  const cancellation = s.jobs.find(job => job.title.includes("CANCELAMENTO"));
  assert.ok(cancellation);
  assert.equal(cancellation.kind, "kitchen");
  assert.equal(cancellation.lines[0], "CONSUMO NO LOCAL");
  assert.match(cancellation.lines.join(" "), /CANCELAR PREPARO/);
  assert.match(cancellation.lines.join(" "), /2x/);
  assert.match(cancellation.lines.join(" "), /Cliente desistiu/);
  assert.equal(s.tables[0].items.length, 0);
  const audit = s.audit.at(-1);
  assert.equal(audit.action, "cancel");
  assert.match(audit.detail.name, /Coca-Cola/);
  assert.equal(audit.detail.qty, 2);
  assert.equal(audit.detail.sent, true);
});

test("cancelling a full salon tab restores stock and notifies kitchen for sent items", () => {
  let s = seed();
  const waiter = s.users[2];
  s = change(s, waiter, "add", { table: 1, product: 6, qty: 2 });
  s = change(s, waiter, "send", { table: 1 });
  s = change(s, waiter, "add", { table: 1, product: 7, qty: 1 });
  const before = s.products[5].stock;
  s = change(s, waiter, "cancelSalonOrder", { table: 1, reason: "Cliente desistiu" });
  assert.equal(s.products[5].stock, before + 2);
  assert.equal(s.products[6].stock, 24);
  assert.equal(s.tables[0].items.length, 0);
  assert.equal(s.jobs.filter(job => job.title.includes("CANCELAMENTO")).length, 1);
  const cancellation = s.jobs.find(job => job.title.includes("CANCELAMENTO"));
  assert.equal(cancellation.lines[0], "CONSUMO NO LOCAL");
  assert.match(cancellation.lines.join(" "), /2x Coca-Cola/);
  assert.match(cancellation.lines.join(" "), /Cliente desistiu/);
  const audit = s.audit.at(-1);
  assert.equal(audit.action, "cancelSalonOrder");
  assert.equal(audit.detail.itemCount, 2);
  assert.equal(audit.detail.items.length, 2);
  assert.match(audit.detail.items[0].name, /Coca-Cola/);
});

test("cancelling a full salon tab with no sent items does not print a kitchen notice", () => {
  let s = seed();
  const waiter = s.users[2];
  s = change(s, waiter, "add", { table: 1, product: 6, qty: 1 });
  s = change(s, waiter, "cancelSalonOrder", { table: 1, reason: "Pedido duplicado" });
  assert.equal(s.tables[0].items.length, 0);
  assert.equal(s.jobs.length, 0);
});

test("an empty open salon tab can still be closed and released", () => {
  const s = seed();
  s.orders = [{ id: 77, status: "open" }];
  s.tables[0].orderId = 77;
  const next = change(s, s.users[2], "cancelSalonOrder", { table: 1, reason: "Cliente desistiu antes de pedir" });
  assert.equal(next.orders[0].status, "cancelled");
  assert.equal(next.tables[0].orderId, undefined);
  assert.equal(next.jobs.length, 0);
});

test("full salon tab cancellation requires a reason", () => {
  const s = seed();
  assert.throws(
    () => change(s, s.users[2], "cancelSalonOrder", { table: 1, reason: "" }),
    /motivo/i
  );
});

test("pay order requires all items sent", () => {
  let s = seed();
  const a = s.users[1];
  s = change(s, a, "open", { initial: 10000 });
  s = change(s, a, "add", { table: 1, product: 6, qty: 2 });
  assert.throws(() => change(s, a, "pay", { table: 1, payments: [{ method: "Pix", value: 1600 }] }));
});

test("pay order succeeds when all items sent", () => {
  let s = seed();
  const a = s.users[1];
  s = change(s, a, "open", { initial: 10000 });
  s = change(s, a, "add", { table: 1, product: 6, qty: 2 });
  s = change(s, a, "send", { table: 1 });
  s = change(s, a, "pay", { table: 1, payments: [{ method: "Pix", value: 1600 }] });
  assert.equal(s.tables[0].items.length, 0);
});

test("create order for delivery", () => {
  let s = seed();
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
