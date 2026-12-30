// ============================================================================
// src/interface/pages/cash.js
// Página de caixa — mantém paridade com o fluxo legado enquanto a migração
// para o router modular não for concluída.
// ============================================================================

import { shiftSummary } from "../../domain/cash.js";

const money = (cents = 0) =>
  (Number(cents || 0) / 100).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });

const dateTime = (value) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Data indisponível"
    : date.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" });
};

const escapeHtml = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[char]);

export function render(state, actor, actions = {}) {
  const summary = shiftSummary(state);
  const history = [...(state.shifts || [])].reverse();

  return `
    <section class="dashboard-head ${actor?.role === "admin" ? "admin-page-head" : ""}">
      <div class="dashboard-title">
        <div class="dashboard-eyebrow">FINANCEIRO</div>
        <h1>Caixa</h1>
        <p>Abertura, recebimentos e conferência do turno.</p>
      </div>
    </section>
    <section class="cash-hero">
      <div class="row between">
        <small>DINHEIRO EM CAIXA</small>
        <span class="pill ${state.shift ? "good" : "warn"}">${state.shift ? "Turno aberto" : "Turno fechado"}</span>
      </div>
      <strong class="value">${money(summary.expected)}</strong>
      <p>Valor esperado no turno, sem o dinheiro em posse dos entregadores.</p>
    </section>

    <div class="grid section">
      <article class="stat">
        <div class="row between"><span class="label">Saldo inicial</span><span class="kpi-icon">◈</span></div>
        <div class="value">${money(state.shift?.initial)}</div>
      </article>
      <article class="stat">
        <div class="row between"><span class="label">Pix</span><span class="kpi-icon">◆</span></div>
        <div class="value">${money(summary.by.Pix)}</div>
      </article>
      <article class="stat">
        <div class="row between"><span class="label">Dinheiro</span><span class="kpi-icon">▤</span></div>
        <div class="value">${money(summary.by.Dinheiro)}</div>
      </article>
      <article class="stat">
        <div class="row between"><span class="label">Cartão</span><span class="kpi-icon">▣</span></div>
        <div class="value">${money(summary.by.Cartão)}</div>
      </article>
    </div>

    <div class="split section">
      <div class="panel">
        <div class="row between"><h2>Turno atual</h2></div>
        <div class="list">
          <div class="line"><div>Situação</div><div class="row">${state.shift ? "Aberto" : "Fechado"}</div></div>
          <div class="line"><div>Reforços</div><div class="row">${money(summary.reinforce)}</div></div>
          <div class="line"><div>Sangrias</div><div class="row">${money(summary.withdraw)}</div></div>
          <div class="line"><div>Dinheiro esperado*</div><div class="row total">${money(summary.expected)}</div></div>
        </div>
        <p class="hint">*Exclui dinheiro ainda em posse dos entregadores. O administrador confirma o repasse antes de fechar o turno.</p>
        <div class="row">
          ${state.shift
            ? '<button type="button" data-action="move" data-id="Sangria">Sangria</button><button type="button" data-action="move" data-id="Reforço">Reforço</button><button type="button" data-action="close" class="primary">Fechar turno</button>'
            : '<button type="button" data-action="open" class="primary">Abrir turno</button>'}
        </div>
      </div>

      <div class="panel">
        <div class="row between"><h2>Histórico de turnos</h2></div>
        <div class="list">
          ${history.length
            ? history.map((shift) => `
              <div class="line">
                <div>${escapeHtml(dateTime(shift.at))}</div>
                <div>${money(shift.counted)} · diferença ${money(shift.difference)}</div>
              </div>
            `).join("")
            : '<p class="hint">Nenhum turno encerrado.</p>'}
        </div>
      </div>
    </div>
  `;
}
