import test from "node:test";
import assert from "node:assert/strict";
import { cartTurnAi as cartTurn } from "../supabase/functions/_shared/cart.js";
import { seed } from "../supabase/functions/_shared/core.js";
import { buildTurnContext } from "../supabase/functions/_shared/orchestrator.js";

const settings={provider:"nvidia",model:"nvidia/nemotron-3.5-super-vl-120b-a12b",agent_ops:true,test_mode:true,upsell:true,history:[],hours:{},instructions:"Somente simulação."};
const env={NVIDIA_API_KEY:"test-key",NVIDIA_MODEL:settings.model};
const response=decision=>({ok:true,json:async()=>({choices:[{finish_reason:"stop",message:{content:JSON.stringify(decision)}}]})});
const turn=(intent,reply,actions=[])=>({intent,reply,actions,clarification:null,dadosParciais:{customer:null,address:null,zone:null,method:null}});

test("every customer message reaches NVIDIA before any conversational answer",async()=>{
 const state=seed();let calls=0;
 const fetcher=async(url,init)=>{calls++;assert.match(url,/integrate\.api\.nvidia\.com/);return response(turn("conversation","Oi! Como posso te ajudar hoje?"));};
 const result=await cartTurn(state,null,"oi",settings,env,fetcher);
 assert.equal(calls,1);
 assert.equal(result.reply,"Oi! Como posso te ajudar hoje?");
 assert.equal(result.modelUsed,true);
 assert.equal(result.rule,"ai_only_response");
});

test("explicit single pizza plus Coca-Cola without a size is captured locally and asks only for the drink presentation",async()=>{
 const state=seed();let calls=0;
 const result=await cartTurn(state,null,"Quero uma pizza de calabresa G e uma coca-cola",settings,env,async()=>{calls++;throw new Error("simple explicit pizza order must not need an LLM round")});
 assert.equal(calls,0);
 assert.equal(result.rule,"deterministic_simple_pizza_purchase");
 assert.equal(result.cart.items.length,1);
 assert.equal(result.cart.items[0].product,1);
 assert.equal(result.cart.items[0].size,"G");
 assert.equal(result.cart.pendingDrink,true);
 assert.match(result.reply,/Anotei sua pizza Calabresa G/i);
 assert.match(result.reply,/Coca-Cola/i);
 assert.match(result.reply,/qual opção você prefere/i);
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
 assert.equal(calls,1);
 assert.equal(result.cart.items.length,1);
 assert.equal(result.cart.items[0].size,"G");
 assert.equal(secondPrompt,"");
 assert.match(result.reply,/bebida|entrega|retirada/i);
 assert.equal(result.rule,"ai_only_mutation_committed");
});

test("autonomous loop repairs a failed catalog action using the next tool result",async()=>{
 const state=seed();let calls=0;let repairPrompt="";
 const fetcher=async(url,init)=>{
  calls++;const body=JSON.parse(init.body);
  if(calls===1)return response(turn("order_change","",[{name:"cart.add_items",arguments:{items:[{product:999,qty:1,size:"G",flavors:[999],extras:[],note:"",evidence:"pizza grande de calabresa"}]}}]));
  if(calls===2){repairPrompt=body.messages.map(x=>x.content||"").join("\n");return response(turn("order_change","",[{name:"cart.add_items",arguments:{items:[{product:1,qty:1,size:"G",flavors:[1],extras:[],note:"",evidence:"pizza grande de calabresa"}]}}]));}
  return response(turn("conversation","Anotei sua pizza grande de calabresa. Você prefere entrega ou retirada?"));
 };
 const result=await cartTurn(state,null,"Quero uma pizza grande de calabresa",settings,env,fetcher);
 assert.equal(calls,2);
 assert.match(repairPrompt,/toolResults|TOOL_NOT_IMPLEMENTED|PRODUCT/i);
 assert.equal(result.cart.items.length,1);
 assert.equal(result.cart.items[0].product,1);
 assert.match(result.reply,/bebida|entrega|retirada/i);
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
 assert.equal(calls,1);
 assert.equal(result.cart.items.length,1);
 assert.equal(correctionPrompt,"");
 assert.doesNotMatch(result.reply,/Pedido confirmado/i);
 assert.match(result.reply,/bebida|entrega|retirada/i);
 assert.equal(result.rule,"ai_only_mutation_committed");
});

test("NVIDIA must act on an order-change decision or ask a real clarification",async()=>{
 const state=seed();let calls=0;let correctionPrompt="";
 const fetcher=async(url,init)=>{
  calls++;
  const body=JSON.parse(init.body);
  if(calls===1)return response(turn("order_change","",[{name:"catalog.search",arguments:{query:"calabresa",category:"Pizza"}}]));
  if(calls===2)return response(turn("order_change","Oi! Como posso ajudar?",[]));
  if(calls===3){correctionPrompt=body.messages.map(x=>x.content||"").join("\n");return response(turn("order_change","Anotei sua pizza grande de calabresa.",[{name:"cart.add_items",arguments:{items:[{product:1,qty:1,size:"G",flavors:[1],extras:[],note:"",evidence:"pizza grande de calabresa"}]}}]));}
  return response(turn("conversation","Anotei sua pizza grande de calabresa. Você prefere entrega ou retirada?"));
 };
 const result=await cartTurn(state,null,"Quero uma pizza grande de calabresa",settings,env,fetcher);
 assert.equal(calls,3);
 assert.match(correctionPrompt,/TURN_ORDER_ACTION_REQUIRED/);
 assert.equal(result.cart.items.length,1);
 assert.match(result.reply,/bebida|entrega|retirada/i);
});

test("NVIDIA may select catalog products by their exact names",async()=>{
 const state=seed();let calls=0;
 const fetcher=async()=>{calls++;return response(calls===1?turn("order_change","",[{name:"cart.add_items",arguments:{items:[{product:"Calabresa",qty:1,size:"G",flavors:["Calabresa"],extras:[],note:"",evidence:"pizza grande de calabresa"}]}}]):turn("conversation","Sua pizza grande de calabresa foi adicionada. Você prefere entrega ou retirada?"));};
 const result=await cartTurn(state,null,"Quero uma pizza grande de calabresa",settings,env,fetcher);
 assert.equal(calls,1);
 assert.equal(result.cart.items[0].product,1);
 assert.equal(result.cart.items[0].flavors[0],1);
 assert.equal(result.rule,"ai_only_mutation_committed");
});

test("checkout request persists the next required field for local capture",async()=>{
 const state=seed();let calls=0;
 const stored={items:[{product:1,qty:1,size:"G",flavors:[1],extras:[],note:""}],customer:"",address:"",zone:"",method:"",mode:"pickup",phase:"collect",awaiting:"",offered:true};
 const fetcher=async(url,init)=>{
  calls++;
  return response(calls===1
   ?turn("checkout","Vou conferir os dados do seu pedido.",[{name:"checkout.request_confirmation",arguments:{}}])
   :turn("conversation","Seu pedido está quase pronto. Qual é o seu nome para anotar?"));
 };
 const result=await cartTurn(state,stored,"Pode preparar o resumo para finalizar?",settings,env,fetcher);
 assert.equal(calls,1);
 assert.equal(result.cart.awaiting,"name");
 assert.match(result.cart.lastQuestion,/nome/i);
 assert.match(result.reply,/nome/i);
});

test("NVIDIA builds a review without receiving stored customer identity or address",async()=>{
 const state=seed();let calls=0;let prompt="";
 const stored={items:[{product:1,qty:1,size:"G",flavors:[1],extras:[],note:""}],customer:"Ana",address:"Rua das Flores 25",zone:"Centro",method:"Pix",mode:"delivery",phase:"collect",quote:null,awaiting:""};
 const fetcher=async(url,init)=>{
  calls++;const body=JSON.parse(init.body);prompt=body.messages.map(x=>x.content||"").join("\n");
  return response(turn("checkout","Ana, confira seu pedido: pizza grande de calabresa, entrega no Centro e pagamento via Pix.",[{name:"checkout.request_confirmation",arguments:{}}]));
 };
 const result=await cartTurn(state,stored,"Pode preparar o resumo do meu pedido?",settings,env,fetcher);
 assert.equal(calls,1);
 assert.equal(result.cart.phase,"review");
 assert.equal(result.cart.awaiting,"review");
 assert.ok(result.cart.quote);
 assert.match(prompt,/hasCustomer/);
 assert.doesNotMatch(prompt,/Rua das Flores 25|Ana/);
 assert.match(result.reply,/Resumo do pedido/i);assert.match(result.reply,/Posso confirmar esse pedido/i);
});

test("successful secondary provider is marked as a fallback",async()=>{
 const state=seed();let nvidia=0,kilo=0;
 const configured={...settings,fallback:"kilo"};
 const keys={...env,KILO_API_KEY:"test-kilo-key",KILO_MODEL:"kilo-auto/free"};
 const fetcher=async(url,init)=>{
  if(url.includes("integrate.api.nvidia.com")){nvidia++;return {ok:false,status:503,json:async()=>({})};}
  kilo++;return response(turn("conversation","Consegui continuar pelo provedor secundário."));
 };
 const result=await cartTurn(state,null,"Oi, tudo bem?",configured,keys,fetcher);
 assert.equal(nvidia,1);
 assert.equal(kilo,1);
 assert.equal(result.provider,"kilo");
 assert.equal(result.fallback,true);
 assert.equal(result.modelUsed,true);
});

