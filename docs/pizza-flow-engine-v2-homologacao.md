# Engine V2 — entrega técnica e homologação

## Estado verificado em 2027-01-02

- Código funcional validado no commit `4ae0b738dde7ab92a59d3f039dcc577b6994c40e`.
- 583/583 testes Node, build, cobertura de contexto, auditoria visual, navegador móvel e workflow PostgreSQL aprovados.
- Migração aditiva `pizza_flow_engine_v2_lab_gateway` aplicada ao projeto existente Pizzaria, sem alterar tabelas ou funções de pedidos, fila WhatsApp ou estoque. Três tabelas privadas novas com RLS e oito RPCs restritas ao servidor. Consultada a função de prontidão: schemaVersion=2. Nenhum checkpoint criado; nenhuma conversa real executada.
- Somente `pizza-flow-eval` publicado: versão 134, JWT preservado, revisão `2027-01-02-report-audit-8`, 14/14 arquivos comparados com o commit.
- As 14 execuções antigas marcadas como abertas foram preservadas. Não há evidência recente de execução ativa na consulta realizada antes da publicação.
- `live-integration.sql` validado em PostgreSQL descartável com fixture mínima dos contratos da fila e da confirmação. NÃO aplicado ao banco operacional. A Edge Function WhatsApp NÃO foi publicada. PF_ENGINE_V2_LIVE permanece sem ativação nesta entrega.

## Componentes

- `order-state.js`: identidade SHA-256 da revisão comercial, dados obrigatórios e normalização de Pix conforme modalidade. Confirmação compatível com o contrato SQL.
- `engine-gateway.js`: lease com fencing, cooldown por provedor, prioridade ao tráfego live pendente, controle adaptativo, orçamento configurável e telemetria numérica por modelo. Sem chaves, prompts ou corpos persistidos pelo gateway.
- `install.sql`: instalação aditiva, pronta para laboratório. NÃO reaplicar se a migração já estiver registrada.
- `live-integration.sql`: candidato complementar de integração real, protegido por baseline e fencing. Reprograma apenas antes de efeitos externos; não repete envio de resultado incerto. Corrige Pix por modalidade.
- `pizza-flow-eval`: execução durável por padrão na CLI, actor autenticado, checkpoints, retomada e carrinho persistido como fonte de verdade para pedidos de teste.
- `pizza-flow-whatsapp`: integração de código experimental desativada por padrão.
- `scripts/pizza-flow-lab.mjs`: --durable (padrão), --legacy (compatibilidade explícita), --resume, --diagnose, renovação da sessão e recuperação do checkpoint remoto.
- `.github/workflows/pizza-flow-engine-v2-sql.yml`: PostgreSQL 16 descartável, instalação real dos scripts e testes de contratos sem dados de clientes.

## Configuração

O gateway compartilha uma reserva upstream por provedor; a frequência é adaptativa. Opcionalmente definir no servidor PF_NVIDIA_RPM e PF_NVIDIA_TPM, PF_KILO_RPM e PF_KILO_TPM, PF_OPENROUTER_RPM e PF_OPENROUTER_TPM conforme limites efetivamente contratados. Ausente ou zero significa ausência de teto configurado, não quota ilimitada. A estimativa antes da chamada não é contagem exata de tokens; o uso reportado pelo modelo reconcilia o orçamento.

Para projeto de homologação separado, informar juntas as variáveis PF_LAB_SUPABASE_URL, PF_LAB_SUPABASE_ANON_KEY (somente chave publicável) e PF_LAB_ADMIN_EMAIL. Não há projeto de homologação separado provisionado nesta entrega. Nenhum custo adicional foi contratado.

## Próxima etapa: testes reais, somente quando solicitados

Sincronizar a branch, conferir audit-8 e interromper instâncias antigas. Exemplo para NVIDIA exclusiva:

```powershell
git pull --ff-only origin fix/pizza-flow-lab-regressions
node scripts/pizza-flow-lab.mjs --parallel 25 --provider-concurrency 1 --provider-interval-ms 1000 --customer-chain nvidia --attendant-chain nvidia
```

O mesmo comando aceita kilo ou openrouter em ambas as cadeias. Não iniciar todas as rodadas simultaneamente. Avaliar cada transcrição, confirmação, total, checkpoint, pedido e diagnóstico. Resultados inconclusivos não contam como aprovação.

Antes de ativar produção, validar scripts em ambiente de homologação com schema completo, segurança, concorrência, falhas, rollback, WhatsApp autorizado e critérios de aceitação da arquitetura. Publicar a função live e ativar PF_ENGINE_V2_LIVE somente depois dessa homologação.

## Limites e decisões

O núcleo comercial existente foi preservado com um contrato de revisão mais rigoroso; não é uma reescrita integral do parser nem uma prova de qualidade das 25 conversas reais. A reserva por provedor é conservadora; telemetria por modelo não constitui quota individual contratual. O controle por tokens é estimado até haver uso efetivo reportado. Um crash entre HTTP e persistência pode impedir contagem exata de tentativas. Os testes SQL usam fixture mínima e não demonstram o fluxo de WhatsApp real. Não declarar produção operacionalmente homologada antes dos testes reais.
