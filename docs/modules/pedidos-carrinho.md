# MÓDULO: Pedidos e Carrinho (T-015)

**Versão:** 1.0  
**Data:** 29/12/2026  
**Fase:** FASE 3 — Auditoria dos módulos  
**Prioridade:** P2

---

## 1. Responsabilidade Real

Gerenciar o ciclo completo de pedidos: carrinho de compras, adição/remoção de itens, checkout, confirmação, pagamento, envio para cozinha, impressão de comandas e recibos. Também gerencia o carrinho conversacional do WhatsApp/IA.

---

## 2. Arquivos Envolvidos

| Arquivo | Funções/Elementos | Responsabilidade |
|---------|------------------|-----------------|
| `core.js` | `change()` cases `add` (35), `sendBatch` (36), `send` (37), `cancel` (38), `bill` (39), `pay` (40) | Regras de negócio de pedidos, carrinho, pagamento |
| `core.js` | `total()` (linha 9), `catalogItem()` (linha 11), `quote()` (linha 27) | Cálculos de preço, validação de itens |
| `supabase/migrations/202612250001_initial.sql` | Tabelas `pf_orders`, `pf_items`, `pf_payments`, `pf_print_jobs` | Esquema de pedidos, itens, pagamentos, impressão |
| `supabase/migrations/202612260020_whatsapp_commercial_cart.sql` | Carrinho comercial WhatsApp | Extensão para carrinho de WhatsApp |
| `supabase/migrations/202612260019_test_cart_memory.sql` | Memória do carrinho de teste | Teste de persistência |
| `server/integrations.js` | `prepareOrder()` (linha 22), `mesclarItens()` (linha 128), `ajustarItem()` (linha 172), `resumoCarrinho()` (linha 48), `normalizarItemIA()` (linha 65) | Preparação de pedido, mesclagem de carrinho conversacional, normalização de itens IA |
| `supabase/functions/_shared/cart.js` | `empty()` (44), `yes()` (45), `reviewYes()` (48), `quote()` (251), `render()` (259), `orderPreview()` (265), `missing()` (312), `finishSelection()` (288), `applyOperations()` (108), `plannerCart()` (174) | Carrinho conversacional WhatsApp/IA |
| `supabase/functions/_shared/agent.js` | `identifyLines()` (13), `applyOperations()` (108), `patchItem()` (79) | Identificação de linhas, aplicação de operações |
| `app.js` | `startOrder()` (48), `stockCheck()` (49), `addDraft()` (50), `pizzaEditor()` (51), `orderView()` (62), `cart` (variável linha 5) | Interface de carrinho, editor de pizza, visualização de pedido |

---

## 3. Entradas e Saídas

### Entradas (via `change()` em core.js)
| Ação | Parâmetros principais | Papel |
|------|----------------------|-------|
| `add` | table, product, flavors, size, qty, extras, note | admin, cash, waiter |
| `sendBatch` | table, items[] | admin, cash, waiter |
| `send` | table | admin, cash, waiter |
| `cancel` | item, reason | admin, cash, waiter |
| `bill` | — | admin, cash, waiter |
| `pay` | payments[], table | admin, cash |

### Entradas (WhatsApp/IA via `cart.js`)
- Mensagem de texto do cliente
- Dados do cliente (nome, endereço, zona, pagamento)
- Itens detectados pela IA
- Ações: add, edit, remove, set, defer_drink

### Saídas
- Pedido criado em `pf_orders`
- Itens do pedido em `pf_items`
- Pagamentos em `pf_payments`
- Jobs de impressão em `pf_print_jobs`
- Resumo textual do carrinho para exibição

---

## 4. Regras de Negócio

