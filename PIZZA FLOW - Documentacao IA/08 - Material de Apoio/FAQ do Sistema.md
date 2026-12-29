# PIZZA FLOW - FAQ do Sistema

## Perguntas Frequentes

### Como o cliente pede pizza?
O cliente manda mensagem pelo WhatsApp dizendo o que quer (ex: "Quero uma pizza grande de calabresa"). A IA anota no carrinho e vai perguntando o restante (bebida, modo, endereço, nome, pagamento).

### A IA calcula preços?
Não. Os preços são definidos no sistema (banco de dados Supabase) e a IA apenas consulta.

### A IA confirma o pedido sozinha?
Não. A IA só confirma quando o cliente diz "Sim" após ver o resumo com preços.

### A IA pede para falar com humano?
Não. O sistema é 100% automatizado. O atendente virtual resolve tudo.

### A IA aceita pagamento antecipado?
Não. O pagamento é feito na retirada ou entrega.

### A IA entrega fora da região?
Não. Apenas região central e bairros vizinhos.

### A IA coleta CPF/CNPJ?
Não. Não coleta dados sensíveis sem necessidade.

### Como adicionar novos produtos?
Através do banco de dados Supabase (tabela pf_products).

### Como adicionar fotos do cardápio?
Através da função RPC pf_gallery_add ou diretamente na tabela private.pf_gallery.

### Como testar o sistema?
Execute os testes em `supabase/functions/_shared/motor-ia/test.mjs` ou use o simulador em `simulador-whatsapp.html`.
