import test from "node:test";
import assert from "node:assert/strict";
import { render } from "../src/interface/pages/users.js";

const state = {
  users: [
    { id: "a1", name: "Administrador", login: "admin", role: "admin", active: true },
    { id: "u2", name: "Maria Silva", login: "maria.silva", role: "cash", active: true },
    { id: "u3", name: "João Souza", login: "joao", role: "waiter", active: false },
    { id: "u4", name: "Fábio Lima", login: "fabio", role: "driver", active: true },
    { id: "u5", name: "Impressora", login: "printer", role: "print_agent", active: true },
  ],
};

test("users apresenta indicadores e preserva ações de administração", () => {
  const html = render(state, { role: "admin" });
  assert.match(html, /Ativos/);
  assert.match(html, /Inativos/);
  assert.match(html, /Administradores/);
  assert.match(html, /data-action="user"/);
  assert.match(html, /data-action="editUser" data-id="u2"/);
  assert.match(html, /data-action="toggleUser" data-id="u3"/);
  assert.match(html, /Conta administrativa protegida/);
});

test("users filtra por perfil e busca sem diferenciar acentos", () => {
  const html = render(state, { role: "admin" }, {}, { filter: "driver", search: "fabio" });
  assert.match(html, /Fábio Lima/);
  assert.doesNotMatch(html, /Maria Silva|João Souza/);
  assert.match(html, /id="adminSearch"/);
  assert.match(html, /id="userFilter"/);
});

test("users escapa nome e login vindos do banco", () => {
  const unsafe = { users: [{ id: "u9", name: '<img src=x onerror="alert(1)">', login: "<script>", role: "waiter", active: true }] };
  const html = render(unsafe, { role: "admin" });
  assert.doesNotMatch(html, /<img src=x/);
  assert.doesNotMatch(html, /<script>/);
  assert.match(html, /&lt;img src=x/);
  assert.match(html, /&lt;script&gt;/);
});

test("perfil print_agent permanece visível e filtrável", () => {
  const html = render(state, { role: "admin" }, {}, { filter: "print_agent" });
  assert.match(html, /Agente de impressão/);
  assert.match(html, /Impressora/);
  assert.doesNotMatch(html, /Maria Silva|Fábio Lima/);
});

test("perfil sem permissão administrativa não recebe ação de criar acesso", () => {
  const html = render(state, { role: "cash" });
  assert.doesNotMatch(html, /data-action="user"/);
});

test("exibe pendências de entrega no cartão do entregador", () => {
  const testState = structuredClone(state);
  const driver = testState.users.find((user) => user.role === "driver");
  testState.deliveries = [
    { id: 501, driver: driver.id, status: "out" },
    { id: 502, driver: driver.id, status: "failed" },
  ];
  const html = render(testState, testState.users.find((user) => user.role === "admin"));
  assert.match(html, /2 entrega\(s\) pendente\(s\) — desativação bloqueada/);
});
