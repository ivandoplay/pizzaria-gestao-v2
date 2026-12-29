# MAPA ARQUITETURAL — Pizza Flow

**Versão:** 1.0  
**Data:** 29/12/2026  
**Fase:** FASE 1 — Mapeamento completo (DONE)  
**Branch:** `feat/ai-autonomous-tool-loop-20261228`

---

## 1. Visão Geral de Alto Nível

O Pizza Flow é um sistema híbrido: frontend SPA (single-page application) que pode rodar em dois modos — **cloud** (via Supabase) ou **laboratório** (via servidor Node.js local gateway). O backend de produção usa Supabase (PostgreSQL + Edge Functions + Auth + Storage).

```
┌─────────────────────────────────────────────────────────────────────────┐
│                         CLIENTE (navegador)                             │
│                    index.html + app.js + style.css                      │
│                    (SPA, renderização no cliente)                       │
└────────────────┬────────────────────────────────────────────────────────┘
                 │ modo cloud (produção)    │ modo demo/laboratório
                 ▼                          ▼
┌─────────────────────────┐   ┌─────────────────────────────────────────┐
│     SUPABASE (produção) │   │   NODE.JS GATEWAY (laboratório)        │
│                         │   │                                         │
│  • Auth (usuários)      │   │   server/gateway.js                     │
│  • PostgreSQL (banco)   │   │   server/integrations.js                │
│  • Edge Functions (Deno)│   │   server/static.js                      │
│  • Storage (imagens)    │   │   core.js (compartilhado)               │
│  • Regras RLS           │   │   Estado em .runtime/state.json         │
└─────────────────────────┘   └─────────────────────────────────────────┘
                 │                          │
                 ▼                          ▼
┌─────────────────────────┐   ┌─────────────────────────────────────────┐
│  Integrações externas   │   │  Integrações externas                   │
│  • Evolution API (WhatsApp)│ │  • Evolution API (WhatsApp)           │
│  • NVIDIA API (IA)      │   │  • NVIDIA API (IA)                      │
│  • Gemini API (IA)      │   │  • Gemini API (IA)                      │
│  • Groq API (IA/áudio)  │   │  • Groq API (IA/áudio)                  │
└─────────────────────────┘   └─────────────────────────────────────────┘
```

---

## 2. Entradas da Aplicação

| Ponto de entrada | Arquivo | Responsabilidade | Modo |
|-----------------|---------|-----------------|------|
| Página web principal | `index.html` | Shell HTML, carrega CSS/JS, dialog, toast | Ambos |
| Lógica frontend | `app.js` (~500+ linhas) | Renderiza todas as 10 páginas, gerencia estado, navegação | Ambos |
| Estilos | `style.css` (~675 linhas) | Design system, responsivo, temas claro/escuro | Ambos |
| Servidor local | `server/gateway.js` (~149 linhas) | API REST, webhook WhatsApp, agent de impressão, estado em JSON | Laboratório |
| Servidor demo | `server/static.js` (~15 linhas) | Servidor de arquivos estáticos, modo demo | Demo |
| Edge Function WhatsApp | `supabase/functions/pizza-flow-whatsapp/index.ts` | Atendimento WhatsApp + motor IA autônomo | Cloud |
| Edge Function Eval | `supabase/functions/pizza-flow-eval/index.ts` | Avaliação de conversas | Cloud |
| Edge Function Admin | `supabase/functions/pizza-flow-admin/index.ts` | Operações administrativas | Cloud |
| Edge Function Simulate | `supabase/functions/pizza-flow-simulate/index.ts` | Simulação de conversas | Cloud |

---

## 3. Módulos e Componentes

### 3.1 Frontend (app.js)

O arquivo `app.js` é monolítico e contém:

