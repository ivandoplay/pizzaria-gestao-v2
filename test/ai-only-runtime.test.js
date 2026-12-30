import test from "node:test";
import assert from "node:assert/strict";
import { cartTurnAi as cartTurn } from "../supabase/functions/_shared/cart.js";
import { seed } from "../supabase/functions/_shared/core.js";
import { recentDialogue } from "../supabase/functions/_shared/conversation.js";

const settings={provider:"nvidia",model:"nvidia/nemotron-3.5-super-vl-120b-a12b",agent_ops:true,test_mode:true,upsell:true,history:[],hours:{},instructions:"Somente simulação."};
const env={NVIDIA_API_KEY:"test-key",NVIDIA_MODEL:settings.model};
const response=decision=>({ok:true,json:async()=>({choices:[{finish_reason:"stop",message:{content:JSON.stringify(decision)}}]})});
const turn=(intent,reply,actions=[])=>({intent,reply,actions,clarification:null,dadosParciais:{customer:null,address:null,zone:null,method:null}});

test("clear pickup answer advances checkout without another model call",async()=>{
 const state=seed();let calls=0;
 const stored={items:[{product:1,qty:1,size:"G",flavors:[1],extras:[],note:""}],phase:"collect",mode:"",offered:true,customer:"",address:"",zone:"",method:"",changeFor:null,awaiting:"mode"};
 const fetcher=async()=>{calls++;throw new Error("model should not be called for an explicit pickup answer")};
 const result=await cartTurn(state,stored,"Eu quero retirar no local",settings,env,fetcher);
 assert.equal(calls,0);
 assert.equal(result.cart.mode,"pickup");
 assert.match(result.reply,/nome/i);
 assert.equal(result.rule,"deterministic_fulfillment_choice");
});

test("customer name parser accepts punctuation and natural introductions locally",async()=>{
 for(const [message,expected] of [["Ivan.","Ivan"],["Meu nome é João da Silva.","João da Silva"],["Me chamo Ana, por favor","Ana"]]){
  const state=seed();let calls=0;
  const stored={items:[{product:1,qty:1,size:"G",flavors:[1],extras:[],note:""}],phase:"collect",mode:"pickup",offered:true,customer:"",address:"",zone:"",method:"",changeFor:null,awaiting:"name"};
  const result=await cartTurn(state,stored,message,settings,env,async()=>{calls++;throw Error("PII must not reach a provider")});
  assert.equal(calls,0,message);
  assert.equal(result.cart.customer,expected,message);
  assert.equal(result.rule,"deterministic_customer_name",message);
 }
});

test("customer name is captured locally without sending PII to NVIDIA",async()=>{
 const state=seed();let calls=0;
 const stored={items:[{product:1,qty:1,size:"G",flavors:[1],extras:[],note:""}],phase:"collect",mode:"pickup",offered:true,customer:"",address:"",zone:"",method:"",changeFor:null,awaiting:"name"};
 const fetcher=async()=>{calls++;throw new Error("personal name must not be sent to a provider")};
 const result=await cartTurn(state,stored,"Ivan",settings,env,fetcher);
 assert.equal(calls,0);
 assert.equal(result.cart.customer,"Ivan");
 assert.equal(result.rule,"deterministic_customer_name");
 assert.equal(result.cart.phase,"review");
});

test("every customer message reaches NVIDIA before any conversational answer",async()=>{
 const state=seed();let calls=0;
 const fetcher=async(url,init)=>{calls++;assert.match(url,/integrate\.api\.nvidia\.com/);return response(turn("conversation","Oi! Como posso te ajudar hoje?"));};
 const result=await cartTurn(state,null,"oi",settings,env,fetcher);
 assert.equal(calls,1);
 assert.equal(result.reply,"Oi! Como posso te ajudar hoje?");
 assert.equal(result.modelUsed,true);
 assert.equal(result.rule,"ai_only_response");
});

