import test from "node:test";
import assert from "node:assert/strict";
import {seed} from "../supabase/functions/_shared/core.js";
import {cartTurnLegacyForTests as cartTurn} from "../supabase/functions/_shared/cart.js";
import {safeModelReply} from "../supabase/functions/_shared/conversation.js";
import {applyOperations,identifyLines} from "../supabase/functions/_shared/agent.js";
const cfg={provider:"gemini",agent_ops:true,emoji:false,upsell:true,test_mode:true};
const noFetch=async()=>{throw Error("unexpected provider request")};
const turn=(s,c,t)=>cartTurn(s,c,t,cfg,{},noFetch);
const run=async(s,messages)=>{let r={cart:null};for(const t of messages){r=await turn(s,r.cart,t);assert.ok(!r.fallback,t+": "+r.reply);}return r};
test("ZIP: asks about Coca-Cola variants and chooses by shorthand volume",async()=>{
 const s=seed();const a=await run(s,["Pizza calabresa e portuguesa M","Tem coca cola??"]);
 assert.equal(a.cart.items.length,1);assert.match(a.reply,/Coca-Cola 350 ml/);assert.match(a.reply,/Coca-Cola 2 L/);
 assert.ok(a.cart.drinkList);const b=await turn(s,a.cart,"a de 350");assert.deepEqual(b.cart.items.map(i=>i.product),[1,6]);
});
test("ZIP: selects shorthand price after asking what drinks are available",async()=>{
 const s=seed();const r=await run(s,["Pizza calabresa e portuguesa M","Quais vc tem??","A de 14"]);assert.deepEqual(r.cart.items.map(i=>i.product),[1,10]);
});
test("ZIP: customer requests more items without forcing checkout",async()=>{
 const s=seed();const r=await run(s,["Quero uma coca-cola","A de 14","Quero colocar mais itens"]);
 assert.equal(r.cart.items.length,1);assert.match(r.reply,/salvo|acrescentar/i);assert.doesNotMatch(r.reply,/entrega, retirada/i);
});
test("ZIP: informal subtotal and adding water",async()=>{
 const s=seed();const r=await run(s,["Pizza calabresa e portuguesa M","quanto tá dando?"]);assert.match(r.reply,/48,00/);
 const next=await turn(s,r.cart,"e uma água tbm");assert.deepEqual(next.cart.items.map(i=>i.product),[1,8]);
});
test("ZIP: removing a nonexistent border is not falsely acknowledged",async()=>{
 const s=seed();const r=await run(s,["Pizza calabresa M","tira a borda"]);assert.match(r.reply,/já está sem borda/i);assert.equal(r.cart.items[0].extras.length,0);
});
test("ZIP: half-and-half availability and price inquiry remains read-only",async()=>{
 const s=seed();const r=await turn(s,null,"Oi! Tem pizza grande meio a meio? Quanto custa?");assert.match(r.reply,/meio a meio/i);assert.match(r.reply,/48,00/);assert.match(r.reply,/69,60/);assert.equal(r.cart.items.length,0);assert.ok(!r.fallback);
});
test("ZIP: polite refusal plus flavor swap preserves cart identity",async()=>{
 const s=seed();const a=await run(s,["Pizza calabresa G"]);const b=await turn(s,a.cart,"Não, obrigado. Pode trocar por Margherita?");
 assert.equal(b.cart.items.length,1);assert.equal(b.cart.items[0].product,2);assert.equal(b.cart.items[0].lineId,a.cart.items[0].lineId);assert.equal(b.cart.items[0].size,"G");
});
test("ZIP: affirmative Coca-Cola request shows options without guessing volume",async()=>{
 const s=seed();const a=await run(s,["Pizza calabresa G","Sim, uma Coca-Cola, por favor."]);assert.equal(a.cart.items.length,1);assert.match(a.reply,/Coca-Cola 350 ml/);assert.match(a.reply,/Coca-Cola 2 L/);
});
test("recommendations only contain available catalog products and do not claim popularity",async()=>{
 const s=seed();s.products.find(p=>p.id===1).active=false;
 const r=await turn(s,null,"Oi, boa noite! Quais pizzas vocês recomendam?");assert.equal(r.cart.items.length,0);assert.match(r.reply,/Margherita/);assert.doesNotMatch(r.reply,/Calabresa|mais vendida/i);assert.ok(!r.fallback);
});
test("unsafe model claims are rejected even if the price is valid for another product",()=>{
 const s=seed(),c={items:[]};
 for(const reply of ["Calabresa grande custa R$ 60,00!","A pizza custa 48 reais.","Tem promoção hoje!","Já adicionei a Coca!","Pedido confirmado e enviado à cozinha!","Pague agora por Pix!","Temos queijo sem lactose!","Qual sabor prefere? Já adicionei a Coca."])assert.equal(safeModelReply(reply,s,c),null,reply);
 assert.equal(safeModelReply("Entendi! Qual sabor você prefere?",s,c),"Entendi! Qual sabor você prefere?");
});
const plan=(id,evidence)=>({intent:"update",ops:[{op:"add",item:{product:id,qty:1,size:null,extras:[],note:""},evidence}]});
test("semantic contextual choice is bound to a current exact option",()=>{
 const s=seed(),c=identifyLines({items:[],phase:"collect",pendingDrink:true,awaiting:"drink",optionsContext:{kind:"drink",options:[{id:6,price:800},{id:10,price:1400}]}});
 assert.equal(applyOperations(s,c,"Vou levar a de 350 ml, por favor.",plan(6,"a de 350 ml")).items[0].product,6);
 assert.throws(()=>applyOperations(s,c,"a de 350 ml",plan(10,"a de 350 ml")));
 assert.throws(()=>applyOperations(s,c,"Margherita por 14 reais",plan(10,"Margherita por 14 reais")));
 assert.throws(()=>applyOperations(s,c,"a de 350 ml e de 14 reais",plan(6,"a de 350 ml e de 14 reais")));
});
test("semantic references reject stale or ambiguous options",()=>{
 const s=seed(),base={items:[],phase:"collect"};
 const expired={...base,drinkList:{at:Date.now()-901000,options:[{id:6,price:800}]}};
 assert.throws(()=>applyOperations(s,expired,"a de 350 ml",plan(6,"a de 350 ml")));
 const stale={...base,drinkList:{at:Date.now(),options:[{id:6,price:700}]}};
 assert.throws(()=>applyOperations(s,stale,"a de 350 ml",plan(6,"a de 350 ml")));
 const ambiguous={...base,drinkList:{at:Date.now(),options:[{id:6,price:800},{id:7,price:700}]}};
 assert.throws(()=>applyOperations(s,ambiguous,"a de 350 ml",plan(6,"a de 350 ml")));
});
test("semantic checkout recognizes retiro without changing payment policy",()=>{
 const s=seed(),c=identifyLines({items:[],phase:"collect"});
 const r=applyOperations(s,c,"Retiro no balcão, nome Ana Teste, pago Pix na retirada.",{intent:"update",ops:[{op:"set",fields:{mode:"pickup",customer:"Ana Teste",method:"Pix"},evidence:"Retiro no balcão, nome Ana Teste, pago Pix"}]});
 assert.equal(r.mode,"pickup");assert.equal(r.method,"Pix");
 assert.throws(()=>applyOperations(s,c,"Pix antecipado",{intent:"update",ops:[{op:"set",fields:{pixTiming:"advance"},evidence:"Pix antecipado"}]}));
});
test("semantic topics remain constrained to supported categories",()=>{
 const s=seed(),c=identifyLines({items:[],phase:"collect"});
 for(const topic of ["drinks","cart","hours"])assert.equal(applyOperations(s,c,"quais opções?",{intent:"info",topic,ops:[]}).topic,topic);
 assert.equal(applyOperations(s,c,"quais opções?",{intent:"info",topic:"unknown",ops:[]}).topic,"other");
});

test("explicit price conflicts cannot be masked by a full beverage name",()=>{
 const s=seed(),c=identifyLines({items:[],phase:"collect"});
 assert.throws(()=>applyOperations(s,c,"Coca-Cola 350 ml por 14 reais",plan(6,"Coca-Cola 350 ml por 14 reais")));
});
test("rejecting one uniquely identified complete pizza in review preserves the other",()=>{
 const s=seed(),c=identifyLines({phase:"review",items:[{lineId:"i1",product:1,qty:1,size:"G",flavors:[1],extras:[],note:""},{lineId:"i2",product:2,qty:1,size:"G",flavors:[2],extras:[],note:""}]});
 const message="Só quero uma Margherita grande, não calabresa também.";
 const r=applyOperations(s,c,message,{intent:"update",ops:[{op:"remove",lineId:"i1",evidence:message}]});
 assert.deepEqual(r.items.map(i=>i.product),[2]);
 const half={...c,items:[{...c.items[0],flavors:[1,4]},c.items[1]]};
 assert.throws(()=>applyOperations(s,half,message,{intent:"update",ops:[{op:"remove",lineId:"i1",evidence:"não calabresa também"}]}));
});
