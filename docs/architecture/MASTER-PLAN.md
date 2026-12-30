# MASTER-PLAN — Reorganização Estrutural do Pizza Flow

**Versão:** 1.0  
**Data:** 29/12/2026  
**Branch:** `feat/ai-autonomous-tool-loop-20261228`  
**Status:** EM EXECUÇÃO

---

## 1. Objetivo da Reorganização

Transformar o Pizza Flow em um sistema com arquitetura clara, responsabilidades bem definidas e organização consistente, preservando 100% do funcionamento atual.

Perguntas que devem ser fáceis de responder após a conclusão:

| Pergunta | Onde responde |
|----------|--------------|
| Onde cada funcionalidade está implementada? | `docs/modules/` |
| Onde ficam as regras de negócio? | `core.js` + `server/integrations.js` + `supabase/functions/_shared/` |
| Qual arquivo é responsável por determinada operação? | `docs/modules/catalog-modulo.md` etc. |
| Como os módulos se comunicam? | `docs/architecture/fluxo-dados.md` |
| Quais serviços dependem de outros? | `docs/architecture/mapa-dependencias.md` |
| Onde estão as integrações? | `docs/integrations/` |
| Quais partes possuem lógica duplicada? | `docs/architecture/duplicacao-codigo.md` |
| Quais funcionalidades estão abandonadas? | `docs/architecture/codigo-morto.md` |
| Quais partes são críticas e não podem ser alteradas sem cuidado? | `docs/architecture/codigo-critico.md` |
| Como testar cada módulo individualmente? | `docs/tests/` |

---

## 2. Estado Atual do Sistema

### Estatísticas do repositório

| Categoria | Quantidade | Arquivos principais |
|-----------|-----------|-------------------|
| Frontend (HTML/CSS/JS) | 4 | `index.html`, `app.js`, `style.css`, `manifest.webmanifest` |
| Backend local (Node.js) | 3 | `server/gateway.js`, `server/integrations.js`, `server/static.js` |
| Lógica de negócio | 2 | `core.js`, `cloud.js` |
| Edge Functions (Supabase) | 4 | `pizza-flow-whatsapp`, `pizza-flow-eval`, `pizza-flow-admin`, `pizza-flow-simulate` |
| Módulos compartilhados (Edge) | 12 | `supabase/functions/_shared/*.js` |
| Migrações SQL | 39 | `supabase/migrations/*.sql` |
| Testes | 35+ | `test/*.test.js`, `test/*.py`, `test/*.sql` |
| Scripts | 3 | `scripts/build.mjs`, `scripts/audit-real-provider-smoke.mjs`, `scripts/audit-dialogue-trace.mjs` |
| Workflows CI/CD | 7 | `.github/workflows/*.yml` |
| Documentação | 20+ | `docs/*.md`, `PIZZA FLOW - Documentacao IA/`, `print-agent/` |

### Arquitetura atual (resumo)

```
Frontend (SPA, app.js monolithic ~500+ linhas)
    ├─ Renderiza todas as telas: dashboard, tables, cash, catalog, stock,
    │    delivery, whatsapp, users, print, reports
    ├─ Mistura lógica de negócio com apresentação
    └─ Comunica com: Supabase (cloud) ou Gateway local (demo/laboratório)

Backend Local (Node.js, server/gateway.js ~149 linhas)
    ├─ API REST: /api/state, /api/action, /api/config, /api/human-reply
    ├─ Webhook: /webhook/evolution (WhatsApp)
    ├─ Agent: /agent/claim, /agent/ack (impressão)
    └─ Estado em arquivo JSON (.runtime/state.json)

Backend Cloud (Supabase Edge Functions, Deno)
    ├─ pizza-flow-whatsapp: atendimento WhatsApp + IA
    ├─ pizza-flow-eval: avaliação de conversas
    ├─ pizza-flow-admin: operações administrativas
    ├─ pizza-flow-simulate: simulação de conversas
    └─ _shared/: orchestrator, cart, agent, conversation, autonomy,
                 dialogue-eval, integrations, core, choices, common

Banco de Dados (Supabase PostgreSQL)
    ├─ 39 migrações incrementais
    ├─ Tabelas públicas: pf_profiles, pf_products, pf_tables, pf_shifts,
    │     pf_orders, pf_items, pf_payments, pf_cash_moves, pf_stock_log,
    │     pf_zones, pf_print_jobs, pf_audit, pf_conversations,
    │     pf_message_events
    ├─ Tabelas privadas: pf_gallery
    ├─ Funções RPC: pf_open_shift, pf_create_table, pf_add_item,
    │     pf_send_order, pf_cancel_item, pf_pay_order, pf_cash_move,
    │     pf_close_shift, pf_print_claim, pf_print_ack
    └─ RLS habilitado em todas as tabelas públicas

Testes (Node.js --test)
    ├─ 35+ arquivos de teste
    ├─ Testes de carrinho, orquestrador, diálogo, integrações, autonomia IA
    └─ Nenhum teste de integração E2E completo
```