test("NVIDIA controls a catalog action and receives its result before replying",async()=>{
 const state=seed();let calls=0;let secondPrompt="";
 const fetcher=async(url,init)=>{
  calls++;
  const body=JSON.parse(init.body);
  if(calls===1)return response(turn("order_change","",[{name:"cart.add_items",arguments:{items:[{product:1,qty:1,size:"G",flavors:[1],extras:[],note:"",evidence:"pizza grande de calabresa"}]}}]));
  secondPrompt=body.messages.map(x=>x.content||"").join("\n");
  return response(turn("conversation","Anotei sua pizza grande de calabresa!"));
 };
 const result=await cartTurn(state,null,"Quero uma pizza grande de calabresa",settings,env,fetcher);
 assert.equal(calls,2);
 assert.equal(result.cart.items.length,1);
 assert.equal(result.cart.items[0].size,"G");
 assert.match(secondPrompt,/applied|toolResults/i);
 assert.equal(result.reply,"Anotei sua pizza grande de calabresa!");
});

test("NVIDIA self-corrects a rejected confirmation decision after a cart tool result",async()=>{
 const state=seed();let calls=0;let correctionPrompt="";
 const fetcher=async(url,init)=>{
  calls++;
  const body=JSON.parse(init.body);
  if(calls===1)return response(turn("order_change","",[{name:"cart.add_items",arguments:{items:[{product:1,qty:1,size:"G",flavors:[1],extras:[],note:"",evidence:"pizza grande de calabresa"}]}}]));
  if(calls===2)return response(turn("confirmation","Pedido confirmado.",[]));
  correctionPrompt=body.messages.map(x=>x.content||"").join("\n");
  return response(turn("conversation","Anotei sua pizza. Você prefere entrega ou retirada?"));
 };
 const result=await cartTurn(state,null,"Quero uma pizza grande de calabresa",settings,env,fetcher);
 assert.equal(calls,3);
 assert.equal(result.cart.items.length,1);
 assert.match(correctionPrompt,/TURN_CONFIRMATION_ACTION/);
 assert.match(result.reply,/entrega ou retirada/i);
 assert.equal(result.modelUsed,true);
});

test("NVIDIA must act on an order-change decision or ask a real clarification",async()=>{
 const state=seed();let calls=0;let correctionPrompt="";
 const fetcher=async(url,init)=>{
  calls++;
  const body=JSON.parse(init.body);
  if(calls===1)return response(turn("order_change","",[{name:"catalog.search",arguments:{query:"calabresa",category:"Pizza"}}]));
  if(calls===2)return response(turn("order_change","Oi! Como posso ajudar?",[]));
  if(calls===3){
   correctionPrompt=body.messages.map(x=>x.content||"").join("\n");
   return response(turn("order_change","Anotei sua pizza grande de calabresa.",[{name:"cart.add_items",arguments:{items:[{product:1,qty:1,size:"G",flavors:[1],extras:[],note:"",evidence:"pizza grande de calabresa"}]}}]));
  }
  return response(turn("conversation","Anotei sua pizza grande de calabresa! Você prefere entrega ou retirada?"));
 };
 const result=await cartTurn(state,null,"Quero uma pizza grande de calabresa",settings,env,fetcher);
 assert.equal(calls,4);
 assert.match(correctionPrompt,/TURN_ORDER_ACTION_REQUIRED/);
 assert.equal(result.cart.items.length,1);
 assert.match(result.reply,/Anotei sua pizza/i);
});

test("NVIDIA may select catalog products by their exact names",async()=>{
 const state=seed();let calls=0;
 const fetcher=async()=>{calls++;return response(calls===1?turn("order_change","",[{name:"cart.add_items",arguments:{items:[{product:"Calabresa",qty:1,size:"G",flavors:["Calabresa"],extras:[],note:"",evidence:"pizza grande de calabresa"}]}}]):turn("conversation","Sua pizza grande de calabresa foi adicionada. Você prefere entrega ou retirada?"));};
 const result=await cartTurn(state,null,"Quero uma pizza grande de calabresa",settings,env,fetcher);
 assert.equal(calls,2);
 assert.equal(result.cart.items[0].product,1);
 assert.equal(result.cart.items[0].flavors[0],1);
});

