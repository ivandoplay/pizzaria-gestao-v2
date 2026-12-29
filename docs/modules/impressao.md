# MÓDULO: Impressão (T-019)

**Versão:** 1.0  
**Data:** 29/12/2026  
**Fase:** FASE 3 — Auditoria dos módulos  
**Prioridade:** P2

---

## 1. Responsabilidade Real

Gerenciar a fila de impressão de comandas, pré-contas e recibos via impressora USB. Inclui claim de jobs por agente de impressão, confirmação de impressão (spooled/uncertain), reimpressão e gerenciamento de jobs incertos.

---

## 2. Arquivos Envolvidos

| Arquivo | Funções/Elementos | Responsabilidade |
|---------|------------------|-----------------|
| `core.js` | `change()` cases `print` (61), `bill` (39 - cria job de recibo), `send` (37 - cria job de cozinha), `pay` (40 - cria job de recibo) | Criação de jobs de impressão |
| `supabase/migrations/202612250001_initial.sql` | Tabela `pf_print_jobs` | Esquema da fila de impressão |
| `supabase/migrations/202612250001_initial.sql` | Funções `pf_print_claim()`, `pf_print_ack()` | RPCs de claim e ack |
| `app.js` | `view()` case `print` (linha 193) | Interface da fila de impressão |
| `server/gateway.js` | `/agent/claim` (linha 136), `/agent/ack` (linha 137) | Endpoints para agente USB |
| `print-agent/agent.py` | - | Agente USB Python para impressão |
| `print-agent/setup.py` | - | Instalação do agente |
| `print-agent/requirements.txt` | - | Dependências Python |
| `print-agent/install.ps1` | - | Script de instalação Windows |

---

## 3. Entradas e Saídas

### Entradas (via `change()` em core.js)
| Ação | Parâmetros | Papel | Job criado |
|------|-----------|-------|------------|
| `send` | table | admin, cash, waiter | `kitchen` |
| `bill` | — | admin, cash, waiter | `bill` |
| `pay` | payments[], table | admin, cash | `receipt` |
| `print` | id | admin, cash | Marca como manual |

### Entradas (Agente USB)
| Endpoint | Parâmetros | Papel |
|----------|-----------|-------|
| `/agent/claim` | — | print_agent (via token) |
| `/agent/ack` | id, ok, detail | print_agent (via token) |

### Saídas
- Jobs de impressão em `pf_print_jobs` (status: pending, claimed, spooled, uncertain, manual)
- Cozinha recebe comandas (kind='kitchen')
- Cliente recebe pré-conta (kind='bill')
- Caixa recebe recibo (kind='receipt')

---

## 4. Regras de Negócio

| Regra | Local | Descrição |
|-------|-------|-----------|
| Só print_agent pode claim jobs | Migration, `pf_print_claim()` | `require_role('print_agent')` |
| Jobs não claimados em 5 min viram uncertain | Migration, `pf_print_claim()` | `claimed_at < now() - interval '5 minutes'` |
| Skip locked para evitar duplicação | Migration, `pf_print_claim()` | `FOR UPDATE SKIP LOCKED` |
| Só o agente que claimou pode ack | Migration, `pf_print_ack()` | `claimed_by=auth.uid()` |
| Ack com ok=true → spooled, ok=false → uncertain | Migration, `pf_print_ack()` | Status final do job |
| Só pode imprimir se job estiver pending | `core.js:61` | Verifica `j.status==='pending'` |
| Marcar como manual (sem agente USB) | `core.js:61` | `j.status='manual'` |

---

## 5. Dependências

| Depende de | Por quê |
|------------|---------|
| `core.js change("send")` | Cria job de cozinha ao enviar pedido |
| `core.js change("bill")` | Cria job de pré-conta |
| `core.js change("pay")` | Cria job de recibo |
| `supabase.pf_print_jobs` | Persistência da fila |
| `supabase.pf_profiles` | Agentes de impressão (role='print_agent') |
| Evolution API (não usado diretamente) | Não integrado |

---

## 6. Persistência

| Camada | Tabela | Operações |
|--------|--------|-----------|
| Supabase PostgreSQL | `public.pf_print_jobs` | INSERT, UPDATE (status, claimed_by, claimed_at, completed_at, detail), SELECT |
| Local (gateway) | Memória (state.jobs) | Apenas em memória (modo laboratório) |
| Agente USB | Arquivo local (não especificado) | Impressão física via USB |

---

## 7. Segurança

| Aspecto | Implementação |
|---------|---------------|
| RLS em pf_print_jobs | admin, cash, print_agent |
| Função `pf_print_claim` | require_role('print_agent') |
| Função `pf_print_ack` | require_role('print_agent') |
| Endpoint `/agent/claim` | Valida `PF_PRINT_TOKEN` |
| Endpoint `/agent/ack` | Valida `PF_PRINT_TOKEN` |

---

## 8. Testabilidade

| Teste | Arquivo | Cobertura |
|-------|---------|-----------|
| `test/core.test.js` | `test/` | Testa `change()` incluindo case `print` |
| GAP: Nenhum teste dedicado para fila de impressão | — | **GAP** |
| GAP: Nenhum teste de claim/ack do agente USB | — | **GAP** |
| GAP: Nenhum teste de jobs incertos (uncertain) | — | **GAP** |

---

## 9. Pontos de Acoplamento

| Ponto | Descrição |
|-------|-----------|
| `core.js change("send")` | Cria print job tipo 'kitchen' com linhas do pedido |
| `core.js change("bill")` | Cria print job tipo 'bill' com total |
| `core.js change("pay")` | Cria print job tipo 'receipt' com pagamento |
| `server/gateway.js /agent/claim` | Agente USB reivindica job pendente |
| `server/gateway.js /agent/ack` | Agente USB confirma impressão |

---

## 10. Código Morto / Abandonado

| Arquivo | Motivo |
|---------|--------|
| `print-agent/` | Agente USB separado, não integrado ao fluxo principal de impressão da web |
| `simulador-whatsapp.html` | Não relacionado à impressão, mas é um simulador autônomo |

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

1. Extrair lógica de impressão de `core.js` para `src/domain/print.js`
2. Criar testes dedicados para fila de impressão (claim, ack, uncertain, reimpressão)
3. Criar teste de edge case: job não claimado em 5 min vira uncertain
4. Integrar agente USB com interface web (atualmente separados)
