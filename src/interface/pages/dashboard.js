// ============================================================================
// src/interface/pages/dashboard.js
// Página de dashboard - Visão geral
// ============================================================================

import { total } from "../domain/catalog.js";

export function render(state, actor, actions) {
  const sales = state.sales;
  const amount = sales.reduce((n, x) => n + x.amount, 0);
  const open = state.tables.filter((t) => t.orderId != null || t.items.length).length;

  return `
    <section class="dashboard-head">
      <div class="dashboard-title">
        <div class="dashboard-eyebrow">PAINEL DE GESTÃO</div>
        <h1>Visão geral</h1>
        <p>Recebimentos e operação da pizzaria.</p>
      </div>
      <div class="dashboard-toolbar">
        <button type="button" data-action="nav" data-id="tables">Mesas</button>
      </div>
    </section>
    <div class="admin-kpis">
      <article class="stat dashboard-metric">
        <div class="metric-top"><span class="metric-label">Vendas recebidas</span></div>
        <strong class="value">R$ ${(amount / 100).toFixed(2)}</strong>
        <small>${sales.length} pedidos pagos</small>
      </article>
      <article class="stat dashboard-metric">
        <div class="metric-top"><span class="metric-label">Mesas ocupadas</span></div>
        <strong class="value">${open} / ${state.tables.length}</strong>
        <small>${state.tables.length - open} livres</small>
      </article>
    </section>
  `;
}