test("explicit confirmation is accepted only on a later turn after review was already shown",async()=>{
 const state=seed();let calls=0;
 const stored={items:[{product:1,qty:1,size:"G",flavors:[1],extras:[],note:""}],phase:"review",quote:{total:4800,lines:[]},awaiting:"review",mode:"pickup",customer:"Ivan"};
 const result=await cartTurn(state,stored,"Pode sim",settings,env,async()=>{calls++;throw Error("confirmation should be deterministic")});
 assert.equal(calls,0);
 assert.equal(result.cart.phase,"confirmed");
 assert.equal(result.cart.awaiting,"");
 assert.equal(result.rule,"deterministic_review_confirmation");
 assert.match(result.reply,/simulação já foi confirmada/i);
});

test("NVIDIA may request confirmation only after the server builds a complete review",async()=>{
 const state=seed();let calls=0;
 const fetcher=async()=>{
  calls++;
  if(calls===1)return response(turn("order_change","",[
   {name:"cart.add_items",arguments:{items:[{product:1,qty:1,size:"G",flavors:[1],extras:[],note:"",evidence:"pizza grande de calabresa"}]}},
   {name:"checkout.set_details",arguments:{fields:{customer:"Ana",address:"Rua das Flores 25",zone:"Centro",mode:"delivery",method:"Pix"},evidence:"entrega na Rua das Flores 25, Centro. Meu nome é Ana e vou pagar no Pix"}}
  ]));
  if(calls===2)return response(turn("checkout","Ana, confira seu pedido: pizza grande de calabresa, entrega no Centro e pagamento via Pix.",[{name:"checkout.request_confirmation",arguments:{}}]));
  return response(turn("conversation","Perfeito, Ana! Seu pedido está pronto para conferência. Posso confirmar?"));
 };
 const result=await cartTurn(state,null,"Quero uma pizza grande de calabresa, entrega na Rua das Flores 25, Centro. Meu nome é Ana e vou pagar no Pix. Pode sim.",settings,env,fetcher);
 assert.equal(calls,2);
 assert.equal(result.cart.items.length,1);
 assert.equal(result.cart.customer,"Ana");
 assert.equal(result.cart.phase,"review");
 assert.equal(result.cart.awaiting,"review");
 assert.ok(result.cart.quote);
 assert.match(result.reply,/Confira seu pedido/i);
});

test("autonomous loop suppresses a repeated completed tool action and uses its prior result",async()=>{
 const state=seed();let calls=0;let duplicatePrompt="";
 const repeated={name:"catalog.search",arguments:{query:"calabresa",category:"Pizza"}};
 const fetcher=async(url,init)=>{
  calls++;
  const prompt=JSON.parse(init.body).messages.map(x=>x.content||"").join("\\n");
  if(calls===1)return response(turn("inquiry","",[{...repeated}]));
  if(calls===2){duplicatePrompt=prompt;return response(turn("inquiry","",[{...repeated}]));}
  return response(turn("conversation","Encontrei as opções de calabresa no cardápio."));
 };
 const result=await cartTurn(state,null,"Quais pizzas de calabresa vocês têm?",settings,env,fetcher);
 assert.equal(calls,3);
 assert.match(duplicatePrompt,/catalog\.search/);
 assert.match(duplicatePrompt,/DUPLICATE_ACTION_SUPPRESSED/);
 assert.match(result.reply,/opções de calabresa/i);
 assert.equal(result.cart.items.length,0);
});

