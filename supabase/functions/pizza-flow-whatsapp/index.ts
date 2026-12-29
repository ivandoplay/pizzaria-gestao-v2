/**
 * PIZZA FLOW - Edge Function para WhatsApp
 * Motor de IA 100% automático - Metodo Ienvia
 * Versao 3.0.0 - Com catalogo dinamico, fotos da galeria e produtos do banco
 * Negocio: Churrascaria e Pizzaria Boi na Brasa - Sao Jose do Divino Piaui
 */

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

// =========================================
// VARIÁVEIS DE AMBIENTE
// =========================================

const SUPABASE_URL = Deno.env.get('SUPABASE_URL');
const SUPABASE_ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY');
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

const NVIDIA_API_KEY = Deno.env.get('NVIDIA_API_KEY');
const NVIDIA_MODEL = Deno.env.get('NVIDIA_MODEL') || 'nvidia/nemotron-3.5-super-vl-120b-a12b';
const NVIDIA_BASE_URL = Deno.env.get('NVIDIA_BASE_URL') || 'https://integrate.api.nvidia.com/v1';

// =========================================
// CONFIGURACAO DO NEGOCIO
// =========================================

const NEGOCIO = {
  nome: 'Churrascaria e Pizzaria Boi na Brasa',
  localizacao: 'Sao Jose do Divino Piaui',
  tipo: 'Churrascaria e Pizzaria delivery e retirada',
  assistente: 'Atendente Virtual Boi na Brasa',
  tom: 'acolhedor',
  descricao: 'Somos a Churrascaria e Pizzaria Boi na Brasa, localizada em Sao Jose do Divino Piaui. Trabalhamos com pizzas artesanais, churrasco, bebidas e porcoes. Atendemos pelo WhatsApp com carinho e rapidez.',
  termos: 'Entregamos em Sao Jose do Divino Piaui e regiao. Taxa de entrega R$ 5. Pagamento Pix, dinheiro ou cartao na retirada/entrega. Horario: terca a domingo, 18h as 23h.',
  instrucoes: 'Escreva como gente de verdade no WhatsApp. Frases curtas. Uma ideia por mensagem. Nada de corporativês.',
  telefone: '(86) 99999-0000',
  mensagemFotos: 'Aqui estao nossos produtos! voce ja escolheu alguma ou quer ajuda?',
  mensagensProntas: {
    M11: { texto: 'Anotei pizza meio a meio. Quer adicionar alguma bebida?' },
    M13: { texto: 'Adicionei [BEBIDA] por [PRECO]. Quer mais alguma coisa?' },
    M15: { texto: 'Seu carrinho esta vazio. O que voce gostaria de pedir?' },
    M16: { texto: 'Ainda falta: [FALTANDO]. Pode completar?' },
    M17: { texto: 'Desculpe, tive um problema interno. Pode repetir?' },
    M18: { texto: 'Sou atendimento automatico da Boi na Brasa. Posso ajudar com seu pedido.' },
    M19: { texto: 'Qual o endereco de entrega?' },
    M20: { texto: 'Tudo bom, retirada no balcao entao. Qual o seu nome?' },
    M21: { texto: 'Pode ficar aqui mesmo. Qual o seu nome?' },
  },
  skillsHumanizacao: {
    preco: { respostaMelhor: 'Entendo que o preco pode parecer alto, mas nossos produtos sao de qualidade. Quer que eu reserve alguma coisa para voce?' },
    tempo: { respostaMelhor: 'Sai daqui uns 40 minutos, pode confiar. Quer que eu reserve ja?' },
    confianca: { respostaMelhor: 'Somos a Churrascaria e Pizzaria Boi na Brasa, de Sao Jose do Divino Piaui. Voce pode conferir conosco pessoalmente.' },
    comparacao: { respostaMelhor: 'Aqui na Boi na Brasa trabalhamos com carinho e produtos de qualidade. O que voce gostaria de pedir?' },
    adiar: { respostaMelhor: 'Sem problema, fica assim anotado. Quando quiser, e so falar.' },
    local: { respostaMelhor: 'Atendemos Sao Jose do Divino Piaui e regiao. Voce esta por aqui?' },
  },
};

const REGRAS_DE_OURO = [
  'Uma ideia por bloco. Maximo 3 blocos por resposta.',
  'Nunca escreva textao corrido.',
  'Primeira pessoa quando for pessoa fisica ("eu vejo aqui", nao "a empresa verificara").',
  'Escreva a fala, nao a descricao da fala.',
  'Comece pela resposta. Informacao primeiro, enfeite depois.',
  'Zero corporativês. Proibido: prezado, estimado, cordialmente, supracitado.',
  'Zero robo. Proibido: "Como posso ajudar?", "Entendi sua solicitacao", "Processando".',
  'Reflita o vocabulario do cliente.',
  'Numeros do jeito falado ("uns 40 minutos", "R$ 48,90").',
  'Assuma o limite com naturalidade ("essa aqui eu prefiro confirmar com o dono").',
  'Uma pergunta por vez, no fim da mensagem.',
  'Nao repita o que o cliente acabou de dizer.',
  'Regionalize. Use o sotaque e girias do lugar.',
  'Perguntou "voce e um robo?": assuma que e atendimento automatico.',
  'Nunca invente precos, prazos ou promocoes.',
];

