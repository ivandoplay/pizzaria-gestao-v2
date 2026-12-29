# PIZZA FLOW - Resumo do Projeto

## Visão Geral
**Nome:** Pizza Flow  
**Tipo:** Pizzaria delivery e retirada  
**Canal principal:** WhatsApp  
**Objetivo:** Atendimento automático via IA, 100% sem handoff humano  
**Local:** Região central e bairros vizinhos  
**Horário:** Terça a domingo, 18h às 23h  
**Pagamentos:** Pix, dinheiro ou cartão  
**Taxa de entrega:** R$ 5  

## Missão
Oferecer atendimento rápido, descomplicado e humano via WhatsApp, permitindo que o cliente faça seu pedido de pizza sem precisar falar com ninguém, tudo resolvido por inteligência artificial.

## Motor de IA
- Provedor: NVIDIA Nemotron-3.5-super-vl-120b-a12b (via NVIDIA NIM)
- Plataforma: Supabase Edge Functions
- Memória: Por telefone (JSON)
- Validação: Regras de ouro + validação no servidor (não confia na IA para preços)

## Filosofia
- Nada de corporativês
- Nada de robô ("Como posso ajudar?")
- Uma ideia por bloco, máximo 3 blocos
- Comece pela resposta
- Nunca invente preços ou prazos
- Nunca peça para falar com humano
