import test from "node:test";
import assert from "node:assert/strict";
import {cartTurnLegacyForTests as cartTurn} from "../supabase/functions/_shared/cart.js";
import {seed} from "../supabase/functions/_shared/core.js";

const settings={provider:"nvidia",agent_ops:true,test_mode:true,upsell:true,history:[],hours:{},instructions:"Somente simulação."};
const env={};

test("recovers a half-and-half pizza when the customer omits the word pizza",async()=>{
 const state=seed();
 const result=await cartTurn(state,null,"Tá bom, então anota aí: grande meio a meio calabresa e portuguesa.",settings,env,async()=>{throw new Error("No provider configured in deterministic unit test")});
 assert.equal(result.cart.items.length,1);
 assert.equal(result.cart.items[0].size,"G");
 assert.deepEqual([...result.cart.items[0].flavors].sort((a,b)=>a-b),[1,4]);
 assert.match(result.reply,/Gostaria de acrescentar alguma bebida/);
});

test("selects a listed Coca-Cola by its stated price",async()=>{
 const state=seed();
 state.products.find(p=>p.id===10).price=1800;
 const cart={items:[],customer:"",address:"",zone:"",method:"",changeFor:null,pixTiming:"",phase:"collect",quote:null,mode:"",offered:true,awaiting:"drinkChoice",pendingDrink:true,drinkList:{at:Date.now(),sodas:false,options:[{id:6,price:800},{id:10,price:1800}]}};
 const result=await cartTurn(state,cart,"Coca-Cola por 18 reais, por favor",settings,env,async()=>{throw new Error("No provider configured in deterministic unit test")});
 assert.equal(result.cart.items.length,1);
 assert.equal(result.cart.items[0].product,10);
 assert.equal(result.cart.pendingDrink,false);
 assert.match(result.reply,/Como você prefere receber/);
});
