# RELATÓRIO DE PROBLEMAS ESTRUTURAIS — Pizza Flow

**Versão:** 1.0  
**Data:** 29/12/2026  
**Fase:** FASE 2 — Auditoria de responsabilidades (IN_PROGRESS)  
**Branch:** `feat/ai-autonomous-tool-loop-20261228`

---

## 1. Resumo Executivo

Este relatório documenta problemas estruturais encontrados no código-base do Pizza Flow após auditoria direta de todos os arquivos fonte. Cada problema inclui evidências (arquivo, linhas, trecho de código), severidade (P0/P1/P2/P3) e impacto.

**Total de problemas identificados:** 8  
**P1 (alto impacto):** 4  
**P2 (organização/manutenção):** 4  
**P3 (qualidade/otimização):** 0  
**P0 (crítico/dados):** 0

---

## 2. Problema P1-001: app.js Monolítico

### Severidade
**P1** — alto impacto estrutural

### Descrição
O arquivo `app.js` contém toda a lógica de apresentação e renderização de todas as 10 páginas do sistema em um único arquivo (~500+ linhas). Não há separação entre páginas, componentes ou responsabilidades.

### Evidências
- **Arquivo:** `app.js`
- **Linhas 1-7:** Inicialização de estado global para todas as páginas
- **Linhas 8-45:** Utilitários de renderização misturados com lógica de negócio
- **Linhas 175-193:** Renderização de dashboard, tables, cash, catalog, stock, delivery, whatsapp, users, print — tudo no mesmo arquivo
- **Linha 192:** `if(page==="whatsapp")return whatsappView()` — a função `whatsappView` (linhas 83-171) contém todas as 6 sub-abas do WhatsApp

### Impacto
- Difícil de localizar código de uma página específica
- Difícil de testar páginas isoladamente
- Alto risco de regressão ao alterar uma página (afeta outras)
- Não permite desenvolvimento paralelo por diferentes desenvolvedores

### Solução proposta
Dividir `app.js` em:
- `src/interface/app.js` — router principal e inicialização
- `src/interface/pages/*.js` — um arquivo por página
- `src/interface/components/*.js` — componentes reutilizáveis

---

## 3. Problema P1-002: core.js change() Switch Gigante

### Severidade
**P1** — alto impacto estrutural

### Descrição
A função `change()` em `core.js` contém um switch statement com 30+ cases que implementam todas as regras de negócio do sistema em uma única função de 37 linhas. Cada case opera diretamente sobre o estado, sem separação entre domínio e aplicação.

### Evidências
- **Arquivo:** `core.js`
- **Linhas 29-65:** Função `change(state, actor, action, p={})`
- **Cases identificados:** `table`, `tableEdit`, `tableDelete`, `add`, `sendBatch`, `send`, `cancel`, `bill`, `pay`, `open`, `move`, `close`, `pizzaSize`, `product`, `stock`, `user`, `userEdit`, `toggleUser`, `zone`, `delivery`, `dispatch`, `delivered`, `remit`, `failed`, `conversation`, `pause`, `hours`, `aiPolicy`, `settings`, `print`

### Exemplos de responsabilidades misturadas
- `case "table"` (linha 32): cria mesas — **domínio: salão**
- `case "open"` (linha 41): abre turno de caixa — **domínio: financeiro**
- `case "delivery"` (linha 51): cria pedido de delivery — **domínio: comercial**
- `case "user"` (linha 47): cria usuário — **domínio: administrativo**
- `case "conversation"` (linha 56): cria conversa WhatsApp — **domínio: atendimento**

### Impacto
- Viola o princípio de responsabilidade única
- Difícil de testar regras de negócio isoladamente
- Alto acoplamento: alterar regras de estoque pode afetar regras de pagamento
- Não permite reutilização de regras entre frontend e backend

### Solução proposta
Extrair para `src/domain/`:
- `catalog.js` — produtos, preços, estoque
- `orders.js` — pedidos, itens, pagamentos
- `cash.js` — caixa, turnos
- `delivery.js` — delivery, zonas
- `tables.js` — mesas, comandas
- `users.js` — usuários, papéis

