// ============================================================================
// src/interface/pages/reports.js
// Página de relatórios
// ============================================================================

import { total } from "../../domain/catalog.js";

export function render(state, actor, actions) {
  const sales = state.sales || [];
  const amount = sales.reduce((n, x) => n + x.amount, 0);
  const methods = { Pix: 0, Dinheiro: 0, Cartão: 0 };
  sales.forEach((s) => s.payments.forEach((p) => (methods[p.method] = (methods[p.method] || 0) + p.value)));

  return `
    <section class="dashboard-head">
      <div class="dashboard-title">
        <div class="dashboard-eyebrow">ANÁLISE FINANCEIRA</div>
        <h1>Relatórios</h1>
        <p>Vendas e re...</p>
      </div>
    </section>
    <div class="admin-kpis">
      <article class="stat dashboard-metric"><div class="metric-top"><span class="metric-label">Total vendido</span></div><strong class="value">R$ ${(amount / 100).toFixed(2)}</strong><small>${sales.length} pedidos</small></article>
      <article class="stat dashboard-metric"><div class="metric-top"><span class="metric-label">Ticket médio</span></div><strong class="value">R$ ${sales.length ? (amount / sales.length / 100).toFixed(2) : "0,00"}</strong><small>Por pedido pago</small></article>
    </div>
    <section class="panel section">
      <div class="admin-toolbar"><div><h2>Formas de pagamento</h2></div></div>
      <div class="admin-cards">
        ${Object.entries(methods)
          .map(
            ([method, value]) => `
          <article class="admin-record">
            <div class="row between"><small>${method}</span></div>
            <h3>R$ ${(value / 100).toFixed(2)}</h3>
          </article>
        `
          )
          .join("")}
      </div>
    </section>
  `;
}
