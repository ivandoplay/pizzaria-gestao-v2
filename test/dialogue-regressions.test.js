import test from "node:test";
import assert from "node:assert/strict";
import {seed,catalogItem} from "../supabase/functions/_shared/core.js";
import {applyOperations} from "../supabase/functions/_shared/agent.js";
import {cartTurnLegacyForTests as cartTurn} from "../supabase/functions/_shared/cart.js";
import {recentDialogue,groundedInformation} from "../supabase/functions/_shared/conversation.js";
const state=seed(),cfg={provider:"gemini",agent_ops:true,emoji:false,test_mode:false},env={};
const noFetch=async()=>{throw Error("unexpected provider")};
const turn=(cart,text,settings=cfg)=>cartTurn(state,cart,text,settings,env,noFetch);
const run=async(msgs,settings=cfg)=>{let r={cart:null};for(const m of msgs)r=await turn(r.cart,m,settings);return r};
test("completed orders create a hard boundary for the next order's model context",()=>{
 const confirmations=[
  "*Pedido #431 confirmado!*\n\nTotal: R$ 48,00\nSeu pedido foi enviado para a fila da cozinha.",
  "Sua simulação já foi confirmada. Nenhum pedido real foi enviado.",
  "Seu pedido #431 já está confirmado. Para outro pedido, envie Novo pedido."
 ];
 for(const confirmation of confirmations){
  const history=[
   {role:"customer",text:"Quero uma pizza grande de calabresa"},
   {role:"assistant",text:"Anotei a pizza grande de calabresa."},
   {role:"customer",text:"Meu nome é Ana Teste"},
   {role:"assistant",text:confirmation},
   {role:"customer",text:"Quero outra pizza média de portuguesa"},
   {role:"assistant",text:"Qual sabor você deseja?"},
  ];
  const context=JSON.stringify(recentDialogue(history));
  assert.doesNotMatch(context,/calabresa|Ana Teste/);
  assert.match(context,/portuguesa|Qual sabor/);
 }
});

test("history redaction keeps the pending question and removes duplicated consecutive text",()=>{
 const r=recentDialogue([{role:"assistant",text:"Endereço: Rua Fictícia 123\nPosso confirmar esse pedido?"},{role:"customer",text:"Meu telefone é (11) 99999-1234"},{role:"assistant",text:"Qual tamanho?"},{role:"assistant",text:"Qual tamanho?"}]);
 assert.match(r[0].text,/Posso confirmar/);assert.doesNotMatch(JSON.stringify(r),/Fictícia|99999/);assert.equal(r.at(-1).text,"Qual tamanho?");
});
test("informational queries do not consume pending size choice",async()=>{
 const start=await run(["Quero uma pizza calabresa"]);
 assert.equal(start.cart.awaiting,"size");
 const q=await turn(start.cart,"Aceitam Pix?");
 assert.equal(q.cart.awaiting,"size");
 assert.match(q.reply,/Pix/);assert.doesNotMatch(q.reply,/Qual tamanho/);
 const after=await turn(q.cart,"Grande");assert.equal(after.cart.items[0].size,"G");
});
test("catalog browsing disarms old quote without changing cart",async()=>{
 const start=await run(["Quero uma pizza grande de calabresa","Não","Retirada","Ana","Pix"]);
 assert.equal(start.cart.phase,"review");const before=JSON.stringify(start.cart.items);
 for(const text of ["Cardápio","Quais sabores vocês têm?","Quanto custa calabresa?","Aceitam cartão?"]){
  const q=await turn(start.cart,text);assert.equal(q.cart.awaiting,"",text);assert.equal(JSON.stringify(q.cart.items),before,text);
  const r=await turn(q.cart,"Sim");assert.equal(r.cart.phase,"review",text);assert.match(r.reply,/Posso confirmar/);
 }
});
test("an interrupted remembered address requires a new explicit address",async()=>{
 const settings={...cfg,customerMemory:{customer:"Ana",address:"Rua Fictícia 123",zone:"Centro"}};
 const start=await run(["Quero uma pizza grande de calabresa","Não","Entrega"],settings);
 assert.equal(start.cart.awaiting,"savedAddress");
 const q=await turn(start.cart,"Aceitam Pix?",settings);
 assert.equal(q.cart.awaiting,"address");assert.equal(q.cart.address,"");
 const after=await turn(q.cart,"Sim",settings);assert.equal(after.cart.address,"");
});
test("open-ended questions are not accepted as the customer name",async()=>{
 const start=await run(["Quero uma pizza grande de calabresa","Não","Retirada"]);
 assert.equal(start.cart.awaiting,"name");
 const q=await turn(start.cart,"Quanto tempo demora?");
 assert.equal(q.cart.customer,"");assert.match(q.reply,/prazo/i);
});
test("grounded payment and schedule answers handle colloquial phrasing",()=>{
 assert.match(groundedInformation(state,"Posso pagar no Pix?",cfg),/entrega ou na retirada/);
 assert.match(groundedInformation(state,"Vocês estão abertos?",cfg),/horários/);
});
test("denial of one flavor in a mixed pizza does not remove the entire line",async()=>{
 const start=await run(["Quero uma pizza grande de calabresa e quatro queijos"]);
 assert.equal(start.cart.items[0].flavors.length,2);
 const q=await turn(start.cart,"Não pedi calabresa");
 assert.equal(q.cart.items.length,1);assert.equal(q.cart.items[0].flavors.length,2);
 assert.match(q.reply,/Mantive os itens/);
});