const TRAVAS = [
  'Nunca calcular precos sozinha (o sistema faz isso)',
  'Nunca confirmar pedido sem o cliente dizer "sim"',
  'Nunca prometer prazo de entrega exato',
  'Nunca dar desconto fora da tabela',
  'Nunca pedir para falar com humano (voce resolve tudo)',
  'Nunca inventar produto que nao esta no cardapio',
  'Nunca prometer frete gratis se nao estiver na tabela',
  'Nunca coletar CPF/CNPJ sem necessidade',
  'Nunca prometer entrega fora da regiao atendida',
  'Nunca usar negrito, italico ou markdown na resposta',
];

// =========================================
// CLIENTE SUPABASE (com service_role para acessar galeria)
// =========================================

const supabaseAdmin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
});

const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// =========================================
// MEMORIA EM MEMORIA
// =========================================

const memoriaCache = new Map();

function memoriaPadrao(telefone) {
  return {
    telefone,
    cliente: { id: null, nome: '', telefone, endereco: '' },
    pedidoAtual: {
      itens: [],
      bebidas: [],
      observacoes: [],
      enderecoEntrega: '',
      pagamento: '',
      fase: 'coleta', // coleta -> review -> confirmed
    },
    historicoPedidos: [],
    historicoConversa: [],
    clienteCadastrado: false,
    ultimaAtualizacao: new Date().toISOString(),
  };
}

function carregarMemoria(telefone) {
  if (!memoriaCache.has(telefone)) {
    memoriaCache.set(telefone, memoriaPadrao(telefone));
  }
  return memoriaCache.get(telefone);
}

function salvarMemoria(telefone, memoria) {
  memoria.ultimaAtualizacao = new Date().toISOString();
  memoriaCache.set(telefone, memoria);
}

// =========================================
// BUSCA DE PRODUTOS DO BANCO (pf_products)
// =========================================

let produtosCache = null;
let produtosCacheTime = 0;

async function buscarProdutos() {
  const agora = Date.now();
  if (produtosCache && agora - produtosCacheTime < 300000) {
    return produtosCache;
  }

  try {
    const { data, error } = await supabase
      .from('pf_products')
      .select('id, name, category, price, prices, stock, active')
      .eq('active', true)
      .order('category, name');

    if (error || !data) {
      console.error('Erro ao buscar produtos:', error);
      return [];
    }

    const produtos = data.map(p => ({
      id: p.id,
      nome: p.name,
      categoria: p.category,
      preco: p.price,
      precos: p.prices || {},
      estoque: p.stock,
      ativo: p.active,
    }));

    produtosCache = produtos;
    produtosCacheTime = agora;
    return produtos;
  } catch (e) {
    console.error('Erro ao buscar produtos:', e);
    return [];
  }
}

function getPrecoProduto(produto, tamanho) {
  if (produto.precos && produto.precos[tamanho]) {
    return produto.precos[tamanho];
  }
  const multiplicadores = { P: 0.8, M: 1.0, G: 1.25 };
  const mult = multiplicadores[tamanho] || 1.0;
  return Math.round(produto.preco * mult);
}

function buscarProdutoPorNomeOuId(identificador, produtos) {
  const ident = identificador.toLowerCase().trim();
  const porId = produtos.find(p => p.id.toString() === identificador);
  if (porId) return porId;
  return produtos.find(p => 
    p.nome.toLowerCase() === ident || 
    p.nome.toLowerCase().includes(ident) || 
    ident.includes(p.nome.toLowerCase())
  );
}

function buscarProdutosPorCategoria(produtos, categoria) {
  return produtos.filter(p => p.categoria === categoria && p.ativo);
}

// =========================================
// BUSCA DE FOTOS DA GALERIA (pf_gallery_list)
// =========================================

let fotosCache = null;
let fotosCacheTime = 0;

async function buscarFotosGaleria() {
  const agora = Date.now();
  if (fotosCache && agora - fotosCacheTime < 300000) {
    return fotosCache;
  }

  try {
    const { data, error } = await supabaseAdmin
      .schema('private')
      .from('pf_gallery')
      .select('id,mime,data,legend,sort,updated_at')
      .order('sort', { ascending: true })
      .order('id', { ascending: true });

    if (error || !data) {
      console.error('Erro ao buscar galeria:', error);
      return [];
    }

    fotosCache = data.map(f => ({
      id: f.id,
      mime: f.mime,
      data: f.data,
      legenda: f.legend || '',
      sort: f.sort || 0,
      url: f.data ? 'data:' + f.mime + ';base64,' + f.data : null,
    }));

    fotosCacheTime = agora;
    return fotosCache;
  } catch (e) {
    console.error('Erro ao buscar galeria:', e);
    return [];
  }
}

// =========================================
// BUSCA DE MIDIA DO CARDAPIO (pf_menu_media)
// =========================================

let menuMediaCache = null;
let menuMediaCacheTime = 0;

async function buscarMenuMedia() {
  const agora = Date.now();
  if (menuMediaCache && agora - menuMediaCacheTime < 300000) {
    return menuMediaCache;
  }

  try {
    const { data, error } = await supabaseAdmin.rpc('pf_menu_media_get');

    if (error || !data) {
      console.error('Erro ao buscar menu_media:', error);
      return null;
    }

    if (data === null || data === 'null') {
      menuMediaCache = null;
      menuMediaCacheTime = agora;
      return null;
    }

    menuMediaCache = {
      mime: data.mime,
      data: data.data,
      url: data.data ? 'data:' + data.mime + ';base64,' + data.data : null,
    };
    menuMediaCacheTime = agora;
    return menuMediaCache;
  } catch (e) {
    console.error('Erro ao buscar menu_media:', e);
    return null;
  }
}

// =========================================
// PROMPT DO SISTEMA
// =========================================

