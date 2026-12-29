# PIZZA FLOW - Fluxo de Atendimento

## Fluxo Principal

```
1. Saudação
   "Oi! Aqui é a Pizza Flow 😊 O que você gostaria de pedir hoje?"

2. Cliente escolhe produto
   IA reconhece o produto, tamanho, sabores
   Responde com confirmação

3. Bebida
   Pergunta se quer adicionar bebida

4. Modo de atendimento
   "Qual o modo: retirada no balcão, entrega ou comer aqui?"

5. Se entrega → Pergunta endereço
   Se retirada → "Perfeito, retirada no balcão!"
   Se comer aqui → "Perfeito, comer aqui!"

6. Nome do cliente
   "Qual o seu nome?"

7. Forma de pagamento
   "Qual a forma de pagamento: Pix, Dinheiro ou Cartão?"

8. Resumo do pedido
   Exibe todos os itens com preços e total

9. Confirmação
   "Confirma o pedido? (Sim/Não)"

10. Confirmação final
    "✅ Pedido confirmado! Total: R$ XX,XX. Obrigado pela preferência!"
```

## Regras de Fluxo

- O cliente pode mudar de ideia a qualquer momento antes de confirmar
- Se disser "na verdade..." ou "mudei de ideia", substitui o último item
- Se disser "pode fechar" sem todos os dados, pede o que falta
- Se disser "falar com humano", responde que o próprio atendente resolve
- Não aceita pagamento antecipado
- Nunca confirma pedido sem o cliente dizer "sim"
