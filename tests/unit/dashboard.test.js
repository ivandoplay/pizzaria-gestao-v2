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
  assert.match(html, /12,50/);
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
