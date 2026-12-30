// ============================================================================
// src/interface/pages/reports.js
// Relatórios financeiros e operacionais. Exportação permanece no handler central.
// ============================================================================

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

function dayKey(value) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function periodStart(period, now) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(now)).map((part) => [part.type, part.value]));
  const days = period === "today" ? 0 : Number(period) - 1;
  return new Date(Date.UTC(+parts.year, +parts.month - 1, +parts.day - days))
    .toISOString().slice(0, 10);
}

function includesDate(value, period, now) {
  if (!value || !Number.isFinite(Date.parse(value))) return false;
  if (period === "all") return true;
  const day = dayKey(value);
  return day >= periodStart(period, now) && day <= dayKey(now);
}

function dateLabel(value) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "Data indisponível";
  return date.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" });
}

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
  const allSales = Array.isArray(state.sales) ? state.sales : [];
  const sales = allSales.filter((sale) => includesDate(sale.at, period, now));
  const totalSold = sales.reduce((sum, sale) => sum + (Number(sale.amount) || 0), 0);
  const byMethod = { Pix: 0, Dinheiro: 0, Cartão: 0 };
  for (const sale of sales) {
    for (const payment of Array.isArray(sale.payments) ? sale.payments : []) {
      if (Object.hasOwn(byMethod, payment.method)) byMethod[payment.method] += Number(payment.value) || 0;
    }
  }

  const overview = sales.length
    ? `<div class="grid">
        ${metric("Total vendido", money(totalSold), "↗", `${sales.length} pedidos pagos`)}
        ${metric("Ticket médio", money(Math.round(totalSold / sales.length)), "◈", "Por pedido pago")}
        ${metric("Salão", money(sales.filter((sale) => sale.channel === "salão").reduce((sum, sale) => sum + sale.amount, 0)), "▦", "Vendas do salão")}
        ${metric("Delivery", money(sales.filter((sale) => sale.channel === "delivery").reduce((sum, sale) => sum + sale.amount, 0)), "↗", "Vendas de delivery")}
      </div>`
    : `<div class="pf-empty reports-empty"><span aria-hidden="true">📊</span><strong>Nenhuma venda neste período</strong><p>Quando houver vendas pagas, os totais e gráficos aparecem aqui. Troque o período ou registre a primeira venda.</p></div>`;

  const paymentRows = Object.entries(byMethod)
    .map(([method, value]) => line(esc(method), money(value)))
    .join("");

  const drivers = (Array.isArray(state.users) ? state.users : []).filter((user) => user.role === "driver");
  const driverRows = drivers.map((driver) => {
    const driverSales = sales.filter((sale) => sale.driver === driver.id);
    const payments = driverSales.flatMap((sale) => Array.isArray(sale.payments) ? sale.payments : []);
    const breakdown = ["Pix", "Dinheiro", "Cartão"]
      .map((method) => `${method} ${money(payments.filter((payment) => payment.method === method).reduce((sum, payment) => sum + payment.value, 0))}`)
      .join(" · ");
    return `<div class="line">
      <div><strong>${esc(driver.name)}</strong><small>${esc(breakdown)}</small></div>
      <strong>${money(driverSales.reduce((sum, sale) => sum + sale.amount, 0))}</strong>
    </div>`;
  }).join("");

  const pendingRemittances = allSales
    .filter((sale) => sale.driver && sale.shift === state.shift?.id &&
      (sale.payments || []).some((payment) => payment.method === "Dinheiro") && !sale.remittedAt)
    .map((sale) => line(
      `Repasse pendente ${esc(sale.ref)}`,
      `${money((sale.payments || []).filter((payment) => payment.method === "Dinheiro").reduce((sum, payment) => sum + payment.value, 0))}
       <button type="button" class="small" data-action="remit" data-id="${esc(sale.id)}">Confirmar repasse</button>`,
    )).join("");

  const audit = Array.isArray(state.audit) ? state.audit : [];
  const cancellations = audit.filter((entry) =>
    ["cancel", "cancel_salon_order", "cancelSalonOrder", "cancelDelivery", "cancel_delivery"].includes(entry.action) &&
    includesDate(entry.at, period, now));
  const cancellationRows = cancellations.map((entry) => {
    const detail = entry.detail || {};
    const subject = ["cancel_salon_order", "cancelSalonOrder"].includes(entry.action)
      ? `Comanda ${detail.table || ""}`.trim()
      : ["cancelDelivery", "cancel_delivery"].includes(entry.action)
        ? "Pedido delivery"
        : detail.name || "Item";
    const count = Number.isSafeInteger(detail.itemCount) ? ` · ${detail.itemCount} item(ns)` : "";
    return line(
      `${esc(subject + count)} · ${esc(entry.actor || "Sistema")}<small>${esc(dateLabel(entry.at))}</small>`,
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
        ${pendingRemittances}
      </section>
    </div>
    <section class="panel section">
      <h2>Cancelamentos recentes no período</h2>
      <div class="list">${cancellationRows || '<p class="hint">Nenhum cancelamento.</p>'}</div>
    </section>
  `;
}
