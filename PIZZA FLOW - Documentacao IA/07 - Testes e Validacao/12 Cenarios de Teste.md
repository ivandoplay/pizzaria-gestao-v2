# PIZZA FLOW - 12 Cenários de Teste

## Cenário 1 - Saudação Simples
**Entrada:** "oi"  
**Esperado:** Resposta de saudação, sem criar pedido  
**Status:** ✅ Aprovado

## Cenário 2 - Pedido de Pizza Calabresa G
**Entrada:** "Quero uma pizza grande de calabresa"  
**Esperado:** Adiciona pizza Calabresa G ao carrinho  
**Status:** ✅ Aprovado

## Cenário 3 - Pizza + Bebida
**Entrada:** "Quero uma pizza grande de calabresa e uma coca-cola 350ml"  
**Esperado:** Adiciona pizza e bebida ao carrinho  
**Status:** ✅ Aprovado

## Cenário 4 - Consulta de Cardápio
**Entrada:** "Qual é o cardápio?"  
**Esperado:** Lista produtos, não adiciona itens  
**Status:** ✅ Aprovado

## Cenário 5 - Nome do Cliente
**Entrada:** "Meu nome é João Silva"  
**Esperado:** Salva nome no carrinho  
**Status:** ✅ Aprovado

## Cenário 6 - Endereço de Entrega
**Entrada:** "Quero entrega" → "Rua das Flores, 123, Centro"  
**Esperado:** Salva endereço e zona  
**Status:** ✅ Aprovado

## Cenário 7 - Meio a Meio
**Entrada:** "Quero uma pizza grande metade calabresa metade marguerita"  
**Esperado:** Adiciona 1 pizza G com 2 sabores  
**Status:** ✅ Aprovado

## Cenário 8 - Alterar Quantidade
**Entrada:** "Quero uma pizza grande de calabresa" → "Duas pizzas"  
**Esperado:** Quantidade 2 na pizza  
**Status:** ✅ Aprovado

## Cenário 9 - Remover Item
**Entrada:** "Quero uma pizza grande de calabresa" → "Remove a primeira pizza"  
**Esperado:** Carrinho vazio  
**Status:** ✅ Aprovado

## Cenário 10 - Pagamento Antecipado (Recusa)
**Entrada:** "Posso pagar Pix antecipado?"  
**Esperado:** Não aceita pagamento antecipado  
**Status:** ✅ Aprovado

## Cenário 11 - Confirmação de Pedido Pickup
**Entrada:** "Quero uma pizza grande de calabresa" → "Pode fechar?" → "Sim"  
**Esperado:** Confirma pedido de retirada  
**Status:** ✅ Aprovado

## Cenário 12 - Troca de Sabor
**Entrada:** "Quero uma pizza grande de calabresa" → "Na verdade quero marguerita"  
**Esperado:** Substitui calabresa por marguerita  
**Status:** ✅ Aprovado

## Como Executar Testes
```bash
cd supabase/functions/_shared/motor-ia/
node test.mjs
```

**Resultado esperado:** 12/12 aprovados
