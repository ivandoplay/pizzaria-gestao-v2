import test from "node:test";
import assert from "node:assert/strict";
import {buildTurnContext,validateTurnDecision,TURN_ACTIONS,interpretTurn} from "../supabase/functions/_shared/orchestrator.js";

const state={
 products:[{id:1,name:"Calabresa",category:"Pizza",price:0,prices:{M:4200},active:true,stock:null},{id:2,name:"Coca-Cola 2L",category:"Bebida",price:1200,active:true,stock:4},{id:3,name:"Indisponível",category:"Pizza",active:false,stock:null}],
 pizzaSizes:[{code:"M",name:"Média",active:true,maxFlavors:2}],
 zones:[{name:"Centro",fee:500}]
};
const settings={history:[{role:"customer",text:"Quero uma pizza"},{role:"assistant",text:"Qual tamanho?"}],hours:{},ai_policy:{}};

test("unified context includes message, recent dialogue, cart, active catalog and policies",()=>{
 const context=buildTurnContext(state,{phase:"collect",awaiting:"size",lastQuestion:"Qual tamanho?",items:[]},"Grande",settings);
 assert.equal(context.message,"Grande");
 assert.equal(context.history.length,2);
 assert.equal(context.cart.awaiting,"size");
 assert.equal(context.catalog.length,2);
 assert.equal(context.policies.explicitConfirmationRequired,true);
 assert.equal(context.policies.humanHandoffAvailable,false);
});

test("one decision contract accepts a contextual inquiry without actions",()=>{
 const context=buildTurnContext(state,null,"Vocês abrem hoje?",settings);
 const result=validateTurnDecision({intent:"inquiry",reply:"Vou conferir isso para você.",actions:[],clarification:null},context);
 assert.equal(result.intent,"inquiry");
 assert.deepEqual(result.actions,[]);
});

test("one decision contract accepts only allowlisted grounded actions",()=>{
 const context=buildTurnContext(state,null,"Quero uma Calabresa média",settings);
 const result=validateTurnDecision({intent:"order_change",reply:"Vou montar para você.",actions:[{name:"cart.add_items",arguments:{items:[{product:1,qty:1,size:"M",flavors:[1],extras:[],note:"",evidence:"uma Calabresa média"}]}}]},context);
 assert.equal(result.actions[0].name,"cart.add_items");
});

test("rejects actions with invented evidence or unknown tools",()=>{
 const context=buildTurnContext(state,null,"Quero uma Calabresa média",settings);
 assert.throws(()=>validateTurnDecision({intent:"order_change",reply:"",actions:[{name:"cart.add_items",arguments:{items:[{product:1,qty:1,evidence:"uma Portuguesa"}]}}]},context),/TURN_EVIDENCE_MISMATCH/);
 assert.throws(()=>validateTurnDecision({intent:"order_change",reply:"",actions:[{name:"database.write",arguments:{}}]},context),/TURN_SCHEMA_ACTION/);
});

test("confirmation requires a server action and handoff is not an available intent",()=>{
 const context=buildTurnContext(state,null,"Sim",settings);
 assert.throws(()=>validateTurnDecision({intent:"confirmation",reply:"Confirmado",actions:[]},context),/TURN_CONFIRMATION_ACTION/);
 assert.throws(()=>validateTurnDecision({intent:"handoff",reply:"",actions:[]},context),/TURN_SCHEMA_INTENT/);
});

test("empty model responses are rejected before reaching the customer",()=>{
 const context=buildTurnContext(state,null,"Oi",settings);
 assert.throws(()=>validateTurnDecision({intent:"conversation",reply:"",actions:[],clarification:null,dadosParciais:null},context),/TURN_REPLY_EMPTY/);
});
test("the public action vocabulary is explicit and unique",()=>{
 assert.equal(new Set(TURN_ACTIONS).size,TURN_ACTIONS.length);
 assert.ok(TURN_ACTIONS.includes("media.send_menu"));
 assert.equal(TURN_ACTIONS.includes("human.request"),false);
});

test("rejects prices that are not present in the trusted catalog or delivery areas",()=>{
 const context=buildTurnContext(state,null,"Quanto custa?",settings);
 assert.throws(()=>validateTurnDecision({intent:"inquiry",reply:"Custa R$ 99,90.",actions:[]},context),/TURN_UNGROUNDED_PRICE/);
 assert.equal(validateTurnDecision({intent:"inquiry",reply:"A Coca-Cola custa R$ 12,00.",actions:[]},context).reply,"A Coca-Cola custa R$ 12,00.");
});

test("accepts totals grounded in a server-generated cart summary",()=>{
 const toolResults=[{action:"cart.get_summary",ok:true,summary:"Subtotal: R$ 54,00\nEntrega: R$ 5,00\nTotal: R$ 59,00"}];
 const context=buildTurnContext(state,{phase:"collect",items:[]},"Pode preparar o resumo?",{...settings,toolResults});
 const result=validateTurnDecision({intent:"inquiry",reply:"O total do pedido é R$ 59,00.",actions:[]},context);
 assert.equal(result.reply,"O total do pedido é R$ 59,00.");
 assert.throws(()=>validateTurnDecision({intent:"inquiry",reply:"O total é R$ 60,00.",actions:[]},context),/TURN_UNGROUNDED_PRICE/);
});

test("confirmation cannot be mixed with other actions and human request is not an allowed tool",()=>{
 const context=buildTurnContext(state,null,"Sim",settings);
 assert.throws(()=>validateTurnDecision({intent:"confirmation",reply:"",actions:[{name:"orders.confirm",arguments:{}},{name:"cart.get_summary",arguments:{}}]},context),/TURN_CONFIRMATION_ACTION/);
 assert.throws(()=>validateTurnDecision({intent:"inquiry",reply:"",actions:[{name:"human.request",arguments:{reason:"Pedido errado"}}]},context),/TURN_SCHEMA_ACTION/);
});


