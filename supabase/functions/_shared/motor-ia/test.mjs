/**
 * TESTE DE FUNÇÕES PURAS - MOTOR DE IA V2.0.0
 * Testa cálculos, validações e aplicação de dados sem depender do LLM
 */

import {
  PRODUTOS,
  calcularTotal,
  pedidoValido,
  camposFaltando,
  aplicarDados,
  gerarResumo,
  memoriaPadrao,
} from './index.js';

let passed = 0;
let failed = 0;
const results = [];

function testar(nome, fn) {
  try {
    fn();
    passed++;
    results.push(`✅ ${nome}`);
    console.log(`  PASS: ${nome}`);
  } catch (e) {
    failed++;
    results.push(`❌ ${nome}: ${e.message}`);
    console.log(`  FAIL: ${nome} - ${e.message}`);
  }
}

// Teste 1: PRODUTOS tem dados
testar('PRODUTOS carregados', () => {
  if (!PRODUTOS.pizzas.calabresa) throw new Error('Calabresa não encontrada');
  if (PRODUTOS.pizzas.calabresa.precoG !== 48) throw new Error('Preço errado');
  console.log(`    Calabresa G: R$ ${PRODUTOS.pizzas.calabresa.precoG}`);
});

// Teste 2: calcularTotal - Calabresa G
testar('Calcular total - Calabresa G', () => {
  const m = memoriaPadrao('5511999990001');
  m.pedidoAtual.itens.push({ produto: 'calabresa', tamanho: 'G', sabores: ['calabresa'], borda: null, quantidade: 1 });
  m.pedidoAtual.pagamento = 'Pix';
  const total = calcularTotal(m);
  if (total.total !== 48) throw new Error(`Esperado 48, obteve ${total.total}`);
  console.log(`    Total: R$ ${total.total}`);
});

// Teste 3: calcularTotal - Calabresa G + Coca 350ml
testar('Calcular total - Pizza + Bebida', () => {
  const m = memoriaPadrao('5511999990002');
  m.pedidoAtual.itens.push({ produto: 'calabresa', tamanho: 'G', sabores: ['calabresa'], borda: null, quantidade: 1 });
  m.pedidoAtual.bebidas.push('coca-350');
  m.pedidoAtual.pagamento = 'Pix';
  const total = calcularTotal(m);
  if (total.total !== 56) throw new Error(`Esperado 56, obteve ${total.total}`);
  console.log(`    Total: R$ ${total.total}`);
});

// Teste 4: pedidoValido - pedido completo
testar('Pedido válido - completo', () => {
  const m = memoriaPadrao('5511999990003');
  m.pedidoAtual.itens.push({ produto: 'calabresa', tamanho: 'G', sabores: ['calabresa'], borda: null, quantidade: 1 });
  m.pedidoAtual.pagamento = 'Pix';
  if (!pedidoValido(m)) throw new Error('Pedido deveria ser válido');
  console.log('    Pedido válido: sim');
});

// Teste 5: pedidoValido - sem pagamento
testar('Pedido inválido - sem pagamento', () => {
  const m = memoriaPadrao('5511999990004');
  m.pedidoAtual.itens.push({ produto: 'calabresa', tamanho: 'G', sabores: ['calabresa'], borda: null, quantidade: 1 });
  if (pedidoValido(m)) throw new Error('Pedido não deveria ser válido sem pagamento');
  console.log('    Pedido válido: não (sem pagamento)');
});

// Teste 6: pedidoValido - sem itens
testar('Pedido inválido - sem itens', () => {
  const m = memoriaPadrao('5511999990005');
  m.pedidoAtual.pagamento = 'Pix';
  if (pedidoValido(m)) throw new Error('Pedido não deveria ser válido sem itens');
  console.log('    Pedido válido: não (sem itens)');
});

// Teste 7: camposFaltando
testar('Campos faltando', () => {
  const m = memoriaPadrao('5511999990006');
  m.pedidoAtual.itens.push({ produto: 'calabresa', tamanho: null, sabores: [], borda: null, quantidade: 1 });
  const faltando = camposFaltando(m);
  if (!faltando.includes('tamanho da pizza')) throw new Error('Deveria faltar tamanho');
  if (!faltando.includes('sabores')) throw new Error('Deveria faltar sabores');
  if (!faltando.includes('forma de pagamento')) throw new Error('Deveria faltar pagamento');
  console.log(`    Faltando: ${faltando.join(', ')}`);
});

// Teste 8: aplicarDados - cliente
testar('Aplicar dados - cliente', () => {
  const m = memoriaPadrao('5511999990007');
  const dados = { cliente: { nome: 'João Silva', endereco: 'Rua X, 123' } };
  aplicarDados(m, dados);
  if (m.cliente.nome !== 'João Silva') throw new Error('Nome não aplicado');
  if (m.cliente.endereco !== 'Rua X, 123') throw new Error('Endereço não aplicado');
  console.log(`    Cliente: ${m.cliente.nome}, ${m.cliente.endereco}`);
});

// Teste 9: aplicarDados - pagamento
testar('Aplicar dados - pagamento', () => {
  const m = memoriaPadrao('5511999990008');
  const dados = { pedido: { pagamento: 'Pix' } };
  aplicarDados(m, dados);
  if (m.pedidoAtual.pagamento !== 'Pix') throw new Error('Pagamento não aplicado');
  console.log(`    Pagamento: ${m.pedidoAtual.pagamento}`);
});

// Teste 10: aplicarDados - itens
testar('Aplicar dados - itens', () => {
  const m = memoriaPadrao('5511999990009');
  const dados = { pedido: { itens: [{ produto: 'calabresa', tamanho: 'G', sabores: ['calabresa'], borda: null, quantidade: 2 }] } };
  aplicarDados(m, dados);
  if (m.pedidoAtual.itens.length !== 1) throw new Error('Deveria ter 1 item');
  if (m.pedidoAtual.itens[0].quantidade !== 2) throw new Error('Quantidade deveria ser 2');
  console.log(`    Itens: ${m.pedidoAtual.itens.length}, Qtd: ${m.pedidoAtual.itens[0].quantidade}`);
});

// Teste 11: gerarResumo
testar('Gerar resumo', () => {
  const m = memoriaPadrao('5511999990010');
  m.pedidoAtual.itens.push({ produto: 'calabresa', tamanho: 'G', sabores: ['calabresa'], borda: null, quantidade: 1 });
  m.pedidoAtual.pagamento = 'Pix';
  const resumo = gerarResumo(m);
  if (!resumo.toLowerCase().includes('calabresa')) throw new Error('Resumo deveria conter calabresa');
  if (!resumo.includes('48,00')) throw new Error('Resumo deveria conter preço R$ 48,00');
  console.log(`    Resumo contém preço e produto: sim`);
});

// Teste 12: Meio a meio
testar('Meio a meio', () => {
  const m = memoriaPadrao('5511999990011');
  m.pedidoAtual.itens.push({ produto: 'calabresa', tamanho: 'G', sabores: ['calabresa', 'marguerita'], borda: null, quantidade: 1 });
  m.pedidoAtual.pagamento = 'Pix';
  const total = calcularTotal(m);
  if (!pedidoValido(m)) throw new Error('Meio a meio deveria ser válido');
  console.log(`    Meio a meio válido: sim, Total: R$ ${total.total}`);
});

// Resultado final
console.log('\n' + '='.repeat(60));
console.log(`RESULTADO FINAL: ${passed}/${passed + failed} aprovados`);
console.log('='.repeat(60));
results.forEach(r => console.log(r));
process.exit(failed > 0 ? 1 : 0);