---

## 3. Arquitetura Desejada (Alvo)

### Princípios de design

1. **Separação de camadas:** Interface (UI), Aplicação (use cases), Domínio (regras de negócio), Infraestrutura (banco, APIs externas)
2. **Um arquivo = uma responsabilidade:** `app.js` deve ser dividido em módulos por página/domínio
3. **Contratos explícitos:** APIs internas com tipos bem definidos
4. **Sem lógica de negócio duplicada:** regras existem em um único local
5. **Testabilidade:** cada módulo pode ser testado isoladamente

### Organização de pastas proposta

```
pizzaria-gestao-v2/
├── src/
│   ├── domain/              # Regras de negócio puras (sem dependência de UI/infra)
│   │   ├── catalog.js       # Produtos, categorias, preços, estoque
│   │   ├── orders.js        # Pedidos, itens, pagamentos, fluxo de venda
│   │   ├── cash.js          # Caixa, turnos, sangrias, reforços
│   │   ├── delivery.js      # Delivery, zonas, motoristas
│   │   ├── tables.js        # Mesas, comandas
│   │   ├── users.js         # Usuários, papéis, permissões
│   │   ├── print.js         # Fila de impressão
│   │   └── audit.js         # Log de auditoria
│   ├── application/         # Casos de uso (orquestração entre domain + infra)
│   │   ├── cart.js          # Lógica do carrinho conversacional
│   │   ├── checkout.js      # Finalização de pedido
│   │   ├── whatsapp.js      # Atendimento WhatsApp (webhook, estado da conversa)
│   │   └── ai.js            # Integração com provedores de IA
│   ├── infrastructure/      # Adaptação para tecnologias externas
│   │   ├── supabase/        # RPCs, Edge Functions clientes
│   │   ├── evolution/       # Evolution API cliente
│   │   ├── nvidia/          # NVIDIA API cliente
│   │   ├── gemini/          # Gemini API cliente
│   │   └── groq/            # Groq API cliente
│   ├── interface/           # Camada de apresentação (frontend)
│   │   ├── app.js           # Router principal, inicialização
│   │   ├── pages/           # Um arquivo por página
│   │   │   ├── dashboard.js
│   │   │   ├── tables.js
│   │   │   ├── cash.js
│   │   │   ├── catalog.js
│   │   │   ├── stock.js
│   │   │   ├── delivery.js
│   │   │   ├── whatsapp.js
│   │   │   ├── users.js
│   │   │   ├── print.js
│   │   │   └── reports.js
│   │   ├── components/      # Componentes reutilizáveis
│   │   └── styles.css       # Estilos organizados
│   └── config/              # Configurações e constantes
├── supabase/
│   ├── migrations/          # SQL (mantido, apenas reorganizado se necessário)
│   ├── functions/           # Edge Functions (mantido)
│   └── config.jsonc
├── tests/
│   ├── unit/                # Testes por domínio (catalog, orders, cash, etc.)
│   ├── integration/         # Testes entre módulos
│   └── e2e/                 # Testes end-to-end
├── docs/
│   ├── architecture/        # Mapa arquitetural, dependências, fluxo de dados
│   ├── modules/             # Catálogo de módulos e responsabilidades
│   ├── integrations/        # Documentação de integrações externas
│   ├── tests/               # Estratégia e inventário de testes
│   └── decisions/           # ADRs (Architecture Decision Records)
├── index.html
├── package.json
├── wrangler.jsonc
└── README.md
```

---

