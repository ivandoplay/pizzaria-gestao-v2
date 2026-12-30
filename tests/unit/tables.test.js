import test from "node:test";
import assert from "node:assert/strict";
import { seed, change } from "../../core.js";
import { tableOccupied, filterTables, totalTableItems } from "../../src/domain/tables.js";

test("table names are trimmed and unique without case sensitivity", () => {
  let state = seed();
  const admin = state.users.find((user) => user.role === "admin");
  state = change(state, admin, "table", { name: "  Varanda  " });
  assert.equal(state.tables.at(-1).name, "Varanda");
  assert.throws(() => change(state, admin, "table", { name: "varanda" }), /inválido ou duplicado/);
});

test("table rename checks the previous name and prevents duplicates", () => {
  let state = seed();
  const admin = state.users.find((user) => user.role === "admin");
  const target = state.tables[0];
  const previousName = target.name;
  state = change(state, admin, "tableEdit", { table: target.id, previousName, name: "Varanda" });
  assert.equal(state.tables[0].name, "Varanda");
  assert.throws(
    () => change(state, admin, "tableEdit", { table: target.id, previousName, name: "Nova" }),
    /alterada/
  );
  assert.throws(
    () => change(state, admin, "tableEdit", { table: target.id, previousName: "Varanda", name: state.tables[1].name }),
    /inválido ou duplicado/
  );
});

test("occupied tables cannot be deleted; empty tables can", () => {
  let state = seed();
  const admin = state.users.find((user) => user.role === "admin");
  const table = state.tables[0];
  state = change(state, admin, "add", { table: table.id, product: 6, qty: 1 });
  assert.throws(
    () => change(state, admin, "tableDelete", { table: table.id, previousName: table.name }),
    /comanda aberta/
  );
  const free = state.tables[1];
  state = change(state, admin, "tableDelete", { table: free.id, previousName: free.name });
  assert.equal(state.tables.some((entry) => entry.id === free.id), false);
});

test("table occupancy, filters and totals use the same active table state", () => {
  const state = seed();
  const free = state.tables[0];
  const occupied = { ...state.tables[1], orderId: 100, items: [
    { qty: 2, price: 2500 },
    { qty: 1, price: 800 },
  ] };
  const sample = { tables: [free, occupied] };
  assert.equal(tableOccupied(free), false);
  assert.equal(tableOccupied(occupied), true);
  assert.deepEqual(filterTables(sample, "occupied").map((table) => table.id), [occupied.id]);
  assert.deepEqual(filterTables(sample, "free").map((table) => table.id), [free.id]);
  assert.equal(totalTableItems(occupied.items), 5800);
});

test("a new batch adds only new items to an existing table and prints once", () => {
  let state = seed();
  const waiter = state.users.find((user) => user.role === "waiter");
  const table = state.tables[0];
  state = change(state, waiter, "add", { table: table.id, product: 6, qty: 1 });
  state = change(state, waiter, "send", { table: table.id });
  const originalItems = state.tables[0].items.length;
  const cola = state.products.find((product) => product.id === 6);
  state = change(state, waiter, "sendBatch", {
    table: table.id,
    items: [{ product: 6, qty: 2, expectedPrice: cola.price }],
  });
  assert.equal(state.tables[0].items.length, originalItems + 1);
  assert.equal(state.tables[0].items.at(-1).qty, 2);
  assert.equal(state.tables[0].items.at(-1).sent, true);
  assert.equal(state.jobs.filter((job) => job.kind === "kitchen").length, 2);
  assert.equal(state.jobs.at(-1).lines[0], "CONSUMO NO LOCAL");
  assert.match(state.jobs.at(-1).lines[1], /^2x Coca-Cola 350 ml/);
});
