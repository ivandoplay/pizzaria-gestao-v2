import test from "node:test";
import assert from "node:assert/strict";
import { render } from "../src/interface/pages/stock.js";

const state = {
  products: [
    { id: 1, name: "Coca-Cola", category: "Bebida", active: true, stock: 2, min: 5 },
    { id: 2, name: "Água", category: "Bebida", active: true, stock: 0, min: 3 },
    { id: 3, name: "Calabresa", category: "Pizza", active: false, stock: 8, min: 2 },
    { id: 5, name: "Produto inativo esgotado", category: "Bebida", active: false, stock: 0, min: 2 },
    { id: 4, name: "Pizza sem estoque", category: "Pizza", active: true, stock: null, min: 0 },
  ],
  stockLog: [
    { product: "Coca-Cola", why: "Compra", at: "2026-12-29T20:00:00.000Z", actor: "Admin", qty: 10, balance: 12 },
    { product: "Água", why: "Saída", at: "2026-12-29T21:00:00.000Z", actor: "Caixa", qty: -2, balance: 0 },
  ],
};

const compact = (html) => html.replace(/\s+/g, " ");
const productSection = (html) => html.slice(html.indexOf("Saldos por produto"), html.indexOf("Últimas movimentações"));

test("estoque resume produtos controlados, baixos e esgotados", () => {
  const html = compact(render(state, { role: "admin" }));
  assert.match(html, /Produtos controlados/);
  assert.match(html, /<strong class="value">4<\/strong>/);
  assert.match(html, /Estoque baixo/);
  assert.match(html, /Esgotados/);
  assert.match(html, /Coca-Cola/);
  assert.match(html, /Água/);
  assert.match(html, /Calabresa/);
  assert.doesNotMatch(html, /Pizza sem estoque/);
});

test("filtros de estoque separam baixos, esgotados e inativos", () => {
  const low = productSection(compact(render(state, {}, {}, { filter: "low" })));
  assert.match(low, /Coca-Cola/);
  assert.match(low, /Água/);
  assert.doesNotMatch(low, /Calabresa/);

  const zero = productSection(compact(render(state, {}, {}, { filter: "zero" })));
  assert.match(zero, /Água/);
  assert.match(zero, /Produto inativo esgotado/);
  assert.doesNotMatch(zero, /Coca-Cola/);

  const inactive = productSection(compact(render(state, {}, {}, { filter: "inactive" })));
  assert.match(inactive, /Calabresa/);
  assert.doesNotMatch(inactive, /Coca-Cola/);
});

test("estoque aplica busca e mostra histórico mais recente primeiro", () => {
  const html = compact(render(state, {}, {}, { search: "coca" }));
  assert.match(html, /Coca-Cola/);
  assert.doesNotMatch(html, /Calabresa/);
  const historyStart = html.indexOf("Últimas movimentações");
  const newer = html.indexOf("Água", historyStart);
  const older = html.indexOf("Coca-Cola", historyStart);
  assert.ok(newer >= 0 && older > newer, "a lista de movimentações deve começar pelo evento mais recente");
  assert.match(html, /Compra/);
  assert.match(html, /Saída/);
});

test("estoque escapa conteúdo e mantém ações de movimentação e edição", () => {
  const unsafe = { products: [{ id: 8, name: '<svg onload="alert(1)">', category: "Bebida", active: true, stock: 4, min: 1 }], stockLog: [] };
  const html = render(unsafe, { role: "admin" });
  assert.doesNotMatch(html, /<svg onload=/);
  assert.match(html, /&lt;svg onload=/);
  assert.match(html, /data-action="stock" data-id="8"/);
  assert.match(html, /data-action="product" data-id="8"/);
});


test("busca do estoque ignora acentos", () => {
  const html = compact(render(state, {}, {}, { search: "agua" }));
  assert.match(html, /Água/);
  const productCards = html.split("Últimas movimentações")[0];
  assert.doesNotMatch(productCards, /Coca-Cola/);
  assert.match(html, /Coca-Cola/);
});
