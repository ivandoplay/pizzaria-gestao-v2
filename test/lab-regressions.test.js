import test from "node:test";
import assert from "node:assert/strict";
import {seed} from "../supabase/functions/_shared/core.js";
import {cartTurnAi} from "../supabase/functions/_shared/cart.js";
import {configuredFallback} from "../supabase/functions/_shared/dialogue-eval.js";

test("Coca-Cola 2 litros resolve mesmo com 'por favor' no fim", async()=>{
  const state=seed();
  const cart={
    items:[],customer:"",address:"",zone:"",method:"",changeFor:null,pixTiming:"",
    phase:"collect",quote:null,mode:"",offered:false,awaiting:"drink",
    lastQuestion:"Qual opção você prefere?",pendingPizza:false,selectedSize:"",
    pendingDrink:true,
    optionsContext:{kind:"drink",options:[{id:6,price:800},{id:10,price:1400}]}
  };
  const result=await cartTurnAi(state,cart,"Quero a Coca-Cola 2 litros, por favor.",{provider:"kilo",test_mode:true,upsell:false},{});
  assert.ok(result.cart.items.some(item=>item.product===10),"deve adicionar Coca-Cola 2 L");
  assert.equal(result.cart.pendingDrink,false);
});

test("laboratório mantém failover quando os papéis dos provedores são invertidos",()=>{
  const cfg={settings:{provider:"nvidia",fallback:"kilo",fallback_routes:{}},NVIDIA_API_KEY:"nvidia-key",KILO_API_KEY:"kilo-key"};
  assert.equal(configuredFallback(cfg,"nvidia"),"kilo");
  assert.equal(configuredFallback(cfg,"kilo"),"nvidia");
});

test("suporte não fica preso solicitando foto após receber número e descrição",async()=>{
  const state=seed();
  const cart={items:[],phase:"collect",support:{active:true,orderReference:"1234",details:"Pedi calabresa, mas veio frango.",awaiting:"details"}};
  const result=await cartTurnAi(state,cart,"Não consigo tirar foto agora. Quero falar com uma pessoa.",{provider:"kilo",test_mode:true,history:[]},{});
  assert.match(result.rule,/ai_only_order_support/);
  assert.doesNotMatch(result.reply,/foto|comprovante/i);
  assert.equal(result.cart.support.awaiting,"resolution");
});
