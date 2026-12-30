// ============================================================================
// tests/unit/reports.test.js
// Períodos, consolidação financeira e exportação CSV
// ============================================================================

import test from "node:test";
import assert from "node:assert/strict";
import {
  reportDayKey,
  reportPeriodStart,
  reportIncludes,
  formatReportDate,
  summarizeReports,
  buildReportCsv,
} from "../../src/domain/reports.js";

const now = new Date("2026-12-30T15:00:00-03:00").getTime();

test("report periods use São Paulo calendar days", () => {
  assert.equal(reportDayKey("2026-12-30T02:30:00Z"), "2026-12-29");
  assert.equal(reportDayKey("2026-12-30T03:30:00Z"), "2026-12-30");
  assert.equal(reportPeriodStart("7", now), "2026-12-24");
  assert.equal(reportIncludes("2026-12-24T03:00:00Z", "7", now), true);
  assert.equal(reportIncludes("2026-12-24T02:59:59Z", "7", now), false);
  assert.equal(reportIncludes("2026-12-30T02:30:00Z", "today", now), false);
  assert.equal(reportIncludes("2026-12-30T03:30:00Z", "today", now), true);
  assert.equal(reportIncludes("2026-12-31T03:00:00Z", "today", now), false);
  assert.equal(reportIncludes("invalid", "all", now), false);
  assert.match(formatReportDate("2026-12-30T02:30:00Z"), /29\/12\/2026/);
});

test("report summary reconciles sales, payment methods, channels, drivers and remittances", () => {
  const state = {
    shift: { id: 7 },
    sales: [
      {
        id: 1, at: "2026-12-30T12:00:00Z", amount: 3000, channel: "salão",
        ref: "Mesa 1", shift: 7, payments: [{ method: "Pix", value: 3000 }],
      },
      {
        id: 2, at: "2026-12-30T12:30:00Z", amount: 4500, channel: "delivery",
        ref: "#2", driver: "driver-1", shift: 7, remittedAt: null,
        payments: [{ method: "Dinheiro", value: 4500 }],
      },
      {
        id: 3, at: "2026-12-23T12:00:00Z", amount: 1000, channel: "delivery",
        ref: "#3", shift: 6, payments: [{ method: "Cartão", value: 1000 }],
      },
    ],
    users: [{ id: "driver-1", name: "Entregador", role: "driver" }],
    audit: [
      { action: "cancel_salon_order", at: "2026-12-30T12:00:00Z", detail: {} },
      { action: "cancelDelivery", at: "2026-12-30T12:30:00Z", detail: {} },
      { action: "cashMove", at: "2026-12-30T12:40:00Z", detail: {} },
      { action: "cancel", at: "2026-12-23T12:00:00Z", detail: {} },
    ],
  };

  const summary = summarizeReports(state, "today", now);
  assert.equal(summary.sales.length, 2);
  assert.equal(summary.totalSold, 7500);
  assert.equal(summary.averageTicket, 3750);
  assert.deepEqual(summary.byMethod, { Pix: 3000, Dinheiro: 4500, Cartão: 0 });
  assert.deepEqual(summary.byChannel, { salon: 3000, delivery: 4500 });
  assert.equal(summary.drivers[0].total, 4500);
  assert.equal(summary.drivers[0].payments.Dinheiro, 4500);
  assert.equal(summary.pendingRemittances.length, 1);
  assert.equal(summary.pendingRemittances[0].id, 2);
  assert.equal(summary.cancellations.length, 2);
});

test("CSV export uses Brazilian separators, São Paulo dates and formula-injection protection", () => {
  const csv = buildReportCsv([{
    id: 9,
    at: "2026-12-30T02:30:00Z",
    channel: "delivery",
    ref: '  =HYPERLINK("x","evil")',
    amount: 4500,
    payments: [
      { method: "Pix", value: 2000 },
      { method: "Dinheiro", value: 2500 },
    ],
  }]);

  assert.ok(csv.startsWith("\uFEFF"));
  assert.match(csv, /"ID";"Data";"Canal";"Referência";"Total \(R\$\)"/);
  assert.match(csv, /29\/12\/2026/);
  assert.match(csv, /"45,00"/);
  assert.match(csv, /"20,00"/);
  assert.match(csv, /"25,00"/);
  assert.ok(csv.includes("  '=HYPERLINK"));
  assert.ok(csv.includes('""x""'));
});
