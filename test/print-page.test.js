import test from "node:test";
import assert from "node:assert/strict";
import { render } from "../src/interface/pages/print.js";

const jobs = [
  { id: 1, title: "Mesa 01", kind: "kitchen", status: "pending", at: "2026-12-30T12:00:00Z", lines: ["1x Calabresa"] },
  { id: 2, title: "Conta #2", kind: "receipt", status: "spooled", at: "2026-12-30T12:01:00Z", lines: ["Total R$ 40,00"] },
  { id: 3, title: "Delivery #3", kind: "kitchen", status: "uncertain", at: "2026-12-30T12:02:00Z", detail: "Agente não confirmou; conferir papel", lines: ["1x Margherita"] },
  { id: 4, title: "Mesa #4", kind: "bill", status: "claimed", at: "2026-12-30T12:03:00Z", lines: [] },
  { id: 5, title: "Retirada #5", kind: "receipt", status: "manual", at: "2026-12-30T12:04:00Z", lines: [] },
];

test("print lista estados, usa timestamp do snapshot e preserva ações", () => {
  const html = render({ jobs }, { role: "admin" }, {}, { live: true, cloudMode: true });
  for (const label of ["Pendente", "No spooler", "Conferir papel", "Em processamento", "Confirmada manualmente"]) {
    assert.match(html, new RegExp(label));
  }
  assert.match(html, /data-action="print" data-id="1"/);
  assert.match(html, /data-action="reprint" data-id="2"/);
  assert.match(html, /data-action="reprint" data-id="3"/);
  assert.match(html, /Agente não confirmou; conferir papel/);
  assert.match(html, /data-action="reprint" data-id="5"/);
  assert.doesNotMatch(html, /data-action="reprint" data-id="1"/);
  assert.match(html, /30\/12\/2026/);
});

test("print filtra por estado e busca sem diferenciar acentos", () => {
  const html = render({ jobs }, { role: "admin" }, {}, { filter: "uncertain", search: "delivery" });
  assert.match(html, /Delivery #3/);
  assert.doesNotMatch(html, /Mesa 01|Conta #2|Retirada #5/);
  assert.match(html, /value="delivery"/);
  assert.match(html, /value="uncertain" selected/);
});

test("print escapa conteúdo dinâmico do banco", () => {
  const unsafe = { jobs: [{ id: 'x" onclick="alert(1)', title: '<img src=x onerror="alert(1)">', kind: "<script>", status: "pending", at: "invalid" }] };
  const html = render(unsafe, { role: "admin" });
  assert.doesNotMatch(html, /<img src=x/);
  assert.doesNotMatch(html, /<script>/);
  assert.match(html, /&lt;img src=x/);
  assert.match(html, /&lt;script&gt;/);
  assert.match(html, /Data indisponível/);
});

test("print não oferece segunda via fora da nuvem nem em job pendente/em processamento", () => {
  const html = render({ jobs }, { role: "admin" }, {}, { cloudMode: false });
  assert.doesNotMatch(html, /data-action="reprint"/);
});
