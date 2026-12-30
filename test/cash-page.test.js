import test from "node:test";
import assert from "node:assert/strict";
import { render } from "../src/interface/pages/cash.js";

const state = {
  shift: { id: 7, initial: 5000, at: "2026-12-29T18:00:00.000Z" },
  sales: [
    {
      shift: 7,
      payments: [
        { method: "Pix", value: 3000 },
        { method: "Dinheiro", value: 2500 },
        { method: "Cartão", value: 1500 },
      ],
    },
  ],
  moves: [
    { shift: 7, kind: "Reforço", value: 1000 },
    { shift: 7, kind: "Sangria", value: 500 },
  ],
  deliveries: [],
  shifts: [
    { at: "2026-12-28T18:00:00.000Z", counted: 8000, difference: 0 },
    { at: "2026-12-29T18:00:00.000Z", counted: 7500, difference: -500 },
  ],
};

const compact = (html) => html.replace(/\s+/g, " ");

test("caixa formata saldo inicial em centavos como reais", () => {
  const html = compact(render(state, { role: "cash" }));
  assert.match(html, /R\$\s*50,00/);
  assert.doesNotMatch(html, /R\$\s*5\.000,00/);
});

test("caixa preserva resumo financeiro e histórico em ordem decrescente", () => {
  const html = compact(render(state, { role: "cash" }));
  assert.match(html, /R\$\s*80,00/);
  assert.match(html, /R\$\s*30,00/);
  assert.match(html, /R\$\s*25,00/);
  assert.match(html, /R\$\s*15,00/);
  const newer = html.indexOf("29/12/2026");
  const older = html.indexOf("28/12/2026");
  assert.ok(newer >= 0 && older > newer, "histórico deve mostrar o turno mais recente primeiro");
});

test("caixa informa quando ainda não existe histórico", () => {
  const html = compact(render({ ...state, shifts: [] }, { role: "cash" }));
  assert.match(html, /Nenhum turno encerrado/);
});


test("caixa envia tipo de sangria e reforço pelo identificador lido pelo handler", () => {
  const html = compact(render(state, { role: "cash" }));
  assert.match(html, /data-action="move" data-id="Sangria"/);
  assert.match(html, /data-action="move" data-id="Reforço"/);
  assert.doesNotMatch(html, /data-kind=/);
  assert.match(html, /data-action="close"/);
});
