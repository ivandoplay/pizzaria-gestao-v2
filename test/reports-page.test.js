import test from "node:test";
import assert from "node:assert/strict";
import { render } from "../src/interface/pages/reports.js";

const now = Date.parse("2026-12-30T15:00:00Z");
const state = {
  shift: { id: 8 },
  users: [{ id: "d1", name: "João Entregador", role: "driver" }],
  sales: [
    { id: 10, at: "2026-12-30T12:00:00Z", amount: 5000, channel: "salão", driver: null, shift: 8, payments: [{ method: "Pix", value: 5000 }] },
    { id: 11, at: "2026-12-30T13:00:00Z", amount: 7000, channel: "delivery", driver: "d1", shift: 8, payments: [{ method: "Dinheiro", value: 7000 }], ref: "#11", remittedAt: null },
    { id: 12, at: "2026-12-20T13:00:00Z", amount: 3000, channel: "delivery", driver: "d1", shift: 7, payments: [{ method: "Cartão", value: 3000 }], ref: "#12", remittedAt: null },
  ],
  audit: [
    { action: "cancel", at: "2026-12-30T14:00:00Z", actor: "Ana", detail: { name: "Calabresa", reason: "Cliente desistiu" } },
    { action: "cancel_salon_order", at: "2026-12-30T14:10:00Z", actor: "Ana", detail: { table: "Mesa 02", itemCount: 3, reason: "Comanda duplicada" } },
    { action: "cancelDelivery", at: "2026-12-30T14:20:00Z", actor: "Caixa", detail: { reason: "Endereço inválido" } },
  ],
};

test("reports calcula totais, ticket médio, canais e pagamentos do período", () => {
  const html = render(state, { role: "admin" }, {}, { period: "today", now });
  assert.match(html, /Total vendido/);
  assert.match(html, /120,00/);
  assert.match(html, /60,00/);
  assert.match(html, /50,00/);
  assert.match(html, /70,00/);
  assert.match(html, /Formas de pagamento/);
  assert.match(html, /Pix/);
  assert.match(html, /Dinheiro/);
});

test("reports mostra repasse pendente apenas do turno aberto", () => {
  const html = render(state, { role: "admin" }, {}, { period: "all", now });
  assert.match(html, /Repasse pendente #11/);
  assert.doesNotMatch(html, /Repasse pendente #12/);
  assert.match(html, /data-action="remit" data-id="11"/);
});

test("reports mostra cancelamentos no período e escapa conteúdo dinâmico", () => {
  const unsafe = {
    users: [],
    sales: [],
    audit: [{ action: "cancel", at: "2026-12-30T14:00:00Z", actor: '<img src=x>', detail: { name: "<script>", reason: "<svg>" } }],
  };
  const html = render(unsafe, { role: "admin" }, {}, { period: "today", now });
  assert.match(html, /&lt;script&gt;/);
  assert.match(html, /&lt;img src=x&gt;/);
  assert.match(html, /&lt;svg&gt;/);
  assert.doesNotMatch(html, /<script>|<img src=x>|<svg>/);
});

test("reports apresenta estado vazio e mantém controle de período e exportação", () => {
  const html = render({ sales: [], users: [], audit: [] }, { role: "admin" }, {}, { period: "today", now });
  assert.match(html, /Nenhuma venda neste período/);
  assert.match(html, /id="reportPeriod"/);
  assert.match(html, /data-action="export"/);
  assert.match(html, /Nenhum cancelamento/);
});

test("reports inclui cancelamento de item, comanda inteira e delivery", () => {
  const html = render(state, { role: "admin" }, {}, { period: "today", now });
  assert.match(html, /Calabresa/);
  assert.match(html, /Comanda Mesa 02/);
  assert.match(html, /3 item\(ns\)/);
  assert.match(html, /Pedido delivery/);
  assert.match(html, /Endereço inválido/);
});