test("autonomous loop recovers from a rejected cart operation using tool feedback",async()=>{
 const state=seed();let calls=0;let recoveryPrompt="";
 const fetcher=async(url,init)=>{
  calls++;
  const prompt=JSON.parse(init.body).messages.map(x=>x.content||"").join("\\n");
  if(calls===1)return response(turn("order_change","",[{name:"cart.add_items",arguments:{items:[{product:999999,qty:1,size:"G",flavors:[999999],extras:[],note:"",evidence:"pizza grande de calabresa"}]}}]));
  if(calls===2){
   recoveryPrompt=prompt;
   return response(turn("order_change","",[{name:"cart.add_items",arguments:{items:[{product:1,qty:1,size:"G",flavors:[1],extras:[],note:"",evidence:"pizza grande de calabresa"}]}}]));
  }
  return response(turn("conversation","Agora sim, anotei sua pizza grande de calabresa! Você prefere entrega ou retirada?"));
 };
 const result=await cartTurn(state,null,"Quero uma pizza grande de calabresa",settings,env,fetcher);
 assert.equal(calls,3);
 assert.match(recoveryPrompt,/TOOL_EXECUTION_FAILED|Produto|indisponível|não encontrado/i);
 assert.equal(result.cart.items.length,1);
 assert.equal(result.cart.items[0].product,1);
 assert.match(result.reply,/entrega ou retirada/i);
});

test("autonomous tool budget stops before the 25th side effect and preserves the cart",async()=>{
 const state=seed();let calls=0;
 const fetcher=async()=>{
  calls++;
  if(calls===1||calls===2){
   const offset=(calls-1)*12;
   return response(turn("inquiry","",Array.from({length:12},(_,i)=>({name:"catalog.search",arguments:{query:"consulta-"+(offset+i)}}))));
  }
  return response(turn("inquiry","",[{name:"catalog.search",arguments:{query:"consulta-25"}}]));
 };
 const result=await cartTurn(state,null,"Quais opções vocês têm?",settings,env,fetcher);
 assert.equal(calls,3);
 assert.equal(result.handoff,false);
 assert.equal(result.rule,"ai_only_action_budget");
 assert.equal(result.cart.items.length,0);
});

test("autonomous reasoning limit hands off with context instead of inventing completion",async()=>{
 const state=seed();let calls=0;
 const fetcher=async()=>{
  calls++;
  return response(turn("inquiry","",[{name:"catalog.search",arguments:{query:"consulta-round-"+calls}}]));
 };
 const result=await cartTurn(state,null,"Quais opções vocês têm?",settings,env,fetcher);
 assert.equal(calls,8);
 assert.equal(result.handoff,false);
 assert.equal(result.rule,"ai_only_iteration_limit");
 assert.equal(result.silent,false);
 assert.equal(result.fallback,false);
 assert.equal(result.cart.items.length,0);
});

test("a completed order is retained only as an idempotency marker, not exposed as memory",async()=>{
 const state=seed();let prompt="";
 const previous={items:[{product:1,qty:2,size:"G",flavors:[1],extras:[],note:"Sem cebola",lineId:"i1"}],customer:"Ana",address:"Rua Antiga 999",zone:"Centro",method:"Pix",mode:"delivery",phase:"confirmed",orderId:123};
 const fetcher=async(url,init)=>{
  prompt=JSON.parse(init.body).messages.map(x=>x.content||"").join("\\n");
  return response(turn("conversation","Vamos começar um novo pedido. O que você gostaria?"));
 };
 const result=await cartTurn(state,previous,"Quero começar outro pedido",settings,env,fetcher);
 assert.doesNotMatch(prompt,/Rua Antiga 999|Sem cebola|Ana/);
 assert.match(prompt,/"phase":"confirmed"/);
 assert.match(prompt,/"items":\[\]/);
 assert.equal(result.cart.items.length,0);
 assert.equal(result.cart.customer,"");
 assert.equal(result.cart.address,"");
 assert.equal(result.cart.orderId,123);
});

