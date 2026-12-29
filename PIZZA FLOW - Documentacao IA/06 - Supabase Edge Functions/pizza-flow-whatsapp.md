# PIZZA FLOW - Edge Function: pizza-flow-whatsapp

## Visão Geral
Função principal do WhatsApp. Recebe mensagens do cliente, processa através do motor de IA e retorna a resposta.

## Endpoint
POST https://zazwnxzwfnsetkfzbual.supabase.co/functions/v1/pizza-flow-whatsapp

## Headers
- Content-Type: application/json
- apikey: SUPABASE_ANON_KEY
- Authorization: Bearer ANON_KEY

## Body de Requisição

| Campo | Tipo | Obrigatório | Descrição |
|-------|------|-------------|-----------|
| tipo | string | Sim | "mensagem" ou "foto" |
| telefone | string | Sim | Número do telefone do cliente |
| mensagem | string | Sim | Texto da mensagem |
| pushName | string | Não | Nome do cliente |
| idMensagem | string | Não | ID da mensagem |

## Resposta

| Campo | Tipo | Descrição |
|-------|------|-----------|
| sucesso | boolean | Se processou com sucesso |
| resposta | string | Texto da resposta da IA |
| fotos | array | URLs das fotos do cardápio (se solicitado) |
| pedidoValido | boolean | Se o pedido está válido para confirmação |
| camposFaltando | array | Campos que faltam para completar o pedido |
| total | object | Valores calculados do pedido |
| memoria | object | Estado completo da conversa |

## Exemplos de Uso

### Saudação
```json
{
  "tipo": "mensagem",
  "telefone": "5511999990001",
  "mensagem": "oi",
  "pushName": "Cliente Teste"
}
```

### Pedido de Pizza
```json
{
  "tipo": "mensagem",
  "telefone": "5511999990001",
  "mensagem": "Quero uma pizza grande de calabresa",
  "pushName": "Cliente Teste"
}
```

### Pedido de Cardápio/Fotos
```json
{
  "tipo": "mensagem",
  "telefone": "5511999990001",
  "mensagem": "me manda o cardápio",
  "pushName": "Cliente Teste"
}
```

### Confirmação de Pedido
```json
{
  "tipo": "confirmar_pedido",
  "telefone": "5511999990001",
  "mensagem": "sim",
  "pushName": "Cliente Teste"
}
```

## Regras de Negócio
- Nunca calcular preços na IA (sistema faz isso)
- Nunca confirmar pedido sem "sim" do cliente
- Nunca pedir para falar com humano
- Máximo 3 blocos por resposta
- Uma pergunta por vez
