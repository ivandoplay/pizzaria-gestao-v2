// ============================================================================
// src/interface/pages/tables.js
// Página de mesas e comandas
// ============================================================================

import { tableOccupied, filterTables, totalTableItems } from "../../domain/tables.js";

export function render(state, actor, actions) {
  const occupied = state.tables.filter(tableOccupied).length;
  const free = state.tables.length - occupied;

  return `
    <section class="dashboard-head">
      <div class="dashboard-title">
        <div class="dashboard-eyebrow">SALÃO</div>
        <h1>Mesas e comandas</h1>
        <p>Selecione uma mesa para consultar a comanda.</p>
      </div>
    </section>
    <div class="table-summary">
      <span><strong>${occupied}</strong> ocupadas</span>
      <span><strong>${free}</strong> livres</span>
    </div>
    <div class="categories table-filters">
      <button type="button" data-action="tableFilter" data-id="all">Todas</button>
      <button type="button" data-action="tableFilter" data-id="occupied">Ocupadas</button>
      <button type="button" data-action="tableFilter" data-id="free">Livres</button>
    </div>
    <div class="tiles table-grid">
      ${filterTables(state, "all")
        .map(
          (x) => `
        <button class="table-tile ${tableOccupied(x) ? "open" : ""}" data-action="tableSelect" data-id="${x.id}">
          <strong>${x.name}</strong>
          <span class="pill ${tableOccupied(x) ? "warn" : "good"}">${tableOccupied(x) ? "Ocupada" : "Livre"}</span>
          <small>R$ ${(totalTableItems(x.items) / 100).toFixed(2)}</small>
        </button>
      `
        )
        .join("")}
    </div>
  `;
}
