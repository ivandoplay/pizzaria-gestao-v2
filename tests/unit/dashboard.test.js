import test from "node:test";
import assert from "node:assert/strict";
import { render } from "../../src/interface/pages/dashboard.js";

const todayDate = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const today = `${todayDate}T12:00:00-03:00`;

function dashboard(state) {
  return render({
    ordersToday: [],
    sales: [],
    tables: [],
    products: [],
    deliveries: [],
    audit: [],
    ...state,
  }, { role: "admin" });
}

test("dashboard attributes revenue to order creation date, not payment date", () => {
  const html = dashboard({
    ordersToday: [
      { id: 1, channel: "delivery", fulfillment: "delivery", status: "paid", createdAt: today, paidAt: "2099-01-01T12:00:00.000Z", amount: 10000, itemCount: 2 },
      { id: 2, channel: "salon", fulfillment: "dine_in", status: "open", createdAt: today, amount: 4000, itemCount: 1 },
    ],
    sales: [{ id: 1, amount: 3000, at: today, payments: [{ method: "Pix", value: 3000 }] }],
  });

  assert.match(html, /140,00/);
  assert.match(html, /Ticket médio/);
  assert.match(html, /70,00/);
  assert.match(html, /30,00/);
});

test("dashboard excludes cancelled and empty physical orders from commercial KPIs", () => {
  const html = dashboard({
    ordersToday: [
      { id: 1, channel: "salon", fulfillment: "dine_in", status: "cancelled", createdAt: today, amount: 9000, itemCount: 2 },
      { id: 2, channel: "salon", fulfillment: "pickup", status: "open", createdAt: today, amount: 0, itemCount: 0 },
      { id: 3, channel: "delivery", fulfillment: "delivery", status: "failed", createdAt: today, amount: 2500, itemCount: 1 },
    ],
  });

  assert.match(html, /25,00/);
  assert.match(html, />1<\/strong>/);
  assert.match(html, /25,00/);
  assert.doesNotMatch(html, /90,00/);
});

test("dashboard handles a day with no eligible orders", () => {
  const html = dashboard({
    ordersToday: [
      { id: 1, channel: "salon", fulfillment: "dine_in", status: "cancelled", createdAt: today, amount: 5000, itemCount: 1 },
    ],
  });

  assert.match(html, /0,00/);
  assert.match(html, />0<\/strong>/);
  assert.doesNotMatch(html, /NaN/);
});


test("dashboard respects the São Paulo business-day boundary", () => {
  const yesterday = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(Date.parse(`${todayDate}T12:00:00-03:00`) - 86400000);

  const html = dashboard({
    ordersToday: [
      { id: 1, channel: "delivery", fulfillment: "delivery", status: "confirmed", createdAt: `${yesterday}T23:59:59-03:00`, amount: 10000, itemCount: 1 },
      { id: 2, channel: "delivery", fulfillment: "delivery", status: "confirmed", createdAt: `${todayDate}T00:00:00-03:00`, amount: 5000, itemCount: 1 },
    ],
  });

  assert.match(html, /50,00/);
  assert.doesNotMatch(html, /100,00/);
});

test("dashboard separates low stock from out-of-stock and escapes product names", () => {
  const html = dashboard({
    products: [
      { id: 1, name: "Produto baixo", active: true, stock: 1, min: 2 },
      { id: 2, name: "Produto esgotado", active: true, stock: 0, min: 2 },
      { id: 3, name: "Produto saudável", active: true, stock: 5, min: 2 },
      { id: 4, name: "<script>alert(1)</script>", active: true, stock: 0, min: 1 },
      { id: 5, name: "Inativo", active: false, stock: 0, min: 2 },
    ],
  });

  assert.match(html, /Estoque baixo/);
  assert.match(html, /Esgotado/);
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.doesNotMatch(html, /<script>alert\(1\)<\/script>/);
  assert.doesNotMatch(html, /Inativo/);
});

test("dashboard calculates payment-method shares from actual receipts", () => {
  const html = dashboard({
    sales: [{
      id: 1,
      amount: 10000,
      at: today,
      payments: [
        { method: "Pix", value: 2500 },
        { method: "Dinheiro", value: 1500 },
        { method: "Cartão", value: 6000 },
      ],
    }],
  });

  assert.match(html, /25%/);
  assert.match(html, /15%/);
  assert.match(html, /60%/);
});

test("dashboard sums open salon and active delivery amounts without failed deliveries", () => {
  const html = dashboard({
    tables: [{ id: 1, orderId: 10, items: [{ price: 2000, qty: 2 }] }],
    deliveries: [
      { id: 1, status: "confirmed", amount: 1500 },
      { id: 2, status: "out", amount: 2500 },
      { id: 3, status: "failed", amount: 9000 },
    ],
  });

  assert.match(html, /Valor em aberto[\s\S]*?80,00/);
  assert.doesNotMatch(html, /Valor em aberto[\s\S]*?170,00/);
});

test("dashboard remains restricted to administrators", () => {
  const html = render({
    ordersToday: [{ id: 1, createdAt: today, status: "open", amount: 9000, itemCount: 1 }],
  }, { role: "waiter" });

  assert.match(html, /ACESSO RESTRITO/);
  assert.doesNotMatch(html, /90,00/);
});
