# Engine V2 — pacote de implementação para homologação

Estado: código de desenvolvimento, não publicado. Não executar scripts SQL no banco operacional antes da revisão e validação em staging. Não alterar o Ienvia.

## Componentes

- `supabase/functions/_shared/order-state.js`: identidade SHA-256 do resumo e confirmação standalone compatível com o SQL vigente. Mudança de item, preço, cliente, modalidade, endereço ou pagamento exige nova revisão.
- `engine-gateway.js`: lease com fencing, cooldown por provedor, prioridade limitada ao tráfego live pendente, propagação de Retry-After e recuperação de turnos. Um pedido upstream por provedor/conta de configuração, sem armazenamento de chaves ou prompts no gateway.
- `supabase/engine-v2/install.sql`: tabelas privadas com RLS, RPCs restritas a service_role, checkpoints de laboratório e cache do último turno completo. SQL candidato, não é migração aplicada. A ferramenta CLI Supabase não está disponível no ambiente de edição; gerar migração formal após revisão em staging.
- `supabase/engine-v2/live-integration.sql`: candidato complementar. Preserva a fila existente e permite reprogramação antes de envio ou commit, com limite de seis adiamentos; corrige Pix por modalidade. Inclui verificações da definição SQL antiga. Nunca executar se houver divergência de baseline.
- `pizza-flow-eval`: modo durável opt-in, ator autenticado e vinculado ao run; cria pedido de teste a partir do carrinho persistido.
- `pizza-flow-whatsapp`: integração experimental desativada por padrão. Ativar exclusivamente em staging com PF_ENGINE_V2_LIVE=true depois da instalação e validação.
- CLI: --durable, --resume, --diagnose; versão audit-7.

## Ordem de homologação (não executada nesta entrega)

1. Encerrar/reconciliar execuções antigas. Fazer backup e utilizar projeto isolado; verificar as definições das funções e privilégios. Converter os dois SQL candidatos em migrações via CLI oficial e testar aplicação/rollback antes de produção.
2. Validar compilação JS/TS, suíte automatizada, autorização/RLS/RPC e concorrência em Postgres. Testes de JS com dublês não comprovam execução SQL nem WhatsApp.
3. Implantar apenas o avaliador em staging com todos os imports, inclusive os módulos novos. Verificar revisão e diagnosticar cada provedor antes da carga.
4. Executar IA × IA em modo durável, 25 cenários ativos e um provedor exclusivo por rodada. Exemplo após instalação e sincronização: `node scripts/pizza-flow-lab.mjs --durable --parallel 25 --provider-concurrency 1 --provider-interval-ms 1000 --customer-chain nvidia --attendant-chain nvidia`.
5. Exercitar interrupção, retomada, perda de resposta, leases expirados, 429/503, concorrência entre processos, confirmação de Pix e ausência de duplicidades. Validar cada pedido e transcrição.
6. Ativar a flag live somente em staging com WhatsApp de teste autorizado; comprovar que o cron existente drena mensagens adiadas. Testar confirmação, pausa e efeito externo incerto. Desativar flag em caso de regressão; não remover dados das filas.
7. Publicação em produção somente após aceite. Nenhuma implantação, migração ou mensagem real foi executada nesta etapa.

## Limites conhecidos

O gateway é conservador (uma chamada por provedor), não estima tokens/minuto nem oferece paralelismo adaptativo por modelo. A identificação de limites do provedor continua dependente dos dados retornados. A máquina de estados de carrinho usa os validadores e parsers anteriores, acrescidos do contrato de revisão; não é uma reescrita integral. A fila live existente ainda trata envio/commit incerto como estado de reconciliação, não reenvia automaticamente. Checkpoints não asseguram contagem exata de chamadas se um processo morrer entre HTTP e persistência. Falta homologação SQL, testes de carga sintética completos e validação real dos provedores e do WhatsApp. Não declarar prontidão operacional até esses resultados.
