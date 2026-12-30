// ============================================================================
// src/interface/pages/reports.js
// Relatórios financeiros e operacionais. Exportação permanece no handler central.
// ============================================================================

import { formatReportDate, summarizeReports } from "../../domain/reports.js";

const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
})[char]);

const money = (value) => new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
}).format((Number(value) || 0) / 100);

const PERIODS = [
  ["today", "Hoje"],
  ["7", "Últimos 7 dias"],
  ["30", "Últimos 30 dias"],
  ["all", "Todo o histórico"],
];

function metric(label, value, icon, sub) {
  return `<article class="stat dashboard-metric admin-metric">
    <div class="metric-top"><span class="metric-icon" aria-hidden="true">${icon}</span><span class="metric-label">${label}</span></div>
    <strong class="value">${value}</strong><small>${sub}</small>
  </article>`;
}

function line(label, value) {
  return `<div class="line"><span>${label}</span><span>${value}</span></div>`;
}

function periodControl(period) {
  return `<label class="dashboard-period"><span class="sr-only">Período dos relatórios</span>
    <select id="reportPeriod" aria-label="Período dos relatórios">
      ${PERIODS.map(([key, label]) => `<option value="${key}" ${period === key ? "selected" : ""}>${label}</option>`).join("")}
    </select>
  </label>`;
}

export function render(state, actor, actions = {}, ui = {}) {
  const now = ui.now ?? Date.now();
  const period = PERIODS.some(([key]) => key === ui.period) ? ui.period : "today";
  const summary = summarizeReports(state, period, now);
  const { sales, totalSold, averageTicket, byMethod, byChannel, drivers, pendingRemittances, cancellations } = summary;

  const overview = sales.length
    ? `<div class="grid">
        ${metric("Total vendido", money(totalSold), "↗", `${sales.length} pedidos pagos`)}
        ${metric("Ticket médio", money(averageTicket), "◈", "Por pedido pago")}
        ${metric("Salão", money(byChannel.salon), "▦", "Vendas do salão")}
        ${metric("Delivery", money(byChannel.delivery), "↗", "Vendas de delivery")}
      </div>`
    : `<div class="pf-empty reports-empty"><span aria-hidden="true">📊</span><strong>Nenhuma venda neste período</strong><p>Quando houver vendas pagas, os totais e gráficos aparecem aqui. Troque o período ou registre a primeira venda.</p></div>`;

  const paymentRows = Object.entries(byMethod)
    .map(([method, value]) => line(esc(method), money(value)))
    .join("");

  const driverRows = drivers.map((driver) => {
    const breakdown = ["Pix", "Dinheiro", "Cartão"]
      .map((method) => `${method} ${money(driver.payments[method])}`)
      .join(" · ");
    return `<div class="line">
      <div><strong>${esc(driver.name)}</strong><small>${esc(breakdown)}</small></div>
      <strong>${money(driver.total)}</strong>
    </div>`;
  }).join("");

  const pendingRemittanceRows = pendingRemittances.map((sale) => line(
    `Repasse pendente ${esc(sale.ref)}`,
    `${money((sale.payments || []).filter((payment) => payment.method === "Dinheiro").reduce((sum, payment) => sum + payment.value, 0))}
     <button type="button" class="small" data-action="remit" data-id="${esc(sale.id)}">Confirmar repasse</button>`,
  )).join("");

  const cancellationRows = cancellations.map((entry) => {
    const detail = entry.detail || {};
    const subject = ["cancel_salon_order", "cancelSalonOrder"].includes(entry.action)
      ? `Comanda ${detail.table || ""}`.trim()
      : ["cancelDelivery", "cancel_delivery"].includes(entry.action)
        ? "Pedido delivery"
        : detail.name || "Item";
    const count = Number.isSafeInteger(detail.itemCount) ? ` · ${detail.itemCount} item(ns)` : "";
    return line(
      `${esc(subject + count)} · ${esc(entry.actor || "Sistema")}<small>${esc(formatReportDate(entry.at))}</small>`,
      esc(detail.reason || "Sem motivo informado"),
    );
  }).join("");

  return `
    <section class="dashboard-head admin-page-head">
      <div class="dashboard-title">
        <div class="dashboard-eyebrow">ANÁLISE FINANCEIRA</div>
        <h1>Relatórios</h1>
        <p>Vendas, recebimentos, cancelamentos e entregadores.</p>
      </div>
      <div class="dashboard-toolbar admin-page-toolbar">
        ${periodControl(period)}
        <button type="button" class="admin-head-action" data-action="export"><span aria-hidden="true">↓</span><span>Exportar CSV</span></button>
      </div>
    </section>
    ${overview}
    <div class="split section">
      <section class="panel">
        <h2>Formas de pagamento</h2>
        <div class="list">${paymentRows}</div>
      </section>
      <section class="panel">
        <h2>Entregadores e repasses pendentes</h2>
        ${driverRows || '<p class="hint">Nenhum entregador cadastrado.</p>'}
        ${pendingRemittanceRows}
      </section>
    </div>
    <section class="panel section">
      <h2>Cancelamentos recentes no período</h2>
      <div class="list">${cancellationRows || '<p class="hint">Nenhum cancelamento.</p>'}</div>
    </section>
  `;
}
