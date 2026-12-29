# MÓDULO: Usuários e Permissões (T-020)

**Versão:** 1.0  
**Data:** 29/12/2026  
**Fase:** FASE 3 — Auditoria dos módulos  
**Prioridade:** P2

---

## 1. Responsabilidade Real

Gerenciar usuários do sistema: cadastro, edição, ativação/desativação, definição de papéis (admin, cash, waiter, driver, print_agent), autenticação, autorização e controle de acesso baseado em papel (RBAC).

---

## 2. Arquivos Envolvidos

| Arquivo | Funções/Elementos | Responsabilidade |
|---------|------------------|-----------------|
| `core.js` | `change()` cases `user` (47), `userEdit` (48), `toggleUser` (49) | Regras de negócio de usuários |
| `supabase/migrations/202612250001_initial.sql` | Tabela `pf_profiles`, tipo `pf_role`, função `private.role_of()`, função `private.require_role()` | Esquema de perfis, tipos de papel, controle de acesso |
| `supabase/migrations/202612250012_username_login.sql` | Login por username | Extensão de autenticação |
| `supabase/migrations/202612250011_admin_profile_edit.sql` | Edição de perfil admin | Controle de edição de admin |
| `app.js` | `view()` case `users` (linha 189) | Interface de equipe e acessos |
| `cloud.js` | `login()` (linha 17), `logout()` (linha 24), `token()` (linha 18) | Autenticação Supabase (cloud) |
| `server/gateway.js` | `auth()` (linha 20), `publicState()` (linha 27) | Autenticação Basic (laboratório) |
| `supabase/functions/pizza-flow-admin/index.ts` | - | Edge Function para operações administrativas |

---

## 3. Entradas e Saídas

### Entradas (via `change()` em core.js)
| Ação | Parâmetros | Papel necessário |
|------|-----------|-----------------|
| `user` | name, login, role | admin |
| `userEdit` | id, name, role, previousName, previousRole | admin |
| `toggleUser` | id | admin |

### Entradas (Autenticação)
| Modo | Método | Credenciais |
|------|--------|-------------|
| Cloud | Supabase Auth | email + senha |
| Laboratório | HTTP Basic | `operator:` + `PF_OPERATOR_PASSWORD` |
| Demo | Sem autenticação | Acesso livre |

### Saídas
- Usuário criado em `pf_profiles`
- Usuário editado (nome, role)
- Usuário ativado/desativado (`active` boolean)
- Sessão autenticada (JWT no cloud, Basic token no lab)

---

## 4. Regras de Negócio

| Regra | Local | Descrição |
|-------|-------|-----------|
| Login deve ser único | `core.js:47` | Verifica `!s.users.some(u=>u.login===login)` |
| Login deve seguir padrão: 3-32 chars, alfanumérico, ponto, hífen, sublinhado | `core.js:47` | Regex `/^[a-z0-9][a-z0-9._-]{2,31}$/` |
| Papel deve ser: admin, cash, waiter, driver | `core.js:47` | Validação de papel |
| Não pode editar próprio usuário | `core.js:48` | Verifica `u.id!==actor.id` |
| Não pode editar admin | `core.js:48` | Verifica `u.role!=='admin'` |
| Não pode alterar role se houver delivery em andamento | `core.js:48` | Verifica `d.driver===u.id && d.status==='out'` |
| Não pode alterar para/from print_agent se houver entrega | `core.js:48` | Verifica print_agent |
| Não pode desativar admin | `core.js:49` | Verifica `u.role!=='admin'` |
| Não pode desativar próprio usuário | `core.js:49` | Verifica `u.id!==actor.id` |
| RLS: perfil só visível para próprio usuário ou admin | Migration linha 112 | `id=auth.uid() or private.role_of()='admin'` |

---

## 5. Dependências

| Depende de | Por quê |
|------------|---------|
| `supabase.pf_profiles` | Persistência de usuários |
| `supabase.pf_role` | Tipo enum de papéis |
| `supabase.private.role_of()` | Consulta de papel do usuário autenticado |
| `supabase.private.require_role()` | Verificação de papel em RPCs |
| `supabase.auth.users` | Usuários do Supabase Auth (cloud) |

---

## 6. Persistência

| Camada | Tabela | Operações |
|--------|--------|-----------|
| Supabase PostgreSQL | `public.pf_profiles` | INSERT, UPDATE (name, role, active), SELECT |
| Supabase Auth | `auth.users` | Autenticação (cloud apenas) |
| Local (demo) | Memória (state.users) | Apenas em memória |

---

## 7. Segurança

| Aspecto | Implementação |
|---------|---------------|
| RLS em pf_profiles | Habilitado |
| Política de leitura | Próprio usuário ou admin |
| `private.role_of()` | Security definer, retorna papel do usuário |
| `private.require_role()` | Security definer, levanta exceção se não autorizado |
| Senha do operador (lab) | Mínimo 16 caracteres, verificação com `timingSafeEqual` |
| Senha (cloud) | Supabase Auth (JWT, bcrypt) |
| Chave de configuração (vault) | AES-256-GCM criptografia |

---

## 8. Testabilidade

| Teste | Arquivo | Cobertura |
|-------|---------|-----------|
| `test/core.test.js` | `test/` | Testa `change()` incluindo cases `user`, `userEdit`, `toggleUser` |
| GAP: Nenhum teste dedicado apenas para usuários/permissões | — | **GAP** |
| GAP: Nenhum teste de autenticação (login/logout) | — | **GAP** |
| GAP: Nenhum teste de RBAC (controle de acesso por papel) | — | **GAP** |

---

## 9. Pontos de Acoplamento

| Ponto | Descrição |
|-------|-----------|
| `core.js change("user")` | Cria usuário que é usado em todas as outras operações (actor) |
| `core.js change("userEdit")` | Altera nome e papel, com restrições de entrega em andamento |
| `core.js change("toggleUser")` | Ativa/desativa acesso |
| `app.js view() users` | Interface que lista usuários e permite editar/toggle |
| `cloud.js login/logout` | Autenticação cloud que cria sessão JWT |

---

## 10. Código Morto / Abandonado

Nenhum identificado neste módulo.

---

## 11. Critérios de Conclusão da Auditoria

- [x] Responsabilidade documentada
- [x] Arquivos envolvidos mapeados
- [x] Entradas e saídas identificadas
- [x] Regras de negócio listadas com evidências
- [x] Dependências registradas
- [x] Persistência documentada
- [x] Segurança analisada
- [x] Testabilidade avaliada (GAPs identificados)
- [x] Pontos de acoplamento mapeados

---

## 12. Recomendações para FASE 4/5

1. Extrair lógica de usuários de `core.js` para `src/domain/users.js`
2. Criar testes dedicados para RBAC (controle de acesso por papel)
3. Criar teste de autenticação (login/logout/cloud vs laboratorio)
4. Documentar matriz de permissões por papel
