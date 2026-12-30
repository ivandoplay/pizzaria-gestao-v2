import test from "node:test";
import assert from "node:assert/strict";

import * as dashboard from "../src/interface/pages/dashboard.js";
import * as tables from "../src/interface/pages/tables.js";
import * as cash from "../src/interface/pages/cash.js";
import * as catalog from "../src/interface/pages/catalog.js";
import * as stock from "../src/interface/pages/stock.js";
import * as delivery from "../src/interface/pages/delivery.js";
import * as users from "../src/interface/pages/users.js";
import * as print from "../src/interface/pages/print.js";
import * as reports from "../src/interface/pages/reports.js";
import * as whatsapp from "../src/interface/pages/whatsapp.js";

const pages = {
  dashboard, tables, cash, catalog, stock,
  delivery, users, print, reports, whatsapp,
};

test("todas as páginas extraídas podem ser importadas e expõem render()", () => {
  for (const [name, page] of Object.entries(pages)) {
    assert.equal(typeof page.render, "function", name + " deve exportar render()");
  }
});