test("read-only and confirmation actions tolerate harmless model metadata",()=>{
 const context=buildTurnContext(state,null,"Quais são os horários?",settings);
 for(const name of ["store.get_hours","cart.get_summary","checkout.request_confirmation","orders.confirm","media.send_menu"]){
  const intent=name==="orders.confirm"?"confirmation":"inquiry";
  const result=validateTurnDecision({intent,reply:"Certo.",actions:[{name,arguments:{reasoning:"metadata ignored by executor"}}],clarification:null},context);
  assert.equal(result.actions[0].name,name);
 }
});

test("primary failure falls back to the configured secondary provider",async()=>{
 const calls=[];
 const result=await interpretTurn(state,null,"Vocês abrem hoje?",{...settings,provider:"nvidia",fallback:"kilo",history:[]},{
  NVIDIA_API_KEY:"nvidia-test",NVIDIA_MODEL:"test-model",KILO_API_KEY:"kilo-test",KILO_MODEL:"test/model"
 },async(url)=>{
  const host=new URL(url).hostname;calls.push(host);
  if(host==="integrate.api.nvidia.com")return {ok:false,status:503};
  return {ok:true,json:async()=>({choices:[{message:{content:JSON.stringify({intent:"inquiry",reply:"Vou conferir isso para você.",actions:[],clarification:null,dadosParciais:null})}}]})};
 });
 assert.equal(result.provider,"kilo");
 assert.deepEqual(calls,["integrate.api.nvidia.com","ai-gateway.kilo.ai"]);
});

test("sensitive data skips an unapproved primary and uses only an approved secondary",async()=>{
 const calls=[];
 const result=await interpretTurn(state,null,"Meu nome é Ana, entrega na Rua das Flores 25.",{...settings,provider:"nvidia",fallback:"kilo",history:[]},{
  NVIDIA_API_KEY:"nvidia-test",NVIDIA_MODEL:"test-model",KILO_API_KEY:"kilo-test",KILO_MODEL:"test/model",KILO_PII_APPROVED:"true"
 },async(url)=>{
  const host=new URL(url).hostname;calls.push(host);
  return {ok:true,json:async()=>({choices:[{message:{content:JSON.stringify({intent:"inquiry",reply:"Vou continuar seu atendimento.",actions:[],clarification:null,dadosParciais:null})}}]})};
 });
 assert.equal(result.provider,"kilo");
 assert.deepEqual(calls,["ai-gateway.kilo.ai"]);
});


test("semantic intent/action mismatch gets one corrective retry before provider fallback",async()=>{
 const calls=[];
 const env={NVIDIA_API_KEY:"nvidia-test",NVIDIA_MODEL:"test-model",KILO_API_KEY:"kilo-test",KILO_MODEL:"test/model"};
 const result=await interpretTurn(state,null,"Quero adicionar uma Calabresa média",{...settings,provider:"nvidia",fallback:"kilo",history:[]},env,async(url,init)=>{
  const host=new URL(url).hostname;calls.push(host);
  const prompt=JSON.parse(init.body).messages.map(x=>x.content||"").join("\n");
  const decision=calls.length===1
   ?{intent:"conversation",reply:"Claro!",actions:[{name:"cart.add_items",arguments:{items:[{product:1,qty:1,size:"M",flavors:[1],extras:[],note:"",evidence:"Calabresa"}]}}],clarification:null,dadosParciais:null}
   :{intent:"order_change",reply:"Anotei!",actions:[{name:"cart.add_items",arguments:{items:[{product:1,qty:1,size:"M",flavors:[1],extras:[],note:"",evidence:"Calabresa"}]}}],clarification:null,dadosParciais:null};
  if(calls.length===2)assert.match(prompt,/intenção e as ações precisam ser compatíveis/i);
  return {ok:true,json:async()=>({choices:[{message:{content:JSON.stringify(decision)}}]})};
 });
 assert.equal(result.provider,"nvidia");
 assert.deepEqual(calls,["integrate.api.nvidia.com","integrate.api.nvidia.com"]);
});


test("configured provider attempts are all used to repair invalid decisions before fallback",async()=>{
 const calls=[];
 const env={NVIDIA_API_KEY:"nvidia-test",NVIDIA_MODEL:"test-model",KILO_API_KEY:"kilo-test",KILO_MODEL:"test/model"};
 const result=await interpretTurn(state,null,"Vocês abrem hoje?",{...settings,provider:"nvidia",fallback:"kilo",ai_policy:{provider_attempts:3},history:[]},env,async(url,init)=>{
  const host=new URL(url).hostname;calls.push(host);
  const body=JSON.parse(init.body);
  const prompt=body.messages.map(message=>message.content||"").join("\\n");
  if(calls.length<3){
   if(calls.length>1)assert.match(prompt,/TURN_REPLY_EMPTY/);
   return {ok:true,json:async()=>({choices:[{message:{content:JSON.stringify({intent:"inquiry",reply:"",actions:[],clarification:null,dadosParciais:null})}}]})};
  }
  return {ok:true,json:async()=>({choices:[{message:{content:JSON.stringify({intent:"inquiry",reply:"Sim, estamos abertos no horário cadastrado.",actions:[],clarification:null,dadosParciais:null})}}]})};
 });
 assert.equal(result.provider,"nvidia");
 assert.equal(result.reply,"Sim, estamos abertos no horário cadastrado.");
 assert.deepEqual(calls,["integrate.api.nvidia.com","integrate.api.nvidia.com","integrate.api.nvidia.com"]);
});