| Regra | Local | Descrição |
|-------|-------|-----------|
| Máximo 30 linhas por carrinho | `core.js:35`, `cart.js:126` | Limite de itens |
| Estoque é reservado ao adicionar item | `core.js:35` | Decrementa estoque |
| Estoque é liberado ao cancelar item | `core.js:38` | Incrementa estoque |
| Só pode enviar itens não enviados | `core.js:37` | Verifica `sent_at is null` |
| Só pode pagar se todos os itens enviados | `core.js:40` | Verifica `items.every(x=>x.sent)` |
| Pagamentos devem somar o total | `core.js:40` | Validação de pagamento |
| Caixa deve estar aberto para receber | `core.js:40` | Verifica `s.shift` |
| Não pode fechar turno com delivery em andamento | `core.js:43` | Verifica `status='out'` |
| Carrinho conversacional: evidência literal obrigatória | `cart.js:31`, `agent.js:31` | `checkEvidence()` |
| Confirmação apenas com palavra específica | `cart.js:45-55` | `reviewYes()` é intencionalmente estreito |

---

## 5. Dependências

| Depende de | Por quê |
|------------|---------|
| `core.js catalogItem()` | Valida e monta itens do catálogo |
| `core.js stock()` | Reserva/libera estoque |
| `supabase.pf_orders` | Persistência de pedidos |
| `supabase.pf_items` | Persistência de itens |
| `supabase.pf_payments` | Persistência de pagamentos |
| `supabase.pf_print_jobs` | Fila de impressão da cozinha |

---

## 6. Persistência

| Camada | Tabela | Operações |
|--------|--------|-----------|
| Supabase PostgreSQL | `public.pf_orders` | INSERT, UPDATE (status), SELECT |
| Supabase PostgreSQL | `public.pf_items` | INSERT, UPDATE (sent_at, cancelled_at), SELECT |
| Supabase PostgreSQL | `public.pf_payments` | INSERT, SELECT |
| Supabase PostgreSQL | `public.pf_print_jobs` | INSERT, UPDATE (status), SELECT |
| Local (demo) | Memória (state.cart) | Apenas em memória |
| WhatsApp (conversa) | `db.threads[jid].draft` | Estado temporário da conversa |

---

## 7. Segurança

| Aspecto | Implementação |
|---------|---------------|
| RLS em pf_orders | admin, cash podem ler tudo; waiter vê apenas salon/open; driver vê apenas suas entregas |
| RLS em pf_items | Via existência da ordem pai |
| RLS em pf_payments | admin, cash |
| RLS em pf_print_jobs | admin, cash, print_agent |
| Validação de estoque | `private.stock_delta()` com FOR UPDATE |
| Confirmação de pedido | Requer intenção explícita (palavra "CONFIRMAR + código") |

---

## 8. Testabilidade

| Teste | Arquivo | Cobertura |
|-------|---------|-----------|
| `test/cart.test.js` | `test/` | Testa carrinho local |
| `test/compound-pizza-order.test.js` | `test/` | Testa pedido composto de pizza |
| `test/confirmation-safety.test.js` | `test/` | Testa segurança de confirmação |
| `test/fulfillment-three-modes.test.js` | `test/` | Testa modos de fulfillment |
| `test/multi-pending-regressions.test.js` | `test/` | Testa múltiplos pendentes |
| GAP: Nenhum teste de integração E2E para fluxo completo pedido→pagamento→impressão | — | **GAP** |

---

## 9. Pontos de Acoplamento

| Ponto | Descrição |
|-------|-----------|
| `core.js change("add")` | Chamado por `change("sendBatch")` internamente (linha 36) |
| `server/integrations.js prepareOrder()` | Duplica lógica de `core.js change("delivery")` |
| `supabase/cart.js applyOperations()` | Recebe plano da IA e aplica no carrinho conversacional |
| `supabase/agent.js applyOperations()` | **Duplicação** com `cart.js applyOperations()` |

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
- [x] Testabilidade avaliada (GAP identificado)
- [x] Pontos de acoplamento mapeados (incluindo duplicação)

---

## 12. Recomendações para FASE 4/5

1. Extrair lógica de pedidos/carrinho de `core.js` para `src/domain/orders.js`
2. Unificar `cart.js applyOperations()` e `agent.js applyOperations()` (duplicação)
3. Unificar `server/integrations.js prepareOrder()` com `core.js change("delivery")`
4. Criar teste de integração E2E para fluxo completo de pedido
5. Documentar contrato do carrinho conversacional WhatsApp