test("natural volume choice uses current drink context without provider",async()=>{
 for(const reply of ["a de 2 litros","quero a de 2 litros","vou querer a de 350 ml, é a mais barata né?"]){
  const start=await run(["Quero uma Coca-Cola"]);const r=await turn(start.cart,reply);
  assert.equal(r.cart.items.length,1,reply);assert.equal(r.cart.items[0].product,reply.includes("350")?6:10);assert.equal(r.cart.awaiting,"mode");
 }
});
test("natural pickup phrases are accepted without provider",async()=>{
 for(const msg of ["vai ser pra retirar","vou retirar no balcão","Vai ser para retirada no balcão.","quero retirar mesmo"]){
  const start=await run(["Quero uma pizza grande de calabresa"]);const r=await turn(start.cart,msg);assert.equal(r.cart.mode,"pickup",msg);assert.equal(r.cart.awaiting,"name");
 }
});
test("compound checkout keeps order and resolves explicitly supplied fields",async()=>{
 const start=await run(["Quero uma pizza grande de calabresa"]);
 const r=await turn(start.cart,"Não, obrigada. Quero retirar no balcão, nome Ana Teste, e pagar Pix na retirada.");
 assert.equal(r.cart.phase,"review");assert.equal(r.cart.customer,"Ana Teste");assert.equal(r.cart.method,"Pix");assert.equal(r.cart.items.length,1);assert.equal(r.cart.quote.total,4800);
});
test("greeting plus order and payment question preserves both requested flavors",async()=>{
 const start=await turn(null,"Oi! Quero uma pizza de calabresa e quatro queijos. Aceita Pix?");
 assert.equal(start.cart.items.length,1);assert.deepEqual(start.cart.items[0].flavors,[1,5]);assert.equal(start.cart.awaiting,"size");assert.match(start.reply,/Pix/);
 const r=await turn(start.cart,"Média, por favor. Não quero bebida, é para retirar. Meu nome é Ana Teste e pago Pix na retirada.");
 assert.equal(r.cart.phase,"review");assert.equal(r.cart.items[0].size,"M");assert.equal(r.cart.quote.total,4900);
});
test("compound full message cannot accidentally confirm and contradictory modes are not applied",async()=>{
 const start=await run(["Quero uma pizza grande de calabresa"]);
 const r=await turn(start.cart,"Retirada. Entrega. Meu nome é Ana Teste.");
 assert.notEqual(r.cart.phase,"confirmed");assert.equal(r.cart.mode,"");
});

test("a compound drink choice and pizza request add both explicit items",async()=>{
 const start=await run(["Quero uma Coca-Cola"]);
 const r=await turn(start.cart,"Vou querer a de 350 ml e uma pizza grande de calabresa");
 assert.equal(r.cart.pendingDrink,false);
 assert.equal(r.cart.items.length,2);
 assert.ok(r.cart.items.some(x=>x.product===6),"must add the selected 350 ml Coca-Cola");
 assert.ok(r.cart.items.some(x=>x.product===1&&x.size==="G"),"must add the large calabresa pizza");
});

test("combined hours and payment question answers both topics",async()=>{
 const messages=["Entendi. E vocês funcionam até que horas? Também queria saber se aceitam Pix.","Pois é, mas você não respondeu minha pergunta. Até que horas vocês funcionam e aceitam Pix?","Poxa, mas é só me responder o horário de fechamento e se aceitam Pix, por favor."];
 for(const msg of messages){const r=await turn(null,msg);assert.match(r.reply,/hor[aá]rio/i,msg);assert.match(r.reply,/Pix/i,msg);assert.equal(r.cart.items.length,0);}
});
test("paying on pickup is not a business-hours inquiry",async()=>{
 const r=await turn(null,"Entendi, então não tem como pagar adiantado? E se eu quiser pagar no Pix na hora que eu for retirar, pode ser?");
 assert.match(r.reply,/Pix.*retirada/i);assert.doesNotMatch(r.reply,/hor[aá]rio/i);assert.equal(r.cart.items.length,0);
});
test("payment and schedule information do not swallow an explicit purchase",()=>{
 assert.equal(groundedInformation(state,"Quero uma pizza grande de calabresa e aceitam Pix?",cfg),null);
});

test("informational closure does not restart the sales funnel",async()=>{
 const start=await turn(null,"Aceita Pix?");
 const r=await turn(start.cart,"Ótimo, obrigado!");
 assert.match(r.reply,/Por nada/);assert.equal(r.cart.items.length,0);
 const q=await turn(r.cart,"Valeu! Só queria saber sobre o Pix mesmo, não quero pedir nada agora. Até mais!");
 assert.equal(q.silent,true);
});
test("courtesy does not discard an explicit new purchase or pending cart",async()=>{
 const start=await turn(null,"Aceita Pix?");
 const r=await turn(start.cart,"Obrigado! Quero uma pizza grande de calabresa");
 assert.ok(!r.silent);
 const open=await run(["Quero uma pizza grande de calabresa"]);
 const q=await turn(open.cart,"Valeu!");
 assert.ok(!q.silent);assert.equal(q.cart.items.length,1);
});

