// ============================================================================
// src/interface/pages/delivery.js
// Página de delivery
// ============================================================================

export function render(state, actor, actions) {
  const deliveries = state.deliveries || [];
  const confirmed = deliveries.filter((d) => d.status === "confirmed").length;
  const out = deliveries.filter((d) => d.status === "out").length;
  const delivered = deliveries.filter((d) => d.status === "delivered").length;

  return `
    <section class="dashboard-head">
      <div class="dashboard-title">
        <div class="dashboard-eyebrow">OPERAÇÃO</div>
        <h1>Delivery</h1>
        <p>Pedidos para entrega, retirada e consumo no local.</p>
      </div>
    </section>
    <div class="admin-kpis">
      <article class="stat dashboard-metric"><div class="metric-top"><span class="metric-label">Confirmados</span></div><strong class="value">${confirmed}</strong></article>
      <article class="stat dashboard-metric"><div class="metric-top"><span class="metric-label">Em entrega</span></div><strong class="value">${out}</strong></article>
      <article class="stat dashboard-metric"><div class="metric-top"><span class="metric-label">Entregues</span></div><strong class="value">${delivered}</strong></article>
    </div>
    <section class="panel section">
      <div class="admin-cards">
        ${deliveries
          .slice()
          .reverse()
          .map(
            (d) => `
          <article class="admin-record">
            <div class="row between"><small>#${d.id}</small><span class="pill ${d.status === "delivered" ? "good" : d.status === "out" ? "warn" : "good"}">${d.status}</span></div>
            <h3>${d.customer}</h3>
            <div class="record-meta"><small>${d.address} · ${d.zone}</small></div>
            <div class="record-meta"><small>${d.items.map((x) => x.qty + "× " + x.name).join(", ")}</small></div>
            <div class="record-actions"><button type="button" data-action="delivered" data-id="${d.id}" class="btn-small">Confirmar</button></div>
          </article>
        `
          )
          .join("")}
      </div>
    </section>
  `;
}
