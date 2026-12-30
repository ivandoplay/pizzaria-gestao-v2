// ============================================================================
// src/interface/pages/stock.js
// Estoque: saldos, filtros, alertas e histórico de movimentações.
// Renderização pura; movimentações e edições usam ações do aplicativo.
// ============================================================================

const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
})[char]);

const labels = { Pizza: "Pizzas", Bebida: "Bebidas", "Porção": "Porções", Adicional: "Bordas" };
const money = (cents = 0) => (Number(cents || 0) / 100).toLocaleString("pt-BR", {
  style: "currency", currency: "BRL",
});

const button = (label, action, id = "") =>
  `<button type="button" data-action="${action}" data-id="${esc(id)}" class="btn-small">${esc(label)}</button>`;

const dateTime = (value) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Data indisponível" : date.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" });
};

const normalize = (value) => String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR").trim();
const matches = (product, query) => {
  const needle = normalize(query);
  const category = product.category === "Adicional" ? "Borda recheada" : product.category;
  return !needle || [product.name, labels[product.category] || product.category, category]
    .some((value) => normalize(value).includes(needle));
};

export function render(state, actor, actions = {}, ui = {}) {
  const products = Array.isArray(state.products) ? state.products : [];
  const controlled = products.filter((product) => product.stock !== null);
  const filter = ["all", "low", "zero", "inactive"].includes(ui.filter) ? ui.filter : "all";
  const query = ui.search || "";
  const low = controlled.filter((product) => product.active && product.stock <= product.min).length;
  const out = controlled.filter((product) => product.active && product.stock === 0).length;
  const visible = controlled.filter((product) => {
    const statusMatches = filter === "all"
      || (filter === "low" && product.active && product.stock <= product.min)
      || (filter === "zero" && product.stock === 0)
      || (filter === "inactive" && !product.active);
    return statusMatches && matches(product, query);
  });
  const history = (Array.isArray(state.stockLog) ? state.stockLog : []).slice(-30).reverse();

  return `
    <section class="dashboard-head admin-page-head">
      <div class="dashboard-title">
        <div class="dashboard-eyebrow">CONTROLE DE ESTOQUE</div>
        <h1>Estoque</h1>
        <p>Acompanhe saldos, entradas, saídas e ajustes.</p>
      </div>
      <div class="dashboard-toolbar admin-page-toolbar">
        ${button("Novo produto", "product")}
      </div>
    </section>
    <div class="admin-kpis grid">
      <article class="stat dashboard-metric"><div class="metric-top"><span class="metric-label">Produtos controlados</span></div><strong class="value">${controlled.length}</strong></article>
      <article class="stat dashboard-metric"><div class="metric-top"><span class="metric-label">Estoque baixo</span></div><strong class="value">${low}</strong></article>
      <article class="stat dashboard-metric"><div class="metric-top"><span class="metric-label">Esgotados</span></div><strong class="value">${out}</strong></article>
    </div>
    <section class="panel section">
      <div class="admin-toolbar"><div><h2>Saldos por produto</h2><small>${visible.length} de ${controlled.length} produtos controlados</small></div></div>
      <div class="admin-filters">
        <label class="search-field">Buscar produto ou categoria
          <input type="search" id="adminSearch" value="${esc(query)}" placeholder="Digite para filtrar" />
        </label>
        <label> Situação
          <select id="stockFilter">
            ${[["all", "Todos"], ["low", "Estoque baixo"], ["zero", "Esgotados"], ["inactive", "Inativos"]].map(([value, label]) => `<option value="${value}"${filter === value ? " selected" : ""}>${label}</option>`).join("")}
          </select>
        </label>
      </div>
      <div class="admin-cards">
        ${visible.length ? visible.map((product) => {
          const status = !product.active ? "Inativo" : product.stock === 0 ? "Esgotado" : product.stock <= product.min ? "Estoque baixo" : "Em estoque";
          const tone = !product.active ? "warn" : product.stock <= product.min ? "warn" : "good";
          return `
            <article class="admin-record">
              <div class="row between"><small>${esc(labels[product.category] || product.category)}</small><span class="pill ${tone}">${status}</span></div>
              <h3>${esc(product.name)}</h3>
              <div class="stock-quantity"><strong>${Number(product.stock)}</strong> <small>unidades</small></div>
              <div class="record-meta"><small>Mínimo: ${Number(product.min) || 0} un.</small></div>
              <div class="row record-actions">${button("Movimentar", "stock", product.id)} ${button("Editar produto", "product", product.id)}</div>
            </article>
          `;
        }).join("") : '<p class="hint">Nenhum produto encontrado para este filtro.</p>'}
      </div>
    </section>
    <section class="panel section">
      <div class="admin-toolbar"><div><h2>Últimas movimentações</h2><small>Até 30 registros mais recentes</small></div></div>
      <div class="list">
        ${history.length ? history.map((entry) => `
          <div class="line">
            <div><strong>${esc(entry.product)}</strong><br><small>${esc(entry.why)} · ${dateTime(entry.at)} · ${esc(entry.actor || "Sistema")}</small></div>
            <strong>${entry.qty > 0 ? "+" : ""}${Number(entry.qty)} un. · saldo ${Number(entry.balance)}</strong>
          </div>
        `).join("") : '<p class="hint">Nenhuma movimentação registrada.</p>'}
      </div>
    </section>
  `;
}