const pickup=["Quero uma pizza grande de calabresa","Não, obrigado. Só a pizza mesmo.","Retirada no balcão, por favor."];
test("name and payment in the same turn keep the original cart and require confirmation",async()=>{
 for (const msg of ["É Ana Teste. Vou pagar no Pix na retirada, tá?","Ana Teste. Vou pagar no Pix na retirada, tá?"]){
  const r=await run([...pickup,msg]);
  assert.equal(r.cart.customer,"Ana Teste");assert.equal(r.cart.method,"Pix");
  assert.equal(r.cart.quote.total,4800);assert.equal(r.cart.phase,"review");
  const q=await turn(r.cart,"Sim, está certinho. Pode confirmar.");
  assert.equal(q.cart.phase,"review");assert.match(q.reply,/apenas/);
  assert.equal((await turn(q.cart,"Sim")).cart.phase,"confirmed");
 }
});
test("interrogative Pix is not a payment choice",async()=>{
 const r=await run([...pickup,"Ana Teste.","Posso pagar no Pix na retirada?"]);
 assert.notEqual(r.cart.awaiting,"method");assert.ok(!r.cart.method);
 const q=await turn(r.cart,"Vou pagar no Pix na retirada mesmo.");
 assert.equal(q.cart.method,"Pix");assert.equal(q.cart.phase,"review");
});
test("natural flavor repairs preserve the existing line and reprice",async()=>{
 const before=await run([pickup[0]]);
 for(const msg of ["Na verdade, troca a de calabresa por uma Margherita, por favor.","Opa, muda não. Quero Margherita grande, não calabresa."]){
  const q=await turn(before.cart,msg);
  assert.equal(q.cart.items.length,1);assert.equal(q.cart.items[0].lineId,before.cart.items[0].lineId);
  assert.deepEqual(q.cart.items[0].flavors,[2]);
  const no=await turn(q.cart,"Não, obrigado. Sem bebida mesmo.");
  assert.equal(no.cart.awaiting,"mode");
 }
});
test("a price question cannot replace the rejected flavor",async()=>{
 const start=await run([pickup[0],"Não pedi calabresa"]);
 const ask=await turn(start.cart,"Tem Margherita?");
 assert.deepEqual(ask.cart.items[0].flavors,[1]);assert.ok(ask.cart.correction);
 assert.deepEqual((await turn(ask.cart,"Margherita")).cart.items[0].flavors,[2]);
});
test("duplicated flavor prompts for ordinal before editing a single pizza",async()=>{
 const start=await run([pickup[0],"Adiciona uma pizza média de calabresa","Não pedi calabresa"]);
 assert.equal(start.cart.needsReview,true);
 const invalid=await turn(start.cart,"Sim");assert.ok(invalid.cart.needsReview);
 const pick=await turn(invalid.cart,"A segunda");assert.ok(pick.cart.correction);
 const r=await turn(pick.cart,"Margherita");
 assert.ok(!r.cart.needsReview&&!r.cart.correction);assert.deepEqual(r.cart.items.map(x=>x.flavors),[[1],[2]]);
});
test("volume, pickup and card accept polite suffixes without a model",async()=>{
 const q=await run(["Quero uma Coca-Cola","Vou querer a de 350 ml, por favor.","Retirada no balcão, por favor.","Ana Teste.","Cartão, por favor."]);
 assert.equal(q.cart.phase,"review");assert.equal(q.cart.method,"Cartão");assert.equal(q.cart.quote.total,800);
});
test("a colloquial opening after an information request captures both halves without a provider",async()=>{
 for(const msg of ["Beleza. Queria uma pizza média metade calabresa e metade quatro queijos.","Oi, gostaria de pedir uma pizza média, sendo metade calabresa e metade quatro queijos, por favor.","Beleza. Queria uma pizza média de calabresa com quatro queijos, pode ser?"]){
  const r=await run(["Oi, aceita Pix?",msg]);
  assert.equal(r.cart.items.length,1,msg);assert.deepEqual(r.cart.items[0].flavors,[1,5]);assert.equal(r.cart.items[0].size,"M");
  assert.equal(r.cart.awaiting,"upsell");assert.ok(!r.cart.method);
 }
});


test("model-style flavor edit changes only the target pizza and preserves its drink",()=>{
 const cart={items:[
  {lineId:"i1",product:1,qty:1,size:"G",flavors:[1],extras:[],note:""},
  {lineId:"i2",product:6,qty:1,size:null,note:""}
 ],nextLine:3};
 const message="Troque a calabresa por Margherita, mantendo o tamanho e a bebida.";
 const result=applyOperations(state,cart,message,{intent:"update",ops:[
  {op:"edit",lineId:"i1",fields:{flavors:[2]},evidence:"Troque a calabresa por Margherita"}
 ]});
 assert.deepEqual(result.items.map(x=>x.product),[2,6]);
 assert.deepEqual(result.items[0].flavors,[2]);
 assert.equal(result.items[0].size,"G");
 assert.equal(result.items[1].qty,1);
 assert.equal(catalogItem(state,result.items[0]).price+catalogItem(state,result.items[1]).price,6800);
 assert.equal(cart.items[0].product,1);
});


test("reported three-turn conversation lists actual pizza flavors and sizes without any provider",async()=>{
 const a=await turn(null,"o");assert.match(a.reply,/^Oi!/);assert.equal(a.cart.items.length,0);
 const b=await turn(a.cart,"quais as pizzas que tem??");
 assert.match(b.reply,/Sabores de pizza/);assert.match(b.reply,/Calabresa/);assert.match(b.reply,/Quatro queijos/);assert.equal(b.cart.items.length,0);assert.ok(!b.fallback);
 const c=await turn(b.cart,"quais os tamanhos de pizza");
 for(const size of ["Pequena","Média","Grande"])assert.ok(c.reply.includes(size),c.reply);
 assert.equal(c.cart.awaiting,"menuSize");assert.equal(c.cart.items.length,0);
 const d=await turn(c.cart,"Grande");assert.match(d.reply,/Calabresa.*48,00/);assert.equal(d.cart.items.length,0);
});
test("catalog queries tolerate informal phrasing and preserve checkout slots",async()=>{
 const a=await run(["Quero uma pizza de calabresa"]);
 for(const text of ["quais pizzas vcs tem?", "Que tipos de pizza vocês têm?", "Quero saber quais sabores tem", "quais tamanhos vocês têm?", "quero ver os tamanhos", "tamanhos de pizza"]){
  const b=await turn(a.cart,text);
  assert.match(b.reply,/Sabores de pizza|Tamanhos de pizza/ ,text);
  assert.deepEqual(b.cart.items,a.cart.items);assert.equal(b.cart.awaiting,"size");assert.ok(!b.fallback);
 }
});
test("catalog browsing lists only enabled sizes and sellable flavors",async()=>{
 const custom=seed();custom.pizzaSizes.find(z=>z.code==="P").active=false;custom.products.find(p=>p.id===1).active=false;custom.products.find(p=>p.id===5).prices={P:5800};
 const a=await cartTurn(custom,null,"quais as pizzas que tem??",cfg,env,noFetch);
 assert.doesNotMatch(a.reply,/Calabresa|Quatro queijos/);assert.match(a.reply,/Margherita/);
 const b=await cartTurn(custom,a.cart,"quais os tamanhos de pizza",cfg,env,noFetch);
 assert.doesNotMatch(b.reply,/Pequena/);assert.match(b.reply,/Média/);
});
test("menu inquiry after review invalidates consent without changing items",async()=>{
 const a=await run(["Quero uma pizza grande de calabresa","Não","Retirada","Ana","Pix"]);
 const b=await turn(a.cart,"quais os tamanhos de pizza");
 assert.deepEqual(b.cart.items,a.cart.items);assert.equal(b.cart.awaiting,"");
 const c=await turn(b.cart,"Sim");assert.equal(c.cart.phase,"review");assert.match(c.reply,/Posso confirmar/);
});