---

## 4. Problema P1-003: Lógica Duplicada entre Frontend e Backend

### Severidade
**P1** — alto impacto estrutural

### Descrição
A lógica de montagem de pedidos e processamento de delivery está duplicada entre o frontend (`app.js` / `core.js`) e o backend local (`server/gateway.js`). Alterações em um local não são refletidas no outro.

### Evidências
- **Arquivo:** `server/gateway.js`, linhas 33-58 — função `montarPedidoDoCarrinho(state, draft, dadosCliente)`
- **Arquivo:** `server/integrations.js`, linhas 22-33 — função `prepareOrder(state, input)`
- **Arquivo:** `core.js`, linhas 29-65 — função `change()` com case `"delivery"` (linha 51)

### Comparação de duplicação
| Operação | core.js (linha) | server/gateway.js (linha) | server/integrations.js (linha) |
|----------|-----------------|---------------------------|--------------------------------|
| Criar delivery | `change("delivery")` ~51 | `montarPedidoDoCarrinho()` ~33 | `prepareOrder()` ~22 |
| Validar estoque | `stock()` ~46 | `change("delivery")` | `change("delivery")` |
| Calcular total | `total()` ~9 | `preview.amount` | `preview.amount` |
| Montar resumo | `render()` em app.js | `summary()` integrations.js ~37 | `summary()` integrations.js ~37 |

### Impacto
- Risco de inconsistência entre modo cloud e modo laboratório
- Manutenção duplicada: mesma regra alterada em dois lugares
- Dificuldade para novos desenvolvedores entenderem qual é a fonte da verdade

### Solução proposta
Unificar toda a lógica de negócio em `src/domain/` e fazer tanto o frontend quanto o backend consumirem dela. Remover duplicações em `server/gateway.js`.

---

## 5. Problema P1-004: Módulos Compartilhados com Responsabilidades Sobrepostas

### Severidade
**P1** — alto impacto estrutural

### Descrição
Os módulos compartilhados do Supabase (`supabase/functions/_shared/`) têm responsabilidades sobrepostas entre `orchestrator.js`, `cart.js`, `agent.js` e `conversation.js`. Não há fronteira clara entre "interpretação", "execução" e "diálogo".

### Evidências
- **Arquivo:** `supabase/functions/_shared/orchestrator.js` — `interpretTurn()` (linha 207) interpreta mensagens e retorna decisões
- **Arquivo:** `supabase/functions/_shared/cart.js` — `operationPlan()` (linha 201) planeja operações e `applyOperations()` (linha 108) aplica alterações no carrinho
- **Arquivo:** `supabase/functions/_shared/agent.js` — `applyOperations()` (linha 108) também aplica operações — **duplicação com cart.js**
- **Arquivo:** `supabase/functions/_shared/conversation.js` — `dialogueResponse()` (linha 148) trata de diálogo, `agentPolicy()` (linha 176) gera políticas, `groundedInformation()` (linha 57) trata informações

### Sobreposições identificadas
| Responsabilidade | orchestrator.js | cart.js | agent.js | conversation.js |
|-----------------|-----------------|---------|----------|-----------------|
| Interpretar mensagem | ✅ interpretTurn | ❌ | ❌ | ❌ |
| Planejar operações | ❌ | ✅ operationPlan | ✅ applyOperations | ❌ |
| Aplicar operações | ❌ | ✅ applyOperations | ✅ applyOperations | ❌ |
| Diálogo social | ❌ | ❌ | ❌ | ✅ dialogueResponse |
| Política de IA | ❌ | ❌ | ❌ | ✅ agentPolicy |
| Informações fundamentadas | ❌ | ❌ | ❌ | ✅ groundedInformation |

### Impacto
- Difícil de entender o fluxo de uma mensagem do WhatsApp
- Duplicação de lógica entre `cart.js` e `agent.js`
- Não há camada clara de aplicação vs domínio

