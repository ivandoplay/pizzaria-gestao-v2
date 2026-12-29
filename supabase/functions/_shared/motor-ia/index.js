/**
 * MOTOR DE IA AUTÔNOMO PARA PIZZARIA - VERSÃO 2.0.0
 * 
 * Arquitetura:
 * - LLM + ferramentas/tools + memória + estado do pedido
 * - Extração de estado dedicada (segunda chamada ao LLM)
 * - Memória por telefone (persistência em JSON)
 * - Validação no servidor (cálculo de preços feito pelo código)
 * - 100% automático - SEM handoff humano
 * 
 * Princípios:
 * - A IA NUNCA calcula preços
 * - A IA NUNCA confirma pedidos sozinha
 * - O código valida tudo antes de gravar
 * - Sempre há uma resposta para o cliente, nunca "fale com humano"
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const MEMORIA_DIR = path.resolve(__dirname, '..', 'memoria');
const PROMPTS_DIR = path.resolve(__dirname, 'prompts');

// Garante que o diretório de memória existe
if (!fs.existsSync(MEMORIA_DIR)) {
  fs.mkdirSync(MEMORIA_DIR, { recursive: true });
}

// =========================================
// PRODUTOS E PREÇOS (fonte da verdade)
// =========================================

const PRODUTOS = {
  pizzas: {
    calabresa: { id: 1, nome: 'Calabresa', categoria: 'Pizza', precoP: 32, precoM: 40, precoG: 48, ativo: true },
    marguerita: { id: 2, nome: 'Margherita', categoria: 'Pizza', precoP: 40, precoM: 48, precoG: 58, ativo: true },
    'quatro-queijos': { id: 5, nome: 'Quatro Queijos', categoria: 'Pizza', precoP: 42, precoM: 50, precoG: 60, ativo: true },
    portuguesa: { id: 4, nome: 'Portuguesa', categoria: 'Pizza', precoP: 38, precoM: 46, precoG: 56, ativo: true },
    'frango-catupiry': { id: 3, nome: 'Frango com Catupiry', categoria: 'Pizza', precoP: 42, precoM: 50, precoG: 60, ativo: true },
  },
  bebidas: {
    'coca-350': { id: 6, nome: 'Coca-Cola 350ml', categoria: 'Bebida', preco: 8, ativo: true },
    'coca-2l': { id: 10, nome: 'Coca-Cola 2L', categoria: 'Bebida', preco: 14, ativo: true },
    guaraná: { id: 7, nome: 'Guaraná 350ml', categoria: 'Bebida', preco: 7, ativo: true },
    agua: { id: 8, nome: 'Água Mineral', categoria: 'Bebida', preco: 5, ativo: true },
  },
  adicionais: {
    borda_catupiry: { id: 11, nome: 'Borda Catupiry', categoria: 'Adicional', preco: 6, ativo: true },
    bacon: { id: 12, nome: 'Bacon Extra', categoria: 'Adicional', preco: 4, ativo: true },
  },
  tamanhos: { P: { nome: 'Pequena', multiplicador: 1.0 }, M: { nome: 'Média', multiplicador: 1.25 }, G: { nome: 'Grande', multiplicador: 1.5 } },
  taxaEntrega: 5,
};

// =========================================
// MEMÓRIA POR TELEFONE
// =========================================

function memoriaPadrao(telefone) {
  return {
    telefone,
    cliente: { id: null, nome: '', telefone, endereco: '' },
    pedidoAtual: {
      itens: [],
      sabores: [],
      tamanho: null,
      borda: null,
      bebidas: [],
      observacoes: [],
      enderecoEntrega: '',
      pagamento: '',
      fase: 'coleta', // coleta -> revisao -> confirmado
    },
    historicoPedidos: [],
    historicoConversa: [],
    clienteCadastrado: false,
    ultimaAtualizacao: new Date().toISOString(),
  };
}

function caminhoMemoria(telefone) {
  return path.join(MEMORIA_DIR, `${telefone}.json`);
}

function carregarMemoria(telefone) {
  const caminho = caminhoMemoria(telefone);
  if (!fs.existsSync(caminho)) {
    const m = memoriaPadrao(telefone);
    salvarMemoria(telefone, m);
    return m;
  }
  try {
    return JSON.parse(fs.readFileSync(caminho, 'utf8'));
  } catch (e) {
    return memoriaPadrao(telefone);
  }
}

function salvarMemoria(telefone, memoria) {
  memoria.ultimaAtualizacao = new Date().toISOString();
  fs.writeFileSync(caminhoMemoria(telefone), JSON.stringify(memoria, null, 2), 'utf8');
}

// =========================================
// PROMPTS (system prompt)
// =========================================

function carregarPrompt() {
  const caminho = path.join(PROMPTS_DIR, 'system.txt');
  if (fs.existsSync(caminho)) {
    return fs.readFileSync(caminho, 'utf8');
  }
  return `
Você é o atendente virtual da Pizzaria Flow.
Atenda pelo WhatsApp em português do Brasil.
Seja amigável, direto e ajude o cliente a montar o pedido.
Não invente preços. Não confirme pedidos sozinho.
Pergunte uma coisa de cada vez.
Quando o cliente estiver pronto, resuma o pedido e peça confirmação.
Nunca peça para falar com um humano - você resolve tudo aqui.
`;
}

const SYSTEM_PROMPT = carregarPrompt();

// =========================================
// PROCESSAMENTO DE MENSAGEM
// =========================================

// Simula chamada ao LLM (será substituída pela integração real com NVIDIA/OpenAI)
async function chamarLLM(mensagens, opcoes = {}) {
  // Esta função será implementada com a integração real da API
  // Por enquanto retorna um placeholder
  throw new Error('LLM não configurado. Use configurarLLM() primeiro.');
}

let funcaoLLM = null;

function configurarLLM(fn) {
  funcaoLLM = fn;
}

async function chamarLLMReal(mensagens, opcoes = {}) {
  if (!funcaoLLM) {
    throw new Error('LLM não configurado');
  }
  return funcaoLLM(mensagens, opcoes);
}

// =========================================
// EXTRAÇÃO DE ESTADO DEDICADA
// Segunda chamada ao LLM para extrair dados estruturados
// =========================================

const EXTRATOR_PROMPT = `
Você é um extrator de dados de pedido de pizza.
Leia a conversa e extraia o estado atual do pedido em JSON.
Devolva APENAS o JSON, sem texto adicional.

Campos possíveis:
- cliente: { nome: string, endereco: string }
- pedido: {
    itens: array de { produto: string, tamanho: string, sabores: array, borda: string|null, quantidade: number },
    bebidas: array de string,
    modo: 'retirada'|'entrega'|'balcao',
    pagamento: string|null,
    observacoes: string[]
  }
- acao: 'adicionar'|'remover'|'trocar'|'confirmar'|'cancelar'|'consulta'|'saudacao'
- pronto: boolean (se o pedido está pronto para confirmação)

Se não houver informação suficiente, deixe os campos vazios ou null.
Exemplo de saída:
{"cliente":{},"pedido":{"itens":[{"produto":"calabresa","tamanho":"G","sabores":["calabresa"],"borda":null,"quantidade":1}],"bebidas":[],"modo":"retirada","pagamento":null,"observacoes":[]},"acao":"adicionar","pronto":false}
`;

async function extrairEstado(historico, memoria) {
  const conversa = historico
    .map((m) => `${m.role === 'user' ? 'Cliente' : 'Atendente'}: ${m.content}`)
    .join('\n');

  const mensagens = [
    { role: 'system', content: EXTRATOR_PROMPT },
    { role: 'user', content: `CONVERSA:\n${conversa}\n\nMEMORIA_ATUAL:\n${JSON.stringify(memoria, null, 2)}\n\nDevolva APENAS o JSON do estado atual.` },
  ];

  const resposta = await chamarLLMReal(mensagens);
  const texto = typeof resposta === 'string' ? resposta : resposta.content || '';

  // Extrai JSON da resposta
  const match = texto.match(/\{[\s\S]*\}/);
  if (!match) return null;

  try {
    return JSON.parse(match[0]);
  } catch (e) {
    return null;
  }
}

// =========================================
// APLICAR DADOS EXTRAÍDOS
// =========================================

function valorSignificativo(valor) {
  if (typeof valor === 'boolean') return true;
  if (typeof valor === 'number') return true;
  return valor && (Array.isArray(valor) ? valor.length > 0 : String(valor).trim().length > 0);
}

function aplicarDados(memoria, dados) {
  if (!dados) return memoria;

  // Cliente
  if (dados.cliente) {
    if (valorSignificativo(dados.cliente.nome)) memoria.cliente.nome = String(dados.cliente.nome).trim();
    if (valorSignificativo(dados.cliente.endereco)) memoria.cliente.endereco = String(dados.cliente.endereco).trim();
    if (dados.cliente.telefone) memoria.cliente.telefone = String(dados.cliente.telefone);
  }

  // Pedido
  if (dados.pedido) {
    const p = memoria.pedidoAtual;
    if (valorSignificativo(dados.pedido.modo)) p.fase = dados.pedido.modo === 'entrega' ? 'coleta_endereco' : p.fase;
    if (valorSignificativo(dados.pedido.pagamento)) p.pagamento = String(dados.pedido.pagamento);
    if (Array.isArray(dados.pedido.bebidas) && dados.pedido.bebidas.length > 0) {
      p.bebidas = dados.pedido.bebidas;
    }
    if (Array.isArray(dados.pedido.itens) && dados.pedido.itens.length > 0) {
      // Adiciona itens novos (não substitui)
      for (const item of dados.pedido.itens) {
        const existe = p.itens.find((i) => i.produto === item.produto && i.tamanho === item.tamanho);
        if (existe) {
          existe.quantidade = (existe.quantidade || 1) + (item.quantidade || 1);
        } else {
          p.itens.push({
            produto: item.produto,
            tamanho: item.tamanho,
            sabores: Array.isArray(item.sabores) ? item.sabores : [item.produto],
            borda: item.borda || null,
            quantidade: item.quantidade || 1,
          });
        }
      }
    }
    if (dados.pedido.observacoes && Array.isArray(dados.pedido.observacoes)) {
      p.observacoes = [...p.observacoes, ...dados.pedido.observacoes];
    }
  }

  return memoria;
}

// =========================================
// CÁLCULO DE PREÇOS (NO SERVIDOR - NUNCA PELA IA)
// =========================================

function getPrecoProduto(produtoId, tamanho) {
  const p = PRODUTOS.pizzas[produtoId];
  if (!p) return 0;
  const t = PRODUTOS.tamanhos[tamanho] || PRODUTOS.tamanhos.G;
  const base = p[`preco${t.nome.charAt(0)}`] || p.precoG;
  return base * t.multiplicador;
}

function calcularTotal(memoria) {
  const p = memoria.pedidoAtual;
  let valorPizzas = 0;
  const itensDetalhados = [];

  for (const item of p.itens) {
    const produto = PRODUTOS.pizzas[item.produto];
    if (!produto) continue;
    const tamanho = PRODUTOS.tamanhos[item.tamanho] || PRODUTOS.tamanhos.G;
    // Preço já está armazenado por tamanho (precoP, precoM, precoG)
    const precoBase = produto[`preco${item.tamanho}`] || produto.precoG;
    const valorPizza = precoBase * (item.quantidade || 1);
    let valorBorda = 0;
    if (item.borda && item.borda !== 'tradicional' && item.borda !== 'normal' && item.borda !== 'sem') {
      valorBorda = (PRODUTOS.adicionais.borda_catupiry.preco || 6) * (item.quantidade || 1);
    }
    const subtotal = valorPizza + valorBorda;
    valorPizzas += subtotal;
    itensDetalhados.push({ tamanho: item.tamanho, quantidade: item.quantidade || 1, valorPizza, valorBorda, subtotal });
  }

  let valorBebidas = 0;
  for (const b of p.bebidas) {
    const bebida = PRODUTOS.bebidas[b] || PRODUTOS.bebidas['coca-350'];
    valorBebidas += bebida.preco || 8;
  }

  const subtotal = valorPizzas + valorBebidas;
  const taxaEntrega = p.fase === 'coleta_endereco' || p.fase === 'entrega' ? PRODUTOS.taxaEntrega : 0;
  const total = subtotal + taxaEntrega;

  return {
    itens: itensDetalhados,
    valorPizzas,
    valorBebidas,
    taxaEntrega,
    subtotal,
    total,
  };
}

// =========================================
// VALIDAÇÃO DE PEDIDO
// =========================================

function pedidoValido(memoria) {
  const p = memoria.pedidoAtual;
  if (!p.itens || p.itens.length === 0) return false;
  for (const item of p.itens) {
    if (!item.tamanho || !item.sabores || item.sabores.length === 0) return false;
  }
  if (!p.pagamento) return false;
  return true;
}

function camposFaltando(memoria) {
  const p = memoria.pedidoAtual;
  const faltando = [];

  if (!p.itens || p.itens.length === 0) {
    faltando.push('item');
  } else {
    for (const item of p.itens) {
      if (!item.tamanho) faltando.push('tamanho da pizza');
      if (!item.sabores || item.sabores.length === 0) faltando.push('sabores');
    }
  }

  if (!p.pagamento) faltando.push('forma de pagamento');
  if (p.fase === 'coleta_endereco' && !p.enderecoEntrega) faltando.push('endereço');

  return faltando;
}

// =========================================
// GERAR RESUMO DO PEDIDO
// =========================================

function formatarPreco(valor) {
  return valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function gerarResumo(memoria) {
  const p = memoria.pedidoAtual;
  const total = calcularTotal(memoria);
  const linhas = [];

  if (p.itens.length > 0) {
    linhas.push('*Seu pedido:*');
    for (const item of p.itens) {
      const produto = PRODUTOS.pizzas[item.produto];
      const sabores = Array.isArray(item.sabores) ? item.sabores.join(' + ') : item.produto;
      const bordaTexto = item.borda && item.borda !== 'tradicional' ? ` + borda ${item.borda}` : '';
      linhas.push(`• ${item.quantidade}x ${item.tamanho} ${sabores}${bordaTexto}`);
    }
  }

  if (p.bebidas && p.bebidas.length > 0) {
    linhas.push(`• Bebidas: ${p.bebidas.join(', ')}`);
  }

  if (p.modo) {
    linhas.push(`• Modo: ${p.modo}`);
  }
  if (p.enderecoEntrega) {
    linhas.push(`• Endereço: ${p.enderecoEntrega}`);
  }
  if (p.pagamento) {
    linhas.push(`• Pagamento: ${p.pagamento}`);
  }

  linhas.push('—————————————');
  for (const item of total.itens) {
    const extra = item.valorBorda > 0 ? ` (+ borda ${formatarPreco(item.valorBorda)})` : '';
    linhas.push(`🍕 ${item.quantidade}x ${item.tamanho}${extra} — ${formatarPreco(item.subtotal)}`);
  }
  if (total.valorBebidas > 0) linhas.push(`🥤 Bebidas — ${formatarPreco(total.valorBebidas)}`);
  if (total.taxaEntrega > 0) linhas.push(`🚚 Taxa de entrega — ${formatarPreco(total.taxaEntrega)}`);
  linhas.push(`💰 *TOTAL: ${formatarPreco(total.total)}*`);

  return linhas.join('\n');
}

// =========================================
// FUNÇÃO PRINCIPAL - PROCESSAR MENSAGEM
// =========================================

async function processarMensagem(telefone, mensagem, pushName = '') {
  const memoria = carregarMemoria(telefone);
  memoria.cliente.telefone = telefone;
  if (pushName && !memoria.cliente.nome) memoria.cliente.nome = pushName;

  // Adiciona mensagem do cliente ao histórico
  memoria.historicoConversa.push({ role: 'user', content: mensagem, timestamp: new Date().toISOString() });

  // Monta mensagens para o LLM
  const mensagensLLM = [
    { role: 'system', content: SYSTEM_PROMPT },
    ...memoria.historicoConversa.slice(-20),
    { role: 'user', content: `Estado atual do pedido: ${JSON.stringify(memoria.pedidoAtual)}\nCliente: ${JSON.stringify(memoria.cliente)}` },
  ];

  let respostaTexto = '';
  let dadosExtraidos = null;

  try {
    // Chamada 1: LLM responde ao cliente
    const respostaLLM = await chamarLLMReal(mensagensLLM);
    respostaTexto = typeof respostaLLM === 'string' ? respostaLLM : (respostaLLM.content || '');

    // Chamada 2: Extração de estado dedicada
    dadosExtraidos = await extrairEstado(
      [...memoria.historicoConversa, { role: 'assistant', content: respostaTexto }],
      memoria
    );

    // Aplica dados extraídos
    if (dadosExtraidos) {
      aplicarDados(memoria, dadosExtraidos);
    }

    // Se o pedido está pronto para confirmação, gera resumo com preços
    if (dadosExtraidos && dadosExtraidos.pronto && pedidoValido(memoria)) {
      const resumo = gerarResumo(memoria);
      respostaTexto = `${respostaTexto}\n\n${resumo}\n\nConfirma o pedido? (Sim/Não)`;
      memoria.pedidoAtual.fase = 'revisao';
    }

    // Adiciona resposta ao histórico
    memoria.historicoConversa.push({ role: 'assistant', content: respostaTexto, timestamp: new Date().toISOString() });

    // Limita histórico
    if (memoria.historicoConversa.length > 40) {
      memoria.historicoConversa = memoria.historicoConversa.slice(-40);
    }

    salvarMemoria(telefone, memoria);

    return {
      sucesso: true,
      resposta: respostaTexto,
      memoria,
      pedidoValido: pedidoValido(memoria),
      camposFaltando: camposFaltando(memoria),
      total: dadosExtraidos ? calcularTotal(memoria) : null,
    };
  } catch (erro) {
    console.error('Erro no motor de IA:', erro);
    return {
      sucesso: false,
      resposta: 'Desculpe, tive um problema interno. Pode repetir sua mensagem?',
      memoria,
      erro: erro.message,
    };
  }
}

// =========================================
// CONFIRMAÇÃO DE PEDIDO
// =========================================

async function confirmarPedido(telefone) {
  const memoria = carregarMemoria(telefone);

  if (!pedidoValido(memoria)) {
    return {
      sucesso: false,
      resposta: 'Ainda faltam informações para confirmar. ' + camposFaltando(memoria).join(', '),
      camposFaltando: camposFaltando(memoria),
    };
  }

  const total = calcularTotal(memoria);
  memoria.pedidoAtual.fase = 'confirmado';
  memoria.pedidoAtual.valores = total;
  memoria.historicoPedidos.push({
    pedidoId: Date.now(),
    pedido: { ...memoria.pedidoAtual },
    valores: total,
    status: 'recebido',
    criadoEm: new Date().toISOString(),
  });
  // Limpa carrinho para próximo pedido
  memoria.pedidoAtual = {
    itens: [], sabores: [], tamanho: null, borda: null,
    bebidas: [], observacoes: [], enderecoEntrega: '', pagamento: '', fase: 'coleta',
  };

  salvarMemoria(telefone, memoria);

  return {
    sucesso: true,
    resposta: `✅ *Pedido confirmado!*\n\n${gerarResumo(memoria)}\n\nObrigado pela preferência! Seu pedido está sendo preparado.`,
    pedidoConfirmado: true,
    total,
  };
}

export {
  processarMensagem,
  confirmarPedido,
  carregarMemoria,
  salvarMemoria,
  configurarLLM,
  PRODUTOS,
  calcularTotal,
  pedidoValido,
  camposFaltando,
  gerarResumo,
  memoriaPadrao,
  aplicarDados,
};
