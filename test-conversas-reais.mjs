/**
 * TESTE DE CONVERSAS REAIS - Pizza Flow
 * Simula múltiplos cenários de conversa com o motor de IA via Edge Function
 */

// Este teste legado faz chamadas remotas e pode criar pedidos/conversas.
 // Nunca apontar para produção. Configure apenas um projeto isolado de homologação.
const SUPABASE_URL = process.env.PIZZA_FLOW_TEST_URL;
const ANON_KEY = process.env.PIZZA_FLOW_TEST_ANON_KEY;
const ALLOW_REMOTE_TESTS = process.env.PIZZA_FLOW_ALLOW_REMOTE_TESTS === 'true';

if (!SUPABASE_URL || !ANON_KEY || !ALLOW_REMOTE_TESTS) {
  throw new Error('Teste remoto bloqueado. Configure PIZZA_FLOW_TEST_URL, PIZZA_FLOW_TEST_ANON_KEY e PIZZA_FLOW_ALLOW_REMOTE_TESTS=true em homologação.');
}

const parsedUrl = new URL(SUPABASE_URL);
if (!['https:', 'http:'].includes(parsedUrl.protocol)) {
  throw new Error('PIZZA_FLOW_TEST_URL precisa usar HTTP ou HTTPS.');
}
if (parsedUrl.hostname === 'zazwnxzwfnsetkfzbual.supabase.co') {
  throw new Error('Execução bloqueada: este é o projeto Supabase de produção.');
}
const FUNCTION_URL = new URL('/functions/v1/pizza-flow-whatsapp', parsedUrl).toString();

async function sendMessage(telefone, mensagem, tipo = 'mensagem', pushName = 'Cliente Teste') {
  const res = await fetch(FUNCTION_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'apikey': ANON_KEY,
      'Authorization': 'Bearer ' + ANON_KEY
    },
    body: JSON.stringify({
      tipo: tipo,
      telefone: telefone,
      mensagem: mensagem,
      pushName: pushName
    }),
    signal: AbortSignal.timeout(60000)
  });
  const texto = await res.text();
  if (!res.ok) throw new Error('HTTP ' + res.status + ': ' + texto.substring(0, 300));
  return JSON.parse(texto);
}

async function conversa(nome, mensagens, validador) {
  console.log('\n=== ' + nome + ' ===');
  const telefone = '5511' + String(Math.floor(Math.random() * 90000000 + 10000000));
  let memoria = null;

  for (let i = 0; i < mensagens.length; i++) {
    const msg = mensagens[i];
    console.log('  Cliente: ' + msg);
    try {
      const resultado = await sendMessage(telefone, msg);
      memoria = resultado.memoria;
      console.log('  Pizzaria: ' + (resultado.resposta || '').substring(0, 120));
      if (i < mensagens.length - 1) {
        await new Promise(r => setTimeout(r, 1500));
      }
    } catch (e) {
      console.log('  ERRO: ' + e.message);
      return { nome: nome, sucesso: false, erro: e.message };
    }
  }

  const v = validador ? validador(memoria) : { ok: true, detalhe: '' };
  if (v.ok) {
    console.log('  ✅ PASS - ' + (v.detalhe || ''));
    return { nome: nome, sucesso: true };
  } else {
    console.log('  ❌ FAIL - ' + (v.detalhe || ''));
    return { nome: nome, sucesso: false };
  }
}