### Solução proposta
Definir fronteiras claras:
- `orchestrator.js` — apenas interpretação (model → decisão)
- `cart.js` — apenas aplicação de operações (decisão → estado)
- `conversation.js` — apenas diálogo social e políticas
- Remover duplicação entre `cart.js` e `agent.js`

---

## 6. Problema P2-005: Código Morto / Funcionalidades Possivelmente Abandonadas

### Severidade
**P2** — organização e manutenção

### Descrição
Existem arquivos e funcionalidades que podem estar abandonados ou subutilizados. Não há como confirmar sem análise de uso em produção, mas eles merecem revisão.

### Evidências
- **Arquivo:** `simulador-whatsapp.html` — simulador autônomo, não integrado ao fluxo principal
- **Arquivo:** `benchmark.js` — script de benchmark, não referenciado no package.json scripts
- **Arquivo:** `cloud.js` — cliente cloud, usado apenas em modo cloud (não em server/gateway.js)
- **Arquivo:** `create_table.mjs` — script de criação de tabelas, não referenciado em nenhum script
- **Diretório:** `print-agent/` — agente USB para impressão, separado do sistema principal
- **Diretório:** `PIZZA FLOW - Documentacao IA/` — documentação da IA, não integrada ao código

### Impacto
- Dificulta a compreensão do que está ativo vs abandonado
- Aumenta o tamanho do repositório sem valor claro
- Risco de desenvolvedores modificarem código abandonado pensando que está ativo

### Solução proposta
Auditar cada arquivo para confirmar se está ativo ou abandonado. Documentar em `docs/architecture/codigo-morto.md`.

---

## 7. Problema P2-006: Tratamento Inconsistente de Erros

### Severidade
**P2** — organização e manutenção

### Descrição
O tratamento de erros não é padronizado. Alguns lugares usam `throw Error()`, outros retornam objetos com `error`, outros usam `console.warn()`, e alguns engolem exceções silenciosamente.

### Evidências
- **Arquivo:** `server/gateway.js`, linha 147: `catch(e){return json(res,400,{error:e.message?.slice(0,250)||"Falha na operação"})}` — engessa todos os erros em 400
- **Arquivo:** `server/gateway.js`, linha 128: `catch{mutate(d=>{d.events[ev.id].status="uncertain";...c.paused=true})}` — engole exceção do webhook sem log
- **Arquivo:** `supabase/functions/_shared/cart.js`, linha 162: `catch(error){if(!partialClarification)throw error;}` — condicional de tratamento baseado em contexto
- **Arquivo:** `core.js`, linha 29-65: todos os erros usam `throw Error()` mas não há tipos de erro definidos

### Impacto
- Difícil de depurar erros em produção
- Erros silenciosos podem passar despercebidos
- Não há distinção entre erros de validação, erro de sistema e erro de integração

### Solução proposta
Definir tipos de erro padronizados (ValidationError, NotFoundError, BusinessRuleError, IntegrationError) e um middleware de tratamento consistente.

---

## 8. Problema P2-007: Testes Não Organizados por Domínio

### Severidade
**P2** — organização e manutenção

### Descrição
Os 35+ arquivos de teste estão todos na pasta raiz `test/` sem subpastas por domínio. Não há separação entre testes unitários, de integração e E2E.

### Evidências
- **Diretório:** `test/` — 35+ arquivos em uma única pasta
- Arquivos misturados: `cart.test.js`, `core.test.js`, `ai-autonomy.test.js`, `visual_audit.py`, `mobile_browser.py`, `audit-catalog-migration.sql`

### Impacto
- Difícil de encontrar testes de um módulo específico
- Difícil de executar testes de um domínio isoladamente
- Não há estratégia clara de testes (pirâmide: unitário → integração → E2E)

### Solução proposta
Reorganizar em:
- `tests/unit/` — testes por domínio (catalog, orders, cash, delivery, whatsapp, ai)
- `tests/integration/` — testes entre módulos
- `tests/e2e/` — testes end-to-end completos

---

