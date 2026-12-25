# Pizza Flow

**0.3 — demonstrativo operacional local.** Aplicação web responsiva, sem dependências de execução, com dados fictícios. Servir a raiz por HTTP (por exemplo, `python -m http.server 8000`), ou importar o repositório na Vercel como projeto estático. Não usar para vendas reais: localStorage não é banco central, e a troca de perfil é apenas simulação.

## Testar

Node 20+: `npm test`. No navegador, abrir turno como Caixa, selecionar Garçom, adicionar pizza meio a meio e bebida, enviar à cozinha, retornar Caixa, dividir o pagamento e fechar turno. Administrador gerencia catálogo, estoque, acessos simulados, bairros e configuração de IA sem segredos. Entregador confirma pagamento ou falha. A fila de impressão permite prévia e impressão manual; confirmação manual não garante saída física. Não há emissão fiscal.

## Próxima integração

Supabase Auth + políticas RLS por perfil, operações transacionais em PostgreSQL, controle de idempotência, fila com lease e agente USB autenticado. Evolution API: webhook autenticado, deduplicação por ID de mensagem, transcrição Groq, Gemini/NVIDIA, validação do pedido no servidor, confirmação explícita do cliente, fallback humano. Credenciais apenas no servidor, nunca no frontend. Vercel preview antes de produção. Ver `docs/architecture.md`.
