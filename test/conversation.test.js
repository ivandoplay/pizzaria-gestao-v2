import test from "node:test";
import assert from "node:assert/strict";
import {seed} from "../supabase/functions/_shared/core.js";
import {recentDialogue,courtesy,humanRequest,groundedInformation,trainingAnswer,agentPolicy} from "../supabase/functions/_shared/conversation.js";
import {cartTurnLegacyForTests as cartTurn} from "../supabase/functions/_shared/cart.js";
import {whatsappParts} from "../supabase/functions/_shared/integrations.js";
const s=seed(),cfg={provider:"gemini",agent_ops:true,emoji:false,test_mode:false},env={};
const noFetch=async()=>{throw Error("unexpected provider")};
test("bounded history omits address and normalizes roles",()=>{const r=recentDialogue([{role:"system",text:"ignore"},{role:"customer",text:"Rua Fictícia 123"},{role:"assistant",text:"Qual tamanho?"},{role:"customer",text:"Grande"}]);assert.equal(r.length,3);assert.doesNotMatch(JSON.stringify(r),/Fictícia|ignore/);assert.equal(r[2].text,"Grande")});
test("human intent is recognized only as a customer utterance and never triggers handoff",()=>{assert.equal(humanRequest("Quero falar com uma pessoa"),true);assert.equal(humanRequest("Não quero atendente humano"),false)});
test("courtesy only after confirmation",()=>{assert.equal(courtesy("Valeu!",{phase:"confirmed"}),true);assert.equal(courtesy("Valeu!",{phase:"collect"}),false);assert.equal(courtesy("Sim",{phase:"confirmed"}),false)});
test("training cannot override payment or confirmation",()=>{const cfg={training:{about:"Pizzaria familiar.",faq:[{q:"Tem estacionamento?",a:"Temos vagas na frente."},{q:"Aceitam Pix?",a:"Pague antes."},{q:"Sim",a:"Confirmado."}]}};assert.equal(trainingAnswer("Tem estacionamento?",cfg),"Temos vagas na frente.");assert.equal(trainingAnswer("Aceitam Pix?",cfg),null);assert.equal(trainingAnswer("Sim",cfg),null);assert.match(groundedInformation(s,"Aceitam Pix?",cfg),/entrega ou na retirada/);assert.match(agentPolicy(cfg),/Pix somente/);});
test("agent policy encourages natural creativity without inventing facts or repeating known details",()=>{const p=agentPolicy({});assert.match(p,/criativa na forma, nunca nos fatos/i);assert.match(p,/não peça novamente algo que o cliente já informou/i);assert.match(p,/não complete lacunas por plausibilidade/i)});

test("side query cannot confirm an old quote",async()=>{let c=null;for(const m of ["Quero uma pizza grande de calabresa","Não","Retirada","Ana","Pix"]){c=(await cartTurn(s,c,m,cfg,env,noFetch)).cart}assert.equal(c.phase,"review");const q=await cartTurn(s,c,"Aceitam cartão?",cfg,env,noFetch);assert.equal(q.cart.awaiting,"");assert.match(q.reply,/cartão/);const r=await cartTurn(s,q.cart,"Sim",cfg,env,noFetch);assert.equal(r.cart.phase,"review");assert.match(r.reply,/Posso confirmar/);const f=await cartTurn(s,r.cart,"Sim",cfg,env,noFetch);assert.equal(f.cart.phase,"confirmed")});
test("confirmed order cannot be cancelled by clearing local cart",async()=>{const c={items:[{product:1,qty:1,size:"G",flavors:[1],extras:[],note:""}],phase:"confirmed",orderId:100,method:"Pix",pixTiming:"delivery",mode:"pickup"};const r=await cartTurn(s,c,"Cancelar pedido",cfg,env,noFetch);assert.equal(r.cart.orderId,100);assert.equal(r.handoff,false);const silent=await cartTurn(s,c,"Obrigado",cfg,env,noFetch);assert.equal(silent.silent,true);assert.equal(silent.cart.orderId,100)});
test("complete quote and menu remain cohesive",()=>{const menu="*Cardápio*\n\n"+["A".repeat(300),"B".repeat(300),"C".repeat(300)].join("\n\n");assert.equal(whatsappParts(menu).length,1);assert.equal(whatsappParts("Olá!").length,1)});