test("the first new-order mutation clears the previous order id and all previous checkout details",async()=>{
 const state=seed();let calls=0;let firstPrompt="";
 const previous={items:[{product:1,qty:1,size:"G",flavors:[1],extras:[],note:"Sem cebola",lineId:"i1"}],customer:"Ana",address:"Rua Antiga 999",zone:"Centro",method:"Pix",mode:"delivery",phase:"confirmed",orderId:123};
 const fetcher=async(url,init)=>{
  calls++;
  const body=JSON.parse(init.body);
  if(calls===1){
   firstPrompt=body.messages.map(x=>x.content||"").join("\\n");
   return response(turn("order_change","",[{name:"cart.add_items",arguments:{items:[{product:1,qty:1,size:"G",flavors:[1],extras:[],note:"",evidence:"Quero uma pizza grande de calabresa"}]}}]));
  }
  return response(turn("conversation","Anotei sua pizza! Você prefere entrega ou retirada?"));
 };
 const result=await cartTurn(state,previous,"Quero uma pizza grande de calabresa",settings,env,fetcher);
 assert.equal(calls,2);
 assert.doesNotMatch(firstPrompt,/Rua Antiga 999|Sem cebola|Ana/);
 assert.equal(result.cart.phase,"collect");
 assert.equal(result.cart.orderId,undefined);
 assert.equal(result.cart.customer,"");
 assert.equal(result.cart.address,"");
 assert.equal(result.cart.method,"");
 assert.equal(result.cart.items.length,1);
});

test("NVIDIA outage never falls through to deterministic chatbot replies",async()=>{
 const state=seed();let calls=0;
 const fetcher=async()=>{calls++;return {ok:false,status:503,json:async()=>({})};};
 const result=await cartTurn(state,null,"Quero uma pizza grande de calabresa",settings,env,fetcher);
 assert.equal(calls,2);
 assert.equal(result.silent,false);
 assert.equal(result.handoff,false);
 assert.equal(result.fallback,false);
 assert.equal(result.rule,"ai_provider_unavailable");
 assert.match(result.reply,/instabilidade momentânea/);
});

test("NVIDIA remains conversational while closed-store confirmation is rejected",async()=>{
 const state=seed();let calls=0;let correctionPrompt="";
 const stored={items:[{product:1,qty:1,size:"G",flavors:[1],extras:[],note:""}],phase:"review",quote:{total:50,lines:[]},awaiting:"review"};
 const fetcher=async(url,init)=>{
  calls++;
  const body=JSON.parse(init.body);
  if(calls===1)return response(turn("confirmation","Pedido confirmado.",[{name:"orders.confirm",arguments:{}}]));
  correctionPrompt=body.messages.map(x=>x.content||"").join("\n");
  return response(turn("conversation","Estamos fechados agora, mas posso deixar seu pedido encaminhado para a equipe confirmar quando abrirmos."));
 };
 const result=await cartTurn(state,stored,"Sim, pode confirmar.",{...settings,storeOpen:false},env,fetcher);
 assert.equal(calls,2);
 assert.equal(result.cart.phase,"review");
 assert.equal(result.cart.awaiting,"review");
 assert.match(correctionPrompt,/STORE_CLOSED/);
 assert.match(result.reply,/fechados/i);
});

test("a completed order is a hard boundary for conversational history",()=>{
 const history=[
  {role:"customer",text:"Quero uma pizza de calabresa sem cebola."},
  {role:"assistant",text:"Pedido #123 confirmado!"},
  {role:"customer",text:"Oi, tudo bem?"}
 ];
 assert.deepEqual(recentDialogue(history),[{role:"cliente",text:"Oi, tudo bem?"}]);
});

test("AI-only runtime does not expose previous-order memory to NVIDIA",async()=>{
 const state=seed();let prompt="";
 const fetcher=async(url,init)=>{
  prompt=JSON.parse(init.body).messages.map(x=>x.content||"").join("\\n");
  return response(turn("conversation","Vamos montar um novo pedido!"));
 };
 const result=await cartTurn(state,null,"Quero fazer um pedido novo",{
  ...settings,ai_policy:{memory:false},
  customerMemory:{customer:"MEMORIA_ANTIGA_NAO_USAR",address:"Rua Antiga 999",items:[{product:1,qty:9,size:"G"}]},
  syntheticMemory:false
 },env,fetcher);
 assert.equal(result.reply,"Vamos montar um novo pedido!");
 assert.doesNotMatch(prompt,/MEMORIA_ANTIGA_NAO_USAR|Rua Antiga 999/);
});