| Seção | Linhas aproximadas | Responsabilidade |
|-------|-------------------|-----------------|
| Inicialização e estado | 1-7 | Carregamento de estado local, configuração de variáveis globais |
| Utilitários de renderização | 8-45 | Funções auxiliares: `esc`, `br`, `dt`, `btn`, `panel`, `stat`, `heading`, etc. |
| Lógica de salão (mesas) | 34-35 | `saveSalon`, `restoreSalon`, `clearSalon` |
| API e commit | 38 | `api()`, `commit()` — comunicação com Supabase ou gateway local |
| Modal e formulários | 39 | `form()` — abertura de modais de entrada |
| Dashboard | 175-180 | Métricas, recebimentos, operação, atalhos |
| Mesas e comandas | 181-186 | Mapa de mesas, detalhes da comanda, envio à cozinha |
| Caixa | 187 | Turno, recebimentos, sangrias, reforços |
| Catálogo/Estoque | 188 | `adminCatalog()` — produtos, tamanhos, estoque |
| Usuários | 189 | Equipe, acessos, permissões |
| Delivery | 190-191 | Pedidos de entrega, rastreamento, motoristas |
| WhatsApp e IA | 192 | `whatsappView()` — todas as 6 sub-abas |
| Impressão | 193 | Fila de impressão, jobs, status |
| Timeline de auditoria | 173-174 | `auditTimeline()` |

**Problema:** `app.js` é um arquivo monolítico de ~500+ linhas que mistura lógica de negócio com apresentação. Não há separação entre páginas.

### 3.2 Lógica de Negócio (core.js)

| Função | Linhas | Responsabilidade |
|--------|--------|-----------------|
| `seed()` | 4-7 | Estado inicial (produtos, mesas, usuários, zonas, configurações) |
| `migrateCatalog()` | 3 | Migração de catálogo antigo |
| `total()` | 9 | Calcula total de itens |
| `catalogItem()` | 11-26 | Valida e monta item do catálogo (pizza, bebida, porção, adicional) |
| `quote()` | 27 | Calcula orçamento de itens |
| `change()` | 29-65 | **Switch gigante com 30+ cases** — todas as operações de negócio |
| `shiftSummary()` | 67 | Resumo do turno de caixa |

**Problema:** `change()` é uma função de 37 linhas com um switch statement que contém todas as regras de negócio do sistema (mesas, produtos, estoque, pedidos, pagamentos, caixa, delivery, usuários, conversas, IA, impressão). Viola o princípio de responsabilidade única.

### 3.3 Backend Local (server/)

| Arquivo | Linhas | Responsabilidade |
|---------|--------|-----------------|
| `gateway.js` | 1-149 | Servidor HTTP, autenticação Basic, webhook Evolution, agent de impressão, API REST |
| `integrations.js` | 1-352 | Provedores de IA (chat, respond), normalização de webhook, preparação de pedido, mesclagem de carrinho, transcrição de áudio |
| `static.js` | 1-15 | Servidor de arquivos estáticos (modo demo) |

**Problema:** `gateway.js` contém lógica de negócio duplicada (ex: `montarPedidoDoCarrinho` duplica `change()` em `core.js`). `integrations.js` mistura preocupações de IA, webhook, carrinho e áudio.

### 3.4 Edge Functions (Supabase)

| Função | Arquivo | Responsabilidade |
|--------|---------|-----------------|
| `pizza-flow-whatsapp` | `index.ts` | Atendimento WhatsApp principal, motor de IA autônomo |
| `pizza-flow-eval` | `index.ts` | Avaliação de qualidade de conversas |
| `pizza-flow-admin` | `index.ts` | Operações administrativas via RPC |
| `pizza-flow-simulate` | `index.ts` | Simulação de conversas para teste |

### 3.5 Módulos Compartilhados (Edge Functions / _shared/)

| Arquivo | Linhas | Responsabilidade |
|---------|--------|-----------------|
| `orchestrator.js` | 1-240 | Interpretação de turnos conversacionais, validação de decisões IA, schema de saída |
| `cart.js` | 1-603+ | Lógica do carrinho conversacional, parse de pizza, checkout, ingredientes, características |
| `agent.js` | 1-214 | Identificação de linhas, aplicação de operações, plano de operações, validação de evidências |
| `conversation.js` | 1-249 | Diálogo, cortesia, informações fundamentadas, treinamento, política de IA, resposta segura |
| `autonomy.js` | 1-45 | Limites de autonomia IA, fingerprint de ação, orçamento de ações |
| `integrations.js` | - | Provedores de IA, normalização, preparação de pedido |
| `core.js` | - | Lógica de negócio compartilhada (duplicada com root core.js) |
| `choices.js` | - | Escolhas de produtos |
| `dialogue-eval.js` | - | Avaliação de diálogo isolado |
| `common.js` | - | Utilitários comuns |

