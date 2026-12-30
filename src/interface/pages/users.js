// ============================================================================
// src/interface/pages/users.js
// Página de usuários e acessos
// ============================================================================

import { ROLE_LABELS } from "../../domain/users.js";

export function render(state, actor, actions) {
  const users = state.users || [];

  return `
    <section class="dashboard-head">
      <div class="dashboard-title">
        <div class="dashboard-eyebrow">GESTÃO DE EQUIPE</div>
        <h1>Equipe e acessos</h1>
        <p>Gerencie os usuários e os perfis de acesso.</p>
      </div>
    </section>
    <div class="admin-kpis">
      <article class="stat dashboard-metric"><div class="metric-top"><span class="metric-label">Ativos</span></div><strong class="value">${users.filter((u) => u.active).length}</strong></article>
      <article class="stat dashboard-metric"><div class="metric-top"><span class="metric-label">Inativos</span></div><strong class="value">${users.filter((u) => !u.active).length}</strong></article>
      <article class="stat dashboard-metric"><div class="metric-top"><span class="metric-label">Administradores</span></div><strong class="value">${users.filter((u) => u.role === "admin" && u.active).length}</strong></article>
    </div>
    <section class="panel section">
      <div class="admin-cards">
        ${users
          .map(
            (u) => `
          <article class="admin-record">
            <div class="row between"><small>${ROLE_LABELS[u.role] || u.role}</small><span class="pill ${u.active ? "good" : "warn"}">${u.active ? "Ativo" : "Inativo"}</span></div>
            <h3>${u.name}</h3>
            ${u.login ? `<small class="account-login">Usuário: ${u.login}</small>` : ""}
            <div class="row">
              ${u.role !== "admin" ? `<button type="button" data-action="editUser" data-id="${u.id}" class="btn-small">Editar</button><button type="button" data-action="toggleUser" data-id="${u.id}" class="btn-small ${u.active ? "danger" : ""}">${u.active ? "Desativar" : "Ativar"}</button>` : '<small>Conta administrativa protegida</small>'}
            </div>
          </article>
        `
          )
          .join("")}
      </div>
    </section>
  `;
}
