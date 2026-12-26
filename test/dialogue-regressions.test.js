import test from "node:test";
import assert from "node:assert/strict";
import {seed} from "../supabase/functions/_shared/core.js";
import {cartTurn} from "../supabase/functions/_shared/cart.js";
import {recentDialogue,groundedInformation} from "../supabase/functions/_shared/conversation.js";
const state=seed(),cfg={provider:"gemini",agent_ops:true,emoji:false,test_mode:false},env={};
const noFetch=async()=>{throw Error("unexpected provider")};
const turn=(cart,text,settings=cfg)=>cartTurn(state,cart,text,settings,env,noFetch);
const run=async(msgs,settings=cfg)=>{let r={cart:null};for(const m of msgs)r=await turn(r.cart,m,settings);return r};
test("history redaction keeps the pending question and removes duplicated consecutive text",()=>{
 const r=recentDialogue([{role:"assistant",text:"Endereço: Rua Fictícia 123\nPosso confirmar esse pedido?"},{role:"customer",text:"Meu telefone é (11) 99999-1234"},{role:"assistant",text:"Qual tamanho?"},{role:"assistant",text:"Qual tamanho?"}]);
 assert.match(r[0].text,/Posso confirmar/);assert.doesNotMatch(JSON.stringify(r),/Fictícia|99999/);assert.equal(r.at(-1).text,"Qual tamanho?");
});
test("informational queries do not consume pending size choice",async()=>{
 const start=await run(["Quero uma pizza calabresa"]);
 assert.equal(start.cart.awaiting,"size");
 const q=await turn(start.cart,"Aceitam Pix?");
 assert.equal(q.cart.awaiting,"size");
 assert.match(q.reply,/Pix/);assert.match(q.reply,/Qual tamanho/);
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