## 4. Fases e Tasks

### FASE 1 — Mapeamento completo (DONE)

Todas as entradas do repositório foram mapeadas através da leitura direta dos arquivos.

**Entregável:** `docs/architecture/mapa-arquitetural.md`

### FASE 2 — Auditoria de responsabilidades (PARCIAL)

Os principais pontos estruturais já foram identificados e documentados: `app.js` continua concentrando interface/handlers, `core.js` atua como orquestrador de compatibilidade e há fronteiras ainda incompletas entre frontend, gateway e Edge Functions. A auditoria de dependências circulares, código morto e tratamento de erros ainda precisa ser concluída.

**Entregável:** `docs/architecture/relatorio-problemas-estruturais.md`

### FASE 3 — Auditoria dos módulos (PARCIAL)

Há especificações e testes para Visão Geral, Mesas, Caixa, Cardápio, Estoque, Delivery, Usuários, Impressão e Relatórios. WhatsApp/IA permanece para a etapa final. Algumas páginas estão integradas parcialmente e não substituem ainda todos os fluxos do runtime central.

**Entregável:** `docs/modules/catalogo-modulos.md` e especificações por módulo.

### FASE 4 — Arquitetura-alvo (PARCIAL)

A arquitetura-alvo, guia de organização, mapa de integrações e fluxos críticos já foram documentados. A validação final do plano de migração/rollback ainda depende de reconciliar a branch divergente e concluir a auditoria dos pontos de acoplamento.

**Entregável:** `docs/architecture/arquitetura-alvo.md`, `docs/architecture/guia-organizacao.md` e ADRs.

### FASE 5 — Execução controlada (PARCIAL)

Nove páginas estão integradas total ou parcialmente ao router; o carrinho e parte dos handlers continuam centralizados para preservar estado e paridade. Testes, build, auditoria visual e smoke mobile foram executados em commits de interface validados. Migrations novas permanecem apenas na branch e não foram aplicadas em produção.

### FASE 6 — Governança e manutenção (PARCIAL)

Diretrizes, mapa arquitetural, catálogo de módulos, mapa de integrações, fluxos críticos, inventário de testes e ADR inicial já existem. Falta reconciliar documentação histórica, fechar lacunas da auditoria e concluir a homologação final.

**Entregável:** `docs/architecture/guia-organizacao.md` e documentação complementar.

---

## 5. Task List