test("NVIDIA outage never falls through to deterministic chatbot replies",async()=>{
 const state=seed();let calls=0;
 const fetcher=async()=>{calls++;return {ok:false,status:503,json:async()=>({})};};
 const result=await cartTurn(state,null,"Quero uma pizza grande de calabresa",settings,env,fetcher);
 assert.equal(calls,1);
 assert.notEqual(result.silent,true);
 assert.equal(result.fallback,true);
 assert.equal(result.rule,"ai_provider_unavailable");
 assert.match(result.reply,/pedido continua salvo/i);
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


test("single-flavor pizza is normalized when the model omits the flavors array",async()=>{
 const state=seed();let calls=0;
 const fetcher=async()=>{
  calls++;
  return response(calls===1
   ?turn("order_change","",[{name:"cart.add_items",arguments:{items:[{product:"Calabresa",qty:1,size:"G",evidence:"pizza grande de calabresa"}]}}])
   :turn("conversation","Anotei sua pizza grande de calabresa. Você prefere entrega ou retirada?"));
 };
 const result=await cartTurn(state,null,"Quero uma pizza grande de calabresa",settings,env,fetcher);
 assert.equal(calls,1);
 assert.equal(result.cart.items.length,1);
 assert.deepEqual(result.cart.items[0].flavors,[1]);
 assert.equal(result.rule,"ai_only_mutation_committed");
});

test("repeated cart tool failures stop the model loop and ask for clarification",async()=>{
 const state=seed();let calls=0;
 const fetcher=async()=>{
  calls++;
  if(calls===1)return response(turn("order_change","",[{name:"cart.add_items",arguments:{items:[{product:999,qty:1,size:"G",flavors:[999],evidence:"pizza grande de calabresa"}]}}]));
  if(calls===2)return response(turn("order_change","",[{name:"cart.add_items",arguments:{items:[{product:998,qty:1,size:"G",flavors:[998],evidence:"pizza grande de calabresa"}]}}]));
  throw new Error("model loop should stop after repeated tool failures");
 };
 const result=await cartTurn(state,null,"Quero uma pizza grande de calabresa",settings,env,fetcher);
 assert.equal(calls,2);
 assert.equal(result.rule,"ai_only_tool_recovery_exhausted");
 assert.equal(result.cart.items.length,0);
 assert.match(result.reply,/confirmar o produto/i);
});


test("payment details produce the server-calculated review without another model round",async()=>{
 const state=seed();let calls=0;
 const stored={items:[{product:1,qty:1,size:"G",flavors:[1],extras:[],note:"",lineId:"i1"}],customer:"Ivan",address:"Avenida Manoel Divino 174",zone:"Centro",method:"",mode:"delivery",phase:"collect",quote:null,awaiting:"method",offered:true};
 const fetcher=async()=>{calls++;return response(turn("checkout","",[{name:"checkout.set_details",arguments:{fields:{method:"Pix"},evidence:"Pix"}}]));};
 const result=await cartTurn(state,stored,"Pix",settings,env,fetcher);
 assert.equal(calls,0);
 assert.equal(result.rule,"deterministic_checkout_data_capture");
 assert.equal(result.cart.phase,"review");
 assert.equal(result.cart.awaiting,"review");
 assert.match(result.reply,/Resumo do pedido/i);
 assert.match(result.reply,/Posso confirmar esse pedido/i);
 assert.match(result.reply,/Pix na entrega/i);
});

test("private name capture asks only the next checkout question, not the full repeated summary",async()=>{
 const state=seed();
 const stored={items:[{product:1,qty:1,size:"G",flavors:[1],extras:[],note:"",lineId:"i1"}],customer:"",address:"Avenida Manoel Divino 174",zone:"Centro",method:"",mode:"delivery",phase:"collect",quote:null,awaiting:"name",offered:true};
 const result=await cartTurn(state,stored,"Ivan",settings,env,async()=>{throw new Error("PII must not reach a model provider")});
 assert.equal(result.rule,"local_private_data_capture");
 assert.match(result.reply,/Como prefere pagar/i);
 assert.doesNotMatch(result.reply,/Confira seu pedido|Subtotal|Total:/i);
 assert.equal(result.cart.customer,"Ivan");
 assert.equal(result.cart.awaiting,"method");
});

test("server-calculated cart totals are trusted during AI decision validation",async()=>{
 const state=seed();let calls=0;
 const stored={items:[{product:1,qty:1,size:"G",flavors:[1],extras:[],note:"",lineId:"i1"}],customer:"Ivan",address:"Avenida Manoel Divino 174",zone:"Centro",method:"Pix",mode:"delivery",phase:"collect",quote:null,awaiting:"review",offered:true};
 const fetcher=async()=>{calls++;return response(turn("checkout","O total do seu pedido é R$ 53,00.",[{name:"checkout.request_confirmation",arguments:{}}]));};
 const result=await cartTurn(state,stored,"Pode preparar a confirmação?",settings,env,fetcher);
 assert.equal(calls,1);
 assert.equal(result.rule,"ai_only_checkout_review");
 assert.equal(result.cart.phase,"review");
 assert.match(result.reply,/Posso confirmar esse pedido/i);
});


test("provider retry policy is enforced per provider and still permits fallback",async()=>{
 const state=seed();let nvidia=0,kilo=0;
 const configured={...settings,fallback:"kilo",ai_policy:{provider_attempts:1}};
 const keys={...env,KILO_API_KEY:"test-kilo-key",KILO_MODEL:"kilo-auto/free"};
 const fetcher=async(url)=>{
  if(url.includes("integrate.api.nvidia.com")){nvidia++;return {ok:false,status:503,json:async()=>({})};}
  kilo++;return response(turn("conversation","Segui pelo provedor secundário."));
 };
 const result=await cartTurn(state,null,"Oi",configured,keys,fetcher);
 assert.equal(nvidia,1);
 assert.equal(kilo,1);
 assert.equal(result.provider,"kilo");
 assert.equal(result.fallback,true);
});


test("fulfillment choice 'consumir no local' is captured locally without an AI round",async()=>{
 const state=seed();let calls=0;
 const stored={items:[{product:1,qty:1,size:"G",flavors:[1],extras:[],note:""}],customer:"",address:"",zone:"",method:"",mode:"",phase:"collect",awaiting:"mode",offered:true};
 const result=await cartTurn(state,stored,"Consumir no local",settings,env,async()=>{calls++;return response(turn("conversation",""))});
 assert.equal(calls,0);
 assert.equal(result.cart.mode,"dine_in");
 assert.equal(result.cart.awaiting,"name");
 assert.match(result.reply,/nome/i);
 assert.equal(result.modelUsed,false);
 assert.equal(result.rule,"deterministic_fulfillment_capture");
});

test("natural dine-in variants produce a zero-fee review without asking for delivery data",async()=>{
 const state=seed();let calls=0;
 const stored={items:[{product:1,qty:1,size:"G",flavors:[1],extras:[],note:""}],customer:"Ivan",address:"",zone:"",method:"",mode:"",phase:"collect",awaiting:"mode",offered:true};
 const result=await cartTurn(state,stored,"Quero comer aqui",settings,env,async()=>{calls++;return response(turn("conversation",""))});
 assert.equal(calls,0);
 assert.equal(result.cart.mode,"dine_in");
 assert.equal(result.cart.phase,"review");
 assert.equal(result.cart.quote.fee,0);
 assert.equal(result.cart.quote.total,result.cart.quote.subtotal);
 assert.match(result.reply,/Consumo no local/);
 assert.doesNotMatch(result.reply,/Endereço|Taxa de entrega/);
});


test("ambiguous pizza edit asks which line without spending another model round",async()=>{
 const state=seed();let calls=0;
 const stored={items:[
  {product:1,qty:1,size:"G",flavors:[1],extras:[],note:"",lineId:"i1"},
  {product:4,qty:1,size:"G",flavors:[4],extras:[],note:"",lineId:"i2"}
 ],phase:"collect",customer:"",address:"",zone:"",method:"",mode:"",awaiting:"",offered:true};
 const fetcher=async()=>{
  calls++;
  return response(turn("order_change","",[{name:"cart.update_item",arguments:{line_id:"i1",fields:{extras:[11]},evidence:"borda de catupiry na pizza grande"}}]));
 };
 const result=await cartTurn(state,stored,"adiciona borda de catupiry na pizza grande",settings,env,fetcher);
 assert.equal(calls,1);
 assert.equal(result.rule,"ai_only_ambiguous_target");
 assert.match(result.reply,/Primeira pizza/);
 assert.match(result.reply,/Outra pizza/);
 assert.deepEqual(result.cart.items.map(x=>x.extras),[[],[]]);
});


test("explicit menu requests send the menu without an LLM round",async()=>{
 let calls=0;
 const fetcher=async()=>{calls++;throw Error("model must not be called for a pure menu request")};
 const result=await cartTurn(seed(),null,"Quero ver o cardápio",settings,env,fetcher);
 assert.equal(calls,0);
 assert.equal(result.sendMenuImage,true);
 assert.equal(result.rule,"deterministic_menu_request");
 assert.equal(result.modelUsed,false);
});

test("a standalone yes confirms a validated pending review without another model round",async()=>{
 const state=seed();let calls=0;
 const stored={items:[{lineId:"i1",product:1,qty:1,size:"G",flavors:[1],extras:[],note:""}],customer:"Ana Teste",address:"",zone:"",method:"Pix",mode:"pickup",phase:"review",awaiting:"review",quote:{lines:[{qty:1,name:"Calabresa · Grande",price:4800,note:""}],subtotal:4800,fee:0,total:4800}};
 const result=await cartTurn(state,stored,"Sim",settings,env,async()=>{calls++;throw new Error("model should not be called")});
 assert.equal(calls,0);
 assert.equal(result.cart.phase,"confirmed");
 assert.equal(result.rule,"deterministic_review_confirmation");
 assert.match(result.reply,/Pedido confirmado/);
});

test("a conversational name question persists its slot for a short local reply",async()=>{
 const state=seed();
 const stored={items:[{lineId:"i1",product:1,qty:1,size:"G",flavors:[1],extras:[],note:""}],customer:"",address:"",zone:"",method:"",mode:"",phase:"collect",awaiting:""};
 const asked=await cartTurn(state,stored,"Pode preparar o resumo?",settings,env,async()=>response(turn("conversation","Qual é o seu nome?")));
 assert.equal(asked.cart.awaiting,"name");
 const captured=await cartTurn(state,asked.cart,"Ana Teste",settings,env,async()=>{throw new Error("personal data must be captured locally")});
 assert.equal(captured.cart.customer,"Ana Teste");
});

test("order complaints stay in an autonomous support flow and never ask for delivery address",async()=>{
 const state=seed();let calls=0;
 const first=await cartTurn(state,null,"Meu pedido veio errado, quero falar com uma pessoa",settings,env,async()=>{calls++;throw Error("support must be local")});
 assert.equal(first.rule,"deterministic_order_support_reference");
 assert.match(first.reply,/número do pedido/i);
 const second=await cartTurn(state,first.cart,"O número é 1234. Pedi calabresa e veio frango.",settings,{...env,PF_SYNTHETIC_TEST_DATA:true},async()=>{calls++;return response(turn("conversation","Entendi o que aconteceu no pedido 1234. Sinto muito pelo transtorno. Não consigo consultar o registro daqui, mas entendi a divergência."))});
 assert.equal(second.rule,"ai_only_order_support");
 assert.match(second.reply,/pedido 1234/i);
 assert.doesNotMatch(second.reply,/foto|comprovante/i);
 assert.doesNotMatch(second.reply,/endereço/i);
 assert.equal(calls,1);
 assert.equal(second.modelUsed,true);
});

test("order support does not ask again for a reference already supplied",async()=>{
 const stored={items:[],phase:"collect",support:{active:true,orderReference:"1234",details:"O número é 1234. Pedi calabresa, mas veio frango.",awaiting:"resolution"}};
 const result=await cartTurn(seed(),stored,"Já passei o número e expliquei a divergência.",settings,{...env,PF_SYNTHETIC_TEST_DATA:true},async()=>response(turn("conversation","Qual é o número do pedido?")));
 assert.equal(result.rule,"ai_only_order_support");
 assert.match(result.reply,/pedido 1234/i);
 assert.doesNotMatch(result.reply,/qual é o número do pedido|endereço completo/i);
 assert.match(result.reply,/não consigo consultar/i);
 assert.match(result.reply,/calabresa.*frango/i);
});

test("a successful cart addition returns immediately and clears the pending drink slot",async()=>{
 const state=seed();let calls=0;
 const cart={items:[],phase:"collect",pendingDrink:true,awaiting:"drink",offered:false,optionsContext:{kind:"drink",options:[{id:6,price:800},{id:10,price:1400}]}};
 const fetcher=async()=>{calls++;return response(turn("order_change","",[{name:"cart.add_items",arguments:{items:[{product:6,qty:1,size:null,flavors:[],extras:[],note:"",evidence:"Coca-Cola 350 ml"}]}}]));};
 const result=await cartTurn(state,cart,"Coca-Cola 350 ml, uma unidade",settings,env,fetcher);
 assert.equal(calls,0);
 assert.equal(result.cart.items.length,1);
 assert.equal(result.cart.items[0].product,6);
 assert.equal(result.cart.pendingDrink,false);
 assert.equal(result.cart.drinkList,undefined);
 assert.equal(result.rule,"deterministic_drink_selection");
});

test("pickup review omits payment when the customer did not choose a method",async()=>{
 const state=seed();let calls=0;
 const fetcher=async()=>{calls++;return response(turn("checkout","",[
  {name:"cart.add_items",arguments:{items:[{product:6,qty:1,size:null,flavors:[],extras:[],note:"",evidence:"Coca-Cola 350 ml"}]}},
  {name:"checkout.set_details",arguments:{fields:{mode:"pickup",customer:"Ana Teste"},evidence:"retirar no balcão, nome Ana Teste"}}
 ]));};
 const result=await cartTurn(state,null,"Quero Coca-Cola 350 ml, retirar no balcão, nome Ana Teste",settings,env,fetcher);
 assert.equal(calls,0);
 assert.equal(result.rule,"deterministic_explicit_drink_capture");
 assert.equal(result.cart.phase,"review");
 assert.equal(result.cart.customer,"Ana Teste");
 assert.equal(result.cart.method,"");
 assert.match(result.reply,/Retirada no balcão/);
 assert.doesNotMatch(result.reply,/Pagamento/);
});

test("unqualified Coca-Cola request stores a grounded drink choice and price selection adds exactly once",async()=>{
 const state=seed();let calls=0;
 const first=await cartTurn(state,null,"Quero uma Coca-Cola",settings,env,async()=>{calls++;throw Error("drink options are deterministic")});
 assert.equal(first.rule,"deterministic_drink_options");
 assert.equal(first.cart.pendingDrink,true);
 const second=await cartTurn(state,first.cart,"Coca-Cola 350 ml",settings,env,async()=>{calls++;throw Error("drink selection is deterministic")});
 assert.equal(second.cart.items.length,1);
 assert.equal(second.cart.items[0].product,6);
 assert.equal(second.cart.pendingDrink,false);
 assert.equal(second.rule,"deterministic_drink_selection");
 assert.equal(calls,0);
});

test("a model-written review question is normalized to a trusted quote and deterministic confirmation",async()=>{
 const state=seed();let calls=0;
 const cart={items:[{product:1,qty:1,size:"G",flavors:[1],extras:[],note:""}],phase:"collect",mode:"pickup",customer:"Ana Teste",offered:true};
 const fetcher=async()=>{calls++;return response(turn("conversation","Seu pedido está assim. Está certo assim?"));};
 const review=await cartTurn(state,cart,"Pode conferir meu pedido?",settings,env,fetcher);
 assert.equal(review.cart.phase,"review");
 assert.equal(review.cart.awaiting,"review");
 assert.match(review.reply,/Resumo do pedido/);
 assert.doesNotMatch(review.reply,/Pagamento/);
 const confirmed=await cartTurn(state,review.cart,"Sim, pode confirmar.",settings,env,async()=>{calls++;throw Error("confirmation is deterministic")});
 assert.equal(confirmed.cart.phase,"confirmed");
 assert.equal(confirmed.rule,"deterministic_review_confirmation");
 assert.equal(calls,1);
});

test("contextual drink price and delivery details are captured in one turn without duplicate beverage",async()=>{
 const state=seed();state.products.find(p=>p.id===10).price=1800;let calls=0;
 const cart={items:[{product:1,qty:1,size:"G",flavors:[1,4],extras:[],note:""}],phase:"collect",pendingDrink:true,awaiting:"drink",offered:true,optionsContext:{kind:"drink",options:[{id:6,price:800},{id:10,price:1800}]}};
 const result=await cartTurn(state,cart,"Coca-Cola de 18 reais, entrega na Rua das Flores 25, Centro, nome Ana Teste, Pix na entrega",settings,env,async()=>{calls++;throw Error("checkout details must be captured locally")});
 assert.equal(calls,0);
 assert.equal(result.cart.items.length,2);
 assert.equal(result.cart.items.filter(x=>x.product===10).length,1);
 assert.equal(result.cart.mode,"delivery");
 assert.match(result.cart.address,/Rua das Flores 25/i);
 assert.equal(result.cart.zone,"Centro");
 assert.equal(result.cart.customer,"Ana Teste");
 assert.equal(result.cart.method,"Pix");
});

test("exact pending pizza size is captured locally without another provider call",async()=>{
 const state=seed();let calls=0;
 const cart={items:[{product:1,qty:1,size:null,flavors:[1],extras:[],note:""}],phase:"collect",pendingDrink:false,offered:true};
 const result=await cartTurn(state,cart,"Média, por favor.",settings,env,async()=>{calls++;throw Error("size slot is deterministic")});
 assert.equal(calls,0);
 assert.equal(result.cart.items[0].size,"M");
 assert.equal(result.rule,"deterministic_pending_pizza_size");
 assert.match(result.reply,/retirada|entrega|resumo/i);
});


test("a false model stock refusal is corrected only when the live catalog confirms availability",async()=>{
 const state=seed();let calls=0;
 const fetcher=async()=>{calls++;return response(turn("conversation","Não consegui adicionar a pizza grande de calabresa porque o produto está indisponível no momento."));};
 const result=await cartTurn(state,null,"Quero uma pizza grande de calabresa",settings,env,fetcher);
 assert.equal(calls,1);
 assert.equal(result.cart.items.length,0);
 assert.match(result.reply,/Calabresa.*disponível/i);
 assert.match(result.reply,/prefere outra opção/i);
 assert.equal(result.rule,"deterministic_catalog_availability_correction");
 assert.equal(result.modelUsed,true);
});


test("size slice questions are answered from catalog metadata without a provider",async()=>{
 const result=await cartTurn(seed(),null,"A pizza grande tem quantos pedaços?",settings,env,async()=>{throw new Error("catalog slice answer must not call a provider")});
 assert.match(result.reply,/não.*cadastrad/i);
 assert.equal(result.rule,"deterministic_size_information_unknown");
 assert.equal(result.modelUsed,false);
});
test("a half-and-half pizza is captured before answering an unknown slice-count question",async()=>{
 const result=await cartTurn(seed(),null,"Quero grande meio a meio calabresa e portuguesa. Quantos pedaços tem a grande?",settings,env,async()=>{throw new Error("slice question and explicit purchase must be handled locally")});
 assert.equal(result.rule,"deterministic_size_information_unknown_with_order");
 assert.equal(result.cart.items.length,1);
 assert.equal(result.cart.items[0].size,"G");
 assert.deepEqual(result.cart.items[0].flavors,[1,4]);
 assert.match(result.reply,/não tenho essa informação cadastrada/i);
 assert.match(result.reply,/Anotei sua pizza meio a meio de Calabresa e Portuguesa/i);
 assert.match(result.reply,/bebida/i);
});

test("a repeated half-and-half request is idempotent when other items are already in the cart",async()=>{
 const stored={items:[{product:6,qty:1,size:null,note:""}],phase:"collect",offered:true,mode:"pickup",customer:"Ana Teste"};
 const first=await cartTurn(seed(),stored,"Quero grande meio a meio calabresa e portuguesa.",settings,env,async()=>{throw new Error("half-and-half capture must be local")});
 assert.equal(first.rule,"deterministic_half_and_half_capture");
 assert.equal(first.cart.items.length,2);
 const second=await cartTurn(seed(),first.cart,"Quero grande meio a meio calabresa e portuguesa.",settings,env,async()=>{throw new Error("duplicate half-and-half must be detected locally")});
 assert.equal(second.rule,"deterministic_half_and_half_already_present");
 assert.equal(second.cart.items.length,2);
});

test("a pizza reported missing from a review is added without replacing existing items",async()=>{
 const stored={items:[{product:6,qty:1,size:null,note:""}],phase:"review",mode:"delivery",customer:"Jefferson Teste",address:"Rua das Flores 25",zone:"Centro",method:"Pix",pixTiming:"delivery",offered:true,quote:{subtotal:800,fee:500,total:1300}};
 const result=await cartTurn(seed(),stored,"Não, faltou a pizza grande meio a meio calabresa e portuguesa no resumo.",settings,env,async()=>{throw new Error("missing pizza recovery must be local")});
 assert.equal(result.rule,"deterministic_missing_pizza_recovery");
 assert.equal(result.cart.items.length,2);
 assert.equal(result.cart.items[0].product,6);
 assert.deepEqual(result.cart.items[1].flavors,[1,4]);
 assert.equal(result.cart.items[1].size,"G");
 assert.match(result.reply,/Calabresa.*Portuguesa|Portuguesa.*Calabresa/i);
});

test("a pending drink and a pizza plus pickup and name are captured in one compound turn",async()=>{
 const stored={items:[],phase:"collect",pendingDrink:true,awaiting:"drinkChoice",offered:false};
 const result=await cartTurn(seed(),stored,"Coca-Cola 350 ml e uma pizza grande de calabresa, por favor. Retirada, nome Ana Teste.",settings,env,async()=>{throw new Error("compound catalog and checkout capture must be local")});
 assert.equal(result.rule,"deterministic_compound_checkout_capture");
 assert.equal(result.cart.items.length,2);
 assert.equal(result.cart.items[0].product,6);
 assert.equal(result.cart.items[1].product,1);
 assert.equal(result.cart.items[1].size,"G");
 assert.equal(result.cart.mode,"pickup");
 assert.equal(result.cart.customer,"Ana Teste");
 assert.equal(result.cart.phase,"review");
 assert.match(result.reply,/Coca-Cola 350 ml/);
 assert.match(result.reply,/Calabresa.*Grande/);
});

test("a direct pizza replacement preserves size and other cart lines without a provider",async()=>{
 const stored={items:[
  {product:1,qty:1,size:"G",flavors:[1],extras:[],note:"",lineId:"p1"},
  {product:6,qty:1,size:null,note:"",lineId:"d1"}
 ],phase:"collect",mode:"pickup",customer:"Ana Teste",offered:true};
 const result=await cartTurn(seed(),stored,"Na verdade, troque por Margherita.",settings,env,async()=>{throw new Error("clear pizza replacement must be local")});
 assert.equal(result.rule,"deterministic_direct_flavor_replacement");
 assert.equal(result.cart.items.length,2);
 assert.equal(result.cart.items[0].product,2);
 assert.deepEqual(result.cart.items[0].flavors,[2]);
 assert.equal(result.cart.items[0].size,"G");
 assert.equal(result.cart.items[1].product,6);
});

test("declining a beverage and choosing pickup in the same turn advances checkout locally",async()=>{
 const stored={items:[{product:1,qty:1,size:"G",flavors:[1],extras:[],note:""}],phase:"collect",offered:false,awaiting:"upsell",lastQuestion:"Gostaria de acrescentar alguma bebida?"};
 const result=await cartTurn(seed(),stored,"Não, obrigado. Quero retirar.",settings,env,async()=>{throw new Error("compound decline and pickup must be local")});
 assert.equal(result.rule,"deterministic_fulfillment_capture");
 assert.equal(result.cart.mode,"pickup");
 assert.equal(result.cart.offered,true);
 assert.equal(result.cart.awaiting,"name");
 assert.match(result.reply,/nome/i);
 assert.doesNotMatch(result.reply,/bebida|pagamento/i);
});

test("a conversational beverage offer is persisted as the active slot and a decline advances to fulfillment",async()=>{
 const stored={items:[{product:1,qty:1,size:"G",flavors:[1],extras:[],note:""}],phase:"collect",mode:"",customer:"",offered:false,awaiting:""};
 const first=await cartTurn(seed(),stored,"Pode preparar o resumo?",settings,env,async()=>response(turn("conversation","Gostaria de acrescentar alguma bebida?")));
 assert.equal(first.cart.awaiting,"upsell");
 assert.match(first.cart.lastQuestion,/acrescentar alguma bebida/i);
 const second=await cartTurn(seed(),first.cart,"Não, obrigada.",settings,env,async()=>{throw new Error("declining a recorded upsell should be local")});
 assert.equal(second.rule,"deterministic_beverage_declined");
 assert.equal(second.cart.offered,true);
 assert.equal(second.cart.awaiting,"mode");
 assert.match(second.reply,/entrega|retirada|comer aqui/i);
 assert.doesNotMatch(second.reply,/acrescentar alguma bebida/i);
});

test("declining an upsell from the last displayed question advances without repeating it",async()=>{
 const stored={items:[{product:1,qty:1,size:"G",flavors:[1],extras:[],note:""}],phase:"collect",mode:"",customer:"",offered:false,awaiting:"",lastQuestion:"Gostaria de acrescentar alguma bebida?"};
 const result=await cartTurn(seed(),stored,"Não, obrigada.",settings,env,async()=>{throw new Error("a clear beverage decline must be local")});
 assert.equal(result.rule,"deterministic_beverage_declined");
 assert.equal(result.cart.offered,true);
 assert.doesNotMatch(result.reply,/acrescentar alguma bebida/i);
 assert.match(result.reply,/entrega|retirada|comer aqui/i);
});

test("a short acknowledgement after farewell does not reopen checkout",async()=>{
 const stored={items:[{product:1,qty:1,size:"G",flavors:[1],extras:[],note:""}],phase:"collect",mode:"",customer:"Ana Teste",offered:true,lastReply:"Obrigado pelo contato! Se precisar de algo mais, é só chamar."};
 const result=await cartTurn(seed(),stored,"Sim",settings,env,async()=>{throw new Error("farewell acknowledgement must not reopen checkout")});
 assert.equal(result.rule,"deterministic_after_goodbye_acknowledgement");
 assert.match(result.reply,/quando precisar/i);
 assert.doesNotMatch(result.reply,/Como você prefere receber/i);
});

test("information-only replies do not leave a stale checkout slot on an empty cart",async()=>{
 const result=await cartTurn(seed(),null,"Aceitam Pix?",settings,env,async()=>response(turn("conversation","Sim, aceitamos Pix. Se quiser fazer um pedido, é só me dizer o que deseja.")));
 assert.equal(result.cart.items.length,0);
 assert.equal(result.cart.awaiting,"");
});
test("asking about drinks preserves a direct payment choice stated in the same message",async()=>{
 const state=seed();state.products.find(p=>p.id===10).price=1800;
 const stored={items:[{product:1,qty:1,size:"G",flavors:[1],extras:[],note:""}],customer:"Ana Teste",address:"Rua das Flores, 25",zone:"Centro",method:"",mode:"delivery",phase:"collect",awaiting:"",offered:true};
 const menu=await cartTurn(state,stored,"Pix na entrega. Tem bebida? Quais opções vocês têm?",settings,env,async()=>{throw new Error("drink menu should be local")});
 assert.equal(menu.cart.method,"Pix");
 assert.equal(menu.cart.pendingDrink,true);
 const chosen=await cartTurn(state,menu.cart,"Coca-Cola 2 L",settings,env,async()=>{throw new Error("drink choice should be local")});
 assert.equal(chosen.cart.method,"Pix");
 assert.equal(chosen.cart.phase,"review");
 assert.match(chosen.reply,/Posso confirmar/i);
 assert.doesNotMatch(chosen.reply,/Como prefere pagar/i);
});
test("support follow-up does not imply an unavailable return or resolution",async()=>{
 const stored={items:[],phase:"collect",support:{active:true,orderReference:"1234",details:"Pedi calabresa, mas veio frango.",awaiting:"resolution"}};
 const result=await cartTurn(seed(),stored,"Obrigado por reconhecer. Fico por aqui aguardando o retorno.",settings,env,async()=>{throw new Error("support limit clarification should be local")});
 assert.equal(result.rule,"deterministic_order_support_limit_clarification");
 assert.match(result.reply,/não consigo.*acompanhar um retorno/i);
});
test("fulfillment and customer name are asked in separate turns",async()=>{
 const stored={items:[{product:1,qty:1,size:"G",flavors:[1],extras:[],note:""}],customer:"",address:"",zone:"",method:"",mode:"",phase:"collect",awaiting:"",offered:true};
 const result=await cartTurn(seed(),stored,"Quero uma pizza grande de calabresa",settings,env,async()=>response(turn("conversation","Perfeito! Vai ser entrega, retirada ou consumo no local? E qual seu nome?")));
 assert.equal(result.rule,"deterministic_single_slot_prompt");
 assert.match(result.reply,/como você prefere receber/i);
 assert.match(result.reply,/entregar|retirar|comer aqui/i);
 assert.doesNotMatch(result.reply,/nome/i);
});


test("prefixed half-and-half requests are captured in one turn without a model call",async()=>{
 const result=await cartTurn(seed(),null,"Tá bom, sem problema. Quero uma grande meio a meio calabresa e portuguesa.",settings,env,async()=>{throw new Error("explicit half-and-half should be deterministic")});
 assert.equal(result.rule,"deterministic_half_and_half_capture");
 assert.equal(result.cart.items.length,1);
 assert.equal(result.cart.items[0].size,"G");
 assert.deepEqual(result.cart.items[0].flavors,[1,4]);
 assert.match(result.reply,/Anotei sua pizza meio a meio/i);
 assert.doesNotMatch(result.reply,/Qual sabor você prefere/i);
});


test("an incomplete two-flavor pizza is acknowledged only once before asking its size",async()=>{
 const result=await cartTurn(seed(),null,"Quero uma pizza de calabresa e quatro queijos",settings,env,async()=>{throw new Error("explicit two-flavor capture should be deterministic")});
 assert.equal(result.rule,"deterministic_explicit_pizza_capture");
 assert.equal(result.cart.items.length,1);
 assert.equal(result.cart.items[0].size,null);
 assert.equal((result.reply.match(/Anotei/gi)||[]).length,1);
 assert.match(result.reply,/Qual tamanho da pizza você prefere/i);
});


test("delivery address parsing does not mistake the final r of entregar for a street abbreviation",async()=>{
 const state=seed();
 const stored={items:[{lineId:"i1",product:1,qty:1,size:"G",flavors:[1],extras:[],note:""}],customer:"",address:"",zone:"",method:"",mode:"",phase:"collect",awaiting:"mode",offered:true};
 const result=await cartTurn(state,stored,"Quero entregar. Rua das Flores 25, Centro. Nome Jefferson Teste. Pagamento Pix na entrega.",settings,env,async()=>{throw Error("checkout details should be captured locally")});
 assert.equal(result.cart.address,"Rua das Flores 25");
 assert.equal(result.cart.zone,"Centro");
 assert.equal(result.cart.customer,"Jefferson Teste");
 assert.equal(result.cart.method,"Pix");
 assert.equal(result.cart.mode,"delivery");
 assert.equal(result.cart.phase,"review");
});

test("a side question about Pix does not repeat the pending pizza-size question",async()=>{
 const state=seed();
 const stored={items:[{lineId:"i1",product:1,qty:1,size:null,flavors:[1],extras:[],note:""}],customer:"",address:"",zone:"",method:"",mode:"",phase:"collect",awaiting:"size",offered:true,lastQuestion:"Qual tamanho da pizza você prefere?"};
 const result=await cartTurn(state,stored,"Aceita Pix?",settings,env,async()=>{throw Error("grounded side question should not need a model")});
 assert.equal(result.rule,"deterministic_side_question");
 assert.match(result.reply,/Pix/);
 assert.doesNotMatch(result.reply,/Qual tamanho/i);
 assert.equal(result.cart.items[0].size,null);
 assert.equal(result.cart.awaiting,"size");
});

test("support details are included in the bounded model context without exposing unrelated identity data",()=>{
 const context=buildTurnContext(seed(),{items:[],phase:"collect",support:{active:true,awaiting:"resolution",orderReference:"1234",details:"Pedi calabresa, mas veio frango",closed:false},customer:"Ana Teste",address:"Rua das Flores 25"},"Já expliquei a divergência.",{history:[]});
 assert.deepEqual(context.cart.support,{active:true,awaiting:"resolution",orderReference:"1234",details:"Pedi calabresa, mas veio frango",closed:false});
 assert.equal(context.cart.hasCustomer,true);
 assert.equal(context.cart.hasAddress,true);
 assert.doesNotMatch(JSON.stringify(context.cart),/Ana Teste|Rua das Flores 25/);
});

test("a payment availability question preserves an unfinished pizza size without replaying the pending question",async()=>{
 const stored={items:[{lineId:"i1",product:1,qty:1,size:null,flavors:[1],extras:[],note:""}],phase:"collect",awaiting:"size",pendingPizza:true,offered:true,lastQuestion:"Qual tamanho da pizza você prefere?"};
 const result=await cartTurn(seed(),stored,"Aceita Pix?",settings,env,async()=>{throw new Error("payment availability is a grounded side question")});
 assert.equal(result.rule,"deterministic_side_question");
 assert.match(result.reply,/Pix/i);
 assert.doesNotMatch(result.reply,/Qual tamanho/i);
 assert.equal(result.cart.items[0].size,null);
 assert.equal(result.cart.awaiting,"size");
});

test("support fallback acknowledges the exact mismatch in natural Portuguese when the planner is unavailable",async()=>{
 const stored={items:[],phase:"collect",support:{active:true,orderReference:"1234",details:"Pedi calabresa, mas veio frango",awaiting:"resolution"}};
 const result=await cartTurn(seed(),stored,"O que vocês conseguem fazer?",settings,{...env,PF_SYNTHETIC_TEST_DATA:true},async()=>{throw new Error("provider unavailable")});
 assert.equal(result.rule,"ai_only_order_support");
 assert.equal(result.modelUsed,false);
 assert.match(result.reply,/Você pediu calabresa, mas recebeu frango no pedido 1234/i);
 assert.match(result.reply,/não consigo consultar/i);
 assert.doesNotMatch(result.reply,/Você informou que pediu/);
});

test("declining the beverage and choosing dine-in in one message captures the mode locally",async()=>{
 const stored={items:[{product:1,qty:1,size:"G",flavors:[1],extras:[],note:"",lineId:"i1"}],customer:"",address:"",zone:"",method:"",mode:"",phase:"collect",awaiting:"upsell",offered:false,lastQuestion:"Gostaria de acrescentar alguma bebida?"};
 let calls=0;
 const result=await cartTurn(seed(),stored,"Não, obrigado. Quero comer no local.",settings,env,async()=>{calls++;throw new Error("explicit fulfillment must be captured locally")});
 assert.equal(calls,0);
 assert.equal(result.rule,"deterministic_fulfillment_clause_capture");
 assert.equal(result.cart.mode,"dine_in");
 assert.equal(result.cart.offered,true);
 assert.equal(result.cart.awaiting,"name");
 assert.equal(result.cart.quote,null);
 assert.match(result.reply,/consumo no local/i);
 assert.match(result.reply,/nome/i);
 assert.doesNotMatch(result.reply,/bebida|entrega|retirada|pagamento/i);
});

test("dine-in clause capture clears stale delivery data and calculates zero fee",async()=>{
 const stored={items:[{product:1,qty:1,size:"G",flavors:[1],extras:[],note:""}],customer:"Ana Teste",address:"Rua das Flores 25",zone:"Centro",method:"Pix",mode:"",phase:"collect",awaiting:"mode",offered:true};
 const result=await cartTurn(seed(),stored,"Na verdade, quero consumir aqui.",settings,env,async()=>{throw new Error("explicit fulfillment must be captured locally")});
 assert.equal(result.cart.mode,"dine_in");
 assert.equal(result.cart.address,"");
 assert.equal(result.cart.zone,"");
 assert.equal(result.cart.method,"");
 assert.equal(result.cart.pixTiming,"");
 assert.equal(result.cart.phase,"review");
 assert.equal(result.cart.quote.fee,0);
 assert.equal(result.cart.quote.total,result.cart.quote.subtotal);
 assert.match(result.reply,/Consumo no local/);
});

test("long natural questions about pizza options return the requested size menu",async()=>{
 const result=await cartTurn(seed(),null,"Oi! Queria saber as opções de pizza grande antes de escolher. Quais tem?",settings,env,async()=>{throw new Error("catalog menu question should be deterministic")});
 assert.equal(result.rule,"catalog_browse");
 assert.match(result.reply,/Sabores de pizza.*Grande/i);
 assert.match(result.reply,/Calabresa/i);
 assert.match(result.reply,/Portuguesa/i);
 assert.equal(result.cart.items.length,0);
});

test("repeated identical customer order message is idempotent and does not duplicate pizza",async()=>{
 const state=seed();
 const stored={items:[{product:1,qty:1,size:"G",flavors:[1],extras:[],note:"",lineId:"line-1"}],mode:"",phase:"collect",awaiting:"upsell",offered:false,customer:"",address:"",zone:"",method:"",pendingDrink:false};
 const repeated="Oi! Quero uma pizza grande de calabresa para comer no local. Meu nome é Ana Teste.";
 const result=await cartTurn(state,stored,repeated,{...settings,history:[{role:"user",text:repeated}]},env,async()=>{throw new Error("duplicate message must not invoke model")});
 assert.equal(result.rule,"idempotent_repeated_customer_message");
 assert.equal(result.cart.items.length,1);
 assert.equal(result.cart.items[0].product,1);
 assert.match(result.reply,/Já anotei esses itens/);
});

test("compound checkout ignores a greeting question and confirms repeated pizza details",async()=>{
 const state=seed();
 const stored={items:[{product:1,qty:1,size:"M",flavors:[1],extras:[],note:"",lineId:"pizza-1"}],mode:"",phase:"collect",awaiting:"upsell",offered:true,customer:"",address:"",zone:"",method:"",pendingDrink:false};
 const first="Oi, tudo bem? Quero pedir uma pizza grande de calabresa para retirar, nome Ana Teste. Pode confirmar só a pizza grande?";
 const captured=await cartTurn(state,stored,first,settings,env,async()=>{throw new Error("compound checkout should be deterministic")});
 assert.equal(captured.cart.mode,"pickup");
 assert.equal(captured.cart.items[0].size,"G");
 assert.equal(captured.cart.customer,"Ana Teste");
 assert.equal(captured.cart.phase,"review");
 assert.equal(captured.cart.quote.fee,0);
 assert.match(captured.reply,/Retirada no balcão/);
 const confirmation="Sim, está correto. Pizza grande de calabresa para retirar, nome Ana Teste.";
 const confirmed=await cartTurn(state,captured.cart,confirmation,{...settings,history:[{role:"user",text:first},{role:"user",text:confirmation}]},env,async()=>{throw new Error("review confirmation should be deterministic")});
 assert.equal(confirmed.cart.phase,"confirmed");
 assert.equal(confirmed.rule,"deterministic_review_confirmation");
 assert.equal(confirmed.cart.items.length,1);
});

test("pending Coca-Cola selection accepts checkout details in the same message",async()=>{
 const state=seed();
 const stored={items:[],mode:"",phase:"collect",awaiting:"drink",offered:true,pendingDrink:true,optionsContext:{kind:"drink",options:[{id:6,price:800},{id:10,price:1800}]},customer:"",address:"",zone:"",method:""};
 const result=await cartTurn(state,stored,"Quero uma Coca-Cola 350 ml, uma unidade, para retirar. Nome: Ana Teste.",settings,env,async()=>{throw new Error("beverage and checkout details should be captured locally")});
 assert.equal(result.cart.items.length,1);
 assert.equal(result.cart.items[0].product,6);
 assert.equal(result.cart.mode,"pickup");
 assert.equal(result.cart.customer,"Ana Teste");
 assert.equal(result.cart.quote.fee,0);
 assert.match(result.reply,/Resumo do pedido/);
});


test("removing Coca-Cola while keeping only the named pizza updates the cart and checkout slots locally",async()=>{
 const stored={items:[{product:6,qty:1,size:null,extras:[],note:"",lineId:"drink-1"},{product:1,qty:1,size:"G",flavors:[1],extras:[],note:"",lineId:"pizza-1"}],customer:"",mode:"",phase:"collect",awaiting:"upsell",offered:true,pendingDrink:false};
 const result=await cartTurn(seed(),stored,"Não, não quero Coca-Cola nenhuma. Só a pizza grande de calabresa, retirada no balcão, nome Ana Teste.",settings,env,async()=>{throw Error("removal and checkout details should be deterministic")});
 assert.equal(result.rule,"deterministic_cart_item_removal");
 assert.equal(result.cart.items.length,1);
 assert.equal(result.cart.items[0].product,1);
 assert.equal(result.cart.mode,"pickup");
 assert.equal(result.cart.customer,"Ana Teste");
 assert.equal(result.cart.phase,"review");
 assert.match(result.reply,/Resumo do pedido/);
});

test("cancelling a specific pizza removes only the matching flavor and size",async()=>{
 const stored={items:[{product:1,qty:1,size:"G",flavors:[1],extras:[],note:"",lineId:"pizza-g"},{product:5,qty:1,size:"M",flavors:[5],extras:[],note:"",lineId:"pizza-m"}],customer:"",mode:"",phase:"collect",awaiting:"upsell",offered:true};
 const result=await cartTurn(seed(),stored,"Quero cancelar a pizza média de quatro queijos e ficar só com a grande de calabresa. Retirada no balcão, nome Ana Teste.",settings,env,async()=>{throw Error("specific pizza removal should be deterministic")});
 assert.equal(result.rule,"deterministic_cart_item_removal");
 assert.equal(result.cart.items.length,1);
 assert.equal(result.cart.items[0].product,1);
 assert.equal(result.cart.items[0].size,"G");
 assert.equal(result.cart.mode,"pickup");
 assert.equal(result.cart.customer,"Ana Teste");
 assert.equal(result.cart.phase,"review");
});

test("a dine-in selection after declining beverage advances directly to review when name is already known",async()=>{
 const stored={items:[{product:1,qty:1,size:"G",flavors:[1],extras:[],note:"",lineId:"pizza-1"}],customer:"Ana Teste",mode:"",phase:"collect",awaiting:"upsell",offered:false};
 const result=await cartTurn(seed(),stored,"Não, obrigado. Quero comer no local.",settings,env,async()=>{throw Error("fulfillment and decline should be deterministic")});
 assert.equal(result.rule,"deterministic_checkout_slot_capture");
 assert.equal(result.cart.mode,"dine_in");
 assert.equal(result.cart.phase,"review");
 assert.equal(result.cart.quote.fee,0);
 assert.equal(result.cart.customer,"Ana Teste");
 assert.match(result.reply,/Consumo no local/);
});

test("a previously answered question does not reopen a conversation after the customer explicitly closed it",async()=>{
 const question="Entendi que não posso pagar antecipado. Mas posso pagar com Pix quando fizer a retirada?";
 const stored={items:[],phase:"collect",closed:true,closedAfterQuestion:question};
 const result=await cartTurn(seed(),stored,question,settings,env,async()=>{throw Error("a repeated closed question must not call the model")});
 assert.equal(result.rule,"deterministic_conversation_closed_repeat");
 assert.equal(result.silent,true);
 assert.equal(result.cart.closed,true);
});

test("the assistant does not claim an unconfirmed order is ready",async()=>{
 const stored={items:[{product:1,qty:1,size:"G",flavors:[1],extras:[],note:"",lineId:"pizza-1"}],customer:"Ana Teste",mode:"pickup",phase:"collect",offered:true};
 const result=await cartTurn(seed(),stored,"Meu pedido está pronto?",settings,env,async()=>response(turn("conversation","Seu pedido está pronto! Pode vir buscar.")));
 assert.doesNotMatch(result.reply,/pedido está pronto/i);
 assert.match(result.reply,/pedido está anotado/i);
});


test("first-turn pizza plus sized Coca-Cola keeps both requested items",async()=>{
 const result=await cartTurn(seed(),null,"Quero uma pizza grande de calabresa e uma Coca-Cola de 350 ml",settings,env,async()=>{throw Error("fully specified compound catalog order should be local")});
 assert.deepEqual(result.cart.items.map(x=>x.product).sort((a,b)=>a-b),[1,6]);
 assert.equal(result.cart.items.length,2);
 assert.equal(result.cart.items.find(x=>x.product===1).size,"G");
 assert.equal(result.cart.items.find(x=>x.product===6).size,null);
});

test("checkout captures a customer name introduced by 'no nome de'",async()=>{
 const stored={items:[{product:1,qty:1,size:"G",flavors:[1],extras:[],note:"",lineId:"pizza-1"}],customer:"",mode:"",phase:"collect",awaiting:"",offered:true};
 const result=await cartTurn(seed(),stored,"Quero retirar no balcão, no nome de Ana Teste.",settings,env,async()=>{throw Error("checkout details should be captured locally")});
 assert.equal(result.cart.customer,"Ana Teste");
 assert.equal(result.cart.mode,"pickup");
});

test("direct flavor correction replaces only the named flavor and preserves size",async()=>{
 const stored={items:[{product:1,qty:1,size:"G",flavors:[1],extras:[],note:"",lineId:"pizza-1"}],customer:"Ana Teste",mode:"pickup",phase:"review",offered:true,quote:{subtotal:4800,fee:0,total:4800,lines:[{qty:1,name:"Calabresa · Grande",price:4800,note:""}]},awaiting:"review"};
 const result=await cartTurn(seed(),stored,"Troca só o sabor: a calabresa vira Margherita, continua grande.",settings,env,async()=>{throw Error("explicit flavor correction should be deterministic")});
 assert.equal(result.rule,"deterministic_direct_flavor_replacement");
 assert.equal(result.cart.items.length,1);
 assert.equal(result.cart.items[0].product,2);
 assert.deepEqual(result.cart.items[0].flavors,[2]);
 assert.equal(result.cart.items[0].size,"G");
 assert.match(result.reply,/Margherita/i);
});

test("polite explicit confirmation is recognized without another model call",async()=>{
 const stored={items:[{product:1,qty:1,size:"G",flavors:[1],extras:[],note:"",lineId:"pizza-1"}],customer:"Ana Teste",mode:"pickup",phase:"review",awaiting:"review",offered:true,quote:{subtotal:4800,fee:0,total:4800,lines:[{qty:1,name:"Calabresa · Grande",price:4800,note:""}]}};
 const result=await cartTurn(seed(),stored,"Sim, pode confirmar, obrigada!",settings,env,async()=>{throw Error("clear confirmation must be deterministic")});
 assert.equal(result.cart.phase,"confirmed");
 assert.equal(result.rule,"deterministic_review_confirmation");
});

test("a compound review question does not discard the selected medium size",async()=>{
 const stored={items:[{product:1,qty:1,size:null,flavors:[1,5],extras:[],note:"",lineId:"pizza-1"}],customer:"",mode:"",phase:"collect",awaiting:"size",offered:true};
 const result=await cartTurn(seed(),stored,"Média, por favor. Uma pizza só, dois sabores: calabresa e quatro queijos. Sem bebida, quero retirar. Ana Teste. Vou pagar no local. Confere o resumo?",settings,env,async()=>{throw Error("compound review should be captured locally")});
 assert.equal(result.cart.items[0].size,"M");
 assert.equal(result.cart.mode,"pickup");
 assert.equal(result.cart.customer,"Ana Teste");
 assert.equal(result.cart.phase,"review");
 assert.match(result.reply,/Média/i);
});


test("compound checkout captures delivery street number, neighborhood, customer and cash change in one message",async()=>{
 const state=seed();
 const stored={items:[{product:1,qty:1,size:"G",flavors:[1],extras:[],note:"",lineId:"i1"}],customer:"",address:"",zone:"",method:"",changeFor:null,mode:"",phase:"collect",awaiting:"",offered:true};
 const result=await cartTurn(state,stored,"Entrega na Rua das Flores 25, Centro. Nome Ana Teste. Vou pagar em dinheiro, preciso de troco para R$ 100.",settings,env,async()=>{throw Error("checkout must be captured locally")});
 assert.equal(result.cart.mode,"delivery");
 assert.equal(result.cart.address,"Rua das Flores 25");
 assert.equal(result.cart.zone,"Centro");
 assert.equal(result.cart.customer,"Ana Teste");
 assert.equal(result.cart.method,"Dinheiro");
 assert.equal(result.cart.changeFor,10000);
 assert.equal(result.cart.phase,"review");
 assert.equal(result.cart.quote.fee,500);
 assert.equal(result.cart.quote.total,5300);
 assert.equal(result.modelUsed,false);
});

test("compound checkout captures a separately stated house number after the neighborhood",async()=>{
 const state=seed();
 const stored={items:[{product:1,qty:1,size:"G",flavors:[1],extras:[],note:"",lineId:"i1"}],customer:"",address:"",zone:"",method:"",changeFor:null,mode:"",phase:"collect",awaiting:"",offered:true};
 const result=await cartTurn(state,stored,"Entrega na Rua das Flores, Centro, número 25. Nome Ana Teste. Dinheiro, troco para R$ 100.",settings,env,async()=>{throw Error("checkout must be captured locally")});
 assert.equal(result.cart.mode,"delivery");
 assert.equal(result.cart.address,"Rua das Flores, 25");
 assert.equal(result.cart.zone,"Centro");
 assert.equal(result.cart.customer,"Ana Teste");
 assert.equal(result.cart.method,"Dinheiro");
 assert.equal(result.cart.changeFor,10000);
 assert.equal(result.cart.phase,"review");
});

test("onsite payment can be deferred after the customer already approved the summary",async()=>{
 const state=seed();
 const stored={items:[{product:1,qty:1,size:"G",flavors:[1],extras:[],note:"",lineId:"i1"}],customer:"Ana Teste",address:"",zone:"",method:"",changeFor:null,mode:"dine_in",phase:"review",awaiting:"review",offered:true};
 const reviewed=await cartTurn(state,{...stored,phase:"collect",customer:"",awaiting:"name"},"Meu nome é Ana Teste.",settings,env,async()=>{throw Error("name capture must be local")});
 assert.equal(reviewed.cart.phase,"review");
 const history=[{role:"assistant",text:reviewed.reply},{role:"customer",text:"Sim, o resumo está correto."},{role:"assistant",text:"Qual a forma de pagamento?"}];
 const result=await cartTurn(state,reviewed.cart,"Não vou informar a forma de pagamento. Pode finalizar o pedido?",{...settings,history},env,async()=>{throw Error("onsite payment deferral must be local")});
 assert.equal(result.cart.phase,"confirmed");
 assert.equal(result.cart.method,"");
 assert.equal(result.rule,"deterministic_onsite_payment_optional_confirmation");
});

test("onsite payment deferral without prior summary approval keeps the order in review",async()=>{
 const state=seed();
 const stored={items:[{product:1,qty:1,size:"G",flavors:[1],extras:[],note:"",lineId:"i1"}],customer:"Ana Teste",address:"",zone:"",method:"",changeFor:null,mode:"dine_in",phase:"review",awaiting:"review",offered:true};
 const result=await cartTurn(state,stored,"Não vou informar a forma de pagamento. Pode finalizar o pedido?",settings,env,async()=>{throw Error("onsite payment deferral must be local")});
 assert.equal(result.cart.phase,"review");
 assert.equal(result.cart.method,"");
 assert.match(result.reply,/Posso confirmar esse pedido/);
});

test("a repeated earlier question does not reopen a closed conversation",async()=>{
 const state=seed();
 const repeated="Entendi que não posso pagar antecipado. Mas posso pagar com Pix quando fizer a retirada?";
 const stored={items:[],customer:"",address:"",zone:"",method:"",changeFor:null,pixTiming:"",phase:"collect",quote:null,mode:"",offered:false,awaiting:"",lastQuestion:"",pendingPizza:false,selectedSize:"",pendingDrink:false,closed:true,closedAfterQuestion:"Entendi, obrigado pela informação!"};
 const history=[{role:"customer",text:repeated},{role:"assistant",text:"Sim, na retirada no balcão você pode pagar por Pix na hora."},{role:"customer",text:"Entendi, obrigado pela informação!"}];
 const result=await cartTurn(state,stored,repeated,{...settings,history},env,async()=>{throw Error("closed repeat must not call a provider")});
 assert.equal(result.silent,true);
 assert.equal(result.rule,"deterministic_conversation_closed_repeat");
});


test("repeating the existing pizza flavor and size is not parsed as the customer's name",async()=>{
 const stored={items:[{lineId:"i1",product:1,qty:1,size:"G",flavors:[1],extras:[],note:""}],customer:"",address:"",zone:"",method:"",changeFor:null,mode:"",phase:"collect",quote:null,offered:true,awaiting:"flavor",pendingPizza:true,selectedSize:"G"};
 const message="Já falei que é calabresa grande, entrega na Rua das Flores 25, Centro, nome Ana Teste. Vou pagar em dinheiro e preciso de troco para R$ 100.";
 const result=await cartTurn(seed(),stored,message,settings,env,async()=>{throw Error("all checkout fields are explicit and must be captured locally")});
 assert.equal(result.rule,"deterministic_compound_checkout_capture");
 assert.equal(result.cart.pendingPizza,false);
 assert.equal(result.cart.customer,"Ana Teste");
 assert.equal(result.cart.address,"Rua das Flores 25");
 assert.equal(result.cart.zone,"Centro");
 assert.equal(result.cart.mode,"delivery");
 assert.equal(result.cart.method,"Dinheiro");
 assert.equal(result.cart.changeFor,10000);
 assert.equal(result.cart.phase,"review");
 assert.equal(result.cart.quote.total,5300);
 assert.match(result.reply.replace(/\u00a0/g," "),/troco para R\$ 100,00/i);
});

test("complete pizza item clears a stale pending-pizza flag before checkout",async()=>{
 const stored={items:[{lineId:"i1",product:1,qty:1,size:"G",flavors:[1],extras:[],note:""}],customer:"",address:"",zone:"",method:"",changeFor:null,mode:"",phase:"collect",quote:null,offered:false,awaiting:"flavor",pendingPizza:true,selectedSize:"G"};
 const result=await cartTurn(seed(),stored,"Não, obrigado. Quero retirar no balcão, nome Ana Teste.",settings,env,async()=>{throw Error("complete pizza checkout should be deterministic")});
 assert.equal(result.cart.pendingPizza,false);
 assert.equal(result.cart.items.length,1);
 assert.equal(result.cart.customer,"Ana Teste");
 assert.equal(result.cart.mode,"pickup");
 assert.equal(result.cart.phase,"review");
 assert.match(result.reply,/Posso confirmar esse pedido/i);
 assert.doesNotMatch(result.reply,/Qual sabor você prefere/i);
});

test("repeated catalog inquiry gets a contextual response instead of repeating the full list",async()=>{
 const query="Oi! Tudo bem? Queria saber as opções de pizza grande, por favor.";
 const history=[{role:"customer",text:query},{role:"assistant",text:"*Sabores de pizza — Grande*\n• Calabresa — R$ 48,00\nQual sabor você prefere?"}];
 const result=await cartTurn(seed(),null,query,{...settings,history},env,async()=>{throw Error("catalog lookup should remain local")});
 assert.equal(result.rule,"deterministic_catalog_repeat");
 assert.match(result.reply,/mostrei as opções/i);
 assert.doesNotMatch(result.reply,/Calabresa — R\$/i);
});


test("combined Pix FAQ and pickup details are captured without asking the fulfillment again",async()=>{
 const state=seed();
 const stored={items:[{lineId:"i1",product:1,qty:1,size:"G",flavors:[1],extras:[],note:""}],customer:"",address:"",zone:"",method:"",mode:"",phase:"collect",awaiting:"mode",offered:true};
 const result=await cartTurn(state,stored,"Aceita Pix? Quero retirar na loja, nome Ana Teste.",settings,env,async()=>{throw Error("combined payment FAQ and checkout should be local")});
 assert.equal(result.cart.mode,"pickup");
 assert.equal(result.cart.customer,"Ana Teste");
 assert.equal(result.cart.phase,"review");
 assert.equal(result.cart.quote.fee,0);
 assert.match(result.reply,/aceitamos Pix/i);
 assert.match(result.reply,/Retirada no balcão/i);
});

test("address, neighborhood and separate house number survive repeated checkout messages",async()=>{
 const state=seed();
 const message="O endereço é Rua das Flores, Centro, número 25. Meu nome é Ana Teste. Vou pagar Pix na entrega.";
 const stored={items:[{lineId:"i1",product:1,qty:1,size:"G",flavors:[1],extras:[],note:""}],customer:"",address:"",zone:"",method:"",mode:"",phase:"collect",awaiting:"mode",offered:true};
 const result=await cartTurn(state,stored,message,{...settings,history:[{role:"user",text:message}]},env,async()=>{throw Error("repeated checkout details must be parsed locally")});
 assert.equal(result.cart.mode,"delivery");
 assert.equal(result.cart.address,"Rua das Flores, 25");
 assert.equal(result.cart.zone,"Centro");
 assert.equal(result.cart.customer,"Ana Teste");
 assert.equal(result.cart.method,"Pix");
 assert.equal(result.cart.phase,"review");
});

test("a requested size correction updates the existing pizza during review",async()=>{
 const state=seed();
 const stored={items:[{lineId:"i1",product:1,qty:1,size:"M",flavors:[1],extras:[],note:""}],customer:"Ana Teste",address:"",zone:"",method:"",mode:"pickup",phase:"review",awaiting:"review",offered:true,quote:{lines:[{qty:1,name:"Calabresa · Média",price:4000}],subtotal:4000,fee:0,total:4000}};
 const result=await cartTurn(state,stored,"Não, quero confirmar a grande de calabresa, não a média.",settings,env,async()=>{throw Error("review size correction must be local")});
 assert.equal(result.rule,"deterministic_review_size_correction");
 assert.equal(result.cart.items.length,1);
 assert.equal(result.cart.items[0].size,"G");
 assert.equal(result.cart.phase,"review");
 assert.equal(result.cart.quote.total,4800);
 assert.match(result.reply,/Calabresa · Grande/);
});

test("repeated catalog question stays concise even while a cart is active",async()=>{
 const state=seed();
 const query="Quais sabores tem meio a meio? E quantos pedaços tem a grande?";
 const stored={items:[{lineId:"i1",product:1,qty:1,size:"G",flavors:[1],extras:[],note:""}],customer:"Ana Teste",address:"",zone:"",method:"",mode:"",phase:"collect",awaiting:"mode",offered:true};
 const history=[{role:"user",text:query},{role:"assistant",text:"*Sabores de pizza — Grande*\\n• Calabresa — R$ 48,00\\nQual sabor você prefere?"}];
 const result=await cartTurn(state,stored,query,{...settings,history},env,async()=>{throw Error("repeated catalog inquiry must be local")});
 assert.equal(result.rule,"deterministic_catalog_repeat");
 assert.match(result.reply,/Já mostrei/i);
 assert.doesNotMatch(result.reply,/Calabresa — R\\$/i);
});


test("first-turn delivery pizza and known neighborhood are captured without a provider call",async()=>{
 const state=seed();let calls=0;
 const result=await cartTurn(state,null,"Quero uma pizza grande de calabresa para entregar na Rua das Flores, Centro",settings,env,async()=>{calls++;throw Error("explicit delivery details must be captured locally")});
 assert.equal(calls,0);
 assert.equal(result.modelUsed,false);
 assert.equal(result.cart.items.length,1);
 assert.equal(result.cart.items[0].size,"G");
 assert.equal(result.cart.mode,"delivery");
 assert.equal(result.cart.address,"Rua das Flores");
 assert.equal(result.cart.zone,"Centro");
 assert.equal(result.cart.phase,"collect");
});


test("a clear affirmative pizza order with pickup and name is captured locally",async()=>{
 const state=seed();let calls=0;
 const result=await cartTurn(state,null,"Sim, pizza grande de calabresa. Não quero bebida, retiro no balcão. Nome: Ana Teste.",settings,env,async()=>{calls++;throw Error("clear pickup order should not require a model call")});
 assert.equal(calls,0);
 assert.equal(result.modelUsed,false);
 assert.equal(result.cart.items.length,1);
 assert.equal(result.cart.items[0].size,"G");
 assert.equal(result.cart.mode,"pickup");
 assert.equal(result.cart.customer,"Ana Teste");
 assert.equal(result.cart.phase,"review");
});

test("live audit: offered beverage price and compound delivery checkout are captured in one turn",async()=>{
 const state=seed();state.products.find(p=>p.id===10).price=1800;
 const stored={items:[{product:1,qty:1,size:"G",flavors:[1,4],extras:[],note:""}],pendingDrink:true,offered:true,phase:"collect",awaiting:"drink"};
 const result=await cartTurn(state,stored,"Vou querer a Coca-Cola de 18 reais, por favor. Entrega na Rua das Flores 25, Centro, nome Jefferson Teste, e pode ser Pix na entrega.",settings,env,async()=>{throw Error("unexpected network")});
 assert.equal(result.cart.items.length,2,result.reply);assert.equal(result.cart.items[1].product,10);assert.equal(result.cart.method,"Pix");assert.equal(result.cart.pixTiming,"delivery");assert.equal(result.cart.customer,"Jefferson Teste");assert.equal(result.cart.phase,"review");assert.equal(result.cart.quote.total,8060);
});
test("live audit: explicit onsite affirmation with deferred payment confirms reviewed order",async()=>{
 const state=seed();const stored={items:[{product:1,qty:1,size:"G",flavors:[1],extras:[],note:""}],customer:"Ana Teste",mode:"pickup",phase:"review",awaiting:"review",offered:true,quote:{total:4800,subtotal:4800,fee:0}};
 const result=await cartTurn(state,stored,"Sim, pago no estabelecimento.",settings,env,async()=>{throw Error("unexpected network")});
 assert.equal(result.cart.phase,"confirmed");
});

test("live v128: name and recovered house number are retained with a summary question",async()=>{
 const stored={items:[{product:1,qty:1,size:"G",flavors:[1],extras:[],note:""}],mode:"delivery",address:"Rua das Flores",zone:"Centro",phase:"collect",awaiting:"name",offered:true};
 const result=await cartTurn(seed(),stored,"Oi! Sou a Ana Teste. O endereço é Rua das Flores, Centro, nº 25. Quero pagar no Pix na entrega. Confere: 1 calabresa grande, total R$ 53,00?",settings,env,async()=>{throw Error("unexpected network")});
 assert.equal(result.cart.customer,"Ana Teste",result.reply);assert.equal(result.cart.address,"Rua das Flores, 25");assert.equal(result.cart.method,"Pix");assert.equal(result.cart.phase,"review");
});
test("live v128: explicit reviewed size correction cannot confirm stale size",async()=>{
 const stored={items:[{product:1,qty:1,size:"M",flavors:[1],extras:[],note:""}],customer:"Ana Teste",mode:"pickup",phase:"review",awaiting:"review",offered:true,quote:{total:4000,subtotal:4000,fee:0}};
 const result=await cartTurn(seed(),stored,"Antes de confirmar, quero mudar a pizza para grande, continua calabresa, para retirar, no nome Ana Teste.",settings,env,async()=>{throw Error("unexpected network")});
 assert.equal(result.cart.items[0].size,"G",result.reply);assert.equal(result.cart.phase,"review");assert.equal(result.cart.quote.total,4800);
});
test("live v128: a second pizza while beverage volume is pending preserves both intentions",async()=>{
 const stored={items:[{product:1,qty:1,size:"G",flavors:[1],extras:[],note:""}],pendingDrink:true,offered:true,phase:"collect",awaiting:"drink"};
 const result=await cartTurn(seed(),stored,"Coca-Cola, sem volume por enquanto. Ah, e queria também uma pizza média de quatro queijos.",settings,env,async()=>{throw Error("unexpected network")});
 assert.equal(result.cart.items.length,2,result.reply);assert.equal(result.cart.pendingDrink,true);
});
test("live v128: beverage choice and explicit additional pizza cannot lose the chosen beverage",async()=>{
 const stored={items:[],pendingDrink:true,offered:true,phase:"collect",awaiting:"drink"};
 const result=await cartTurn(seed(),stored,"Coca-Cola 350 ml, por favor. E quero também uma pizza grande de calabresa. É para retirar, no nome Ana Teste.",settings,env,async()=>{throw Error("unexpected network")});
 assert.equal(result.cart.items.length,2,result.reply);assert.equal(result.cart.mode,"pickup");assert.equal(result.cart.customer,"Ana Teste");assert.equal(result.cart.phase,"review");
});
test("live v128: explicit onsite payment deferral removes a previously selected Pix method",async()=>{
 const stored={items:[{product:1,qty:1,size:"G",flavors:[1],extras:[],note:""}],customer:"Ana Teste",mode:"pickup",method:"Pix",pixTiming:"pickup",phase:"review",awaiting:"review",offered:true,quote:{total:4800,subtotal:4800,fee:0}};
 const result=await cartTurn(seed(),stored,"Quero pagar no estabelecimento, não Pix.",settings,env,async()=>{throw Error("unexpected network")});
 assert.equal(result.cart.method,"",result.reply);assert.equal(result.cart.phase,"review");
});
test("live v128: a payment question after a pizza purchase is answered without choosing Pix",async()=>{
 const fetcher=async()=>response(turn("order_change","",[{name:"cart.add_items",arguments:{items:[{product:1,qty:1,size:"G",flavors:[1],extras:[],note:"",evidence:"pizza grande de calabresa"}]}}]));
 const result=await cartTurn(seed(),null,"Quero uma pizza grande de calabresa. Vocês aceitam Pix?",settings,env,fetcher);
 assert.match(result.reply,/aceitamos Pix/i);assert.equal(result.cart.items.length,1);assert.equal(result.cart.method,"");
});

test("live v128: first-turn pizza pickup retains beverage refusal and supplied name",async()=>{
 const result=await cartTurn(seed(),null,"Quero uma pizza grande de calabresa, sem bebida, pra retirar no balcão. Sou a Ana Teste. Confere pra mim: pizza grande de calabresa, sem bebida, retirada no balcão?",settings,env,async()=>{throw Error("unexpected network")});
 assert.equal(result.cart.items.length,1,result.reply);assert.equal(result.cart.customer,"Ana Teste");assert.equal(result.cart.mode,"pickup");assert.equal(result.cart.phase,"review");assert.equal(result.cart.items[0].note||"","");
});
test("live v128: order correction preserves name supplied after the flavor change",async()=>{
 const stored={items:[{product:1,qty:1,size:"G",flavors:[1],extras:[],note:""}],phase:"collect",awaiting:"upsell",offered:true};
 const result=await cartTurn(seed(),stored,"Pode trocar a pizza grande de calabresa por uma grande de Margherita, só o sabor. Não quero bebida. Meu nome é Ana Teste.",settings,env,async()=>{throw Error("unexpected network")});
 assert.equal(result.cart.items.length,1);assert.equal(result.cart.items[0].product,2);assert.equal(result.cart.customer,"Ana Teste",result.reply);
});
test("a confirmation explicitly describing a different size must not confirm the stale reviewed pizza",async()=>{
 const stored={items:[{product:1,qty:1,size:"M",flavors:[1],extras:[],note:""}],customer:"Ana Teste",mode:"pickup",phase:"review",awaiting:"review",offered:true,quote:{total:4000,subtotal:4000,fee:0}};
 const result=await cartTurn(seed(),stored,"Sim, pode confirmar o pedido: pizza grande de calabresa, retirada no balcão.",settings,env,async()=>{throw Error("unexpected network")});
 assert.equal(result.cart.phase,"review",result.reply);assert.match(result.reply,/não confirmei/i);
});
test("same total does not authorize confirmation when the reviewed item description changed",async()=>{
 const stored={items:[{product:1,qty:1,size:"G",flavors:[1],extras:[],note:""}],customer:"Ana Teste",mode:"pickup",phase:"review",awaiting:"review",offered:true,quote:{lines:[{qty:1,name:"Outro sabor · Grande",price:4800,note:""}],total:4800,subtotal:4800,fee:0}};
 const result=await cartTurn(seed(),stored,"Sim",settings,env,async()=>{throw Error("unexpected network")});
 assert.equal(result.cart.phase,"review",result.reply);assert.match(result.reply,/Calabresa/);
});

test("live v129: removing only Coca-Cola preserves every pizza even when line IDs are absent",async()=>{
 const stored={items:[{product:1,qty:1,size:"G",flavors:[1],extras:[],note:""},{product:6,qty:1,size:null,extras:[],note:""}],customer:"Ana Teste",mode:"pickup",phase:"review",awaiting:"review",offered:true,quote:{total:5600,subtotal:5600,fee:0}};
 const result=await cartTurn(seed(),stored,"Quero retirar só a pizza, tira a Coca-Cola, por favor.",settings,env,async()=>{throw Error("unexpected network")});
 assert.equal(result.cart.items.length,1,result.reply);assert.equal(result.cart.items[0].product,1);assert.equal(result.cart.customer,"Ana Teste");assert.equal(result.cart.mode,"pickup");assert.equal(result.cart.phase,"review");assert.equal(result.cart.quote.total,4800);assert.match(result.reply,/Retirei Coca-Cola/i);assert.doesNotMatch(result.reply,/gostaria de manter/i);
});
test("live v129: removal by explicit product without line IDs preserves unrelated items",async()=>{
 const stored={items:[{product:1,qty:1,size:"G",flavors:[1],extras:[],note:""},{product:5,qty:1,size:"M",flavors:[5],extras:[],note:""}],customer:"Ana Teste",mode:"pickup",phase:"review",awaiting:"review",offered:true,quote:{total:10600,subtotal:10600,fee:0}};
 const result=await cartTurn(seed(),stored,"Pode cancelar a pizza média de quatro queijos.",settings,env,async()=>{throw Error("unexpected network")});
 assert.equal(result.cart.items.length,1,result.reply);assert.equal(result.cart.items[0].product,1);assert.equal(result.cart.phase,"review");
});
test("live v129: validated AI mutation names the actual pizza, size and price before upsell",async()=>{
 const fetcher=async()=>response(turn("order_change","",[{name:"cart.add_items",arguments:{items:[{product:1,qty:1,size:"G",flavors:[1],extras:[],note:"",evidence:"pizza grande de calabresa"}]}}]));
 const result=await cartTurn(seed(),null,"Quero uma pizza grande de calabresa",settings,env,fetcher);
 assert.match(result.reply,/Calabresa · Grande/);assert.match(result.reply,/48,00/);assert.match(result.reply,/Gostaria de acrescentar alguma bebida/);assert.doesNotMatch(result.reply,/atualizei seu pedido/i);
});
test("live v129: pickup preview acknowledges fulfillment without duplicate subtotal and total",async()=>{
 const stored={items:[{product:1,qty:1,size:"G",flavors:[1],extras:[],note:""}],phase:"collect",awaiting:"mode",offered:true};
 const result=await cartTurn(seed(),stored,"Retirar no balcão",settings,env,async()=>{throw Error("unexpected network")});
 assert.equal(result.cart.mode,"pickup");assert.match(result.reply,/Retirada no balcão/);assert.match(result.reply,/Qual é o seu nome/);assert.doesNotMatch(result.reply,/Subtotal:/);
});

test("live v129: declining drinks while editing pizza size does not trigger another upsell",async()=>{
 const stored={items:[{lineId:"i1",product:1,qty:1,size:"M",flavors:[1],extras:[],note:""}],phase:"collect",awaiting:"upsell",offered:false};
 const fetcher=async()=>response(turn("order_change","",[{name:"cart.update_item",arguments:{line_id:"i1",fields:{size:"G"},evidence:"mudar para grande, mesma calabresa"}}]));
 const result=await cartTurn(seed(),stored,"Não, obrigado. Quero mudar para grande, mesma calabresa.",settings,env,fetcher);
 assert.equal(result.cart.items[0].size,"G",result.reply);assert.equal(result.cart.offered,true);assert.doesNotMatch(result.reply,/Gostaria de acrescentar alguma bebida/);assert.match(result.reply,/retirar no balcão/i);
});

test("an approval from a different summary never authorizes a changed onsite order",async()=>{
 const state=seed();
 const initial={items:[{product:1,qty:1,size:"G",flavors:[1],extras:[],note:"",lineId:"i1"}],customer:"",address:"",zone:"",method:"",changeFor:null,mode:"dine_in",phase:"collect",awaiting:"name",offered:true};
 const local=async()=>{throw Error("review must be local");};
 const original=await cartTurn(state,initial,"Meu nome é Ana Teste.",settings,env,local);
 const changed=await cartTurn(state,{...initial,items:[{...initial.items[0],size:"M"}]},"Meu nome é Ana Teste.",settings,env,local);
 const history=[{role:"assistant",text:original.reply},{role:"customer",text:"Sim, o resumo está correto."},{role:"customer",text:"Troque para média."},{role:"assistant",text:changed.reply}];
 const result=await cartTurn(state,changed.cart,"Não vou informar a forma de pagamento. Pode finalizar o pedido?",{...settings,history},env,local);
 assert.equal(result.cart.phase,"review");
 assert.match(result.reply,/Posso confirmar esse pedido/);
});
test("an isolated yes without a verifiable review never authorizes onsite payment deferral",async()=>{
 const state=seed();
 const stored={items:[{product:1,qty:1,size:"G",flavors:[1],extras:[],note:"",lineId:"i1"}],customer:"Ana Teste",address:"",zone:"",method:"",changeFor:null,mode:"dine_in",phase:"review",awaiting:"review",offered:true};
 const result=await cartTurn(state,stored,"Não vou informar a forma de pagamento. Pode finalizar o pedido?",{...settings,history:[{role:"customer",text:"Sim, o resumo está correto."}]},env,async()=>{throw Error("review must be local")});
 assert.equal(result.cart.phase,"review");
 assert.match(result.reply,/Posso confirmar esse pedido/);
});
