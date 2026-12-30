import test from "node:test";
import assert from "node:assert/strict";
import { render } from "../src/interface/pages/tables.js";

const state = {
  tables: [
    { id: 1, name: "Mesa 01", items: [] },
    {
      id: 2,
      name: "Mesa 02",
      orderId: 22,
      items: [
        { id: 8, name: "Calabresa", qty: 2, price: 4000, sent: true, printStatus: "spooled" },
        { id: 9, name: "Coca-Cola", qty: 1, price: 800, sent: false, note: "Sem gelo" },
      ],
    },
  ],
};

const admin = { id: 1, name: "Admin", role: "admin" };
const compact = (html) => html.replace(/\s+/g, " ");

test("mapa aplica filtro de mesas ocupadas e livres", () => {
  const occupied = compact(render(state, admin, {}, { filter: "occupied" }));
  assert.match(occupied, /Mesa 02/);
  assert.doesNotMatch(occupied, /Mesa 01/);

  const free = compact(render(state, admin, {}, { filter: "free" }));
  assert.match(free, /Mesa 01/);
  assert.doesNotMatch(free, /Mesa 02/);
});

test("mapa mostra contagens, total e estado vazio do filtro", () => {
  const html = compact(render(state, admin));
  assert.match(html, /1<\/strong> ocupadas/);
  assert.match(html, /1<\/strong> livres/);
  assert.match(html, /R\$\s*88,00/);

  const empty = compact(render({ tables: [] }, admin, {}, { filter: "occupied" }));
  assert.match(empty, /Nenhuma mesa neste filtro/);
});

test("mapa escapa nome de mesa antes de inserir no HTML", () => {
  const html = render({
    tables: [{ id: 3, name: '<img src=x onerror="alert(1)">', items: [] }],
  }, admin);
  assert.doesNotMatch(html, /<img src=x/);
  assert.match(html, /&lt;img src=x/);
});

test("detalhe preserva ações operacionais e estado de impressão dos itens", () => {
  const html = compact(render(state, admin, {}, { mode: "detail", tableId: 2 }));
  for (const action of ["backTables", "manageTable", "cancelSalonOrder", "newOrder", "send", "bill", "pay", "cancel"]) {
    assert.match(html, new RegExp('data-action="' + action + '"'));
  }
  assert.match(html, /Enviado à impressora/);
  assert.match(html, /Pendente/);
  assert.match(html, /Sem gelo/);
  assert.match(html, /R\$\s*88,00/);
});

test("detalhe de mesa inexistente não quebra a renderização", () => {
  const html = compact(render(state, admin, {}, { mode: "detail", tableId: 999 }));
  assert.match(html, /Mesa indisponível/);
  assert.match(html, /backTables/);
});
