import test from "node:test";
import assert from "node:assert/strict";
import { render } from "../src/interface/pages/catalog.js";

const state = {
  pizzaSizes: [
    { code: "P", name: "Pequena", maxFlavors: 1, active: true, slices: 6 },
    { code: "M", name: "Média", maxFlavors: 2, active: true },
    { code: "G", name: "Grande", maxFlavors: 3, active: false },
  ],
  products: [
    { id: 1, name: "Calabresa", category: "Pizza", active: true, price: 4000, prices: { P: 3200, M: 4000, G: 4800 }, stock: 5, min: 2 },
    { id: 2, name: "Coca-Cola", category: "Bebida", active: true, price: 800, stock: 12, min: 4 },
    { id: 3, name: "Borda antiga", category: "Adicional", active: false, price: 500, stock: null, min: 0 },
  ],
};

const compact = (html) => html.replace(/\s+/g, " ");

test("cardápio mostra categorias, status e preços por tamanho", () => {
  const html = compact(render(state, { role: "admin" }));
  assert.match(html, /Pizzas/);
  assert.match(html, /Bebidas/);
  assert.match(html, /Calabresa/);
  assert.match(html, /R\$\s*32,00/);
  assert.match(html, /R\$\s*40,00/);
  assert.match(html, /R\$\s*48,00/);
  assert.match(html, /Borda antiga/);
  assert.match(html, /Inativo/);
});

test("contador do cardápio não classifica produtos inativos como ativos", () => {
  const html = compact(render(state, { role: "admin" }));
  assert.match(html, /3 de 3 registros/);
  assert.doesNotMatch(html, /registros ativos/);
});

test("cardápio aplica filtro de categoria e busca sem perder estado", () => {
  const beverages = compact(render(state, {}, {}, { filter: "Bebida", search: "coca" }));
  assert.match(beverages, /Coca-Cola/);
  assert.doesNotMatch(beverages, /Calabresa/);
  const empty = compact(render(state, {}, {}, { filter: "Bebida", search: "pizza inexistente" }));
  assert.match(empty, /Nenhum produto encontrado/);
});

test("cardápio apresenta configuração de tamanhos ativos e inativos", () => {
  const html = compact(render(state, {}, {}, { filter: "sizes" }));
  assert.match(html, /Pequena/);
  assert.match(html, /Grande/);
  assert.match(html, /6 pedaços/);
  assert.match(html, /Editar tamanho/);
  assert.match(html, /Novo tamanho/);
});

test("cardápio escapa dados dinâmicos e mantém ação de edição", () => {
  const unsafe = { products: [{ id: 9, name: '<img src=x onerror="alert(1)">', category: "Bebida", active: true, price: 100, stock: null }], pizzaSizes: [] };
  const html = render(unsafe, { role: "admin" });
  assert.doesNotMatch(html, /<img src=x/);
  assert.match(html, /&lt;img src=x/);
  assert.match(html, /data-action="product" data-id="9"/);
});


test("busca do cardápio ignora acentos e reconhece a categoria borda recheada", () => {
  const byName = compact(render(state, {}, {}, { search: "calabresa" }));
  assert.match(byName, /Calabresa/);
  const byCategory = compact(render(state, {}, {}, { search: "borda recheada" }));
  assert.match(byCategory, /Borda antiga/);
});