test("reported price conversation keeps pending pizza and shows actual prices without provider",async()=>{
 const a=await run(["boa noite","quero pedir uma pizza"]);
 assert.ok(a.cart.pendingPizza);assert.equal(a.cart.items.length,0);
 const b=await turn(a.cart,"qual os valores??");
 assert.match(b.reply,/Preços das pizzas/);assert.match(b.reply,/Calabresa.*32,00.*40,00.*48,00/);assert.match(b.reply,/Quatro queijos/);
 assert.ok(b.catalogAnswer);assert.ok(b.cart.pendingPizza);assert.equal(b.cart.items.length,0);
 const c=await turn(b.cart,"qual valor das pizzas??");assert.match(c.reply,/Calabresa.*48,00/);assert.ok(c.catalogAnswer);assert.ok(c.cart.pendingPizza);
 const d=await turn(c.cart,"Grande");assert.ok(d.cart.pendingPizza);assert.equal(d.cart.selectedSize,"G");assert.match(d.reply,/48,00/);
 const e=await turn(d.cart,"Calabresa");assert.equal(e.cart.items.length,1);assert.equal(e.cart.items[0].size,"G");assert.equal(e.cart.items[0].product,1);
});
test("price inquiries resolve explicit size and flavor, without selecting or changing a pizza",async()=>{
 const a=await run(["quero pedir uma pizza"]);
 for(const q of ["quanto custa a calabresa grande?", "qual o preço da calabresa grande?", "qual valor da pizza calabresa grande?"]){
  const b=await turn(a.cart,q);assert.match(b.reply,/Calabresa.*48,00/,q);assert.doesNotMatch(b.reply,/32,00|Margherita/,q);assert.equal(b.cart.selectedSize,"");assert.equal(b.cart.items.length,0);
 }
});
test("generic prices respect pending drink and active catalog",async()=>{
 const a=await run(["Quero uma Coca-Cola"]);
 const b=await turn(a.cart,"quanto custa?");assert.match(b.reply,/Coca-Cola 350 ml.*8,00/);assert.match(b.reply,/Coca-Cola 2 L.*14,00/);assert.ok(b.cart.pendingDrink);assert.equal(b.cart.items.length,0);
 const custom=seed();custom.pizzaSizes.find(z=>z.code==="P").active=false;custom.products.find(p=>p.id===1).active=false;
 const c=await cartTurn(custom,null,"quais os preços das pizzas",cfg,env,noFetch);
 assert.doesNotMatch(c.reply,/Calabresa|P = Pequena/);assert.match(c.reply,/Margherita/);
});
test("asking prices in review requires a fresh confirmation and never changes items",async()=>{
 const a=await run(["Quero uma pizza grande de calabresa","Não","Retirada","Ana","Pix"]);
 const b=await turn(a.cart,"qual valor das pizzas??");assert.equal(b.cart.awaiting,"");assert.deepEqual(b.cart.items,a.cart.items);
 const c=await turn(b.cart,"Sim");assert.equal(c.cart.phase,"review");assert.match(c.reply,/Posso confirmar/);
});


test("audit 02: focused pending flavor price is read-only",async()=>{
 const a=await run(["Quero uma pizza de calabresa"]);
 const b=await turn(a.cart,"quanto fica a grande?");
 assert.match(b.reply,/48,00/);assert.doesNotMatch(b.reply,/Margherita|Portuguesa/);assert.equal(b.cart.items[0].size,null);
});
test("audit 02: selected size restricts pizza price inquiry",async()=>{
 const a=await run(["Quero uma pizza","Grande"]);
 const b=await turn(a.cart,"qual o valor das pizzas?");
 assert.match(b.reply,/48,00/);assert.doesNotMatch(b.reply,/P = Pequena|32,00/);assert.equal(b.cart.selectedSize,"G");
});
test("audit 03: hypothetical drink total does not mutate cart",async()=>{
 const a=await run(["Quero uma pizza grande de calabresa","quanto custa a coca 2l?"]);
 const b=await turn(a.cart,"quanto fica?");
 assert.match(b.reply,/48,00/);assert.match(b.reply,/62,00/);assert.equal(b.cart.items.length,1);
});
test("audit 04: singular portion and border are distinct",async()=>{
 const a=await turn(null,"Qual valor da porção?");assert.match(a.reply,/Batata frita/);assert.doesNotMatch(a.reply,/Calabresa/);
 const b=await turn(null,"Qual valor da borda?");assert.match(b.reply,/Borda catupiry/);assert.doesNotMatch(b.reply,/Bacon extra/);
});
test("audit 05: unavailable product or presentation is not replaced",async()=>{
 const a=await turn(null,"Quanto fica a pizza de camarão?");assert.match(a.reply,/não (?:encontrei|temos)/i);assert.equal(a.cart.items.length,0);
 const b=await turn(null,"Quanto custa a Coca 600ml?");assert.match(b.reply,/600\s*ml/i);assert.match(b.reply,/não (?:encontrei|temos)/i);assert.equal(b.cart.items.length,0);
});
test("audit 06: delivery fee question suspends size, then resumes",async()=>{
 const a=await run(["Quero uma pizza"]);
 const b=await turn(a.cart,"qual o valor da entrega?");assert.equal((b.reply.match(/\?/g)||[]).length,1);assert.match(b.reply,/bairro/i);assert.ok(b.cart.pendingPizza);
 const c=await turn(b.cart,"Centro");assert.match(c.reply,/5,00/);assert.match(c.reply,/tamanho/i);assert.equal(c.cart.items.length,0);
});
test("audit 08: mixed address and culinary note retains safe instruction",()=>{
 const h=recentDialogue([{role:"customer",text:"Rua das Flores 23 e a pizza sem cebola, por favor"}]);
 assert.match(JSON.stringify(h),/sem cebola/);assert.doesNotMatch(JSON.stringify(h),/Flores|23/);
});


