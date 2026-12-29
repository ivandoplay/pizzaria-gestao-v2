// ============================================================================
// src/interface/pages/stock.js
// Página de estoque
// ============================================================================

export function render(state, actor, actions) {
  const controlled = state.products.filter((p) => p.stock !== null);
  const low = controlled.filter((p) => p.active && p.stock <= p.min).length;
  const out = controlled.filter((p) => p.active && p.stock === 0).length;

  return `
    <section class="dashboard-head">
      <div class="dashboard-title">
        <div class="dashboard-eyebrow">CONTROLE DE ESTOQUE</div>
        <h1>Estoque</h1>
        <p>Controle de unidades, entradas e ajustes de saldo.</p>
      </div>
    </section>
    <div class="admin-kpis">
      <article class="stat dashboard-metric"><div class="metric-top"><span class="metric-label">Produtos controlados</span></div><strong class="value">${controlled.length}</strong></article>
      <article class="stat dashboard-metric"><div class="metric-top"><span class="metric-label">Estoque baixo</span></div><strong class="value">${low}</strong></article>
      <article class="stat dashboard-metric"><div class="metric-top"><span class="metric-label">Esgotados</span></div><strong class="value">${out}</strong></article>
    </div>
    <section class="panel section">
      <div class="admin-toolbar"><div><h2>Saldos por produto</h2><small>${controlled.length} registros</small></div></div>
      <div class="admin-cards">
        ${controlled
          .map(
            (p) => `
          <article class="admin-record">
            <div class="row between"><small>${p.category}</small><span class="pill ${p.active ? "good" : "warn"}">${p.active ? "Ativo" : "Inativo"}</span></div>
            <h3>${p.name}</h3>
            <div class="stock-quantity"><strong>${p.stock}</strong> <small>unidades</small></div>
            <div class="record-meta"><small>Mínimo: ${p.min} un. ${p.stock <= p.min ? "· Atenção ao estoque" : ""}</small></div>
          </article>
        `
          )
          .join("")}
      </div>
    </section>
  `;
}
