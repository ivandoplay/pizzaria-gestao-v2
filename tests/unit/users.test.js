// ============================================================================
// tests/unit/users.test.js
// Testes unitários para o domínio de usuários
// ============================================================================

import test from "node:test";
import assert from "node:assert/strict";
import { seed, change } from "../../core.js";

test("create user with valid login", () => {
  let s = seed();
  const a = s.users[0];
  s = change(s, a, "user", { name: "Novo Usuário", username: "novo.user", role: "waiter" });
  assert.equal(s.users.length, 5);
  assert.equal(s.users[4].name, "Novo Usuário");
  assert.equal(s.users[4].login, "novo.user");
  assert.equal(s.users[4].role, "waiter");
  assert.equal(s.users[4].active, true);
});

test("reject duplicate login", () => {
  let s = seed();
  const a = s.users[0];
  // Primeiro cria um usuário com login "admin"
  s = change(s, a, "user", { name: "Admin 2", username: "admin", role: "cash" });
  // Agora tenta criar outro com o mesmo login
  assert.throws(() => change(s, a, "user", { name: "Duplicado", username: "admin", role: "cash" }));
});

test("toggle user active status", () => {
  let s = seed();
  const a = s.users[0];
  s = change(s, a, "toggleUser", { id: 2 });
  assert.equal(s.users[1].active, false);
  s = change(s, a, "toggleUser", { id: 2 });
  assert.equal(s.users[1].active, true);
});

test("cannot deactivate admin", () => {
  let s = seed();
  const a = s.users[0];
  assert.throws(() => change(s, a, "toggleUser", { id: 1 }));
});

test("create user trims and validates the display name", () => {
  const state = seed();
  const actor = state.users[0];
  const updated = change(state, actor, "user", {
    name: "  Maria Silva  ",
    username: "maria.silva",
    role: "cash",
  });
  assert.equal(updated.users.at(-1).name, "Maria Silva");
  assert.throws(() => change(seed(), actor, "user", {
    name: "   ",
    username: "usuario.valido",
    role: "cash",
  }));
  assert.throws(() => change(seed(), actor, "user", {
    name: "x".repeat(121),
    username: "usuario.longo",
    role: "cash",
  }));
});

test("cannot deactivate a driver with deliveries in progress", () => {
  const state = seed();
  const actor = state.users[0];
  const driver = state.users.find((user) => user.role === "driver");
  state.deliveries = [{ id: 81, driver: driver.id, status: "out" }, { id: 82, driver: driver.id, status: "out" }];
  assert.throws(() => change(state, actor, "toggleUser", { id: driver.id }), /2 entrega\(s\) pendente\(s\).*Conclua ou regularize/);
  assert.equal(state.users.find((user) => user.id === driver.id).active, true);
});

test("can deactivate a driver after all deliveries leave in-progress state", () => {
  const state = seed();
  const actor = state.users[0];
  const driver = state.users.find((user) => user.role === "driver");
  state.deliveries = [{ id: 81, driver: driver.id, status: "delivered" }];
  const updated = change(state, actor, "toggleUser", { id: driver.id });
  assert.equal(updated.users.find((user) => user.id === driver.id).active, false);
});

test("cannot deactivate a driver with a failed delivery awaiting resolution", () => {
  const state = seed();
  const actor = state.users[0];
  const driver = state.users.find((user) => user.role === "driver");
  state.deliveries = [{ id: 83, driver: driver.id, status: "failed" }];
  assert.throws(
    () => change(state, actor, "toggleUser", { id: driver.id }),
    /1 entrega\(s\) pendente\(s\).*#83/
  );
  assert.equal(state.users.find((user) => user.id === driver.id).active, true);
});

test("cannot change a driver role while a failed delivery remains assigned", () => {
  const state = seed();
  const actor = state.users[0];
  const driver = state.users.find((user) => user.role === "driver");
  state.deliveries = [{ id: 84, driver: driver.id, status: "failed" }];
  assert.throws(
    () => change(state, actor, "userEdit", {
      id: driver.id,
      name: driver.name,
      role: "cash",
      previousName: driver.name,
      previousRole: "driver",
    }),
    /Perfil protegido ou com entrega em andamento/
  );
});