function construirSistema(memoria, produtos, fotos) {
  const regras = REGRAS_DE_OURO.join('\n- ');
  const locks = TRAVAS.join('\n- ');

  const categorias = {};
  for (const p of produtos) {
    if (!categorias[p.categoria]) categorias[p.categoria] = [];
    categorias[p.categoria].push(p);
  }

  let catalogoTexto = '';
  for (const [cat, prods] of Object.entries(categorias)) {
    catalogoTexto += '\n' + cat.toUpperCase() + ':\n';
    for (const p of prods) {
      if (p.precos && Object.keys(p.precos).length > 0) {
        const precosTexto = Object.entries(p.precos)
          .map(([t, v]) => t + ': R$ ' + (v/100).toFixed(2))
          .join(', ');
        catalogoTexto += '- ' + p.nome + ': ' + precosTexto + '\n';
      } else {
        catalogoTexto += '- ' + p.nome + ': R$ ' + (p.preco/100).toFixed(2) + '\n';
      }
    }
  }

  return NEGOCIO.descricao + '\n\n' +
    NEGOCIO.termos + '\n\n' +
    'Local: ' + NEGOCIO.localizacao + '\n\n' +
    'REGRAS DE OURO:\n- ' + regras + '\n\n' +
    'TRAVAS (NAO FAZER):\n- ' + locks + '\n\n' +
    'CARDAPIO ATUAL:\n' + catalogoTexto + '\n' +
    'Estado atual do pedido: ' + JSON.stringify(memoria.pedidoAtual) + '\n' +
    'Cliente: ' + JSON.stringify(memoria.cliente) + '\n\n' +
    'Responda em portugues do Brasil, como gente de verdade no WhatsApp. ' +
    'Uma ideia por mensagem. Maximo 3 blocos. ' +
    'Sem negrito, italico ou markdown.';
}

// =========================================
// FUNCOES AUXILIARES
// =========================================

function extrairNome(texto) {
  const match = /^(?:meu nome (?:e|é)|me chamo|sou o|sou a|nome(?:\s*(?:é|e|:))?)[ ]+(.+)$/i.exec(texto);
  return match ? match[1].trim().slice(0, 200) : null;
}

function extrairModo(textoLower) {
  if (/retirada|balc[aã]o/.test(textoLower)) return 'pickup';
  if (/entrega|domic[ií]lio/.test(textoLower)) return 'delivery';
  if (/comer aqui|no local|dine\.?in/.test(textoLower)) return 'dine_in';
  return null;
}

function extrairPagamento(textoLower) {
  if (/pix/.test(textoLower)) return 'Pix';
  if (/dinheiro/.test(textoLower)) return 'Dinheiro';
  if (/cart[aã]o/.test(textoLower)) return 'Cartão';
  return null;
}

function detectarObjecao(textoLower) {
  if (/caro|salgado|preço|caro demais/.test(textoLower)) {
    return { tipo: 'preco', resposta: 'Entendo que o preço pode parecer alto, mas nossos produtos são de qualidade. Quer que eu reserve alguma coisa para você?' };
  }
  if (/demora|atraso|rápido|minuto/.test(textoLower)) {
    return { tipo: 'tempo', resposta: 'Sai daqui uns 40 minutos, pode confiar. Quer que eu reserve já?' };
  }
  if (/seguro|golpe|problema|confiança/.test(textoLower)) {
    return { tipo: 'confiança', resposta: 'Somos a Churrascaria e Pizzaria Boi na Brasa, de São José do Divino Piauí. Você pode conferir conosco pessoalmente.' };
  }
  if (/diferença|concorrente|outro/.test(textoLower)) {
    return { tipo: 'comparacao', resposta: 'Aqui na Boi na Brasa trabalhamos com carinho e produtos de qualidade. O que você gostaria de pedir?' };
  }
  if (/pensar|semana|depois/.test(textoLower)) {
    return { tipo: 'adiar', resposta: 'Sem problema, fica assim anotado. Quando quiser, é só falar.' };
  }
  if (/bairro|atende|região|entrega/.test(textoLower)) {
    return { tipo: 'local', resposta: 'Atendemos São José do Divino Piauí e região. Você está por aqui?' };
  }
  return null;
}

function buscarProdutoEmTexto(textoLower, produtos) {
  for (const p of produtos) {
    if (textoLower.includes(p.nome.toLowerCase())) {
      return p;
    }
  }
  return null;
}

function buscarBebidaEmTexto(textoLower, produtos) {
  const bebidas = produtos.filter(p => p.categoria === 'Bebida' && p.ativo);
  for (const b of bebidas) {
    if (textoLower.includes(b.nome.toLowerCase())) {
      return b;
    }
  }
  return null;
}

function detectarTrocaSabor(textoLower) {
  return /na verdade|mudei de ideia|troque|mude/.test(textoLower);
}

function detectarMeioAMeio(textoLower) {
  return /meio a meio|metade.*metade/.test(textoLower);
}

function detectarPodeFechar(textoLower) {
  return /^(?:pode fechar|fechar o pedido|confirmar o pedido|vou fechar|fechar)\b/.test(textoLower);
}

function detectarConfirmação(textoLower) {
  return /^(?:sim|claro|pode ser|beleza|certo|ok|confirmar|confirma|fechar)\b/.test(textoLower) && !/nao|não|cancela|troca|altera/.test(textoLower);
}

function detectarHandoff(textoLower) {
  return /falar com (?:uma )?pessoa|atendente (?:humano|real)|quero falar|atendimento humano/.test(textoLower);
}

// =========================================
// CALCULO DE TOTAL
// =========================================

