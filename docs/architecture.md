# Arquitetura proposta

Uma unidade inicialmente. Vercel hospeda a aplicação e funções; Supabase Auth e PostgreSQL serão a fonte de verdade. Perfis: admin, cash, waiter, driver e print_agent (serviço). Nenhuma chave service_role no navegador ou agente. RLS habilitada por padrão, acesso concedido explicitamente. Operações financeiras e estoque devem usar RPCs transacionais com bloqueio de linhas e chaves de idempotência; a demo não implementa sincronização multiusuário. O esquema inicial deve ser validado em projeto novo, nunca em banco existente sem backup.

## Impressão

Agente instalado no computador do caixa com conta de serviço de privilégio mínimo. Reivindicar job com lease, registrar envio ao spooler, confirmar ou marcar resultado incerto; não repetir automaticamente resultado incerto, pois pode duplicar papel. Testar driver e largura da térmica. Um único dispositivo para cozinha, conta e recibo não fiscal.

## Delivery

Webhook autenticado e normalizado; ignorar mensagens próprias e grupos, deduplicar, baixar áudio somente de endpoint permitido, transcrever Groq. Gemini/NVIDIA retornam proposta estruturada; backend busca produtos, calcula preço em centavos, confirma bairro/taxa, endereço, forma de pagamento e resumo com o cliente. IA não escreve valores nem confirma Pix sem conciliação. Persistir conversa e pausas por atendimento. Entregador vê somente as entregas atribuídas. Conciliação do caixa precisa separar dinheiro em trânsito do dinheiro fisicamente recebido e evitar dupla contagem.

## Homologação

Testes de concorrência, isolamento por papel, estoque negativo, idempotência de pedidos e impressão, alteração de preços, cancelamento, troco, fechamento por turno, falhas de rede, RLS e privacidade LGPD. Validar obrigações fiscais separadamente. Não publicar a operação real sem essas verificações.