| ID | Fase | Nome | Prioridade | Status | Dependências |
|----|------|------|-----------|--------|--------------|
| T-001 | FASE 1 | Mapear estrutura de diretórios e arquivos | P1 | DONE | - |
| T-002 | FASE 1 | Mapear entradas da aplicação (index.html, server/gateway.js, Edge Functions) | P1 | DONE | T-001 |
| T-003 | FASE 1 | Mapear módulos e componentes | P1 | DONE | T-001 |
| T-004 | FASE 1 | Mapear banco de dados e migrations | P1 | DONE | T-001 |
| T-005 | FASE 1 | Mapear integrações externas (Supabase, Evolution, NVIDIA, Gemini, Groq) | P1 | DONE | T-001 |
| T-006 | FASE 1 | Mapear autenticação e autorização | P1 | DONE | T-001 |
| T-007 | FASE 1 | Mapear testes e pipelines CI/CD | P1 | DONE | T-001 |
| T-008 | FASE 2 | Identificar arquivos excessivamente grandes (app.js ~500+ linhas) | P1 | DONE | T-001 |
| T-009 | FASE 2 | Identificar funções com múltiplas responsabilidades (core.js change()) | P1 | DONE | T-001 |
| T-010 | FASE 2 | Identificar lógicas duplicadas (frontend vs server/gateway.js) | P1 | PARTIAL | T-001 |
| T-011 | FASE 2 | Identificar dependências circulares | P1 | BACKLOG | T-001 |
| T-012 | FASE 2 | Identificar código morto / funcionalidades abandonadas | P2 | BACKLOG | T-001 |
| T-013 | FASE 2 | Identificar tratamento inconsistente de erros | P2 | PARTIAL | T-001 |
| T-014 | FASE 3 | Auditar módulo: catálogo/produtos | P2 | DONE | T-008 |
| T-015 | FASE 3 | Auditar módulo: pedidos e carrinho | P2 | PARTIAL | T-008 |
| T-016 | FASE 3 | Auditar módulo: caixa e financeiro | P2 | DONE | T-008 |
| T-017 | FASE 3 | Auditar módulo: delivery | P2 | PARTIAL | T-008 |
| T-018 | FASE 3 | Auditar módulo: WhatsApp e IA | P1 | BACKLOG | T-008 |
| T-019 | FASE 3 | Auditar módulo: impressão | P2 | PARTIAL | T-008 |
| T-020 | FASE 3 | Auditar módulo: usuários e permissões | P2 | DONE | T-008 |
| T-021 | FASE 4 | Propor organização de pastas (src/domain, application, infrastructure, interface) | P1 | PARTIAL | T-008..T-020 |
| T-022 | FASE 4 | Definir padrão de serviços e componentes | P1 | PARTIAL | T-021 |
| T-023 | FASE 4 | Definir organização das regras de negócio | P1 | PARTIAL | T-021 |
| T-024 | FASE 4 | Definir comunicação entre módulos | P1 | PARTIAL | T-021 |
| T-025 | FASE 4 | Definir tratamento de erros padronizado | P2 | PARTIAL | T-021 |
| T-026 | FASE 4 | Definir padronização de nomenclatura | P2 | PARTIAL | T-021 |
| T-027 | FASE 4 | Definir estratégia de testes | P1 | DONE | T-021 |
| T-028 | FASE 4 | Criar plano de migração (etapas, rollback, validação) | P1 | PARTIAL | T-021..T-027 |
| T-029 | FASE 5 | Extrair lógica de negócio de app.js para domain/ | P1 | PARTIAL | T-028 |
| T-030 | FASE 5 | Separar app.js em pages/ (um arquivo por página) | P1 | PARTIAL | T-029 |
| T-031 | FASE 5 | Unificar lógica duplicada entre frontend e server/ | P1 | BACKLOG | T-030 |
| T-032 | FASE 5 | Consolidar módulos compartilhados do Supabase | P1 | BACKLOG | T-031 |
| T-033 | FASE 5 | Padronizar tratamento de erros | P2 | BACKLOG | T-032 |
| T-034 | FASE 5 | Reorganizar testes por domínio | P2 | PARTIAL | T-033 |
| T-035 | FASE 6 | Criar mapa da arquitetura final | P1 | DONE | T-034 |
| T-036 | FASE 6 | Criar catálogo de módulos | P1 | DONE | T-035 |
| T-037 | FASE 6 | Criar guia de organização e padrões | P2 | DONE | T-036 |
| T-038 | FASE 6 | Criar mapa de integrações | P1 | DONE | T-037 |
| T-039 | FASE 6 | Documentar fluxos críticos | P1 | DONE | T-038 |
| T-040 | FASE 6 | Inventário de testes | P1 | DONE | T-039 |
| T-041 | FASE 6 | Registro de decisões arquiteturais (ADRs) | P2 | DONE | T-040 |

---

## 6. Prioridades (justificadas)

### P0 — Crítico
Nenhum problema P0 identificado até o momento. O sistema está funcionando.

### P1 — Alto impacto estrutural
- **T-008 a T-013:** Problemas de organização que impedem a compreensão do sistema.
- **T-018:** WhatsApp/IA é o módulo mais complexo e crítico para o negócio.
- **T-021 a T-028:** Definição da arquitetura-alvo é pré-requisito para toda execução.

### P2 — Organização e manutenção
- **T-012:** Código morto dificulta a manutenção.
- **T-013:** Tratamento inconsistente de erros causa bugs silenciosos.
- **T-025, T-026:** Padronização reduz cognitiva carga para novos desenvolvedores.

### P3 — Qualidade e otimização
- **T-033 a T-041:** Melhorias de documentação e governança.

---

## 7. Dependências entre fases

```
FASE 1 (Mapeamento) ──→ FASE 2 (Auditoria) ──→ FASE 3 (Módulos)
                                                        │
                                                        ▼
                                              FASE 4 (Arquitetura-alvo)
                                                        │
                                                        ▼
                                              FASE 5 (Execução controlada)
                                                        │
                                                        ▼
                                              FASE 6 (Governança)
```

