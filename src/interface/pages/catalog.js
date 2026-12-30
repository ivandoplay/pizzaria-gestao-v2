// ============================================================================
// src/interface/pages/catalog.js
// Cardápio: produtos, preços por tamanho e configuração de tamanhos.
// Renderização pura; mutações permanecem delegadas às ações do aplicativo.
// ============================================================================

const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
})[char]);

const money = (cents = 0) => (Number(cents || 0) / 100).toLocaleString("pt-BR", {
  style: "currency", currency: "BRL",
});

const labels = { all: "Todos", Pizza: "Pizzas", Bebida: "Bebidas", "Porção": "Porções", Adicional: "Bordas" };
const categories = [["all", "Todos"], ["Pizza", "Pizzas"], ["Bebida", "Bebidas"], ["Porção", "Porções"], ["Adicional", "Bordas"], ["sizes", "Tamanhos"]];

const button = (label, action, id = "", active = false) =>
  `<button type="button" data-action="${action}" data-id="${esc(id)}"${active ? ' class="primary"' : ""}>${esc(label)}</button>`;

const normalize = (value) => String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR").trim();
const matches = (product, query) => {
  const needle = normalize(query);
  const category = product.category === "Adicional" ? "Borda recheada" : product.category;
  return !needle || [product.name, labels[product.category] || product.category, category]
    .some((value) => normalize(value).includes(needle));
};

function renderSizes(state) {
  const sizes = Array.isArray(state.pizzaSizes) ? state.pizzaSizes : [];
  return `
    <section class="panel section">
      <div class="admin-toolbar"><div><h2>Tamanhos de pizza</h2><small>${sizes.length} configurações</small></div></div>
      <p class="muted admin-intro">Configure os tamanhos e o limite de sabores. Informações desconhecidas podem ficar em branco.</p>
      <div class="admin-cards">
        ${sizes.length ? sizes.map((size) => `
          <article class="admin-record">
            <div class="row between"><strong>${esc(size.name)}</strong><span class="pill ${size.active ? "good" : "warn"}">${size.active ? "Ativo" : "Inativo"}</span></div>
            <small>${esc(size.code)} · até ${Number(size.maxFlavors) || 0} sabor(es)${size.slices ? ` · ${size.slices} pedaços` : ""}${size.diameterCm ? ` · ${size.diameterCm} cm` : ""}${size.servesMin && size.servesMax ? ` · ${size.servesMin}${size.servesMax !== size.servesMin ? ` a ${size.servesMax}` : ""} pessoas` : ""}</small>
            <div class="row">${button("Editar tamanho", "pizzaSize", size.code)}</div>
          </article>
        `).join("") : '<p class="hint">Nenhum tamanho cadastrado.</p>'}
      </div>
    </section>
  `;
}

export function render(state, actor, actions = {}, ui = {}) {
  const products = Array.isArray(state.products) ? state.products : [];
  const tab = categories.some(([key]) => key === ui.filter) ? ui.filter : "all";
  const query = ui.search || "";
  const visible = products.filter((product) =>
    (tab === "all" || product.category === tab) && matches(product, query)
  );

  const tabs = categories.map(([key, label]) => button(label, "catalogTab", key, tab === key)).join("");
  const sizeView = tab === "sizes";

  return `
    <section class="dashboard-head admin-page-head">
      <div class="dashboard-title">
        <div class="dashboard-eyebrow">CARDÁPIO</div>
        <h1>Produtos</h1>
        <p>Gerencie produtos, categorias e preços por tamanho.</p>
      </div>
      <div class="dashboard-toolbar admin-page-toolbar">
        ${sizeView ? button("Novo tamanho", "pizzaSize") : button("Novo produto", "product")}
      </div>
    </section>
    <div class="admin-tabs">${tabs}</div>
    ${sizeView ? renderSizes(state) : `
      <section class="panel section">
        <div class="admin-toolbar">
          <div><h2>Produtos</h2><small>${visible.length} de ${products.filter((product) => tab === "all" || product.category === tab).length} registros</small></div>
        </div>
        <div class="admin-filters">
          <label class="search-field">Buscar produto ou categoria
            <input type="search" id="adminSearch" value="${esc(query)}" placeholder="Digite para filtrar" />
          </label>
        </div>
        <div class="admin-cards">
          ${visible.length ? visible.map((product) => `
            <article class="admin-record">
              <div class="row between"><small>${esc(labels[product.category] || product.category)}</small><span class="pill ${product.active ? "good" : "warn"}">${product.active ? "Ativo" : "Inativo"}</span></div>
              <h3>${esc(product.name)}</h3>
              ${product.category === "Pizza" ? `
                <div class="size-price-list">
                  ${(state.pizzaSizes || []).filter((size) => product.prices?.[size.code] > 0).map((size) => `
                    <div><span>${esc(size.name)}${size.active ? "" : " (inativo)"}</span><strong>${money(product.prices[size.code])}</strong></div>
                  `).join("") || '<small>Sem preços cadastrados por tamanho.</small>'}
                </div>
              ` : `<strong class="record-price">${money(product.price)}</strong>`}
              <div class="record-meta"><small>${product.stock !== null ? `Estoque: ${Number(product.stock)} un.` : "Sem controle de unidades"}</small></div>
              <div class="row record-actions">${button("Editar produto", "product", product.id)}</div>
            </article>
          `).join("") : '<p class="hint">Nenhum produto encontrado nesta categoria.</p>'}
        </div>
      </section>
    `}
    
  `;
}
