import test from "node:test";
import assert from "node:assert/strict";
import { renderOrderBuilder } from "../src/interface/pages/order-builder.js";

const state = {
  products: [
    { id: 1, name: "Calabresa", category: "Pizza", price: 3200, active: true, stock: 10 },
    { id: 2, name: "Coca-Cola", category: "Bebida", price: 800, active: true, stock: 0 },
    { id: 3, name: "Batata", category: "Porção", price: 1500, active: true, stock: null },
    { id: 4, name: "Borda", category: "Adicional", price: 500, active: true, stock: 5 },
    { id: 5, name: "Inativa", category: "Bebida", price: 500, active: false, stock: 5 },
  ],
};

test("order builder mostra pizza e produtos elegíveis sem listar adicionais isolados", () => {
  const html = renderOrderBuilder(state, null, "delivery", [], "Todos", "");
  assert.match(html, /Montar pizza/);
  assert.doesNotMatch(html, /Calabresa/);
  assert.match(html, /data-action="startPizza"/);
  assert.match(html, /Coca-Cola/);
  assert.match(html, /Batata/);
  assert.doesNotMatch(html, />Borda</);
  assert.doesNotMatch(html, /Inativa/);
});

test("order builder respeita categoria e busca de produtos", () => {
  const html = renderOrderBuilder(state, null, "delivery", [], "Bebida", "coca");
  assert.match(html, /Coca-Cola/);
  assert.doesNotMatch(html, /Calabresa/);
  assert.doesNotMatch(html, /Montar pizza/);
  assert.doesNotMatch(html, /Batata/);
});

test("order builder mantém carrinho, subtotais e ações de editar/remover", () => {
  const cart = [
    { name: "Calabresa", qty: 2, price: 3200, note: "Sem cebola" },
    { name: "Coca-Cola", qty: 1, price: 800, note: "" },
  ];
  const html = renderOrderBuilder(state, null, "delivery", cart);
  assert.match(html, /2× Calabresa/);
  assert.match(html, /Sem cebola/);
  assert.match(html, /R\$\s?64,00/);
  assert.match(html, /R\$\s?72,00/);
  assert.match(html, /data-action="editDraft" data-id="0"/);
  assert.match(html, /data-action="removeDraft" data-id="1"/);
  assert.match(html, /Continuar para entrega/);
});

test("order builder desabilita avanço com carrinho vazio e escapa conteúdo", () => {
  const html = renderOrderBuilder(state, null, "salon", []);
  assert.match(html, /disabled>Revisar e enviar/);
  const unsafe = renderOrderBuilder({ products: [{ id: 9, name: "<img src=x>", category: "Bebida", price: 100, active: true, stock: null }] }, null, "delivery", []);
  assert.match(unsafe, /&lt;img src=x&gt;/);
  assert.doesNotMatch(unsafe, /<img src=x>/);
});

test("order builder mantém ações de retorno e montagem de pizza", () => {
  const html = renderOrderBuilder(state, { name: "Mesa 2" }, "salon", []);
  assert.match(html, /data-action="backOrder"/);
  assert.match(html, /← Comanda/);
  assert.match(html, /data-action="startPizza"/);
  assert.match(html, /Revisar e enviar/);
});
