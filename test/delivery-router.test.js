import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const app = await readFile(new URL("../app.js", import.meta.url), "utf8");

test("runtime usa o renderizador modular na rota de Delivery", () => {
  assert.match(app, /import\s*\{\s*render\s+as\s+renderDelivery\s*\}\s*from\s*["']\.\/src\/interface\/pages\/delivery\.js["']/);
  assert.match(app, /if\s*\(page\s*===\s*["']delivery["']\)\s*return\s+renderDelivery\(s,\s*actor/);
});

test("rota modular preserva os listeners de busca, filtro e ações delegadas", () => {
  assert.match(app, /root\.addEventListener\(["']input["']/);
  assert.match(app, /root\.addEventListener\(["']change["']/);
  assert.match(app, /root\.addEventListener\(["']click["']/);
  assert.match(app, /"deliveryFilter"/);
  assert.match(app, /"adminSearch"/);
});
