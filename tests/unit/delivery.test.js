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