import {whatsappText,whatsappParts} from "../supabase/functions/_shared/integrations.js";
test("audit 09: catalog of 100 pizzas pages by complete product, no missing or repeated rows",async()=>{
 const custom=seed(),base=custom.products[0];
 custom.products=Array.from({length:100},(_,i)=>({...base,id:1000+i,name:"Pizza especial "+(i+1)}));
 let r=await cartTurn(custom,null,"qual valor das pizzas??",cfg,env,noFetch),seen=[];
 const first=r.reply;
 for(let i=0;i<25;i++){
  assert.ok(whatsappText(r.reply).length<=4000);assert.equal(whatsappParts(r.reply).join("\n\n"),whatsappText(r.reply));
  for(const row of r.reply.split("\n").filter(l=>l.startsWith("• Pizza especial "))){
   assert.match(row,/G: R\$\s*48,00$/);seen.push(Number(row.match(/Pizza especial (\d+)/)[1]));
  }
  if(!/mais.*(?:página|opções)|(?:página|opções).*mais/i.test(r.reply))break;
  r=await cartTurn(custom,r.cart,"mais",cfg,env,noFetch);
 }
 assert.deepEqual(seen,Array.from({length:100},(_,i)=>i+1));assert.equal(r.cart.items.length,0);
 const back=await cartTurn(custom,r.cart,"voltar",cfg,env,noFetch);assert.match(back.reply,/Página/);assert.notEqual(back.reply,r.reply);assert.match(first,/Página 1/);
});


test("audit 07: reference to largest size resolves only the current pending pizza",async()=>{
 const a=await run(["Quero uma pizza de calabresa"]);
 const b=await turn(a.cart,"a maior");assert.equal(b.cart.items[0].size,"G");assert.equal(b.cart.items.length,1);
});
test("audit 07: consult then explicitly add, swap presentation and remove beverage",async()=>{
 const a=await run(["Quero uma pizza grande de calabresa","quanto custa a Coca 2 L?"]);
 const b=await turn(a.cart,"coloca uma também");assert.deepEqual(b.cart.items.map(x=>x.product),[1,10]);
 const c=await turn(b.cart,"troca a Coca por uma de 350");assert.deepEqual(c.cart.items.map(x=>x.product),[1,6]);
 const d=await turn(c.cart,"tira a bebida");assert.deepEqual(d.cart.items.map(x=>x.product),[1]);
 assert.deepEqual(d.cart.items[0].flavors,[1]);
});
test("audit 07: quantity correction and culinary note preserve line identity",async()=>{
 const a=await run(["Quero uma pizza grande de calabresa"]);
 const b=await turn(a.cart,"na verdade duas");assert.equal(b.cart.items.length,1);assert.equal(b.cart.items[0].qty,2);assert.equal(b.cart.items[0].lineId,a.cart.items[0].lineId);
 const c=await turn(b.cart,"sem cebola");assert.match(c.cart.items[0].note,/sem cebola/i);assert.equal(c.cart.items[0].qty,2);
});
test("audit 07: second displayed size and targeted culinary note never touch unrelated lines",async()=>{
 const a=await run(["Quero uma pizza"]);
 const b=await turn(a.cart,"a segunda");assert.equal(b.cart.selectedSize,"M");assert.equal(b.cart.items.length,0);
 const c=await run(["Quero uma pizza grande de calabresa","Adiciona uma pizza média de portuguesa"]);
 const d=await turn(c.cart,"a segunda sem cebola");assert.equal(d.cart.items[0].note,"");assert.match(d.cart.items[1].note,/sem cebola/);
});


test("audit 01: a planner hours topic uses configured hours, other asks a concrete clarification",async()=>{
 const settings={...cfg,model:"fake",hours:{1:{open:"18:00",close:"23:00"}}},environment={GEMINI_MODEL:"fake",GEMINI_API_KEY:"synthetic"};
 const fake=topic=>async()=>({ok:true,json:async()=>({candidates:[{content:{parts:[{text:JSON.stringify({reply:"Preço R$ 0,01 inventado",order:{intent:"info",topic,ops:[]}})}]}}]})});
 const a=await cartTurn(state,null,"Até mais tarde funciona o atendimento?",settings,environment,fake("hours"));
 assert.match(a.reply,/18:00/);assert.doesNotMatch(a.reply,/0,01/);
 const b=await cartTurn(state,null,"Me esclareça aquele negócio",settings,environment,fake("other"));
 assert.doesNotMatch(b.reply,/Posso ajudar com o cardápio, preços, entrega ou montagem do pedido/);assert.match(b.reply,/\?/);
});
test("audit 01: availability and ingredients never guess unknown products or composition",async()=>{
 const a=await turn(null,"Tem pizza de camarão?");assert.match(a.reply,/não (?:temos|encontrei)/i);assert.equal(a.cart.items.length,0);
 const b=await turn(null,"Quais ingredientes vêm na portuguesa?");assert.match(b.reply,/composição|ingredientes/i);assert.match(b.reply,/cadastrad|confirmar/i);assert.equal(b.cart.items.length,0);
});
test("audit 06: focused price question contains one actionable question",async()=>{
 const a=await run(["Quero uma pizza de calabresa"]);
 const b=await turn(a.cart,"quanto fica a grande?");assert.equal((b.reply.match(/\?/g)||[]).length,1);assert.equal(b.cart.items[0].size,null);
});
test("audit 11: persistent pending line survives more than 20 turns and provider switch",async()=>{
 let a=await run(["Quero uma pizza de calabresa"]);
 for(let i=0;i<21;i++){
  a=await turn(a.cart,"Aceita Pix?",{...cfg,provider:i%2?"nvidia":"gemini"});
  assert.equal(a.cart.items[0].size,null);assert.deepEqual(a.cart.items[0].flavors,[1]);
 }
 const b=await turn(a.cart,"Grande",{...cfg,provider:"nvidia"});assert.equal(b.cart.items[0].size,"G");assert.equal(b.cart.items.length,1);
});
import {context as localContext} from "../server/integrations.js";
test("audit 15: legacy local planner context uses explicit non-proportional prices",()=>{
 const custom=seed();custom.products[0].prices={P:1234,M:9876,G:2222};
 const ctx=localContext(custom,{history:[]});
 assert.deepEqual(ctx.catalog.find(p=>p.id===1).pricesBySize,{P:1234,M:9876,G:2222});
 assert.doesNotMatch(JSON.stringify(ctx),/80%|120%/);
});