async function main() {
  console.log('========================================');
  console.log('TESTE DE CONVERSAS REAIS - PIZZA FLOW');
  console.log('========================================');
  console.log('URL: ' + FUNCTION_URL);
  console.log('');

  let passed = 0;
  let failed = 0;
  const results = [];

  // Teste 1: Saudação simples
  const r1 = await conversa('1. Saudação', [
    'oi',
    'tudo bem?'
  ], (memoria) => ({ ok: memoria.historicoConversa.length >= 2, detalhe: 'respondeu saudação' }));
  results.push(r1); if (r1.sucesso) passed++; else failed++;
  await new Promise(r => setTimeout(r, 2000));

  // Teste 2: Pedido completo de pizza
  const r2 = await conversa('2. Pedido Pizza Calabresa G', [
    'Quero uma pizza grande de calabresa',
    'Não quero bebida',
    'Quero retirar no balcão',
    'Meu nome é Ana Silva',
    'Vou pagar Pix na retirada',
    'Pode fechar o pedido',
    'Sim, confirma'
  ], (memoria) => {
    const p = memoria.pedidoAtual;
    const ok = p.fase === 'confirmed' && p.itens.some(i => i.produto === 'calabresa' && i.tamanho === 'G') && p.modo === 'pickup' && p.pagamento === 'Pix' && memoria.cliente.nome === 'Ana Silva';
    return { ok: ok, detalhe: 'fase:' + p.fase + ' itens:' + p.itens.length + ' modo:' + p.modo + ' pagamento:' + p.pagamento + ' cliente:' + memoria.cliente.nome };
  });
  results.push(r2); if (r2.sucesso) passed++; else failed++;
  await new Promise(r => setTimeout(r, 2000));

  // Teste 3: Pizza + bebida
  const r3 = await conversa('3. Pizza + Bebida', [
    'Quero uma pizza grande de calabresa e uma coca-cola 350ml',
    'Pode fechar',
    'Sim'
  ], (memoria) => {
    const p = memoria.pedidoAtual;
    const ok = p.itens.some(i => i.produto === 'calabresa' && i.tamanho === 'G') && p.bebidas.some(b => b.includes('coca'));
    return { ok: ok, detalhe: 'pizza:' + p.itens.some(i => i.produto === 'calabresa') + ' bebida:' + p.bebidas.some(b => b.includes('coca')) };
  });
  results.push(r3); if (r3.sucesso) passed++; else failed++;
  await new Promise(r => setTimeout(r, 2000));

  // Teste 4: Meio a meio
  const r4 = await conversa('4. Meio a Meio', [
    'Quero uma pizza grande metade calabresa metade marguerita',
    'Pode fechar',
    'Sim'
  ], (memoria) => {
    const p = memoria.pedidoAtual;
    const ok = p.itens.length >= 1;
    return { ok: ok, detalhe: 'itens:' + p.itens.length };
  });
  results.push(r4); if (r4.sucesso) passed++; else failed++;
  await new Promise(r => setTimeout(r, 2000));

  // Teste 5: Troca de sabor
  const r5 = await conversa('5. Troca de Sabor', [
    'Quero uma pizza grande de calabresa',
    'Na verdade mudei de ideia, quero marguerita',
    'Pode fechar',
    'Sim'
  ], (memoria) => {
    const p = memoria.pedidoAtual;
    const ok = p.itens.some(i => i.produto === 'marguerita' && i.tamanho === 'G') && !p.itens.some(i => i.produto === 'calabresa');
    return { ok: ok, detalhe: 'marguerita:' + p.itens.some(i => i.produto === 'marguerita') + ' sem calabresa:' + !p.itens.some(i => i.produto === 'calabresa') };
  });
  results.push(r5); if (r5.sucesso) passed++; else failed++;
  await new Promise(r => setTimeout(r, 2000));

  // Teste 6: Consulta de cardápio
  const r6 = await conversa('6. Consulta Cardápio', [
    'Qual é o cardápio?',
    'Quanto custa uma pizza grande de calabresa?',
    'Vocês aceitam Pix?'
  ], (memoria) => {
    const ok = memoria.historicoConversa.length >= 4;
    return { ok: ok, detalhe: 'respondeu consultas' };
  });
  results.push(r6); if (r6.sucesso) passed++; else failed++;
  await new Promise(r => setTimeout(r, 2000));

  // Teste 7: Dine-in (comer no local)
  const r7 = await conversa('7. Comer no Local', [
    'Quero uma pizza grande de calabresa',
    'Vou comer aqui',
    'Meu nome é João',
    'Pode fechar',
    'Sim'
  ], (memoria) => {
    const p = memoria.pedidoAtual;
    const ok = p.itens.some(i => i.produto === 'calabresa') && p.modo === 'pickup' && memoria.cliente.nome === 'João';
    return { ok: ok, detalhe: 'modo:' + p.modo + ' cliente:' + memoria.cliente.nome };
  });
  results.push(r7); if (r7.sucesso) passed++; else failed++;
  await new Promise(r => setTimeout(r, 2000));

  // Teste 8: Entrega com endereço
  const r8 = await conversa('8. Entrega com Endereço', [
    'Quero uma pizza grande de calabresa',
    'Quero entrega',
    'Meu endereço é Rua das Flores, 123, Centro',
    'Meu nome é Maria',
    'Pago com Pix',
    'Pode fechar',
    'Sim'
  ], (memoria) => {
    const p = memoria.pedidoAtual;
    const ok = p.itens.some(i => i.produto === 'calabresa') && p.modo === 'delivery' && p.enderecoEntrega.includes('Flores') && memoria.cliente.nome === 'Maria' && p.pagamento === 'Pix';
    return { ok: ok, detalhe: 'modo:' + p.modo + ' endereco:' + p.enderecoEntrega + ' cliente:' + memoria.cliente.nome + ' pagamento:' + p.pagamento };
  });
  results.push(r8); if (r8.sucesso) passed++; else failed++;
  await new Promise(r => setTimeout(r, 2000));

  // Teste 9: Sem handoff humano (pede para falar com pessoa)
  const r9 = await conversa('9. Sem Handoff Humano', [
    'Quero falar com uma pessoa'
  ], (memoria) => {
    const ok = !memoria.pedidoAtual.handoff;
    return { ok: ok, detalhe: 'sem handoff: ' + !memoria.pedidoAtual.handoff };
  });
  results.push(r9); if (r9.sucesso) passed++; else failed++;
  await new Promise(r => setTimeout(r, 2000));

  // Teste 10: Recusa pagamento antecipado
  const r10 = await conversa('10. Recusa Pagamento Antecipado', [
    'Posso pagar Pix antecipado?'
  ], (memoria) => {
    const ok = memoria.historicoConversa.length >= 2;
    return { ok: ok, detalhe: 'respondeu sobre pagamento antecipado' };
  });
  results.push(r10); if (r10.sucesso) passed++; else failed++;
  await new Promise(r => setTimeout(r, 2000));

  // Resultado final
  console.log('\n========================================');
  console.log('RESULTADO FINAL: ' + passed + '/' + results.length + ' aprovados');
  console.log('========================================');
  results.forEach(r => console.log('  ' + (r.sucesso ? '✅' : '❌') + ' ' + r.nome));
  console.log('');

  process.exit(failed > 0 ? 1 : 0);
}

main().catch(e => {
  console.error('Erro fatal:', e.message);
  process.exit(1);
});