**Problema:** Responsabilidades sobrepostas entre `orchestrator.js`, `cart.js`, `agent.js`, `conversation.js`. Nenhuma fronteira clara entre "interpretação", "execução" e "diálogo".

---

## 4. Banco de Dados (Supabase)

### 4.1 Tabelas públicas (schema `public`)

| Tabela | Colunas principais | RLS | Acesso |
|--------|-------------------|-----|--------|
| `pf_profiles` | id, name, role, active | Sim | authenticated |
| `pf_products` | id, name, category, price, cost, stock, min_stock, active | Sim (colunas restritas) | authenticated |
| `pf_tables` | id, name, active | Sim | authenticated |
| `pf_shifts` | id, opened_by, opened_at, initial, closed_at, closed_by, counted, expected, difference | Sim | admin, cash |
| `pf_orders` | id, channel, table_id, status, created_by, customer, address, zone, fee, driver_id, received, change_amount, failure_reason | Sim | admin, cash, waiter, driver |
| `pf_items` | id, order_id, product_id, second_id, extra_ids, name, price, qty, note, sent_at, cancelled_at, cancelled_by, cancel_reason | Sim | authenticated (via ordem) |
| `pf_payments` | id, order_id, shift_id, method, amount, actor, created_at | Sim | admin, cash |
| `pf_cash_moves` | id, shift_id, kind, amount, reason, actor, created_at | Sim | admin, cash |
| `pf_stock_log` | id, product_id, delta, balance, reason, actor, created_at | Sim | admin |
| `pf_zones` | name, fee, active | Sim | admin, cash |
| `pf_print_jobs` | id, order_id, kind, title, lines, status, created_at, claimed_by, claimed_at, completed_at, detail | Sim | admin, cash, print_agent |
| `pf_audit` | id, actor, action, entity, detail, created_at | Sim | admin |
| `pf_conversations` | id, external_id, paused, created_at | Sim | admin |
| `pf_message_events` | external_id, conversation_id, received_at, status | Sim | admin |

### 4.2 Tabelas privadas (schema `private`)

| Tabela | Colunas | Acesso |
|--------|---------|--------|
| `pf_gallery` | mime, data (base64), legend, sort, updated_at | Apenas via service_role ou security definer |

### 4.3 Funções RPC públicas

| Função | Parâmetros | Retorno | Papéis |
|--------|-----------|---------|--------|
| `pf_open_shift` | p_initial | bigint | admin, cash |
| `pf_create_table` | p_name | bigint | admin, cash, waiter |
| `pf_add_item` | p_table, p_product, p_qty, p_size, p_second, p_extras, p_note | bigint | admin, cash, waiter |
| `pf_send_order` | p_order | bigint | admin, cash, waiter |
| `pf_cancel_item` | p_item, p_reason | void | admin, cash, waiter |
| `pf_pay_order` | p_order, p_payments | bigint | admin, cash |
| `pf_cash_move` | p_kind, p_amount, p_reason | bigint | admin, cash |
| `pf_close_shift` | p_counted | bigint | admin, cash |
| `pf_print_claim` | - | setof pf_print_jobs | print_agent |
| `pf_print_ack` | p_job, p_ok, p_detail | void | print_agent |
| `pf_snapshot` | - | jsonb | authenticated |
| `pf_action` | p_action, p_payload, p_request | jsonb | authenticated |
| `pf_enable` | p_enabled | - | authenticated |
| `pf_config_set` | p_values | - | authenticated |
| `pf_gallery_list` | - | jsonb | admin (via service_role) |
| `pf_gallery_add` | - | - | admin |
| `pf_gallery_remove` | - | - | admin |
| `pf_gallery_update` | - | - | admin |
| `pf_menu_media_get` | - | - | - |

### 4.4 Funções privadas (schema `private`)

| Função | Responsabilidade |
|--------|-----------------|
| `private.role_of()` | Retorna o papel do usuário autenticado |
| `private.require_role(...)` | Verifica se o usuário tem um dos papéis permitidos |
| `private.stock_delta()` | Ajusta estoque com bloqueio (FOR UPDATE) e log |

### 4.5 Migrações (39 arquivos)

As migrações evoluíram incrementalmente de `202612250001_initial.sql` a `20261228103214`. Cada migration adiciona funcionalidade específica (galeria, whatsapp, IA, review, estoque, etc.).