test("audit residual 02/07: sequential size quotes retain the displayed order and require explicit selection",async()=>{
 const a=await run(["Quero uma pizza de calabresa","quanto fica a grande?","e da média?"]);
 assert.match(a.reply,/40,00/);assert.equal(a.cart.items[0].size,null);
 const z=await turn(a.cart,"fica a primeira");
 assert.equal(z.cart.items[0].size,"G");assert.equal(z.cart.items.length,1);
});
test("audit residual 03: explicit subtotal uses validated items, not product list",async()=>{
 const a=await run(["Quero uma pizza grande de calabresa"]);
 const b=await turn(a.cart,"qual o total do meu pedido?");
 assert.match(b.reply,/48,00/);assert.match(b.reply,/taxa/i);assert.doesNotMatch(b.reply,/Margherita/);assert.equal(b.cart.items.length,1);
});
test("audit residual 07: conditional flavor question never changes an existing pizza",async()=>{
 const a=await run(["Quero uma pizza grande de calabresa"]);
 const b=await turn(a.cart,"E se for meia portuguesa?");
 assert.match(b.reply,/57,60/);assert.deepEqual(b.cart.items,a.cart.items);
});
test("audit residual 11/12: repeat familiar pizza, reprice and never persist temporary border preference",async()=>{
 const memory={customer:"Cliente Fictício",address:"Rua Fictícia 10",zone:"Centro",items:[{product:1,qty:1,size:"G",flavors:[1],extras:[11],note:"",price:1}]};
 const custom=seed();custom.products[0].prices.G=5100;
 const settings={...cfg,test_mode:true,syntheticMemory:true,customerMemory:memory};
 let a=await cartTurn(custom,null,"Quero a de sempre",settings,env,noFetch);
 assert.equal(a.cart.items.length,1);assert.equal(a.cart.items[0].size,"G");assert.match(a.reply,/60,00/);assert.notEqual(a.cart.phase,"confirmed");
 a=await cartTurn(custom,a.cart,"hoje sem borda",settings,env,noFetch);
 assert.deepEqual(a.cart.items[0].extras,[]);assert.deepEqual(memory.items[0].extras,[11]);
 const other=await cartTurn(custom,null,"Quero a de sempre",{...cfg,test_mode:true,customerMemory:null},env,noFetch);assert.equal(other.cart.items.length,0);
});
test("audit residual 06: abandoning a fee consultation resumes pending size without changing delivery mode",async()=>{
 const a=await run(["Quero uma pizza","qual o valor da entrega?","voltar"]);
 assert.equal(a.cart.infoPending,undefined);assert.equal(a.cart.mode,"");assert.match(a.reply,/tamanho/i);assert.equal((a.reply.match(/\?/g)||[]).length,1);
});


import {operationPlan} from "../supabase/functions/_shared/agent.js";
test("audit residual 08: planner context excludes stored customer/address and previous rendered quote",async()=>{
 const custom=seed(),secret="Rua das Acácias Secretas 912",name="Pessoa Fictícia Identificável";
 const a=await run(["Quero uma pizza grande de calabresa"]);
 const cart={...a.cart,customer:name,address:secret,lastQuestion:"Cliente: "+name+"\nEndereço: "+secret,quote:{lines:[{name:secret}]},lastReply:secret};
 let data;
 const fetcher=async(url,opts)=>{const body=JSON.parse(opts.body),prompt=body.messages.at(-1).content;data=JSON.parse(prompt.slice(prompt.lastIndexOf("Dados: ")+7));return {ok:true,json:async()=>({choices:[{message:{content:JSON.stringify({reply:"",order:{intent:"info",topic:"other",ops:[]}})}}]})}};
 await operationPlan(custom,cart,"Quero conferir um detalhe",{...cfg,provider:"nvidia",model:"fake",history:[{role:"customer",text:"Meu nome é "+name}]},{NVIDIA_MODEL:"fake",NVIDIA_API_KEY:"fake"},fetcher);
 assert.ok(data);assert.doesNotMatch(JSON.stringify(data),/Acácias Secretas|912|Pessoa Fictícia Identificável/);assert.equal(data.cart.items[0].product,1);
});


test("audit residual 07: yes to explicit hypothetical changes only the proposed line, never confirms sale",async()=>{
 const a=await run(["Quero uma pizza grande de calabresa"]);
 const b=await turn(a.cart,"E se for meia portuguesa?");
 const c=await turn(b.cart,"Sim");assert.deepEqual(c.cart.items[0].flavors,[1,4]);assert.notEqual(c.cart.phase,"confirmed");assert.equal(c.cart.items.length,1);
});
test("audit residual 07: hypothetical acceptance after price change must ask again",async()=>{
 const a=await run(["Quero uma pizza grande de calabresa"]);
 const b=await turn(a.cart,"E se for meia portuguesa?");
 const custom=seed();custom.products.find(p=>p.id===4).prices.G=8000;
 const c=await cartTurn(custom,b.cart,"Sim",cfg,env,noFetch);assert.deepEqual(c.cart.items[0].flavors,[1]);assert.match(c.reply,/mudaram|atualizad/i);
});


