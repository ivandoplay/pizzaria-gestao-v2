import test from "node:test";
import assert from "node:assert/strict";
import { createTable, editTable, deleteTable } from "../src/domain/tables.js";

const makeState = () => ({
  next: 10,
  tables: [{ id: 1, name: "Mesa 01", items: [] }],
});

test("criação e edição persistem nome normalizado", () => {
  const state = makeState();
  const id = createTable(state, { id: 1, name: "Admin" }, "  Varanda  ");
  assert.equal(state.tables.find((table) => table.id === id).name, "Varanda");

  editTable(state, { id: 1, name: "Admin" }, id, "Varanda", "  Terraço  ");
  assert.equal(state.tables.find((table) => table.id === id).name, "Terraço");
});

test("nomes duplicados são rejeitados sem diferenciar maiúsculas", () => {
  const state = makeState();
  assert.throws(() => createTable(state, {}, "  MESA 01 "), /inválido ou duplicado/);
  const otherId = createTable(state, {}, "Mesa 02");
  assert.throws(() => editTable(state, {}, 1, "Mesa 01", " mesa 02 "), /inválido ou duplicado/);
  assert.equal(state.tables.find((table) => table.id === otherId).name, "Mesa 02");
});

test("mesa ocupada não pode ser excluída e mesa livre pode", () => {
  const state = makeState();
  state.tables.push({ id: 2, name: "Mesa 02", items: [{ id: 1, qty: 1, price: 100 }] });
  assert.throws(() => deleteTable(state, {}, 2, "Mesa 02"), /comanda aberta/);
  deleteTable(state, {}, 1, "Mesa 01");
  assert.deepEqual(state.tables.map((table) => table.id), [2]);
});
