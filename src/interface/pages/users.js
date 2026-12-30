// ============================================================================
// src/interface/pages/users.js
// Renderização de equipe e acessos. Mutação permanece nos handlers do app.
// ============================================================================

import { ROLE_LABELS } from "../../domain/users.js";

const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
})[char]);

const normalize = (value) => String(value ?? "")
  .normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "")
  .toLocaleLowerCase("pt-BR")
  .trim();

const roleOptions = Object.entries(ROLE_LABELS);

export function render(state, actor, actions = {}, ui = {}) {
  const users = Array.isArray(state.users) ? state.users : [];
  const filter = roleOptions.some(([role]) => role === ui.filter) || ui.filter === "all"
    ? ui.filter
    : "all";
  const search = String(ui.search || "");
  const query = normalize(search);
  const visible = users.filter((user) => {
    const role = ROLE_LABELS[user.role] || user.role;
    return (filter === "all" || user.role === filter) &&
      (!query || [user.name, user.login, role].some((value) => normalize(value).includes(query)));
  });
  const active = users.filter((user) => user.active).length;
  const inactive = users.length - active;
  const admins = users.filter((user) => user.role === "admin" && user.active).length;
  const pendingByDriver = new Map();
  for (const delivery of state.deliveries || []) {
    if (["out", "failed"].includes(delivery.status) && delivery.driver != null) {
      const key = String(delivery.driver);
      pendingByDriver.set(key, (pendingByDriver.get(key) || 0) + 1);
    }
  }
  const canCreate = actor?.role === "admin";

  return `
    <section class="dashboard-head">
      <div class="dashboard-title">
        <div class="dashboard-eyebrow">GESTÃO DE EQUIPE</div>
        <h1>Equipe e acessos</h1>
        <p>Gerencie os usuários e os perfis de acesso.</p>
      </div>
    </section>
    <div class="admin-kpis">
      <article class="stat dashboard-metric"><div class="metric-top"><span class="metric-label">Ativos</span></div><strong class="value">${active}</strong></article>
      <article class="stat dashboard-metric"><div class="metric-top"><span class="metric-label">Inativos</span></div><strong class="value">${inactive}</strong></article>
      <article class="stat dashboard-metric"><div class="metric-top"><span class="metric-label">Administradores</span></div><strong class="value">${admins}</strong></article>
    </div>
    <section class="panel section">
      <div class="admin-toolbar">
        <div><h2>Equipe</h2><small>${visible.length} de ${users.length} acessos</small></div>
      </div>
      <div class="admin-filters">
        <label class="admin-search">Buscar
          <input id="adminSearch" type="search" value="${esc(search)}" placeholder="Nome, usuário ou perfil" />
        </label>
        <label class="admin-filter">Perfil
          <select id="userFilter">
            <option value="all" ${filter === "all" ? "selected" : ""}>Todos</option>
            ${roleOptions.map(([role, label]) => `<option value="${esc(role)}" ${filter === role ? "selected" : ""}>${esc(label)}</option>`).join("")}
          </select>
        </label>
      </div>
      <div class="admin-cards">
        ${visible.length ? visible.map((user) => `
          <article class="admin-record">
            <div class="row between">
              <small>${esc(ROLE_LABELS[user.role] || user.role)}</small>
              <span class="pill ${user.active ? "good" : "warn"}">${user.active ? "Ativo" : "Inativo"}</span>
            </div>
            <h3>${esc(user.name)}</h3>
            ${user.role === "driver" && pendingByDriver.get(String(user.id)) ? `<small class="hint" role="status">${pendingByDriver.get(String(user.id))} entrega(s) pendente(s) — desativação bloqueada</small>` : ""}
            ${user.login ? `<small class="account-login">Usuário: ${esc(user.login)}</small>` : ""}
            <div class="row">
              ${user.role !== "admin"
                ? `<button type="button" data-action="editUser" data-id="${esc(user.id)}" class="small">Editar</button>
                   <button type="button" data-action="toggleUser" data-id="${esc(user.id)}" class="small ${user.active ? "danger" : ""}">${user.active ? "Desativar acesso" : "Ativar acesso"}</button>`
                : '<small>Conta administrativa protegida</small>'}
            </div>
          </article>
        `).join("") : '<p class="hint">Nenhum acesso encontrado.</p>'}
      </div>
      ${canCreate ? '<button type="button" data-action="user" data-id="" class="primary">+ Novo acesso</button>' : ""}
    </section>
  `;
}