import {syntheticCustomer} from "../supabase/functions/_shared/conversation.js";
test("synthetic profiles use a fresh fixture and cannot access real memory",async()=>{
 const custom=seed(),first=syntheticCustomer(custom,"returning"),second=syntheticCustomer(custom,"returning");
 assert.notEqual(first,second);assert.deepEqual(first,second);first.items[0].qty=99;assert.equal(second.items[0].qty,1);
 assert.equal(syntheticCustomer(custom,"none"),null);assert.equal(syntheticCustomer(custom,"arbitrary-contact"),null);
 const a=await cartTurn(custom,null,"Quero a de sempre",{...cfg,test_mode:true,syntheticMemory:true,customerMemory:second},env,noFetch);
 assert.equal(a.cart.items.length,1);assert.equal(a.cart.items[0].qty,1);assert.notEqual(a.cart.phase,"confirmed");
 const b=await cartTurn(custom,null,"Quero a de sempre",{...cfg,test_mode:true,customerMemory:null},env,noFetch);assert.equal(b.cart.items.length,0);
 custom.products[0].active=false;
 const unavailable=await cartTurn(custom,null,"Quero a de sempre",{...cfg,test_mode:true,syntheticMemory:true,customerMemory:second},env,noFetch);assert.equal(unavailable.cart.items.length,0);
});
test("synthetic returning customer can decline saved address without copying it into current checkout",async()=>{
 const custom=seed(),memory=syntheticCustomer(custom,"changed-address");
 const settings={...cfg,test_mode:true,syntheticMemory:true,customerMemory:memory};
 let a=await cartTurn(custom,null,"Quero a de sempre",settings,env,noFetch);
 a=await cartTurn(custom,a.cart,"Entrega",settings,env,noFetch);assert.equal(a.cart.awaiting,"savedAddress");assert.equal(a.cart.address,"");
 a=await cartTurn(custom,a.cart,"Não",settings,env,noFetch);assert.equal(a.cart.address,"");assert.match(a.reply,/rua e o número/i);
 a=await cartTurn(custom,a.cart,"Rua Nova 456",settings,env,noFetch);assert.equal(a.cart.address,"Rua Nova 456");assert.equal(memory.address,"Rua Exemplo 10");
});


import {prepareOrder as localPrepareOrder} from "../server/integrations.js";
import {prepareOrder as edgePrepareOrder} from "../supabase/functions/_shared/integrations.js";
import {catalogItem as localCatalogItem} from "../core.js";
test("cross-channel price parity for three flavors and one border with nonproportional prices",()=>{
 const custom=seed();custom.products[0].prices.G=3000;custom.products[1].prices.G=6000;custom.products[2].prices.G=4500;
 const item={product:1,qty:2,size:"G",flavors:[1,2,3],extras:[11],note:"sem cebola"};
 const input={customer:"Cliente Teste",address:"Rua Exemplo 10",zone:"Centro",method:"Pix",items:[item]};
 const local=localPrepareOrder(custom,input),edge=edgePrepareOrder(custom,input);
 assert.equal(localCatalogItem(custom,item).price,5400);
 assert.equal(local.amount,11300);assert.equal(edge.amount,11300);
 assert.deepEqual(local.payload.items[0].flavors,[1,2,3]);assert.deepEqual(edge.payload.items[0].flavors,[1,2,3]);
 assert.deepEqual(local.lines,edge.lines);
 assert.throws(()=>localPrepareOrder(custom,{...input,items:[{...item,size:null}]}),/tamanho/i);
});


test("owner: slice inquiry with size abbreviation answers exactly and does not choose M",async()=>{
 const custom=seed();custom.pizzaSizes.find(z=>z.code==="M").slices=8;
 let c=null;
 for(const text of ["oi","quero pedir uma pizza","quantos pedaços é a M"]){
  const res=await cartTurn(custom,c,text,cfg,env,noFetch);c=res.cart;
  if(text.includes("pedaços")){assert.match(res.reply,/Média.*8.*pedaços/i);assert.equal((res.reply.match(/\?/g)||[]).length,1);assert.ok(!res.fallback);assert.equal(c.selectedSize,"");assert.equal(c.awaiting,"menuSize");assert.equal(c.items.length,0)}
 }
});
test("owner: default slice and serving counts remain unknown unless configured",async()=>{
 const a=await run(["oi","quero pedir uma pizza"]);
 const b=await turn(a.cart,"quantos pedaços é a M");assert.match(b.reply,/Média.*não temos esse dado cadastrado/i);assert.match(b.reply,/qual tamanho/i);assert.equal(b.cart.selectedSize,"");assert.ok(!b.fallback);
 const c=await turn(b.cart,"serve quantas pessoas a grande?");assert.match(c.reply,/não.*cadastrad/i);assert.match(c.reply,/Grande/);assert.ok(!c.fallback);assert.deepEqual(c.cart.items,[]);
});
test("owner: conversation keeps two pizzas and Coke; ambiguous edit requires selection",async()=>{
 const a=await run(["Quero uma pizza M de calabresa e quatro queijos","uma coca cola 2l","quero pedir uma segunda pizza","grande","portuguesa"]);
 assert.deepEqual(a.cart.items.map(x=>x.product),[1,10,4]);assert.deepEqual(a.cart.items[0].flavors,[1,5]);
 const b=await turn(a.cart,"quero mexer na pizza");
 assert.match(b.reply,/qual (?:das|pizza)/i);assert.match(b.reply,/Calabresa/);assert.match(b.reply,/Portuguesa/);assert.deepEqual(b.cart.items,a.cart.items);assert.equal(b.cart.pendingPizza,false);
 const c=await turn(b.cart,"a segunda");assert.match(c.reply,/Portuguesa/);assert.deepEqual(c.cart.items,b.cart.items);
 const d=await turn(c.cart,"troca por Margherita");
 assert.deepEqual(d.cart.items.map(x=>x.product),[1,10,2]);assert.deepEqual(d.cart.items[0],a.cart.items[0]);assert.deepEqual(d.cart.items[1],a.cart.items[1]);assert.equal(d.cart.items[2].size,"G");assert.equal(d.cart.items[2].lineId,a.cart.items[2].lineId);
});
test("owner: direct explicit second pizza request adds a line instead of rewriting earlier items",async()=>{
 const a=await run(["Quero uma pizza M de calabresa e quatro queijos","uma coca cola 2l"]);
 const b=await turn(a.cart,"quero uma segunda pizza grande de portuguesa");
 assert.deepEqual(b.cart.items.map(x=>x.product),[1,10,4]);assert.deepEqual(b.cart.items.slice(0,2),a.cart.items);
});