Cada task na FASE 5 depende de T-028 (plano de migração) estar concluído.

---

## 8. Status de Execução

| Fase | Status | Progresso |
|------|--------|-----------|
| FASE 1 — Mapeamento completo | DONE | 100% |
| FASE 2 — Auditoria de responsabilidades | PARCIAL | Principais riscos mapeados; ciclos, código morto e erros ainda precisam de auditoria |
| FASE 3 — Auditoria dos módulos | PARCIAL | Nove áreas documentadas; WhatsApp/IA fica por último e há lacunas de paridade |
| FASE 4 — Arquitetura-alvo | PARCIAL | Documentação-base e ADR existem; plano de migração final depende de reconciliação |
| FASE 5 — Execução controlada | PARCIAL | Nove páginas integradas total/parcialmente; carrinho e fluxos centrais ainda não foram totalmente extraídos |
| FASE 6 — Governança e manutenção | PARCIAL | Diretrizes, mapa, catálogo, integrações, fluxos e inventário criados; revisão final pendente |


> **Nota de precisão (30/12/2026):** `app.js` importa os renderizadores de Visão Geral, Mesas, Caixa, Cardápio, Estoque, Delivery, Usuários, Impressão e Relatórios. Isso representa integração real de interface, mas não migração integral do runtime: carrinho, handlers globais e parte das mutações continuam centralizados; Mesas e Delivery têm fluxos parcialmente legados. A existência de módulos em `src/` não comprova paridade completa. Não contabilizar páginas parcialmente integradas como módulos concluídos.

---

## 9. Problemas Encontrados (evidências)

| Problema | Evidência | Severidade |
|----------|-----------|------------|
| `app.js` permanece monolítico e extenso | Roteamento, carrinho, handlers globais e parte relevante da interface continuam concentrados no runtime; nove renderizadores de página já são importados | P1 |
| `core.js change()` concentra muitas operações | A função continua sendo um ponto central de roteamento; precisa de decomposição com testes de regressão | P1 |
| Lógica duplicada entre frontend (app.js) e backend (server/gateway.js) | `montarPedidoDoCarrinho` em gateway.js duplica `change()` em core.js | P1 |
| Módulos compartilhados do Supabase não têm fronteira clara | `_shared/` tem 12 arquivos com responsabilidades sobrepostas | P2 |
| Testes não organizados por domínio | 35+ arquivos em `test/` sem subpastas | P2 |
| Documentação dispersa | `README.md`, `docs/*.md`, `PIZZA FLOW - Documentacao IA/`, `DOCUMENTACAO_PROJETO.md` | P2 |
| Migrações SQL incrementais (39 arquivos) sem consolidação | `supabase/migrations/*.sql` | P2 |

---

## 10. Decisões Tomadas

| Decisão | Racional | Data |
|---------|----------|------|
| Manter Supabase como banco e Edge Functions | Já em produção, contratos estabelecidos | 29/12/2026 |
| Não remover funcionalidades aparentemente desnecessárias | Regra inegociável do projeto | 29/12/2026 |
| Manter o desenvolvimento isolado | A branch de feature pode receber alterações e sincronizações com `main`; não fazer merge do PR #42 para `main` nem publicar em produção sem auditoria, validação e autorização | 29/12/2026 |
| Organização por camadas (domain/application/infrastructure/interface) | Adequada ao tamanho do projeto, não over-engineering | 29/12/2026 |

---

## 11. Próximos Passos Imediatos

1. Concluir a auditoria de responsabilidades e reconciliar o status das tasks T-008 a T-013 com evidências atuais.
2. Auditar os módulos por domínio, identificando quais arquivos em `src/` já estão integrados e quais ainda são apenas módulos preparados.
3. Validar a arquitetura-alvo e fechar o plano de migração/rollback antes de ampliar a extração do monólito.
4. Migrar uma página por vez, com critérios de aceite, testes de domínio, regressão e validação mobile.
5. PR #42 encerrado sem merge em 30/12/2026. Antes de nova integração, reconciliar a branch divergente, revisar migrations e concluir homologação.
3. Iniciar FASE 2 — Auditoria de responsabilidades (T-008 a T-013)

---

*Documento gerado como parte da missão de reorganização estrutural do Pizza Flow.*