function calcularTotal(memoria, produtos) {
  const p = memoria.pedidoAtual;
  let valorItens = 0;
  const itensDetalhados = [];

  for (const item of p.itens) {
    const produto = produtos.find(pr => pr.id === item.produto);
    if (!produto) continue;
    const precoUnit = getPrecoProduto(produto, item.tamanho);
    const valorItem = precoUnit * (item.quantidade || 1);
    
    itensDetalhados.push({
      produto: produto.nome,
      produtoId: produto.id,
      tamanho: item.tamanho,
      quantidade: item.quantidade || 1,
      valorUnitario: precoUnit,
      subtotal: valorItem,
      sabores: item.sabores || [],
      borda: item.borda,
    });
    
    valorItens += valorItem;
  }

  let valorBebidas = 0;
  const bebidasDetalhadas = [];
  for (const b of p.bebidas) {
    const bebida = produtos.find(pr => pr.nome === b);
    const preco = bebida ? getPrecoProduto(bebida, 'P') : 800;
    valorBebidas += preco;
    bebidasDetalhadas.push({ bebida: b, preco });
  }

  const subtotal = valorItens + valorBebidas;
  const taxaEntrega = (p.fase === 'coleta_endereco' || p.fase === 'entrega') ? 500 : 0;
  const total = subtotal + taxaEntrega;

  return {
    itens: itensDetalhados,
    bebidas: bebidasDetalhadas,
    valorItens,
    valorBebidas,
    subtotal,
    taxaEntrega,
    total,
  };
}

function pedidoValido(memoria) {
  const p = memoria.pedidoAtual;
  if (!p.itens || p.itens.length === 0) return false;
  for (const item of p.itens) {
    if (!item.sabores || item.sabores.length === 0) return false;
    if (item.tamanho === null || item.tamanho === undefined) continue;
    if (!item.tamanho) return false;
  }
  if (!p.pagamento) return false;
  return true;
}

function camposFaltando(memoria) {
  const p = memoria.pedidoAtual;
  const faltando = [];

  if (!p.itens || p.itens.length === 0) {
    faltando.push('item');
  }

  if (!p.pagamento) faltando.push('forma de pagamento');
  if (p.fase === 'coleta_endereco' && !p.enderecoEntrega) faltando.push('endereço');

  return faltando;
}

function gerarResumo(memoria, produtos) {
  const p = memoria.pedidoAtual;
  const total = calcularTotal(memoria, produtos);
  const linhas = [];

  if (p.itens.length > 0) {
    linhas.push('*Seu pedido:*');
    for (const item of p.itens) {
      const produto = produtos.find(pr => pr.id === item.produto);
      const nome = produto ? produto.nome : item.produto;
      const sabores = Array.isArray(item.sabores) ? item.sabores.join(' + ') : item.produto;
      const bordaTexto = item.borda && item.borda !== 'tradicional' && item.borda !== 'normal' && item.borda !== 'sem' ? ' + borda ' + item.borda : '';
      const tamanhoTexto = item.tamanho ? item.tamanho + ' ' : '';
      linhas.push('• ' + item.quantidade + 'x ' + tamanhoTexto + sabores + bordaTexto);
    }
  }

  if (p.bebidas && p.bebidas.length > 0) {
    linhas.push('• Bebidas: ' + p.bebidas.join(', '));
  }

  if (p.modo) {
    linhas.push('• Modo: ' + p.modo);
  }
  if (p.enderecoEntrega) {
    linhas.push('• Endereço: ' + p.enderecoEntrega);
  }
  if (p.pagamento) {
    linhas.push('• Pagamento: ' + p.pagamento);
  }

  linhas.push('—————————————');
  for (const item of total.itens) {
    const extra = item.valorBorda > 0 ? ' (+ borda R$ ' + item.valorBorda + ')' : '';
    linhas.push('🍕 ' + item.quantidade + 'x ' + item.tamanho + ' ' + item.sabores.join(' + ') + extra + ' — R$ ' + item.subtotal.toFixed(2));
  }
  if (total.valorBebidas > 0) {
    linhas.push('🥤 Bebidas — R$ ' + total.valorBebidas.toFixed(2));
  }
  if (total.taxaEntrega > 0) {
    linhas.push('🚚 Taxa de entrega — R$ ' + total.taxaEntrega.toFixed(2));
  }
  linhas.push('💰 *TOTAL: R$ ' + total.total.toFixed(2) + '*');

  return linhas.join('\n');
}

function gerarCatalogoTexto(produtos) {
  const linhas = [];
  linhas.push('Nosso cardapio da Boi na Brasa:');

  const categorias = {};
  for (const p of produtos) {
    if (!categorias[p.categoria]) categorias[p.categoria] = [];
    categorias[p.categoria].push(p);
  }

  const ordem = ['Pizza', 'Porção', 'Bebida', 'Adicional'];
  const catsOrdenadas = [...ordem, ...Object.keys(categorias).filter(c => !ordem.includes(c))];

  for (const cat of catsOrdenadas) {
    const prods = categorias[cat];
    if (!prods || prods.length === 0) continue;
    linhas.push('\n' + cat.toUpperCase() + ':');
    for (const p of prods) {
      if (p.precos && Object.keys(p.precos).length > 0) {
        const precosTexto = Object.entries(p.precos)
          .map(([t, v]) => t + ': R$ ' + (v/100).toFixed(2))
          .join(', ');
        linhas.push('- ' + p.nome + ': ' + precosTexto);
      } else {
        linhas.push('- ' + p.nome + ': R$ ' + (p.preco/100).toFixed(2));
      }
    }
  }

  linhas.push('\nTaxa de entrega: R$ 5,00');
  linhas.push('Pagamento: Pix, dinheiro ou cartao.');
  linhas.push('Para pedir, me diga o que voce quer, seu endereco e a forma de pagamento.');

  return linhas.join('\n');
}