**Problema:** 39 migrações incrementais sem consolidação dificultam o entendimento do esquema final.

---

## 5. Integrações Externas

| Serviço | Uso | Configuração | Arquivo principal |
|---------|-----|--------------|-------------------|
| Supabase | Banco, Auth, Edge Functions, Storage | URL, chave pública | `cloud.js`, `supabase/config.jsonc` |
| Evolution API | WhatsApp (webhook, envio de mensagens, mídia) | URL, API key, instância | `server/integrations.js`, `cloud.js` |
| NVIDIA API | Provedor de IA principal | API key, modelo | `server/integrations.js`, `cloud.js`, Edge Functions |
| Gemini API | Provedor de IA alternativo | API key, modelo | `server/integrations.js`, `cloud.js` |
| Groq API | Provedor de IA alternativo + transcrição áudio | API key, modelo | `server/integrations.js`, `cloud.js` |

---

## 6. Autenticação e Autorização

### Modo Cloud (Supabase)
- Supabase Auth com email/senha
- `pf_profiles` tabela mapeia `auth.users` para papéis
- RLS em todas as tabelas públicas
- Funções `private.role_of()` e `private.require_role()` para controle de acesso
- JWT via cookies/headers

### Modo Laboratório (Node.js)
- Autenticação Basic (`PF_OPERATOR_PASSWORD`)
- Token de agente (`PF_PRINT_TOKEN`)
- Secret de webhook (`PF_WEBHOOK_SECRET`)
- Chave de configuração criptografada (`PF_CONFIG_KEY`)

### Papéis (roles)
| Papel | Descrição | Acesso |
|-------|-----------|--------|
| admin | Administrador | Todas as operações |
| cash | Caixa | Caixa, pedidos, mesas |
| waiter | Garçom | Mesas, comandas abertas |
| driver | Entregador | Deliveries atribuídos |
| print_agent | Agente de impressão | Fila de impressão |

---

## 7. Configurações e Variáveis de Ambiente

### Variáveis de produção (.env)

| Variável | Descrição |
|----------|-----------|
| `NVIDIA_API_KEY` | Chave da API NVIDIA |
| `SUPABASE_KEY` | Chave pública do Supabase |
| `PORT` | Porta do servidor local (3000) |
| `GITHUB_TOKEN` | Token do GitHub |
| `CLOUDFLARE_API_KEY` | Chave da API Cloudflare |

### Variáveis do gateway local

| Variável | Descrição |
|----------|-----------|
| `PF_OPERATOR_PASSWORD` | Senha de operador (mínimo 16 chars) |
| `PF_WEBHOOK_SECRET` | Secret do webhook Evolution |
| `PF_PRINT_TOKEN` | Token do agente de impressão |
| `PF_CONFIG_KEY` | Chave de criptografia do cofre (64 hex chars) |
| `PF_ENABLE_WHATSAPP` | Habilita WhatsApp (1=sim) |
| `PF_HOST` | Host do servidor (127.0.0.1) |
| `PF_STATE_FILE` | Caminho do arquivo de estado JSON |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | Config Gemini |
| `NVIDIA_API_KEY`, `NVIDIA_MODEL` | Config NVIDIA |
| `GROQ_API_KEY`, `GROQ_MODEL`, `GROQ_AUDIO_MODEL` | Config Groq |
| `EVOLUTION_URL`, `EVOLUTION_API_KEY`, `EVOLUTION_INSTANCE` | Config Evolution API |
| `PF_ALLOW_HTTP_EVOLUTION` | Permite HTTP para Evolution (1=sim, não recomendado) |

---

## 8. Testes e CI/CD

### Testes (35+ arquivos)

