# FLUXOS CRÍTICOS — Pizza Flow

**Versão:** 1.0  
**Data:** 29/12/2026  
**Fase:** FASE 6 — Governança e manutenção

---

## 1. Fluxo 1: Pedido no Salão (Mesa)

```
1. Usuário seleciona mesa → app.js renderiza comanda
2. Usuário adiciona itens → core.js change("add") valida estoque e catálogo
   → domain/catalog.js catalogItem() valida produto
   → domain/catalog.js applyStockDelta() reserva estoque
3. Usuário envia para cozinha → core.js change("sendBatch") ou change("send")
   → domain/orders.js sendOrder() cria print job tipo "kitchen"
4. Usuário fecha conta → core.js change("pay")
   → domain/orders.js payOrder() registra pagamento
   → Cria print job tipo "receipt"
5. Caixa fecha turno → core.js change("close")
   → domain/cash.js closeShift() confere valores
```

**Arquivos críticos:** `core.js`, `src/domain/orders.js`, `src/domain/cash.js`, `src/domain/catalog.js`

**Pontos de falha:**
- Estoque insuficiente → erro de validação
- Pagamento não confere com total → erro
- Caixa não aberto → erro
- Delivery em andamento impede fechamento de turno

---

## 2. Fluxo 2: Delivery via WhatsApp (IA Autônoma)

```
1. Cliente envia mensagem → Webhook Evolution → server/gateway.js processEvent()
2. IA interpreta mensagem → orchestrator.js interpretTurn() → provedor de IA
3. IA retorna intenção e ações → agent.js applyOperations() valida e aplica
4. Se pedido completo → integrations.js prepareOrder() cria delivery
5. Cliente confirma com código "CONFIRMAR XXX" → gateway processa confirmação
6. Pedido finalizado → change("delivery") cria pedido no banco
```

**Arquivos críticos:** `server/gateway.js`, `server/integrations.js`, `supabase/functions/_shared/orchestrator.js`, `supabase/functions/_shared/cart.js`, `supabase/functions/_shared/agent.js`

**Pontos de falha:**
- Rate limit/timeout da NVIDIA API → fallback para Gemini/Groq
- Mensagem ambígua → handoff para atendente humano após 3 erros
- Produto indisponível → erro de estoque
- Endereço incompleto → solicitação de dados parciais

---

## 3. Fluxo 3: Caixa (Turno)

```
1. Abrir turno → core.js change("open") com valor inicial
   → domain/cash.js openShift() cria turno
2. Receber pagamentos → core.js change("pay") registra cada venda
   → domain/orders.js payOrder() cria venda e print job de recibo
3. Sangria/Reforço → core.js change("move")
   → domain/cash.js cashMove() registra movimento
4. Fechar turno → core.js change("close")
   → domain/cash.js closeShift() confere valor contado vs esperado
   → Verifica entregas em andamento e repasses pendentes
```

**Arquivos críticos:** `core.js`, `src/domain/cash.js`, `src/domain/orders.js`

**Pontos de falha:**
- Turno já aberto → erro
- Valor contado não confere → diferença registrada
- Entregas em andamento bloqueiam fechamento
- Dinheiro de entregador sem repasse bloqueia fechamento

---

## 4. Fluxo 4: Impressão (Cozinha)

```
1. Pedido enviado → core.js change("send") cria print job tipo "kitchen"
2. Agente USB reivindica job → server/gateway.js /agent/claim
   → Job muda status de "pending" para "claimed"
3. Agente imprime → confirma com /agent/ack
   → Job muda para "spooled" (sucesso) ou "uncertain" (falha)
4. Jobs não reivindicados em 5 min → viram "uncertain"
   → Requer conferência manual antes de reimprimir
```

**Arquivos críticos:** `core.js`, `server/gateway.js`, `src/domain/print.js`

**Pontos de falha:**
- Agente não responde em 5 min → job fica incerto
- Impressão falha → status "uncertain", requer conferência
- Reimpressão automática bloqueada para jobs incertos

---

## 5. Matriz de Criticidade

| Fluxo | Criticidade | Impacto se falhar | Tolerância a falha |
|-------|-------------|-------------------|-------------------|
| Pedido no salão | Alta | Venda perdida, cliente insatisfeito | Baixa |
| Delivery via WhatsApp | Alta | Pedido não processado, perda de cliente | Média |
| Caixa (turno) | Crítica | Perda financeira, auditoria comprometida | Muito baixa |
| Impressão | Média | Atraso na cozinha, cliente espera mais | Média |

---

## 6. Monitoramento Recomendado

| Métrica | Limite | Ação |
|---------|--------|------|
| Taxa de erro da IA | > 20% | Investigar provedor, considerar handoff |
| Tempo de resposta da API | > 5s | Otimizar, considerar fallback |
| Estoque abaixo do mínimo | Qualquer item | Alertar gerente, reabastecer |
| Turno aberto há > 12h | Qualquer turno | Verificar se fechamento necessário |
| Jobs incertos na impressão | > 0 | Conferência manual obrigatória |