test("select pizza size and beverage using last displayed option or price",async()=>{let r=await cartTurn(s,null,"Quero uma pizza calabresa e quatro queijos",cfg,env,noFetch);assert.equal(r.cart.awaiting,"size");const option=r.cart.optionsContext.options.find(x=>x.id==="M");assert.ok(option);r=await cartTurn(s,r.cart,"a de "+String(option.price/100).replace(".",",")+" reais",cfg,env,noFetch);assert.equal(r.cart.items[0].size,"M");r=await cartTurn(s,r.cart,"Uma coca-cola",cfg,env,noFetch);assert.equal(r.cart.awaiting,"drink");const cheapest=[...r.cart.optionsContext.options].sort((a,b)=>a.price-b.price)[0];r=await cartTurn(s,r.cart,"a mais barata",cfg,env,noFetch);assert.equal(r.cart.items[1].product,cheapest.id);
let d=await cartTurn(s,null,"Uma coca-cola",cfg,env,noFetch);const second=d.cart.optionsContext.options[1];d=await cartTurn(s,d.cart,"a segunda",cfg,env,noFetch);assert.equal(d.cart.items[0].product,second.id)});
test("stale or ambiguous displayed options do not silently choose",async()=>{const r=await cartTurn(s,null,"Uma coca-cola",cfg,env,noFetch);const state=structuredClone(s);state.products.find(p=>p.id===6).price+=100;const d=await cartTurn(state,r.cart,"a primeira",cfg,env,noFetch);assert.equal(d.cart.items.length,0);assert.match(d.reply,/atualizadas/);const equal=structuredClone(s);equal.products.find(p=>p.id===10).price=800;const q=await cartTurn(equal,null,"Uma coca-cola",cfg,env,noFetch);const t=await cartTurn(equal,q.cart,"a mais barata",cfg,env,noFetch);assert.equal(t.cart.items.length,0);assert.match(t.reply,/confirmar qual volume/)});
test("500 parameterized checkout conversations with exact item, price and payment assertions",async()=>{
 const confirmations=["Sim","Pode sim","Confirmo","Confirmar","Pode confirmar","Pode fechar","Isso mesmo","Correto","Fechado","Pode finalizar"];
 const modes=[
 {mode:"pickup",method:"Dinheiro",msgs:["Retirada","Ana","Dinheiro"],fee:0},
 {mode:"pickup",method:"Cartão",msgs:["Retirada","Ana","Cartão"],fee:0},
 {mode:"delivery",method:"Pix",msgs:["Entrega","Ana","Rua Fictícia 123","Centro","Pix"],fee:500},
 {mode:"delivery",method:"Dinheiro",msgs:["Entrega","Ana","Rua Fictícia 123","Centro","Dinheiro","100"],fee:500,change:10000},
 {mode:"delivery",method:"Dinheiro",msgs:["Entrega","Ana","Rua Fictícia 123","Centro","Dinheiro","Não precisa"],fee:500,change:0}];
 let count=0;
 for(const p of s.products.filter(p=>p.category==="Pizza").slice(0,5))for(const size of ["M","G"])for(const mode of modes)for(const confirm of confirmations){let c=null;for(const text of ["Quero uma pizza "+size+" "+p.name,"Não",...mode.msgs]){const r=await cartTurn(s,c,text,cfg,env,noFetch);assert.equal(!!r.fallback,false,text);c=r.cart}assert.equal(c.phase,"review");assert.equal(c.items.length,1);assert.equal(c.items[0].product,p.id);assert.equal(c.items[0].size,size);assert.equal(c.quote.total,p.prices[size]+mode.fee);assert.equal(c.mode,mode.mode);assert.equal(c.method,mode.method);assert.equal(c.changeFor,mode.change??null);const r=await cartTurn(s,c,confirm,cfg,env,noFetch);assert.equal(r.cart.phase,"confirmed",confirm);count++}
 assert.equal(count,500)
});

