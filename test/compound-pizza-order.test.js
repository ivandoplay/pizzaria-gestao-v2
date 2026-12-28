import test from "node:test";
import assert from "node:assert/strict";
import {seed} from "../supabase/functions/_shared/core.js";
import {cartTurnLegacyForTests as cartTurn} from "../supabase/functions/_shared/cart.js";

test("preserves two explicit pizzas and answers a Coca-Cola price question in the same turn",async()=>{
 const state=seed();
 state.pizzaSizes=[
  {code:"G",name:"Grande",active:true,maxFlavors:3},
  {code:"M",name:"Média",active:true,maxFlavors:2},
  {code:"P",name:"Pequena",active:true,maxFlavors:1}
 ];
 const prices={1:{G:4800,M:4000,P:3200},2:{G:6000,M:5000,P:4000},3:{G:6240,M:5200,P:4160},4:{G:6720,M:5600,P:4480},5:{G:6960,M:5800,P:4640}};
 state.products=state.products.map(p=>({...p,prices:prices[p.id]||{},price:p.id===10?1800:p.price}));
 const message="Então eu quero uma pizza G, marguerita e portuguesa. E quero uma pizza M, frango com catupiry. E também eu quero saber o preço das coca-colas.";
 const settings={provider:"nvidia",fallback:"gemini",model:"",agent_ops:true,upsell:false,history:[],instructions:"",test_mode:true};
 const result=await cartTurn(state,null,message,settings,{});
 assert.equal(result.fallback,false);
 assert.equal(result.cart.items.length,2);
 assert.deepEqual(result.cart.items.map(x=>({flavors:x.flavors,size:x.size})),[
  {flavors:[2,4],size:"G"},
  {flavors:[3],size:"M"}
 ]);
 assert.match(result.reply,/Coca-Cola 350 ml/);
 assert.match(result.reply,/Coca-Cola 2 L/);
 assert.match(result.reply,/R\$\s*8,00/);
 assert.match(result.reply,/R\$\s*18,00/);
});


test("replays the 8438 compound order without losing pizza, drink or side",async()=>{
 const state=seed();
 state.pizzaSizes=[
  {code:"G",name:"Grande",active:true,maxFlavors:3},
  {code:"M",name:"Média",active:true,maxFlavors:2},
  {code:"P",name:"Pequena",active:true,maxFlavors:1}
 ];
 const prices={1:{G:4800,M:4000,P:3200},2:{G:6000,M:5000,P:4000},3:{G:6240,M:5200,P:4160},4:{G:6720,M:5600,P:4480},5:{G:6960,M:5800,P:4640}};
 state.products=state.products.map(p=>({...p,prices:prices[p.id]||{},price:p.id===10?1800:p.price}));
 const message="Então eu vou querer uma pizza tamanho G, tá bom? Eu quero a de calabresa e portuguesa. E quero uma pizza média, 4 queijos. De bebida você vai colocar uma coca-cola 2 litros. E também coloca, por favor, pra mim uma batata frita";
 const settings={provider:"nvidia",fallback:"gemini",model:"",agent_ops:true,upsell:true,history:[],instructions:"",test_mode:true};
 const result=await cartTurn(state,null,message,settings,{});
 assert.equal(result.fallback,false);
 assert.equal(result.cart.items.length,4);
 assert.deepEqual(result.cart.items.map(x=>({product:x.product,flavors:x.flavors,size:x.size})),[
  {product:1,flavors:[1,4],size:"G"},
  {product:5,flavors:[5],size:"M"},
  {product:10,flavors:undefined,size:null},
  {product:9,flavors:undefined,size:null}
 ]);
 assert.match(result.reply,/Calabresa/);
 assert.match(result.reply,/Portuguesa/);
 assert.match(result.reply,/Quatro queijos/);
 assert.match(result.reply,/Coca-Cola 2 L/i);
 assert.match(result.reply,/Batata frita/i);
 assert.doesNotMatch(result.reply,/acrescentar alguma bebida/i);
});

test("understands 'o cardápio porfavor' as a catalog request",async()=>{
 const state=seed();
 const settings={provider:"nvidia",fallback:"gemini",model:"",agent_ops:true,upsell:true,history:[],instructions:"",test_mode:true};
 const result=await cartTurn(state,null,"O cardápio porfavor",settings,{});
 assert.equal(result.catalogAnswer,true);
 assert.match(result.reply,/cardápio|sabores|pizza/i);
 assert.equal(result.cart.items.length,0);
});
