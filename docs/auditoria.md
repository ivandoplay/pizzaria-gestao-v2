# Auditoria de entrega — v0.5
## Evidências
- Supabase Pizzaria: 36 tabelas antigas removidas; 14 tabelas públicas novas, todas com RLS. Uma conta Auth verificada preservada e vinculada ao administrador. 12 produtos e 10 mesas. Nenhum pedido/turno/impressão residual.
- SQL real em transação revertida: meio a meio R$45; estoque/estorno; idempotência; caixa; pagamento dividido; bloqueio de garçom; reivindicação e confirmação de impressão; isolamento entre entregadores; falha e reenvio; troco R$9 em pedido R$21; bloqueio de fechamento sem repasse; repasse e diferença zero; cancelamento delivery. Aprovado: 3 pedidos, R$66 pagos, 4 jobs temporários revertidos.
- Anônimos não executam mutações; autenticados não leem cofre nem acessam diretamente as tabelas de operação. Leitura por perfil e funções privilegiadas em schema privado.
- Edge Functions administrativas e webhook implantadas, status ACTIVE. Não houve login com senha real, mensagem ou áudio real, nem confirmação de pagamento real. Credenciais ainda não cadastradas. Teste SQL específico de confirmação webhook bloqueado pela ferramenta; cotação e código de confirmação aprovados em JS fictício.
- 16 combinações de telas e perfis renderizadas em DOM simulado; sintaxe JS verificada. Não equivale a teste em navegador físico ou inspeção visual completa.
- Alertas de funções SECURITY DEFINER expostas eliminados. Índices de chaves estrangeiras adicionados e políticas RLS otimizadas. Tabelas privadas sem políticas são intencionais (deny by default). Proteção contra senhas vazadas ainda desabilitada no Supabase Auth: verificar disponibilidade e ativar em Authentication settings. 
## Gate de operação comercial
1. Publicar no Cloudflare Worker `pizza-flow` e validar HTTPS e login no desktop/celular.
2. Criar contas e validar isolamento e simultaneidade reais.
3. Homologar impressora física, largura, caracteres, falhas e recuperação. Spooler não confirma papel.
4. Cadastrar credenciais e validar texto, áudio, confirmação, pausa e fallback com número de homologação.
5. Backup/restauração, monitoramento, conformidade fiscal e LGPD, proteção de senhas, carga e segurança independente.
Não usar o modo demonstração para vendas. Recibos não são fiscais.