// =========================================
// CHAMADA LLM (NVIDIA)
// =========================================

async function chamarLLM(mensagens) {
  const resposta = await fetch(`${NVIDIA_BASE_URL}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': 'Bearer ' + NVIDIA_API_KEY,
    },
    body: JSON.stringify({
      model: NVIDIA_MODEL,
      messages: mensagens,
      temperature: 0.7,
      max_tokens: 1000,
    }),
  });

  if (!resposta.ok) {
    const erroTexto = await resposta.text();
    throw new Error('NVIDIA API error: ' + resposta.status + ' ' + erroTexto);
  }

  const dados = await resposta.json();
  return dados.choices?.[0]?.message?.content || '';
}

async function chamarLLMComSistema(sistema, conversa, anexo = null) {
  const mensagens = [
    { role: 'system', content: sistema },
    ...conversa,
  ];
  if (anexo) {
    mensagens.push({ role: 'user', content: '[Anexo anexado: ' + anexo.tipo + ']' });
  }
  return chamarLLM(mensagens);
}

// =========================================
// PROCESSAMENTO DE MENSAGEM - METODO IENVIA
// =========================================

async function processarMensagem(telefone, texto, pushName) {
  const memoria = carregarMemoria(telefone);
  memoria.cliente.telefone = telefone;
  if (pushName && !memoria.cliente.nome) memoria.cliente.nome = pushName;

  memoria.historicoConversa.push({ role: 'user', content: texto, timestamp: new Date().toISOString() });

  const textoLower = texto.toLowerCase().trim();
  const p = memoria.pedidoAtual;

  // Buscar produtos e fotos do banco
  const produtos = await buscarProdutos();
  const fotos = await buscarFotosGaleria();

  // DETECCAO DE PEDIDO DE FOTOS/CARDÁPIO
  if (/card[áa]pio|foto|fotos|ver (?:o |as |as )?(?:pizza|pizzas|comida|comidas)|menu|cardapio|cardápio/.test(textoLower)) {
    const menuMedia = await buscarMenuMedia();
    if (menuMedia && menuMedia.url) {
      memoria.historicoConversa.push({ role: 'assistant', content: NEGOCIO.mensagemFotos + '\n' + gerarCatalogoTexto(produtos), timestamp: new Date().toISOString() });
      salvarMemoria(telefone, memoria);
      return {
        sucesso: true,
        resposta: NEGOCIO.mensagemFotos + '\n' + gerarCatalogoTexto(produtos),
        fotos: [menuMedia.url],
        menuMedia: menuMedia,
        memoria,
        pedidoValido: false,
        camposFaltando: [],
        total: null,
      };
    }
    if (fotos && fotos.length > 0) {
      const fotosBase64 = fotos.map(f => f.url).filter(Boolean);
      memoria.historicoConversa.push({ role: 'assistant', content: NEGOCIO.mensagemFotos + '\n' + gerarCatalogoTexto(produtos), timestamp: new Date().toISOString() });
      salvarMemoria(telefone, memoria);
      return {
        sucesso: true,
        resposta: NEGOCIO.mensagemFotos + '\n' + gerarCatalogoTexto(produtos),
        fotos: fotosBase64,
        memoria,
        pedidoValido: false,
        camposFaltando: [],
        total: null,
      };
    } else {
      const catalogoTexto = gerarCatalogoTexto(produtos);
      memoria.historicoConversa.push({ role: 'assistant', content: catalogoTexto, timestamp: new Date().toISOString() });
      salvarMemoria(telefone, memoria);
      return {
        sucesso: true,
        resposta: catalogoTexto,
        fotos: [],
        memoria,
        pedidoValido: false,
        camposFaltando: [],
        total: null,
      };
    }
  }

  // DETECCAO DE INTENCAO DIRETA
  
  // Handoff
  if (detectarHandoff(textoLower)) {
    const resp = NEGOCIO.mensagensProntas.M18.texto;
    memoria.historicoConversa.push({ role: 'assistant', content: resp, timestamp: new Date().toISOString() });
    salvarMemoria(telefone, memoria);
    return { sucesso: true, resposta: resp, memoria, pedidoValido: pedidoValido(memoria), camposFaltando: camposFaltando(memoria), total: null };
  }

  // Confirmacao de pedido
  if (p.fase === 'revisao' && detectarConfirmação(textoLower)) {
    if (!pedidoValido(memoria)) {
      const faltando = camposFaltando(memoria);
      const resp = NEGOCIO.mensagensProntas.M16.texto.replace('[FALTANDO]', faltando.join(', '));
      memoria.historicoConversa.push({ role: 'assistant', content: resp, timestamp: new Date().toISOString() });
      salvarMemoria(telefone, memoria);
      return { sucesso: true, resposta: resp, memoria, pedidoValido: false, camposFaltando: faltando, total: null };
    }
    const resultado = await confirmarPedido(telefone, produtos);
    return {
      sucesso: resultado.sucesso,
      resposta: resultado.resposta,
      memoria: carregarMemoria(telefone),
      pedidoConfirmado: resultado.pedidoConfirmado,
      total: resultado.total,
    };
  }

  // Recusa de confirmacao
  if (p.fase === 'revisao' && /^(?:nao|não|cancela|troca|altera)\b/.test(textoLower)) {
    p.fase = 'coleta';
    const resp = 'Tudo bem, o que você gostaria de alterar?';
    memoria.historicoConversa.push({ role: 'assistant', content: resp, timestamp: new Date().toISOString() });
    salvarMemoria(telefone, memoria);
    return { sucesso: true, resposta: resp, memoria, pedidoValido: pedidoValido(memoria), camposFaltando: camposFaltando(memoria), total: null };
  }

  // Pode fechar
  if (detectarPodeFechar(textoLower)) {
    if (p.itens.length === 0) {
      const resp = NEGOCIO.mensagensProntas.M15.texto;
      memoria.historicoConversa.push({ role: 'assistant', content: resp, timestamp: new Date().toISOString() });
      salvarMemoria(telefone, memoria);
      return { sucesso: true, resposta: resp, memoria, pedidoValido: false, camposFaltando: ['item'], total: null };
    }
    const faltando = camposFaltando(memoria);
    if (faltando.length > 0) {
      p.fase = 'coleta';
      const resp = NEGOCIO.mensagensProntas.M16.texto.replace('[FALTANDO]', faltando.join(', '));
      memoria.historicoConversa.push({ role: 'assistant', content: resp, timestamp: new Date().toISOString() });
      salvarMemoria(telefone, memoria);
      return { sucesso: true, resposta: resp, memoria, pedidoValido: false, camposFaltando: faltando, total: null };
    }
    const resumo = gerarResumo(memoria, produtos);
    p.fase = 'revisao';
    p.awaiting = 'review';
    const resp = resumo + '\n\nConfirma o pedido? (Sim/Não)';
    memoria.historicoConversa.push({ role: 'assistant', content: resp, timestamp: new Date().toISOString() });
    salvarMemoria(telefone, memoria);
    return { sucesso: true, resposta: resp, memoria, pedidoValido: true, camposFaltando: [], total: calcularTotal(memoria, produtos) };
  }

  // Detecçao de nome do cliente
  const nome = extrairNome(texto);
  if (nome && !memoria.cliente.nome) {
    memoria.cliente.nome = nome;
    salvarMemoria(telefone, memoria);
  }

  // Detecçao de modo de atendimento
  const modo = extrairModo(textoLower);
  if (modo && !p.modo) {
    p.modo = modo;
    if (modo === 'pickup') {
      const resp = NEGOCIO.mensagensProntas.M20.texto;
      memoria.historicoConversa.push({ role: 'assistant', content: resp, timestamp: new Date().toISOString() });
      salvarMemoria(telefone, memoria);
      return { sucesso: true, resposta: resp, memoria, pedidoValido: pedidoValido(memoria), camposFaltando: camposFaltando(memoria), total: null };
    }
    if (modo === 'delivery') {
      const resp = NEGOCIO.mensagensProntas.M19.texto;
      memoria.historicoConversa.push({ role: 'assistant', content: resp, timestamp: new Date().toISOString() });
      salvarMemoria(telefone, memoria);
      return { sucesso: true, resposta: resp, memoria, pedidoValido: pedidoValido(memoria), camposFaltando: camposFaltando(memoria), total: null };
    }
    if (modo === 'dine_in') {
      const resp = NEGOCIO.mensagensProntas.M21.texto;
      memoria.historicoConversa.push({ role: 'assistant', content: resp, timestamp: new Date().toISOString() });
      salvarMemoria(telefone, memoria);
      return { sucesso: true, resposta: resp, memoria, pedidoValido: pedidoValido(memoria), camposFaltando: camposFaltando(memoria), total: null };
    }
  }

  // Detecçao de endereco
  if (!p.enderecoEntrega && /(?:rua|avenida|av\.|travessa|alameda|estrada|rodovia|praça|praca)\s+\S/i.test(texto)) {
    p.enderecoEntrega = texto.replace(/^(?:endere[çc]o|entrega|na|para|em)\s*/i, '').slice(0, 200);
    salvarMemoria(telefone, memoria);
  }

  // Detecçao de metodo de pagamento
  const pagamento = extrairPagamento(textoLower);
  if (pagamento && !p.pagamento) {
    p.pagamento = pagamento;
    salvarMemoria(telefone, memoria);
  }

  // Processar troca de sabor
  const troca = processarTrocaSabor(textoLower, p, memoria, produtos);
  if (troca.trocado) {
    memoria.historicoConversa.push({ role: 'assistant', content: troca.resposta, timestamp: new Date().toISOString() });
    salvarMemoria(telefone, memoria);
    return { sucesso: true, resposta: troca.resposta, memoria, pedidoValido: pedidoValido(memoria), camposFaltando: camposFaltando(memoria), total: null };
  }

  // Processar pizza
  const pizzaResult = processarPizza(texto, textoLower, p, memoria, produtos);
  if (pizzaResult.adicionou) {
    let resposta = '';
    if (pizzaResult.sabor === 'meio a meio') {
      resposta = NEGOCIO.mensagensProntas.M11.texto;
    } else {
      resposta = 'Anotei uma pizza ' + pizzaResult.sabor + ' ' + p.itens[p.itens.length-1].tamanho + '. Quer adicionar alguma bebida?';
    }
    memoria.historicoConversa.push({ role: 'assistant', content: resposta, timestamp: new Date().toISOString() });
    salvarMemoria(telefone, memoria);
    return { sucesso: true, resposta: resposta, memoria, pedidoValido: pedidoValido(memoria), camposFaltando: camposFaltando(memoria), total: null };
  }

  // Processar bebida
  const bebidaResult = processarBebida(textoLower, p, memoria, produtos);
  if (bebidaResult.adicionou) {
    const resp = NEGOCIO.mensagensProntas.M13.texto
      .replace('[BEBIDA]', bebidaResult.bebida)
      .replace('[PREÇO]', bebidaResult.preco);
    memoria.historicoConversa.push({ role: 'assistant', content: resp, timestamp: new Date().toISOString() });
    salvarMemoria(telefone, memoria);
    return { sucesso: true, resposta: resp, memoria, pedidoValido: pedidoValido(memoria), camposFaltando: camposFaltando(memoria), total: null };
  }

  // Processar porcao
  const porcaoResult = processarPorcao(textoLower, p, memoria, produtos);
  if (porcaoResult.adicionou) {
    const resp = 'Anotei ' + porcaoResult.item + '. Quer adicionar alguma bebida?';
    memoria.historicoConversa.push({ role: 'assistant', content: resp, timestamp: new Date().toISOString() });
    salvarMemoria(telefone, memoria);
    return { sucesso: true, resposta: resp, memoria, pedidoValido: pedidoValido(memoria), camposFaltando: camposFaltando(memoria), total: null };
  }

  // Detectar objecao
  const objecao = detectarObjecao(textoLower);
  if (objecao) {
    const skillH = NEGOCIO.skillsHumanizacao[objecao.skillId];
    if (skillH) {
      const resp = skillH.respostaMelhor;
      memoria.historicoConversa.push({ role: 'assistant', content: resp, timestamp: new Date().toISOString() });
      salvarMemoria(telefone, memoria);
      return { sucesso: true, resposta: resp, memoria, pedidoValido: pedidoValido(memoria), camposFaltando: camposFaltando(memoria), total: null };
    }
  }

  // Chamada LLM
  const sistema = construirSistema(memoria, produtos, fotos);
  const mensagensLLM = [
    { role: 'system', content: sistema },
    ...memoria.historicoConversa.slice(-20),
    { role: 'user', content: 'Estado atual do pedido: ' + JSON.stringify(memoria.pedidoAtual) + '\nCliente: ' + JSON.stringify(memoria.cliente) },
  ];

  let respostaTexto = '';

  try {
    const respostaLLM = await chamarLLM(mensagensLLM);
    respostaTexto = typeof respostaLLM === 'string' ? respostaLLM : (respostaLLM.content || '');
    respostaTexto = aplicarRegrasDeOuro(respostaTexto);
  } catch (erro) {
    console.error('Erro no LLM:', erro);
    respostaTexto = NEGOCIO.mensagensProntas.M17.texto;
  }

  memoria.historicoConversa.push({ role: 'assistant', content: respostaTexto, timestamp: new Date().toISOString() });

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
    total: p.itens.length > 0 ? calcularTotal(memoria, produtos) : null,
  };
}

// FUNCOES AUXILIARES DE PROCESSAMENTO

function processarPizza(texto, textoLower, p, memoria, produtos) {
  const produto = buscarProdutoEmTexto(textoLower, produtos.filter(pr => pr.categoria === 'Pizza' && pr.ativo));
  if (!produto) return { adicionou: false };

  let tamanhoEncontrado = 'G';
  if (/grande|G\b/.test(textoLower)) tamanhoEncontrado = 'G';
  else if (/médio|média|M\b/.test(textoLower)) tamanhoEncontrado = 'M';
  else if (/pequena|P\b/.test(textoLower)) tamanhoEncontrado = 'P';

  let quantidade = 1;
  const qtdMatch = textoLower.match(/(\d+)\s*pizza/);
  if (qtdMatch) quantidade = parseInt(qtdMatch[1]);

  const isMeioAMeio = detectarMeioAMeio(textoLower);
  
  if (isMeioAMeio) {
    const sabores = [];
    for (const pr of produtos.filter(pr => pr.categoria === 'Pizza' && pr.ativo)) {
      if (textoLower.includes(pr.nome.toLowerCase())) {
        sabores.push(pr.id);
      }
    }
    if (sabores.length >= 2) {
      p.itens.push({
        produto: sabores[0],
        tamanho: tamanhoEncontrado,
        sabores: sabores,
        borda: null,
        quantidade: quantidade,
      });
      p.fase = 'coleta';
      salvarMemoria(telefone, memoria);
      return { adicionou: true, sabor: 'meio a meio: ' + sabores.map(s => produtos.find(pr => pr.id === s)?.nome).join(' + ') };
    }
  } else {
    p.itens.push({
      produto: produto.id,
      tamanho: tamanhoEncontrado,
      sabores: [produto.id],
      borda: null,
      quantidade: quantidade,
    });
    p.fase = 'coleta';
    salvarMemoria(telefone, memoria);
    return { adicionou: true, sabor: produto.nome };
  }
  return { adicionou: false };
}

function processarBebida(textoLower, p, memoria, produtos) {
  const bebidas = produtos.filter(pr => pr.categoria === 'Bebida' && pr.ativo);
  for (const b of bebidas) {
    const nome = b.nome.toLowerCase();
    if (textoLower.includes(nome) && !p.bebidas.includes(b.id)) {
      p.bebidas.push(b.id);
      salvarMemoria(telefone, memoria);
      return { adicionou: true, bebida: b.nome, preco: getPrecoProduto(b, 'P') };
    }
  }
  return { adicionou: false };
}

function processarPorcao(textoLower, p, memoria, produtos) {
  const porcoes = produtos.filter(pr => pr.categoria === 'Porção' && pr.ativo);
  for (const po of porcoes) {
    const nome = po.nome.toLowerCase();
    if (textoLower.includes(nome) && !p.itens.some(i => i.produto === po.id)) {
      p.itens.push({
        produto: po.id,
        tamanho: null,
        sabores: [po.id],
        borda: null,
        quantidade: 1,
      });
      p.fase = 'coleta';
      salvarMemoria(telefone, memoria);
      return { adicionou: true, item: po.nome };
    }
  }
  return { adicionou: false };
}

function processarTrocaSabor(textoLower, p, memoria, produtos) {
  if (p.itens.length > 0 && detectarTrocaSabor(textoLower) && !/bebida|coca|refrigerante/.test(textoLower)) {
    const produto = buscarProdutoEmTexto(textoLower, produtos.filter(pr => pr.categoria === 'Pizza' && pr.ativo));
    if (produto) {
      p.itens = [{
        produto: produto.id,
        tamanho: p.itens[0]?.tamanho || 'G',
        sabores: [produto.id],
        borda: null,
        quantidade: 1,
      }];
      p.fase = 'coleta';
      p.quote = null;
      salvarMemoria(telefone, memoria);
      const resp = 'Trocado! Agora é ' + produto.nome + '.';
      return { trocado: true, sabor: produto.nome, resposta: resp };
    }
  }
  return { trocado: false };
}

async function confirmarPedido(telefone, produtos) {
  const memoria = carregarMemoria(telefone);

  if (!pedidoValido(memoria)) {
    return {
      sucesso: false,
      resposta: 'Ainda faltam informações para confirmar. ' + camposFaltando(memoria).join(', '),
      camposFaltando: camposFaltando(memoria),
    };
  }

  const total = calcularTotal(memoria, produtos);
  memoria.pedidoAtual.fase = 'confirmado';
  memoria.pedidoAtual.valores = total;
  memoria.historicoPedidos.push({
    pedidoId: Date.now(),
    pedido: { ...memoria.pedidoAtual },
    valores: total,
    status: 'recebido',
    criadoEm: new Date().toISOString(),
  });
  memoria.pedidoAtual = {
    itens: [], sabores: [], tamanho: null, borda: null,
    bebidas: [], observacoes: [], enderecoEntrega: '', pagamento: '', fase: 'coleta',
  };

  await salvarMemoria(telefone, memoria);

  return {
    sucesso: true,
    resposta: '✅ Pedido confirmado!\n\n' + gerarResumo(memoria, produtos) + '\n\nObrigado pela preferência! Seu pedido está sendo preparado.',
    pedidoConfirmado: true,
    total,
  };
}

// ANALISE DE IMAGEM

async function analisarImagem(base64Image) {
  try {
    const resposta = await fetch(`${NVIDIA_BASE_URL}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + NVIDIA_API_KEY,
      },
      body: JSON.stringify({
        model: NVIDIA_MODEL,
        messages: [
          {
            role: 'user',
            content: [
              {
                type: 'text',
                text: 'Analise esta imagem de comida/pizza. Identifique: tipos de pizza, sabores, bebidas, tamanhos e quaisquer outros itens. Responda em português, de forma simples e direta. Se não tiver certeza, diga que não conseguiu identificar claramente.'
              },
              {
                type: 'image_url',
                image_url: { url: base64Image }
              }
            ]
          }
        ],
        temperature: 0.7,
        max_tokens: 500,
      }),
    });

    if (!resposta.ok) {
      const erroTexto = await resposta.text();
      throw new Error('NVIDIA Vision API error: ' + resposta.status + ' ' + erroTexto);
    }

    const dados = await resposta.json();
    return dados.choices?.[0]?.message?.content || 'Não consegui analisar a imagem.';
  } catch (erro) {
    console.error('Erro na análise de imagem:', erro);
    return 'Desculpe, não consegui analisar a imagem. Pode tentar novamente?';
  }
}

