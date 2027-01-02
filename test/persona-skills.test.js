import test from "node:test";
import assert from "node:assert/strict";
import {buildPersonaSystem, selectSkills, PIZZARIA_SKILLS} from "../supabase/functions/_shared/persona.js";
import {buildTurnContext, validateTurnDecision, TURN_ACTIONS} from "../supabase/functions/_shared/orchestrator.js";

const state = {
  products: [
    {id: 1, name: "Calabresa", category: "Pizza", price: 0, prices: {M: 4200}, active: true, stock: null},
    {id: 2, name: "Coca-Cola 2L", category: "Bebida", price: 1200, active: true, stock: 4}
  ],
  pizzaSizes: [{code: "M", name: "Média", active: true, maxFlavors: 2}],
  zones: [{name: "Centro", fee: 500}]
};
const settings = {history: [], hours: {}, ai_policy: {}};

test("a persona é composta de base + skills + contrato, sem o prompt monolítico", () => {
  const sys = buildPersonaSystem(settings, "quer uma pizza", {phase: "collect", items: []});
  assert.match(sys, /cérebro conversacional/);
  assert.match(sys, /HABILIDADES ATIVAS NA SUA PERSONA/);
  assert.match(sys, /CONTRATO DE AÇÕES/);
  assert.doesNotMatch(sys, /^const system = /);
});

test("skills de fechamento e reclamação são selecionadas no turno correspondente", () => {
  assert.ok(selectSkills("pode confirmar meu pedido?", {phase: "review", quote: {}, items: [{}]}).some(s => s.id === "finalizar_pedido"));
  assert.ok(selectSkills("o pedido veio errado, calabresa sem calabresa", null).some(s => s.id === "resolver_reclamacao"));
  assert.ok(selectSkills("o que vocês tem de pizza? me mostra os sabores", null).some(s => s.id === "falar_cardapio"));
  assert.ok(selectSkills("meu nome é Ana, recomenda algo", {customer: "Ana", items: []}).some(s => s.id === "tratar_cliente"));
});

test("atender_balcao está sempre presente (skill de base do tom)", () => {
  for (const m of ["oi", "quer uma pizza", "quanto custa", "o pedido errou"]) {
    assert.ok(selectSkills(m, null).some(s => s.id === "atender_balcao"));
  }
});

test("o sistema expõe as 8 skills da pizzaria", () => {
  assert.equal(PIZZARIA_SKILLS.length, 8);
  const ids = PIZZARIA_SKILLS.map(s => s.id);
  for (const id of ["atender_balcao", "finalizar_pedido", "venda_adicional", "dicas_por_perfil", "resolver_reclamacao", "falar_cardapio", "tratar_cliente", "recusar_com_jeito"]) {
    assert.ok(ids.includes(id), `skill ${id} ausente`);
  }
});

test("pricing.quote é uma ação allowlisted e válida", () => {
  assert.ok(TURN_ACTIONS.includes("pricing.quote"));
  const context = buildTurnContext(state, {phase: "collect", items: []}, "orçamento", settings);
  const result = validateTurnDecision({intent: "inquiry", reply: "Vou consultar o orçamento.", actions: [{name: "pricing.quote", arguments: {}}]}, context);
  assert.equal(result.actions[0].name, "pricing.quote");
});

test("repassar um total vindo de pricing.quote é aceito (valor determinístico)", () => {
  const toolResults = [{action: "pricing.quote", ok: true, quote: {subtotal: 4200, fee: 500, total: 4700, lines: []}, summary: "Subtotal: R$ 42,00\nEntrega: R$ 5,00\nTotal: R$ 47,00"}];
  const context = buildTurnContext(state, {phase: "collect", items: []}, "qual o total?", {...settings, toolResults});
  const result = validateTurnDecision({intent: "inquiry", reply: "O total é R$ 47,00.", actions: []}, context);
  assert.equal(result.reply, "O total é R$ 47,00.");
});

test("valor não fundamentado em pricing.quote continua rejeitado", () => {
  const toolResults = [{action: "pricing.quote", ok: true, quote: {subtotal: 4200, fee: 500, total: 4700, lines: []}, summary: "Total: R$ 47,00"}];
  const context = buildTurnContext(state, {phase: "collect", items: []}, "qual o total?", {...settings, toolResults});
  assert.throws(() => validateTurnDecision({intent: "inquiry", reply: "O total é R$ 99,00.", actions: []}, context), /TURN_UNGROUNDED_PRICE/);
});
