# MÓDULO: Caixa e Financeiro (T-016)

**Versão:** 1.0  
**Data:** 29/12/2026  
**Fase:** FASE 3 — Auditoria dos módulos  
**Prioridade:** P2

---

## 1. Responsabilidade Real

Gerenciar o fluxo de caixa da pizzaria: abertura/fechamento de turnos, recebimentos (Pix, Dinheiro, Cartão), sangrias, reforços, conferência de valores, relatórios financeiros e apuração de ticket médio.

---

## 2. Arquivos Envolvidos

| Arquivo | Funções/Elementos | Responsabilidade |
|---------|------------------|-----------------|
| `core.js` | `change()` cases `open` (41), `move` (42), `close` (43), `pay` (40 - pagamento), `remit` (54 - repasse) | Regras de negócio de caixa, turnos, pagamentos |
| `core.js` | `shiftSummary()` (linha 67) | Resumo financeiro do turno |
| `supabase/migrations/202612250001_initial.sql` | Tabelas `pf_shifts`, `pf_payments`, `pf_cash_moves` | Esquema de turnos, pagamentos, movimentos de caixa |
| `supabase/migrations/202612250010_admin_stock_safety.sql` | Segurança de estoque | Segurança relacionada |
| `supabase/migrations/202612250014_fixed_evolution_instance.sql` | Instância Evolution fixa | Configuração |
| `app.js` | `view()` case `cash` (linha 187), `adminMetric()` (linha 77), `dashboardMetric()` (linha 78) | Interface de caixa, métricas financeiras |
| `supabase/functions/_shared/` | Nenhum módulo dedicado específico para caixa | **GAP** — lógica de caixa só em core.js e app.js |

---

## 3. Entradas e Saídas

### Entradas (via `change()` em core.js)
| Ação | Parâmetros | Papel |
|------|-----------|-------|
| `open` | initial (valor inicial) | admin, cash |
| `move` | kind (Sangria/Reforço), value, reason | admin, cash |
| `close` | counted (valor contado) | admin, cash |
| `pay` | payments[], table | admin, cash |
| `remit` | id (venda) | admin |

### Saídas
- Turno aberto/fechado em `pf_shifts`
- Pagamentos registrados em `pf_payments`
- Movimentos de caixa em `pf_cash_moves`
- Resumo financeiro via `shiftSummary()`
- Jobs de recibo em `pf_print_jobs`

---

## 4. Regras de Negócio

| Regra | Local | Descrição |
|-------|-------|-----------|
| Só pode abrir turno se não houver turno aberto | `core.js:41` | Verifica `!s.shift` |
| Valor inicial deve ser válido (>=0) | `core.js:41` | `money(p.initial)` |
| Sangria/Reforço requer valor > 0 e motivo | `core.js:42` | Validação de movimento |
| Só pode fechar turno se estiver aberto | `core.js:43` | Verifica `s.shift` |
| Não pode fechar com delivery em andamento | `core.js:43` | Verifica `status='out'` |
| Não pode fechar com dinheiro de motorista sem repasse | `core.js:43` | Verifica `remittedAt` |
| Diferença = contado - esperado | `core.js:43` | Cálculo automático |
| Pagamentos devem somar o total da comanda | `core.js:40` | Validação de pagamento |
| Repasse de dinheiro de motorista só uma vez | `core.js:54` | Verifica `!remittedAt` |

---

## 5. Dependências

| Depende de | Por quê |
|------------|---------|
| `core.js change("pay")` | Registra venda que afeta o resumo do turno |
| `supabase.pf_shifts` | Persistência de turnos |
| `supabase.pf_payments` | Persistência de pagamentos por turno |
| `supabase.pf_cash_moves` | Persistência de sangrias/reforços |
| `supabase.pf_orders` | Vendas associadas ao turno |

---

## 6. Persistência

| Camada | Tabela | Operações |
|--------|--------|-----------|
| Supabase PostgreSQL | `public.pf_shifts` | INSERT (abrir), UPDATE (fechar), SELECT |
| Supabase PostgreSQL | `public.pf_payments` | INSERT, SELECT (por turno) |
| Supabase PostgreSQL | `public.pf_cash_moves` | INSERT, SELECT (por turno) |
| Local (demo) | Memória (state.shifts, state.moves, state.sales) | Apenas em memória |

---

## 7. Segurança

| Aspecto | Implementação |
|---------|---------------|
| RLS em pf_shifts | admin, cash podem ler |
| RLS em pf_payments | admin, cash |
| RLS em pf_cash_moves | admin, cash |
| Função `pf_open_shift` | require_role('admin','cash') |
| Função `pf_pay_order` | require_role('admin','cash') |
| Função `pf_cash_move` | require_role('admin','cash') |
| Função `pf_close_shift` | require_role('admin','cash') |

---

## 8. Testabilidade

| Teste | Arquivo | Cobertura |
|-------|---------|-----------|
| `test/core.test.js` | `test/` | Testa `change()` incluindo cases `open`, `move`, `close`, `pay` |
| GAP: Nenhum teste dedicado apenas para caixa/financeiro | — | **GAP** |
| GAP: Nenhum teste de fechamento de turno com edge cases | — | **GAP** |

---

## 9. Pontos de Acoplamento

| Ponto | Descrição |
|-------|-----------|
| `core.js change("pay")` | Cria venda que entra no `shiftSummary()` |
| `core.js shiftSummary()` | Agrega pagamentos e movimentos por turno |
| `app.js view() cash` | Exibe métricas usando `shiftSummary()` |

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

1. Extrair lógica de caixa de `core.js` para `src/domain/cash.js`
2. Criar testes dedicados para caixa (abertura, fechamento, sangria, reforço)
3. Criar teste de edge case: fechamento com delivery em andamento
4. Documentar contrato de API para operações de caixa
