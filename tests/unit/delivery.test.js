// ============================================================================
// tests/unit/delivery.test.js
// Testes unitários para o domínio de delivery
// ============================================================================

import test from "node:test";
import assert from "node:assert/strict";
import { seed, change } from "../../core.js";

test("create delivery with zone fee", () => {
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
  assert.equal(s.deliveries[0].zone, "Centro");
  assert.equal(s.deliveries[0].fee, 500);
  assert.equal(s.deliveries[0].status, "confirmed");
  assert.equal(s.jobs.at(-1).lines[0], "ENTREGA");
  assert.match(s.jobs.at(-1).lines[1], /2x/);
});

test("dispatch assigns driver", () => {
  let s = seed();
  const a = s.users[1];
  const d = s.users[3];
  s = change(s, a, "open", { initial: 0 });
  s = change(s, a, "delivery", {
    customer: "Cliente Teste",
    address: "Rua A, 100",
    zone: "Centro",
    method: "Pix",
    items: [{ product: 7, qty: 1 }],
  });
  const id = s.deliveries[0].id;
  s = change(s, a, "dispatch", { id, driver: d.id });
  assert.equal(s.deliveries[0].driver, d.id);
  assert.equal(s.deliveries[0].status, "out");
});

test("delivered records payment and change", () => {
  let s = seed();
  const a = s.users[1];
  const d = s.users[3];
  s = change(s, a, "open", { initial: 0 });
  s = change(s, a, "delivery", {
    customer: "Cliente Teste",
    address: "Rua A, 100",
    zone: "Centro",
    method: "Dinheiro",
    items: [{ product: 7, qty: 1 }],
  });
  const id = s.deliveries[0].id;
  s = change(s, a, "dispatch", { id, driver: d.id });
  s = change(s, d, "delivered", { id, method: "Dinheiro", received: 2000 });
  assert.equal(s.deliveries[0].status, "delivered");
  assert.equal(s.deliveries[0].change, 800); // 2000 - 1200 (700 produto + 500 taxa)
});

test("delivery creation is restricted to admin and cash roles", () => {
  const state = seed();
  const payload = {
    customer: "Cliente Teste",
    address: "Rua A, 100",
    zone: "Centro",
    items: [{ product: 7, qty: 1 }],
  };
  for (const actor of [state.users[2], state.users[3]]) {
    assert.throws(() => change(state, actor, "delivery", payload), /Acesso não permitido/);
  }
  assert.equal(state.deliveries.length, 0);
});

test("delivery creation rejects unknown zones without reserving stock", () => {
  const state = seed();
  const before = state.products.find((product) => product.id === 7).stock;
  assert.throws(() => change(state, state.users[1], "delivery", {
    customer: "Cliente Teste",
    address: "Rua A, 100",
    zone: "Bairro inexistente",
    items: [{ product: 7, qty: 1 }],
  }), /Qual é o bairro/);
  assert.equal(state.products.find((product) => product.id === 7).stock, before);
  assert.equal(state.deliveries.length, 0);
});

test("delivery creation rejects more than 30 line items", () => {
  const state = seed();
  const items = Array.from({ length: 31 }, () => ({ product: 7, qty: 1 }));
  assert.throws(() => change(state, state.users[1], "delivery", {
    customer: "Cliente Teste",
    address: "Rua A, 100",
    zone: "Centro",
    items,
  }), /Pedido inválido/);
});

test("failed delivery can be reassigned and completed", () => {
  let state = seed();
  const admin = state.users[0];
  const driver = state.users[3];
  state = change(state, admin, "open", { initial: 0 });
  state = change(state, admin, "delivery", {
    customer: "Cliente Teste",
    address: "Rua A, 100",
    zone: "Centro",
    items: [{ product: 7, qty: 1 }],
  });
  const id = state.deliveries[0].id;
  state = change(state, admin, "dispatch", { id, driver: driver.id });
  state = change(state, driver, "failed", { id, reason: "Cliente ausente" });
  assert.equal(state.deliveries[0].status, "failed");
  state = change(state, admin, "dispatch", { id, driver: driver.id });
  assert.equal(state.deliveries[0].status, "out");
  state = change(state, driver, "delivered", { id, method: "Pix" });
  assert.equal(state.deliveries[0].status, "delivered");
  assert.equal(state.sales.length, 1);
});
