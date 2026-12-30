import test from "node:test";
import assert from "node:assert/strict";
import {seed} from "../supabase/functions/_shared/core.js";
import {cartTurnLegacyForTests as cartTurn,cartTurnAi} from "../supabase/functions/_shared/cart.js";
const s=seed(),settings={provider:"nvidia",emoji:false},env={NVIDIA_API_KEY:"fake",NVIDIA_MODEL:"nvidia/nemotron-3.5-super-vl-120b-a12b",PF_SYNTHETIC_TEST_DATA:true};
const fake=order=>async(url,init)=>{
 const body=JSON.parse(init?.body||"{}");
 const message=[...(body.messages||[])].reverse().find(m=>m.role==="user")?.content||"";
 const evidence=String(message).slice(0,500);
 const actions=[];
 if(Array.isArray(order.items)&&order.items.length)actions.push({name:"cart.add_items",arguments:{items:order.items.map(item=>({...item,size:item.size??null,flavors:item.flavors||[],extras:item.extras||[],note:item.note||"",evidence}))}});
 const fields=Object.fromEntries(["customer","address","zone","mode","method","changeFor"].filter(key=>order[key]!=null).map(key=>[key,order[key]]));
 if(order.address&&!fields.mode)fields.mode="delivery";
 if(fields.zone)actions.push({name:"delivery.get_coverage",arguments:{neighborhood:fields.zone}});
 if(Object.keys(fields).length)actions.push({name:"checkout.set_details",arguments:{fields,evidence}});
 if(actions.length)actions.push({name:"cart.get_summary",arguments:{}});
 const ready=!!fields.customer&&!!fields.method&&(fields.mode==="pickup"||fields.mode==="dine_in"||!!fields.address);
 if(ready)actions.push({name:"checkout.request_confirmation",arguments:{}});
 const decision={intent:actions.length?"order_change":"conversation",reply:"OK",actions,clarification:null,dadosParciais:null};
 return {ok:true,json:async()=>({choices:[{finish_reason:"stop",message:{content:JSON.stringify(decision)}}]})};
};
test("carrinho persistente, cotação e confirmação idempotente",async()=>{
 let r=await cartTurn(s,null,"Quero uma pizza grande metade calabresa metade portuguesa",settings,env,()=>{throw Error("não deveria chamar IA")});assert.equal(r.cart.items.length,1);assert.deepEqual(r.cart.items[0].flavors,[1,4]);
 r=await cartTurn(s,r.cart,"Adicione Coca-Cola 2 litros, Cliente fictício, Rua Teste 123 Centro, cartão",{...settings},env,fake({intent:"update",items:[{product:1,qty:1,size:"G",flavors:[1,4],extras:[]},{product:10,qty:1}],customer:"Cliente fictício",address:"Rua Teste 123",zone:"Centro",method:"Cartão"}));assert.equal(r.cart.quote.total,7660);assert.equal(r.cart.phase,"review");
 r=await cartTurn(s,r.cart,"Pode confirmar",settings,env);assert.equal(r.cart.phase,"confirmed");
 r=await cartTurn(s,r.cart,"sim",settings,env);assert.match(r.reply,/já foi confirmada/);
});
test("refrigerantes não incluem água e falha preserva carrinho",async()=>{
 const r=await cartTurn(s,null,"Quais refrigerantes vocês têm?",settings,env);assert.match(r.reply,/Coca-Cola/);assert.doesNotMatch(r.reply,/Água/);
 const initial=await cartTurn(s,null,"Quero uma pizza grande metade calabresa metade portuguesa",settings,env);
 const fail=await cartTurnAi(s,initial.cart,"mais uma bebida",settings,env,async()=>{throw Error("offline")});assert.deepEqual(fail.cart,initial.cart);assert.equal(fail.fallback,false);assert.equal(fail.rule,"ai_provider_unavailable");
});