| Arquivo | Tipo | Responsabilidade |
|---------|------|-----------------|
| `test/cart.test.js` | Unit | Lógica do carrinho |
| `test/core.test.js` | Unit | Lógica de negócio (core.js) |
| `test/orchestrator.test.js` | Unit | Orquestrador de turnos |
| `test/dialogue-eval.test.js` | Unit | Avaliação de diálogo |
| `test/integrations.test.js` | Unit | Integrações |
| `test/ai-*.test.js` | Unit | Vários testes de IA |
| `test/conversation*.test.js` | Unit | Diálogo conversacional |
| `test/fulfillment*.test.js` | Unit | Modos de fulfillment |
| `test/confirmation-safety.test.js` | Unit | Segurança de confirmação |
| `test/nvidia-reasoning-policy.test.js` | Unit | Política de raciocínio NVIDIA |
| `test/multi-pending-regressions.test.js` | Unit | Regressões de múltiplos pendentes |
| `test/app.test.js` | Unit | Teste da app |
| `test/visual_audit.py` | Python | Auditoria visual |
| `test/mobile_browser.py` | Python | Teste de navegador móvel |
| `test/audit-catalog-migration.sql` | SQL | Auditoria de migração |

### Scripts

| Arquivo | Responsabilidade |
|---------|-----------------|
| `scripts/build.mjs` | Build para Cloudflare Pages |
| `scripts/audit-real-provider-smoke.mjs` | Teste de fumaça com provedores reais |
| `scripts/audit-dialogue-trace.mjs` | Rastreamento de diálogo |

### CI/CD (7 workflows)

| Workflow | Responsabilidade |
|----------|-----------------|
| `ci.yml` | CI principal |
| `pizza-flow-validation.yml` | Validação do Pizza Flow |
| `mobile-smoke.yml` | Teste de fumaça mobile |
| `visual-audit.yml` | Auditoria visual |
| `context-drink-regression.yml` | Regressão de contexto/bebida |
| `audit-real-provider-smoke.yml` | Teste de fumaça com provedores reais |
| `audit-dialogue-evidence.yml` | Evidências de diálogo |
| `audit-catalog-migration.yml` | Auditoria de migração de catálogo |

---

## 9. Fluxos Críticos

### Fluxo 1: Pedido no salão (mesa)
1. Usuário seleciona mesa → `app.js` renderiza comanda
2. Usuário adiciona itens → `core.js change("add")` valida estoque e catálogo
3. Usuário envia para cozinha → `core.js change("sendBatch")` cria print job
4. Usuário fecha conta → `core.js change("pay")` registra pagamento e cria recibo
5. Caixa fecha turno → `core.js change("close")` confere valores

### Fluxo 2: Delivery via WhatsApp (IA autônoma)
1. Cliente envia mensagem → Webhook Evolution → `gateway.js processEvent()` ou Edge Function
2. IA interpreta mensagem → `orchestrator.js interpretTurn()` → provedor de IA (NVIDIA/Gemini/Groq)
3. IA retorna intenção e ações → `agent.js applyOperations()` valida e aplica
4. Se pedido completo → `integrations.js prepareOrder()` cria delivery no banco
5. Cliente confirma com código → `gateway.js` processa confirmação e finaliza pedido

### Fluxo 3: Caixa (turno)
1. Abrir turno → `core.js change("open")` com valor inicial
2. Receber pagamentos → `core.js change("pay")` registra cada venda
3. Sangria/Reforço → `core.js change("move")` registra movimento de caixa
4. Fechar turno → `core.js change("close")` confere valor contado vs esperado

---

## 10. Problemas Estruturais Identificados (resumo)

| # | Problema | Local | Impacto |
|---|----------|-------|---------|
| 1 | `app.js` monolítico (~500+ linhas, todas as páginas) | `app.js` | P1 — difícil de manter e testar |
| 2 | `core.js change()` switch gigante (30+ casos) | `core.js:29-65` | P1 — múltiplas responsabilidades |
| 3 | Lógica duplicada frontend/backend | `app.js` vs `server/gateway.js` | P1 — risco de inconsistência |
| 4 | Módulos compartilhados com responsabilidades sobrepostas | `supabase/functions/_shared/` | P2 — difícil de entender fluxo |
| 5 | 39 migrações incrementais sem consolidação | `supabase/migrations/` | P2 — difícil de entender esquema |
| 6 | Testes não organizados por domínio | `test/` | P2 — difícil de encontrar e executar |
| 7 | Documentação dispersa | Vários locais | P2 — difícil de encontrar informação |
| 8 | Sem separação camadas (domain/application/infrastructure/interface) | Todo o projeto | P2 — acoplamento alto |

---

*Este documento é o entregável da FASE 1. A próxima etapa é a FASE 2 — Auditoria de responsabilidades.*
