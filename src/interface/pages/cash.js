// ============================================================================
// src/interface/pages/cash.js
// Página de caixa
// ============================================================================

import { shiftSummary } from "../../domain/cash.js";

export function render(state, actor, actions) {
  const z = shiftSummary(state);
  const byPix = z.by.Pix || 0;
  const byDinheiro = z.by.Dinheiro || 0;
  const byCartao = z.by.Cartão || 0;

  return `
    <section class="cash-hero">
      <div class="row between">
        <small>DINHEIRO EM CAIXA</small>
        <span class="pill ${state.shift ? "good" : "warn"}">${state.shift ? "Turno aberto" : "Turno fechado"}</span>
      </div>
      <strong class="value">R$ ${(z.expected / 100).toFixed(2)}</strong>
      <p>Valor esperado no turno, sem o dinheiro em posse dos entregadores.</p>
    </section>
    <div class="grid section">
      <article class="stat"><div class="row between"><span class="label">Saldo inicial</span><span class="kpi-icon">◈</span></div><div class="value">R$ ${(state.shift?.initial || 0 / 100).toFixed(2)}</div></article>
      <article class="stat"><div class="row between"><span class="label">Pix</span><span class="kpi-icon">◆</span></div><div class="value">R$ ${(byPix / 100).toFixed(2)}</div></article>
      <article class="stat"><div class="row between"><span class="label">Dinheiro</span><span class="kpi-icon">▤</span></div><div class="value">R$ ${(byDinheiro / 100).toFixed(2)}</div></article>
      <article class="stat"><div class="row between"><span class="label">Cartão</span><span class="kpi-icon">▣</span></div><div class="value">R$ ${(byCartao / 100).toFixed(2)}</div></article>
    </div>
    <div class="split section">
      <div class="panel">
        <div class="row between"><h2>Turno atual</h2></div>
        <div class="list">
          <div class="line"><div>Situação</div><div class="row">${state.shift ? "Aberto" : "Fechado"}</div></div>
          <div class="line"><div>Reforços</div><div class="row">R$ ${(z.reinforce / 100).toFixed(2)}</div></div>
          <div class="line"><div>Sangrias</div><div class="row">R$ ${(z.withdraw / 100).toFixed(2)}</div></div>
        </div>
        <div class="row">
          ${state.shift ? '<button type="button" data-action="move" data-kind="Sangria">Sangria</button><button type="button" data-action="move" data-kind="Reforço">Reforço</button><button type="button" data-action="close" class="primary">Fechar turno</button>' : '<button type="button" data-action="open" class="primary">Abrir turno</button>'}
        </div>
      </div>
    </div>
  `;
}
