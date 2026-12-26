# Homologação de diálogo no laboratório — 26/12/2026

- Código testado: 9c0873597adbdfca91d5e73b721f590c12e1cddb (PR #11).
- Laboratório Supabase: v18; primeiro turno da conversa v17, mesma lógica comercial; v18 modifica o prompt/diagnóstico do planejador. WhatsApp v25, administração v15 preservados.
- CI: 189 testes aprovados (inclui matriz de 840 combinações). CI final 51971263598; visual 51971269723; mobile 51971269657.
- Catálogo e cliente exclusivamente fictícios. Nenhuma venda, cobrança, impressão ou mensagem comercial enviada.
- Chamadas ao laboratório com assinatura temporária HMAC; nenhuma chave de provedor enviada na solicitação. A assinatura é vinculada à mensagem e tem janela de 90 s; não é um mecanismo de uso único.
- A frase reportada estava truncada; foi completada com uma pizza grande de portuguesa para o teste, além de quatro variações automatizadas.

## Provas reais de IA (v18)

| Requisição | Cenário | Cliente | Planejador | Chamadas cliente/planejador | Subtotal | Resultado |
|---|---|---|---|---|---|---|
| 168 | context | NVIDIA | Gemini | 1/1 | R$ 49,00 | Aprovado |
| 155 | context | Gemini | NVIDIA | 1/1 | R$ 49,00 | Aprovado |
| 166 | correction | NVIDIA | Gemini | 1/1 | R$ 68,00 | Aprovado |
| 167 | correction | Gemini | NVIDIA | 1/1 | R$ 68,00 | Aprovado |

O primeiro teste inverso (requisição 153, v17) falhou em plano, itens e subtotal. O prompt foi ajustado com orientação explícita sobre compra de pizza meio a meio; a requisição 155 confirmou o plano válido em v18. Não se presume aprovação de todas as conversas possíveis.

## Conversa manual no laboratório HTTP

Cada solicitação recebeu o carrinho devolvido na mensagem anterior e o histórico recente. Todos os turnos abaixo foram resolvidos pelo motor determinístico (nenhuma chamada externa de IA nesses turnos). A mudança após o resumo preservou i1 e i2; a troca preservou a identidade i3.

### Turno 1 — requisição 154

**Cliente:** Boa noite, quero uma pizza média, sendo metade calabresa e metade quatro queijos, por favor

**Atendente:**

Anotei a pizza Calabresa + Quatro queijos · Média — R$ 49,00.

Gostaria de acrescentar alguma bebida?

Estado: collect; itens: i1: produto 1, tamanho M, sabores 1,5. Total registrado: a definir centavos. Chamadas externas: 0.

### Turno 2 — requisição 156

**Cliente:** quero uma coca cola

**Atendente:**

*Coca-Cola*

• Coca-Cola 350 ml — R$ 8,00
• Coca-Cola 2 L — R$ 14,00

Qual opção você prefere?

Estado: collect; itens: i1: produto 1, tamanho M, sabores 1,5. Total registrado: a definir centavos. Chamadas externas: 0.

### Turno 3 — requisição 157

**Cliente:** a de 350 ml, por favor

**Atendente:**

Coca-Cola 350 ml adicionada — R$ 8,00.

Vai ser para entrega ou retirada no balcão?

Estado: collect; itens: i1: produto 1, tamanho M, sabores 1,5; i2: produto 6, tamanho —, sabores —. Total registrado: a definir centavos. Chamadas externas: 0.

### Turno 4 — requisição 158

**Cliente:** vou retirar no balcão

**Atendente:**

Qual é o seu nome?

Estado: collect; itens: i1: produto 1, tamanho M, sabores 1,5; i2: produto 6, tamanho —, sabores —. Total registrado: a definir centavos. Chamadas externas: 0.

### Turno 5 — requisição 159

**Cliente:** Ana Teste

**Atendente:**

Como prefere pagar: Pix, dinheiro ou cartão?

Estado: collect; itens: i1: produto 1, tamanho M, sabores 1,5; i2: produto 6, tamanho —, sabores —. Total registrado: a definir centavos. Chamadas externas: 0.

### Turno 6 — requisição 160

**Cliente:** Pix

**Atendente:**

*Resumo do pedido*

1× Calabresa + Quatro queijos · Média — R$ 49,00
1× Coca-Cola 350 ml — R$ 8,00

Retirada no balcão
*Total: R$ 57,00*

Cliente: Ana Teste
Pagamento: Pix na retirada

Posso confirmar esse pedido?

Estado: review; itens: i1: produto 1, tamanho M, sabores 1,5; i2: produto 6, tamanho —, sabores —. Total registrado: 5700 centavos. Chamadas externas: 0.

### Turno 7 — requisição 161

**Cliente:** antes de fechar, acrescenta também uma pizza grande de portuguesa

**Atendente:**

*Resumo do pedido*

1× Calabresa + Quatro queijos · Média — R$ 49,00
1× Coca-Cola 350 ml — R$ 8,00
1× Portuguesa · Grande — R$ 67,20

Retirada no balcão
*Total: R$ 124,20*

Cliente: Ana Teste
Pagamento: Pix na retirada

Posso confirmar esse pedido?

Estado: review; itens: i1: produto 1, tamanho M, sabores 1,5; i2: produto 6, tamanho —, sabores —; i3: produto 4, tamanho G, sabores 4. Total registrado: 12420 centavos. Chamadas externas: 0.

### Turno 8 — requisição 162

**Cliente:** quero mexer na pizza

**Atendente:**

Qual das pizzas você quer alterar?

1. Calabresa + Quatro queijos · Média
2. Portuguesa · Grande

Estado: collect; itens: i1: produto 1, tamanho M, sabores 1,5; i2: produto 6, tamanho —, sabores —; i3: produto 4, tamanho G, sabores 4. Total registrado: a definir centavos. Chamadas externas: 0.

### Turno 9 — requisição 163

**Cliente:** a segunda

**Atendente:**

Certo, a pizza Portuguesa · Grande. O que deseja alterar nela?

Estado: collect; itens: i1: produto 1, tamanho M, sabores 1,5; i2: produto 6, tamanho —, sabores —; i3: produto 4, tamanho G, sabores 4. Total registrado: a definir centavos. Chamadas externas: 0.

### Turno 10 — requisição 164

**Cliente:** troca por Margherita

**Atendente:**

*Resumo do pedido*

1× Calabresa + Quatro queijos · Média — R$ 49,00
1× Coca-Cola 350 ml — R$ 8,00
1× Margherita · Grande — R$ 60,00

Retirada no balcão
*Total: R$ 117,00*

Cliente: Ana Teste
Pagamento: Pix na retirada

Posso confirmar esse pedido?

Estado: review; itens: i1: produto 1, tamanho M, sabores 1,5; i2: produto 6, tamanho —, sabores —; i3: produto 2, tamanho G, sabores 2. Total registrado: 11700 centavos. Chamadas externas: 0.

### Turno 11 — requisição 165

**Cliente:** Sim, pode confirmar

**Atendente:**

Pedido confirmado na simulação! Total: *R$ 117,00*.

Nenhum pedido real foi enviado à cozinha.

Estado: confirmed; itens: i1: produto 1, tamanho M, sabores 1,5; i2: produto 6, tamanho —, sabores —; i3: produto 2, tamanho G, sabores 2. Total registrado: 11700 centavos. Chamadas externas: 0.


## Limites e próximos gates

As quatro provas exercitam diretamente os dois modelos em ambos os papéis, mas não constituem a bateria completa de conversas automatizadas com clientes gerados por modelos. O laboratório está no mesmo projeto Supabase, com execução sintética e sem gravações comerciais. Não equivale a homologação física do WhatsApp. O PR permanece separado de main. Publicação comercial, migração de catálogo em produção e preenchimento das características reais ainda dependem da validação e autorização correspondentes.
