// ============================================================================
// src/interface/pages/order-builder.js
// Renderização compartilhada do catálogo e carrinho para salão e delivery.
// As mutações continuam delegadas aos handlers existentes em app.js.
// ============================================================================

const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
})[char]);

const money = (cents) => new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
}).format((Number(cents) || 0) / 100);

const button = (label, action, id = "", className = "") =>
  `<button type="button" class="${className}" data-action="${action}" data-id="${esc(id)}">${esc(label)}</button>`;

const empty = (label) => `<div class="empty">${esc(label)}</div>`;
const pill = (label) => `<span class="pill">${esc(label)}</span>`;
const panel = (title, body) =>
  `<section class="panel"><div class="row between"><h2>${esc(title)}</h2></div>${body}</section>`;

export function renderOrderBuilder(state, table, channel, cart, filter = "Todos", productSearch = "") {
  const categories = [["Todos", "Todos"], ["Pizza", "Pizzas"], ["Bebida", "Bebidas"], ["Porção", "Porções"]];
  const products = Array.isArray(state.products) ? state.products : [];
  const pizzas = products.some((product) => product.active && product.category === "Pizza");
  const needle = String(productSearch).toLocaleLowerCase("pt-BR");
  const items = products.filter((product) =>
    product.active &&
    product.category !== "Adicional" &&
    product.category !== "Pizza" &&
    (filter === "Todos" || product.category === filter) &&
    String(product.name ?? "").toLocaleLowerCase("pt-BR").includes(needle)
  );
  const showPizza = (filter === "Todos" || filter === "Pizza") && pizzas;
  const rows = Array.isArray(cart) ? cart : [];
  const quantity = rows.reduce((sum, item) => sum + (Number(item.qty) || 0), 0);
  const amount = rows.reduce((sum, item) => sum + (Number(item.price) || 0) * (Number(item.qty) || 0), 0);
  const label = channel === "delivery" ? "Continuar para entrega" : "Revisar e enviar";
  const backLabel = channel === "salon" ? "← Comanda" : "← Delivery";

  return `
    <div class="row section order-toolbar">${button(backLabel, "backOrder")}</div>
    <div class="split section order-split">
      ${panel("Cardápio",
        `<div class="categories">${categories.map(([key, name]) => button(name, "filter", key, key === filter ? "primary" : "")).join("")}</div>` +
        (filter === "Pizza" ? "" : `<label class="search-field">Buscar bebida ou porção<input id="productSearch" type="search" value="${esc(productSearch)}" placeholder="Buscar produto"></label>`) +
        `<div class="tiles">${showPizza ? '<button class="product pizza-builder" data-action="startPizza"><small>Pizzas</small><strong>Montar pizza</strong><span>Tamanho, sabores e borda</span></button>' : ""}` +
        items.map((product) => `<button class="product" data-action="addDraft" data-id="${esc(product.id)}" ${product.stock === 0 ? "disabled" : ""}><small>${esc(product.category)}</small><strong>${esc(product.name)}</strong><span class="price">${money(product.price)}</span>${product.stock !== null ? `<small>${product.stock === 0 ? "Esgotado" : esc(product.stock + " un. disponíveis")}</small>` : ""}</button>`).join("") +
        `</div>${!showPizza && !items.length ? empty("Nenhum produto nesta categoria.") : ""}`
      )}
      <section class="panel cart-panel" id="cartPanel">
        <div class="row between"><h2>Carrinho</h2>${pill(quantity + " un.")}</div>
        <div class="list">${rows.length ? rows.map((item, index) => `
          <div class="cart-row">
            <div class="cart-copy">
              <strong>${Number(item.qty) || 0}× ${esc(item.name)}</strong>
              ${item.note ? `<small>${esc(item.note)}</small>` : ""}
              <span>${money((Number(item.price) || 0) * (Number(item.qty) || 0))}</span>
            </div>
            <div class="cart-actions">${button("Editar", "editDraft", index, "small")}${button("Remover", "removeDraft", index, "danger small")}</div>
          </div>`).join("") : empty("O carrinho está vazio.")}</div>
        <div class="line"><span>Total do pedido</span><strong class="total">${money(amount)}</strong></div>
        <p class="hint">Somente os novos itens serão enviados.</p>
        <div class="desktop-send">${button(label, "finishDraft", "", "primary send-order-control")}</div>
      </section>
    </div>
    <div class="mobile-cart-bar">
      <button class="cart-jump" data-action="jumpCart"><small>${quantity} un. no carrinho</small><strong>${money(amount)}</strong></button>
      <button class="primary" data-action="finishDraft" ${rows.length ? "" : "disabled"}>${esc(label)}</button>
    </div>
  `;
}