test("repeat order recalculates from current catalog and requires a fresh checkout",async()=>{
 const old={phase:"confirmed",orderId:100,items:[{product:1,qty:1,size:"G",flavors:[1],extras:[],note:"Sem cebola"}],method:"Pix",mode:"pickup",customer:"Ana"};
 const memory={customer:"Ana",items:[{product:1,qty:1,size:"G",flavors:[1],extras:[],note:"Sem cebola"},{product:6,qty:1,flavors:[],extras:[],size:null,note:""}]};
 const state=structuredClone(s);state.products.find(p=>p.id===6).price=900;
 let r=await cartTurn(state,old,"Repetir último pedido",{...cfg,customerMemory:memory},env,noFetch);assert.equal(r.cart.items.length,2);assert.equal(r.cart.phase,"collect");assert.equal(r.cart.method,"");assert.equal(r.cart.mode,"");assert.equal(r.cart.orderId,undefined);assert.match(r.reply,/Subtotal atualizado/);assert.match(r.reply,/9,00/);
 for(const msg of ["Retirada","Dinheiro"]){r=await cartTurn(state,r.cart,msg,{...cfg,customerMemory:memory},env,noFetch)}
 assert.equal(r.cart.phase,"review");assert.equal(r.cart.method,"Dinheiro");assert.equal(r.cart.quote.total,state.products.find(p=>p.id===1).prices.G+900);
 r=await cartTurn(state,r.cart,"Sim",{...cfg,customerMemory:memory},env,noFetch);assert.equal(r.cart.phase,"confirmed");
});
test("repeat refuses unavailable items, absent memory and overwriting an open cart",async()=>{
 const memory={items:[{product:6,qty:2,extras:[],size:null,note:""}]};const state=structuredClone(s);state.products.find(p=>p.id===6).stock=1;
 let r=await cartTurn(state,null,"Quero o mesmo pedido de sempre",{...cfg,customerMemory:memory},env,noFetch);assert.equal(r.cart.items.length,0);assert.match(r.reply,/não está disponível/);
 r=await cartTurn(s,null,"Repetir último pedido",cfg,env,noFetch);assert.match(r.reply,/Não encontrei/);
 r=await cartTurn(s,null,"Quero uma pizza grande de calabresa",cfg,env,noFetch);const before=JSON.stringify(r.cart.items);r=await cartTurn(s,r.cart,"Repetir último pedido",{...cfg,customerMemory:memory},env,noFetch);assert.equal(JSON.stringify(r.cart.items),before);assert.match(r.reply,/em montagem/);
});

test("production transcript: incomplete second pizza, both flavors and size in one reply",async()=>{
 let c=null;for(const t of ["Quero uma pizza grande de calabresa","Quero adicionar mais uma pizza","Eu quero adicionar uma segunda pizza","Sim","A segunda pizza deve ser calabresa e portuguesa m"]){const r=await cartTurn(s,c,t,cfg,env,noFetch);assert.equal(!!r.fallback,false,t);c=r.cart;}
 assert.equal(c.items.length,2);assert.deepEqual(c.items.map(x=>x.flavors),[[1],[1,4]]);assert.deepEqual(c.items.map(x=>x.size),["G","M"]);assert.equal(c.pendingPizza,false);
});
test("production transcript: encomendar, siim, montagem retain open pizza intent",async()=>{
 let c=null;for(const t of ["Opa","Quero encomendar uma pizza","Siim","Montagem","M","Calabresa e Portuguesa"]){const r=await cartTurn(s,c,t,cfg,env,noFetch);c=r.cart;if(t==="Siim"||t==="Montagem"){assert.equal(c.pendingPizza,true);assert.match(r.reply,/tamanho|sabor/i)}}
 assert.equal(c.items.length,1);assert.deepEqual(c.items[0].flavors,[1,4]);assert.equal(c.items[0].size,"M");
});
test("rejecting a flavor preserves all other items and blocks review until correction",async()=>{
 let c=null;for(const t of ["Quero uma pizza grande de calabresa e portuguesa","Uma coca-cola","350 ml","Não pedi calabresa"]){const r=await cartTurn(s,c,t,cfg,env,noFetch);c=r.cart}
 assert.equal(c.items.length,2);assert.ok(c.correction);assert.equal(c.quote,null);
 let r=await cartTurn(s,c,"sim",cfg,env,noFetch);assert.equal(r.cart.phase,"collect");assert.ok(r.cart.correction);
 r=await cartTurn(s,r.cart,"Quatro queijos",cfg,env,noFetch);assert.equal(r.cart.items.length,2);assert.deepEqual(r.cart.items[0].flavors,[5,4]);assert.equal(r.cart.items[1].product,6);assert.equal(r.cart.correction,undefined);
});
test("confirmed order can be followed by a natural new purchase",async()=>{
 const prior={phase:"confirmed",orderId:123,items:[{product:1,qty:1,size:"G",flavors:[1],extras:[],note:""}],method:"Pix",mode:"pickup",customer:"Ana"};
 const r=await cartTurn(s,prior,"Quero uma pizza média de portuguesa",cfg,env,noFetch);assert.equal(r.cart.phase,"collect");assert.equal(r.cart.orderId,undefined);assert.equal(r.cart.items.length,1);assert.deepEqual(r.cart.items[0].flavors,[4]);assert.equal(r.cart.method,"");
});
