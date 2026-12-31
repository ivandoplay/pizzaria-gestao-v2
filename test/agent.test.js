import test from "node:test";
import assert from "node:assert/strict";
import {seed} from "../supabase/functions/_shared/core.js";
import {identifyLines,applyOperations} from "../supabase/functions/_shared/agent.js";
import {cartTurnLegacyForTests as cartTurn} from "../supabase/functions/_shared/cart.js";
const s=seed(),cfg={provider:"nvidia",emoji:false,agent_ops:true},env={NVIDIA_API_KEY:"fake",NVIDIA_MODEL:"fake"};
const pizza=(product,size="G",flavors=[product],qty=1)=>({product,qty,size,flavors,extras:[],note:""});
const drink=(product,qty=1)=>({product,qty,size:null,extras:[],note:""});
const base=()=>identifyLines({items:[pizza(1),pizza(4)],phase:"collect",selectedSize:""});
const plan=(...ops)=>({intent:"update",ops});
const add=(item,evidence)=>({op:"add",item,evidence});
const edit=(lineId,fields,evidence)=>({op:"edit",lineId,fields,evidence});
const mock=order=>async()=>{
 const ops=order?.ops||[],adds=ops.filter(x=>x.op==="add"),actions=[];
 if(adds.length)actions.push({name:"cart.add_items",arguments:{items:adds.map(x=>({...x.item,evidence:x.evidence}))}});
 for(const op of ops){
  if(op.op==="defer_drink")actions.push({name:"cart.defer_drink",arguments:{evidence:op.evidence}});
  else if(op.op==="edit")actions.push({name:"cart.update_item",arguments:{line_id:op.lineId,fields:op.fields,evidence:op.evidence}});
  else if(op.op==="remove")actions.push({name:"cart.remove_item",arguments:{line_id:op.lineId,evidence:op.evidence}});
  else if(op.op==="set")actions.push({name:"checkout.set_details",arguments:{fields:op.fields,evidence:op.evidence}});
 }
 const intent=actions.length?"order_change":"inquiry";
 return {ok:true,json:async()=>({choices:[{message:{content:JSON.stringify({reply:"OK",order:{intent,reply:"OK",actions}})}}]})};
};
const noFetch=async()=>{throw Error("unexpected fetch")};
test("AI2 two identical flavors retain separate line identities",()=>{const c=base();const r=applyOperations(s,c,"quero outra calabresa grande",plan(add(pizza(1),"outra calabresa grande")));assert.equal(r.items.length,3);assert.deepEqual(r.items.map(x=>x.lineId),["i1","i2","i3"]);assert.equal(c.items.length,2)});
test("AI2 edit only second pizza",()=>{const c=base();const r=applyOperations(s,c,"troca a segunda por quatro queijos",plan(edit("i2",{flavors:[5]},"troca a segunda por quatro queijos")));assert.equal(r.items[0].product,1);assert.equal(r.items[1].product,5);assert.equal(r.items[1].lineId,"i2")});
test("AI2 identifies the large pizza by size when multiple pizzas are in the cart",()=>{const c=identifyLines({items:[pizza(1,"G",[1,5]),pizza(1,"P",[1]),drink(10)],phase:"collect"});const r=applyOperations(s,c,"adiciona borda de catupiry na pizza grande",plan(edit("i1",{extras:[11]},"borda de catupiry na pizza grande")));assert.deepEqual(r.items.map(x=>x.extras),[[11],[],[]]);});
test("AI2 keeps size-only target ambiguous when two pizzas share that size",()=>{const c=identifyLines({items:[pizza(1,"G",[1]),pizza(4,"G",[4])],phase:"collect"});assert.throws(()=>applyOperations(s,c,"adiciona borda de catupiry na pizza grande",plan(edit("i1",{extras:[11]},"borda de catupiry na pizza grande"))),/Item ambíguo/);});
test("AI2 refuse ambiguous removal and preserve ingredients",()=>{const c=base();assert.throws(()=>applyOperations(s,c,"tira a cebola",plan({op:"remove",lineId:"i1",evidence:"tira a cebola"})));assert.throws(()=>applyOperations(s,c,"tira uma pizza",plan({op:"remove",lineId:"i2",evidence:"tira uma pizza"})));assert.equal(c.items.length,2)});
test("AI2 explicit deletion leaves other lines intact",()=>{const r=applyOperations(s,base(),"tira a primeira pizza",plan({op:"remove",lineId:"i1",evidence:"tira a primeira pizza"}));assert.deepEqual(r.items.map(x=>x.lineId),["i2"])});
test("AI2 rejects fabricated flavor, size, price inquiry and nonexistent line",()=>{const c=base();for(const [t,p] of [["quero uma grande",plan(add(pizza(1),"uma grande"))],["quero calabresa",plan(add(pizza(1),"quero calabresa"))],["quanto custa calabresa grande",plan(add(pizza(1),"calabresa grande"))],["troque a primeira por portuguesa",plan(edit("i99",{flavors:[4]},"troque a primeira por portuguesa"))]])assert.throws(()=>applyOperations(s,c,t,p));assert.equal(c.items.length,2)});
test("AI2 operations atomic if one fails",()=>{const c=base();assert.throws(()=>applyOperations(s,c,"adiciona uma Coca-Cola 2 litros e tira cebola",plan(add(drink(10),"Coca-Cola 2 litros"),{op:"remove",lineId:"i1",evidence:"tira cebola"})));assert.equal(c.items.length,2)});
test("AI2 multiple items and fields in one turn",async()=>{const t="quero duas pizzas grandes, uma calabresa e uma portuguesa, uma Coca-Cola 2 litros, retirada, Ana, cartão";const o=plan(add(pizza(1),"uma calabresa"),add(pizza(4),"uma portuguesa"),add(drink(10),"uma Coca-Cola 2 litros"),{op:"set",fields:{mode:"pickup",customer:"Ana",method:"Cartão"},evidence:"retirada, Ana, cartão"});o.ops[0].evidence="duas pizzas grandes, uma calabresa";o.ops[1].evidence="duas pizzas grandes, uma calabresa e uma portuguesa";const r=await cartTurn(s,null,t,cfg,env,mock(o));assert.equal(r.cart.items.length,3);assert.equal(r.cart.quote.total,12920);assert.equal(r.cart.phase,"review");const confirmed=await cartTurn(s,r.cart,"pode sim",cfg,env,noFetch);assert.equal(confirmed.cart.phase,"confirmed")});
test("AI2 deferred Coca-Cola preserves multiple pizzas",async()=>{const t="quero pizza grande de calabresa e uma pizza grande de portuguesa e uma Coca-Cola";const o=plan(add(pizza(1),"pizza grande de calabresa"),add(pizza(4),"pizza grande de portuguesa"),{op:"defer_drink",evidence:"uma Coca-Cola"});const r=await cartTurn(s,null,t,cfg,env,mock(o));assert.equal(r.cart.items.length,2);assert.equal(r.cart.pendingDrink,true);const d=await cartTurn(s,r.cart,"8",cfg,env,noFetch);assert.equal(d.cart.items.length,3);assert.equal(d.cart.items[2].product,6)});
test("AI2 provider plan refusal preserves draft and invalidates stale quote",async()=>{let c=null;for(const t of ["Quero uma pizza grande de calabresa","Não","Retirada","Ana","Dinheiro"]){const r=await cartTurn(s,c,t,cfg,env,noFetch);c=r.cart}assert.equal(c.phase,"review");const r=await cartTurn(s,c,"troque por uma opção que não existe",cfg,env,mock(plan(edit("i1",{flavors:[999]},"troque por uma opção que não existe"))));assert.equal(r.cart.items.length,1);assert.equal(r.cart.phase,"collect");assert.equal(r.cart.quote,null)});

test("explicit half-and-half pizza collapses two model adds into one averaged-price pizza",()=>{
 const c=identifyLines({items:[],phase:"collect"});
 const text="Quero uma pizza grande metade calabresa e metade portuguesa";
 const r=applyOperations(s,c,text,plan(
  add(pizza(1,"G",[1]),"pizza grande metade calabresa"),
  add(pizza(4,"G",[4]),"metade portuguesa")
 ));
 assert.equal(r.items.length,1);
 assert.deepEqual(r.items[0].flavors,[1,4]);
 assert.equal(r.items[0].product,1);
 assert.equal(r.items[0].size,"G");
});
