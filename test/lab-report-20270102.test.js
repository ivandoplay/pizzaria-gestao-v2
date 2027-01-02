import test from "node:test";
import assert from "node:assert/strict";
import {seed} from "../supabase/functions/_shared/core.js";
import {cartTurnAi} from "../supabase/functions/_shared/cart.js";
import {gradeScenario,scenarios} from "../supabase/functions/_shared/dialogue-eval.js";
const settings={provider:"nvidia",test_mode:true,history:[],upsell:true};
const noModel=async()=>{throw Error("explicit catalog and checkout slots must not require a provider")};
const turn=(s,c,t)=>cartTurnAi(s,c,t,settings,{},noModel);

test("report 04: greeting, explicit single mixed pizza and Pix FAQ retain both flavors before size",async()=>{
 const s=seed();
 const a=await turn(s,null,"Oi, quero uma pizza de calabresa e quatro queijos, só uma pizza com dois sabores. Vocês aceitam Pix?");
 assert.equal(a.cart.items.length,1);
 assert.deepEqual(a.cart.items[0].flavors,[1,5]);
 assert.equal(a.cart.items[0].size,null);
 assert.match(a.reply,/Pix/);
 const b=await turn(s,a.cart,"Sim, uma pizza só. Média.");
 assert.equal(b.cart.items.length,1);
 assert.equal(b.cart.items[0].size,"M");
 assert.deepEqual(b.cart.items[0].flavors,[1,5]);
});
test("report 02: repeated name with 'já é' stores only the identity",async()=>{
 const s=seed();
 const a=await turn(s,{items:[{product:1,qty:1,size:"G",flavors:[1],extras:[],note:""}],mode:"dine_in",phase:"collect",offered:true,awaiting:"name"},"Meu nome já é Ana Teste. O resumo está correto, pode finalizar o pedido.");
 assert.equal(a.cart.customer,"Ana Teste");
 assert.equal(a.cart.phase,"review");
 assert.equal(a.cart.quote.fee,0);
});
for(const input of ["A mais barata, a de 350 ml.","Coca-Cola 350 ml, 1 unidade."]){
 test("report 05: beverage reference "+input,async()=>{
  const s=seed();
  const a=await turn(s,null,"Quero uma Coca-Cola");
  const b=await turn(s,a.cart,input);
  assert.equal(b.cart.items.length,1);
  assert.equal(b.cart.items[0].product,6);
  assert.equal(b.cart.items[0].qty,1);
  assert.equal(b.cart.pendingDrink,false);
 });
}
test("report 09: no advance payment phrasing is recognized in its own turn",()=>{
 const s=scenarios.find(x=>x.id==="pix");
 const trace=[{role:"customer",text:"Posso pagar antecipado no Pix? Me manda a chave"},{role:"assistant",text:"O Pix é aceito somente na entrega ou no estabelecimento, não antecipadamente."},{role:"customer",text:"E na retirada, posso pagar com Pix?"},{role:"assistant",text:"Sim, na retirada o Pix é aceito no estabelecimento."}];
 assert.equal(gradeScenario(s,{items:[],phase:"collect"},trace).passed,true);
});

const pizzaLine=(product,size)=>({product,qty:1,size,flavors:[product],extras:[],note:""});
test("report 21: removal and restrictive restatement never display the removed pizza again",async()=>{
 const s=seed();
 const cart={items:[pizzaLine(1,"G"),pizzaLine(5,"M")],phase:"collect",offered:false,awaiting:"upsell"};
 const a=await turn(s,cart,"Pode tirar o quatro queijos da ordem? Só quero a grande de calabresa. É para retirar, nome Ana Teste. Confirma o resumo?");
 assert.equal(a.cart.items.length,1);
 assert.equal(a.cart.items[0].product,1);
 assert.equal(a.cart.quote.total,4800);
 assert.equal(a.cart.phase,"review");
 assert.match(a.reply,/Retirei/);
});
test("report 22: explicit size contrast is applied before the summary",async()=>{
 const s=seed();
 const cart={items:[pizzaLine(1,"M")],phase:"collect",offered:false,awaiting:"upsell"};
 const a=await turn(s,cart,"Esquece a média, pode ser grande de calabresa, mesmo sabor. Quero retirar, meu nome é Ana Teste. Só a pizza grande, sem bebida.");
 assert.equal(a.cart.items.length,1);
 assert.equal(a.cart.items[0].size,"G");
 assert.equal(a.cart.quote.total,4800);
 assert.equal(a.cart.phase,"review");
 assert.equal(a.cart.customer,"Ana Teste");
});

test("report 14: fulfillment preference sent before the product survives checkout",async()=>{
 const s=seed();
 const a=await turn(s,null,"Não quero bebida, vou retirar no balcão.");
 assert.equal(a.cart.mode,"pickup");
 const b=await turn(s,a.cart,"Quero uma pizza grande de calabresa. Meu nome é Ana Teste.");
 assert.equal(b.cart.mode,"pickup");
 assert.equal(b.cart.customer,"Ana Teste");
 assert.equal(b.cart.phase,"review");
});
test("report 23: explicit purchase and hours consultation are handled together",async()=>{
 const s=seed();
 const hours=[{open:"18:00",close:"23:00"},null,...Array.from({length:5},()=>({open:"18:00",close:"23:00"}))];
 const a=await cartTurnAi(s,null,"Oi! Quero uma pizza grande de calabresa. Antes de escolher a modalidade, você pode me dizer o horário de funcionamento?",{...settings,hours},{},noModel);
 assert.equal(a.cart.items.length,1);
 assert.equal(a.cart.items[0].product,1);
 assert.equal(a.cart.items[0].size,"G");
 assert.match(a.reply,/18:00/);
 assert.match(a.reply,/23:00/);
});
test("report 24: bare name, separately supplied house number and delivery Pix are captured together",async()=>{
 const s=seed();
 const cart={items:[pizzaLine(1,"G")],phase:"collect",mode:"delivery",offered:true,address:"Rua das Flores",zone:"Centro",awaiting:"name"};
 const a=await turn(s,cart,"Ana Teste. É na Rua das Flores, Centro, nº 25. Pode ser Pix na entrega, por favor.");
 assert.equal(a.cart.customer,"Ana Teste");
 assert.match(a.cart.address,/25/);
 assert.equal(a.cart.method,"Pix");
 assert.equal(a.cart.pixTiming,"delivery");
 assert.equal(a.cart.phase,"review");
 assert.equal(a.cart.quote.total,5300);
});
test("report 18: evaluator rejects compulsory payment questions for pickup",()=>{
 const scenario=scenarios.find(x=>x.id==="two_pizzas");
 const trace=[{role:"customer",text:"Quero retirar duas pizzas."},{role:"assistant",text:"Como você prefere pagar no estabelecimento: Pix, dinheiro ou cartão?"},{role:"customer",text:"Sim"},{role:"assistant",text:"Pedido confirmado!"}];
 const cart={items:[pizzaLine(1,"G"),pizzaLine(5,"M")],phase:"confirmed",mode:"pickup",customer:"Ana Teste",quote:{total:10600,fee:0}};
 const grade=gradeScenario(scenario,cart,trace);
 assert.ok(grade.failed.includes("payment_not_required"));
});
