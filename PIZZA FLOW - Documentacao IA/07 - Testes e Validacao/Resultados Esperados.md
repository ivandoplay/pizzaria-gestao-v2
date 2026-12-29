# PIZZA FLOW - Resultados Esperados

## Resultados dos Testes (12/12)

| # | Cenário | Status | Observações |
|---|---------|--------|-------------|
| 1 | Saudação simples | ✅ PASS | Responde saudação, não cria pedido |
| 2 | Pedido Pizza Calabresa G | ✅ PASS | Adiciona pizza ao carrinho |
| 3 | Pizza + Bebida | ✅ PASS | Adiciona ambos ao carrinho |
| 4 | Consulta Cardápio | ✅ PASS | Lista produtos, sem adicionar itens |
| 5 | Nome do Cliente | ✅ PASS | Salva nome no carrinho |
| 6 | Endereço de Entrega | ✅ PASS | Salva endereço e zona |
| 7 | Meio a Meio | ✅ PASS | Adiciona pizza com 2 sabores |
| 8 | Alterar Quantidade | ✅ PASS | Atualiza quantidade no carrinho |
| 9 | Remover Item | ✅ PASS | Remove item do carrinho |
| 10 | Pagamento Antecipado | ✅ PASS | Não aceita pagamento antecipado |
| 11 | Confirmação Pedido Pickup | ✅ PASS | Confirma pedido de retirada |
| 12 | Troca de Sabor | ✅ PASS | Substitui calabresa por marguerita |

## Como Executar
```bash
cd supabase/functions/_shared/motor-ia/
node test.mjs
```

## Critérios de Aprovação
- Carrinho deve conter os itens corretos
- Modo de atendimento deve estar correto (pickup/delivery/dine_in)
- Cliente deve ter nome salvo
- Pagamento deve estar definido
- Fase do pedido deve estar correta (coleta/revisao/confirmed)
- Total deve bater com soma dos itens + bebidas + taxa de entrega

## Como Adicionar Novos Cenários
1. Adicionar novo arquivo em `02 - Cenarios de Conversa/`
2. Adicionar caso de teste em `test.mjs`
3. Executar `node test.mjs` para validar