// SERVE

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const { tipo, telefone, mensagem, pushName, idMensagem } = await req.json();

    if (!telefone || !mensagem) {
      return new Response(
        JSON.stringify({ erro: 'telefone e mensagem são obrigatórios' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const telNormalizado = String(telefone).replace(/\D/g, '');

    if (tipo === 'foto' && mensagem) {
      const analise = await analisarImagem(mensagem);
      return new Response(
        JSON.stringify({
          sucesso: true,
          resposta: analise,
          analiseImagem: true,
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    if (tipo === 'confirmar_pedido' || (mensagem.toLowerCase().trim() === 'sim' && mensagem.trim().length <= 10)) {
      const resultado = await confirmarPedido(telNormalizado);
      return new Response(
        JSON.stringify({
          sucesso: resultado.sucesso,
          resposta: resultado.resposta,
          pedidoConfirmado: resultado.pedidoConfirmado,
          total: resultado.total,
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const resultado = await processarMensagem(telNormalizado, mensagem, pushName);

    try {
      const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
      await supabase.from('conversas_whatsapp').insert({
        telefone: telNormalizado,
        mensagem_cliente: mensagem,
        resposta_atendente: resultado.resposta,
        id_mensagem: idMensagem,
        criado_em: new Date().toISOString(),
      });
    } catch (e) {
      console.error('Erro ao salvar conversa:', e.message);
    }

    return new Response(
      JSON.stringify({
        sucesso: resultado.sucesso,
        resposta: resultado.resposta,
        fotos: resultado.fotos || null,
        pedidoValido: resultado.pedidoValido,
        camposFaltando: resultado.camposFaltando,
        total: resultado.total,
        memoria: resultado.memoria,
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (erro) {
    console.error('Erro na Edge Function:', erro);
    return new Response(
      JSON.stringify({
        sucesso: false,
        resposta: 'Desculpe, tive um problema interno. Pode repetir?',
        erro: erro.message,
      }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});