test("owner: natural choice after characteristic query keeps pending pizza",async()=>{
 const a=await run(["oi","quero pedir uma pizza","quantos pedaços é a M"]);
 const b=await turn(a.cart,"então quero a M");assert.equal(b.cart.selectedSize,"M");assert.equal(b.cart.pendingPizza,true);assert.match(b.reply,/Sabores de pizza — Média/);
 const c=await turn(b.cart,"metade calabresa e metade quatro queijos");assert.deepEqual(c.cart.items[0].flavors,[1,5]);assert.equal(c.cart.items[0].size,"M");
});


test("owner: total of two pizzas and Coke after a focused edit is a cart query",async()=>{
 const a=await run(["Quero uma pizza M de calabresa e quatro queijos","uma coca cola 2l","quero pedir uma segunda pizza","a grande de portuguesa","quero mexer na pizza","a segunda","troca por Margherita"]);
 for(const q of ["quanto fica tudo?","quanto dá tudo?","quanto fica tudo junto?","qual o total de tudo?"]){
  const b=await turn(a.cart,q);assert.match(b.reply,/123,00/,q);assert.doesNotMatch(b.reply,/Preços das pizzas/,q);assert.deepEqual(b.cart.items,a.cart.items);assert.match(b.reply,/taxa/i);
 }
});

test("consulta informal sobre a pizza preserva a escolha de bebida", async()=>{
 const menu=seed();
 menu.pizzaSizes.find(s=>s.code==="G").slices=8;
 menu.products.find(p=>p.id===1).ingredients=["calabresa","cebola"];
 let cart=null;
 async function say(text){
  const result=await cartTurn(menu,cart,text,cfg,{},noFetch);
  cart=result.cart;
  return result.reply;
 }
 await say("Quero uma pizza grande de calabresa");
 const items=structuredClone(cart.items);
 assert.match(await say("Antes, quantos pedaços vem nessa grande?"),/8 pedaços/);
 assert.match(await say("E o que vem nessa pizza?"),/calabresa, cebola/i);
 assert.deepEqual(cart.items,items);
 assert.match(await say("Sim"),/Qual bebida/i);
 assert.match(await say("A segunda"),/Guaraná/i);
 assert.equal(cart.items.length,2);
});

test("planner uses NVIDIA roles and filtered history without duplicating current turn",async()=>{
 const history=Array.from({length:24},(_,i)=>({role:i%2?"assistant":"customer",text:"fala-"+i+"."}));
 history[18].text="Rua Fictícia 123";
 let body;
 const fetcher=async(url,opts)=>{
  body=JSON.parse(opts.body);
  return {ok:true,json:async()=>({choices:[{message:{content:JSON.stringify({reply:"",order:{intent:"info",ops:[]}})}}]})};
 };
 await operationPlan(seed(),{items:[]},"MENSAGEM_ATUAL",{...cfg,provider:"nvidia",model:"teste",history},{NVIDIA_API_KEY:"teste",NVIDIA_MODEL:"teste"},fetcher);
 const turns=body.messages.filter(m=>m.role!=="system");
 assert.equal(turns.length,21);
 assert.equal(turns[0].role,"user");
 assert.equal(turns[1].role,"assistant");
 assert.equal(turns.at(-1).role,"user");
 const wire=JSON.stringify(turns);
 assert.match(wire,/fala-4\./);
 assert.doesNotMatch(wire,/Rua Fictícia|fala-3\./);
 assert.equal(wire.split("MENSAGEM_ATUAL").length-1,1);
});

test("interrupted pizza-size choice resumes after a delivery-fee side question",async()=>{
 const start=await run(["Quero uma pizza calabresa"]);
 assert.equal(start.cart.awaiting,"size");
 assert.equal(start.cart.items.length,1);
 assert.equal(start.cart.items[0].size,null);

 const fee=await turn(start.cart,"Qual a taxa de entrega?");
 assert.equal(fee.cart.infoPending?.kind,"deliveryZone");
 assert.equal(fee.cart.items[0].size,null);

 const zone=await turn(fee.cart,"Centro");
 assert.equal(zone.cart.infoPending,undefined);
 assert.equal(zone.cart.items.length,1);
 assert.equal(zone.cart.items[0].size,null);
 assert.match(zone.reply,/tamanho/i);

 const resumed=await turn(zone.cart,"Grande");
 assert.equal(resumed.cart.items.length,1);
 assert.equal(resumed.cart.items[0].size,"G");
 assert.deepEqual(resumed.cart.items[0].flavors,[1]);
});

test("multiple read-only interruptions preserve the exact pending pizza line",async()=>{
 const start=await run(["Quero uma pizza grande de calabresa"]);
 const before=JSON.parse(JSON.stringify(start.cart.items));
 const questions=["Aceitam Pix?","Qual o horário de funcionamento?","Quais sabores vocês têm?","Quanto custa a grande?"];
 let current=start.cart;
 for(const question of questions){
  const side=await turn(current,question);
  assert.deepEqual(side.cart.items,before,question);
  assert.equal(side.cart.phase,"collect",question);
  current=side.cart;
 }
 const resumed=await turn(current,"Adiciona uma Coca-Cola de 2 litros");
 assert.equal(resumed.cart.items.length,2);
 assert.equal(resumed.cart.items[0].product,1);
 assert.equal(resumed.cart.items[0].size,"G");
 assert.equal(resumed.cart.items[1].product,10);
});


test("AI runtime captures an explicit half-and-half pizza before model planning",async()=>{
 const {cartTurnAi}=await import("../supabase/functions/_shared/cart.js");
 const result=await cartTurnAi(seed(),null,"Quero uma grande meio a meio calabresa e portuguesa",{
  provider:"kilo",model:"test",agent_ops:true,test_mode:true,upsell:true,history:[]
 },{KILO_API_KEY:"test",KILO_MODEL:"test"},async()=>{throw new Error("provider must not be called for an explicit half-and-half order")});
 assert.equal(result.cart.items.length,1);
 assert.deepEqual(result.cart.items[0].flavors,[1,4]);
 assert.equal(result.cart.items[0].size,"G");
 assert.equal(result.rule,"deterministic_half_and_half_capture");
});
