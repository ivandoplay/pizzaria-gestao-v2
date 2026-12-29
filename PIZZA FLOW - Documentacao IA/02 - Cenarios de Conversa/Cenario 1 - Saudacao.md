# Cenário 1 - Saudação Simples

**Entrada do cliente:** "oi" ou "olá"

**Resposta esperada:**
> Oi! Aqui é a Pizza Flow 😊 O que você gostaria de pedir hoje?

**Validação:**
- Não cria pedido no carrinho
- Resposta curta e direta
- Uma pergunta no final

---

# Cenário 2 - Pedido Completo

**Entrada:** "Quero uma pizza grande de calabresa" → "Não quero bebida" → "Quero retirar no balcão" → "Meu nome é Ana Silva" → "Pagamento Pix na retirada" → "Pode fechar?" → "Sim"

**Respostas esperadas:**
1. "Anotei uma pizza Calabresa G. Quer adicionar alguma bebida?"
2. "Tudo bem, sem bebida."
3. "Perfeito, retirada no balcão!"
4. "Tudo bem, Ana Silva. Anotei seu nome."
5. "Tá bom, Ana. Fica assim: uma Calabresa G, retirada aqui no balcão e pagamento Pix na hora. Está certo assim? Posso finalizar?"
6. Resumo com preço + "Confirma o pedido? (Sim/Não)"
7. "✅ Pedido confirmado! Obrigado pela preferência!"

**Validação:**
- Carrinho tem 1 pizza Calabresa G
- Modo: pickup
- Cliente: Ana Silva
- Pagamento: Pix
- Phase: confirmed

---

# Cenário 3 - Pizza + Bebida

**Entrada:** "Quero uma pizza grande de calabresa e uma coca-cola 350ml" → "Pode fechar" → "Sim"

**Resposta esperada:**
1. Adiciona pizza e bebida ao carrinho
2. Resumo + confirmação

**Validação:**
- Carrinho tem pizza Calabresa G + Coca-Cola 350ml

---

# Cenário 4 - Consulta de Cardápio

**Entrada:** "Qual é o cardápio?" ou "Quanto custa uma pizza grande de calabresa?"

**Resposta esperada:**
- Lista de pizzas com preços (P, M, G)
- Lista de bebidas
- Bebidas e adicionais
- Não adiciona nada ao carrinho

---

# Cenário 5 - Nome do Cliente

**Entrada:** "Meu nome é João Silva"

**Resposta esperada:**
- Salva o nome no carrinho
- Continua o fluxo normalmente

---

# Cenário 6 - Meio a Meio

**Entrada:** "Quero uma pizza grande metade calabresa metade marguerita"

**Resposta esperada:**
- Adiciona 1 pizza G com 2 sabores
- Pergunta se quer bebida

---

# Cenário 7 - Troca de Sabor

**Entrada:** "Quero uma pizza grande de calabresa" → "Na verdade mudei de ideia, quero marguerita"

**Resposta esperada:**
- Substitui calabresa por marguerita
- Mantém tamanho e quantidade

---

# Cenário 8 - Pagamento Antecipado (Recusa)

**Entrada:** "Posso pagar Pix antecipado?"

**Resposta esperada:**
- Não aceita pagamento antecipado
- Diz para pagar na retirada ou entrega