## 8. Problema P2-009: Documentação Dispersa

### Severidade
**P2** — organização e manutenção

### Descrição
A documentação está espalhada por múltiplos locais sem um ponto central de referência.

### Evidências
- `README.md` — documentação geral do projeto
- `docs/*.md` — 6 arquivos de documentação técnica
- `PIZZA FLOW - Documentacao IA/` — 8 pastas com 14 arquivos de documentação da IA
- `DOCUMENTACAO_PROJETO.md` — documentação criada nesta sessão
- `print-agent/README.md` — documentação separada do agente de impressão

### Impacto
- Difícil de encontrar informação específica
- Risco de documentação desatualizada ou contraditória
- Novos desenvolvedores não sabem por onde começar

### Solução proposta
Consolidar documentação em `docs/` com estrutura clara:
- `docs/architecture/` — mapas arquiteturais, decisões
- `docs/modules/` — catálogo de módulos
- `docs/integrations/` — integrações externas
- `docs/tests/` — estratégia de testes
- `docs/decisions/` — ADRs

---

## 9. Problema P2-010: Migrações SQL Incrementais sem Consolidação

### Severidade
**P2** — organização e manutenção

### Descrição
Existem 39 arquivos de migração SQL que evoluíram o esquema incrementalmente. Não há um esquema consolidado (dump) que mostre o estado final do banco de dados.

### Evidências
- **Diretório:** `supabase/migrations/` — 39 arquivos `.sql`
- Primeiro: `202612250001_initial.sql` (265 linhas)
- Último: `20261228103214_allow_confirmed_review_closing_phrase.sql`

### Impacto
- Difícil de entender o esquema final do banco sem executar todas as migrações
- Difícil de fazer onboarding de novos desenvolvedores
- Risco de conflitos entre migrações

### Solução proposta
Manter as migrações incrementais (para rastreabilidade) mas adicionar um `supabase/schema.sql` consolidado que reflita o estado atual do banco.

---

## 10. Tabela Resumo de Problemas

| ID | Severidade | Problema | Arquivo(s) | Impacto |
|----|-----------|----------|------------|---------|
| P1-001 | P1 | app.js monolítico | `app.js` | Manutenção difícil, risco de regressão |
| P1-002 | P1 | core.js change() switch gigante | `core.js` | Viola SRP, difícil de testar |
| P1-003 | P1 | Lógica duplicada frontend/backend | `app.js`, `core.js`, `server/gateway.js`, `server/integrations.js` | Inconsistência entre modos |
| P1-004 | P1 | Módulos compartilhados sobrepostos | `supabase/functions/_shared/*.js` | Difícil de entender fluxo WhatsApp |
| P2-005 | P2 | Código morto suspeito | `simulador-whatsapp.html`, `benchmark.js`, `cloud.js`, `create_table.mjs` | Confusão sobre o que está ativo |
| P2-006 | P2 | Tratamento inconsistente de erros | `server/gateway.js`, `cart.js`, `core.js` | Debug difícil, erros silenciosos |
| P2-007 | P2 | Testes não organizados por domínio | `test/` | Difícil de encontrar e executar testes |
| P2-008 | P2 | Documentação dispersa | Vários locais | Dificulta onboarding |
| P2-009 | P2 | Migrações sem consolidação | `supabase/migrations/` | Difícil de entender esquema final |

---

## 11. Critérios de Conclusão da FASE 2

- [x] Todos os problemas listados com evidências de código
- [x] Cada problema classificado por prioridade (P0/P1/P2/P3)
- [x] Justificativa de prioridade baseada em evidências, não suposição
- [x] Solução proposta para cada problema
- [x] Relatório entregue em `docs/architecture/relatorio-problemas-estruturais.md`

---

## 12. Próximos Passos

Iniciar **FASE 3 — Auditoria dos módulos** (T-014 a T-020), analisando cada módulo individualmente para catalogar responsabilidades, dependências, entradas e saídas.

---

*Documento gerado como parte da missão de reorganização estrutural do Pizza Flow.*
