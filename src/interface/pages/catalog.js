// ============================================================================
// src/interface/pages/catalog.js
// Página de catálogo de produtos
// ============================================================================

export function render(state, actor, actions) {
  const products = state.products.filter((p) => p.active);
  const categories = [...new Set(products.map((p) => p.category))];

  return `
    <section class="dashboard-head">
      <div class="dashboard-title">
        <div class="dashboard-eyebrow">CARDÁPIO</div>
        <h1>Produtos</h1>
        <p>Gerencie produtos e preços por categoria.</p>
      </div>
    </section>
    <div class="admin-tabs">
      ${categories.map((cat) => `<button type="button" data-action="catalogTab" data-id="${cat}">${cat}</button>`).join("")}
    </section>
    <section class="panel section">
      <div class="admin-cards">
        ${products
          .map(
            (p) => `
          <article class="admin-record">
            <div class="row between"><small>${p.category}</small><span class="pill good">Ativo</span></div>
            <h3>${p.name}</h3>
            <strong class="record-price">R$ ${(p.price / 100).toFixed(2)}</strong>
            <div class="record-meta"><small>Estoque: ${p.stock !== null ? p.stock + " un." : "Sem controle"}</small></div>
          </article>
        `
          )
          .join("")}
      </div>
    </section>
  `;
}
