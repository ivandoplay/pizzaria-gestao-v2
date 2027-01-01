import test from "node:test";
import assert from "node:assert/strict";
import {seed,change,shiftSummary} from "../core.js";
import {prepareOrder,isConfirmation,normalizeEvent,chat,providerOrder,listModels,evolutionManage,evolutionWebhook,evolutionDiagnostic,connectPizzaFlow,whatsappText,whatsappParts,parseModelObject,httpJson,sendWhatsAppText,wantsMenuImage,sendMenuImage,interactiveReply,normalizeMenuChoice,proposeAdminEdit} from "../supabase/functions/_shared/integrations.js";
test("cotação, estoque e confirmação de IA",()=>{const s=seed(),d=prepareOrder(s,{customer:"Cliente",address:"Endereço",zone:"Centro",method:"Pix",items:[{product:1,second:2,qty:1,size:"M"},{product:6,qty:2}]});assert.equal(d.amount,6600);assert.equal(d.canonical.length,2);assert.equal(s.products[5].stock,32);assert.equal(isConfirmation("sim","123456"),false);assert.equal(isConfirmation("CONFIRMAR 123456","123456"),true);assert.throws(()=>prepareOrder(s,{customer:"C",address:"A",zone:"Centro",method:"Pix",items:[{product:6,qty:99}]}));});
test("dedução de dinheiro em trânsito",()=>{let s=seed();const a=s.users[0],c=s.users[1],d=s.users[3];const go=(u,k,p)=>s=change(s,u,k,p);go(c,"open",{initial:1000});go(c,"delivery",{customer:"C",address:"A",zone:"Centro",product:7,qty:1});let id=s.deliveries[0].id;go(c,"dispatch",{id,driver:d.id});go(d,"delivered",{id,method:"Dinheiro",received:1500});assert.equal(shiftSummary(s).expected,1000);assert.throws(()=>change(s,c,"close",{counted:1000}));assert.throws(()=>change(s,c,"remit",{id:s.sales[0].id}));go(a,"remit",{id:s.sales[0].id});assert.equal(shiftSummary(s).expected,2200);go(c,"close",{counted:2200});assert.equal(s.shifts[0].difference,0);});
test("ignora grupos, mensagens próprias e eventos alheios",()=>{const event={event:"messages.upsert",instance:"test",data:{key:{id:"event-test",remoteJid:"0000000000@s.whatsapp.net",fromMe:false},message:{conversation:"oi"}}};assert.equal(normalizeEvent(event).text,"oi");assert.equal(normalizeEvent({...event,event:"connection.update"}),null);assert.equal(normalizeEvent({...event,data:{...event.data,key:{...event.data.key,fromMe:true}}}),null);assert.equal(normalizeEvent({...event,data:{...event.data,key:{...event.data.key,remoteJid:"123@g.us"}}}),null);});
test("provedores conversacionais NVIDIA, Kilo e OpenRouter usam endpoints próprios",async()=>{for(const [provider,host] of [["nvidia","integrate.api.nvidia.com"],["kilo","ai-gateway.kilo.ai"],["openrouter","openrouter.ai"]]){const fake=async(url)=>{assert.equal(new URL(url).hostname,host);return {ok:true,json:async()=>({choices:[{message:{content:'{"reply":"OK","order":null}'}}]})}};assert.equal((await chat(provider,"modelo","fake","teste",fake)).reply,"OK")}await assert.rejects(()=>chat("groq","modelo","fake","teste",async()=>{throw Error("network must not be called")}),/Provedor ou modelo conversacional/) });

test("structured provider requests use a bounded output budget",async()=>{
 let request;
 const fake=async(url,init)=>{
  request=JSON.parse(init.body);
  return {ok:true,json:async()=>({choices:[{message:{content:'{"reply":"OK","order":null}'}}]})};
 };
 await chat("nvidia","test-model","fake","teste",fake);
 assert.equal(request.max_tokens,2048);
 let kiloRequest;
 await chat("kilo","test-model","fake","teste",async(url,init)=>{
  kiloRequest=JSON.parse(init.body);
  return {ok:true,json:async()=>({choices:[{message:{content:'{"reply":"OK","order":null}'}}]})};
 });
 assert.equal(kiloRequest.max_tokens,4096);
 assert.equal(request.stream,false);
 assert.equal(request.temperature,0.2);
});

test("HTTP JSON helper honors the provider-specific timeout",async()=>{
 let signal;
 const result=await httpJson("https://provider.invalid",{}, {}, async(url,init)=>{
  signal=init.signal;
  await new Promise(resolve=>setTimeout(resolve,8));
  assert.equal(signal.aborted,true);
  return {ok:true,json:async()=>({ok:true})};
 },1);
 assert.equal(result.ok,true);
 assert.equal(signal.aborted,true);
});

test("identificador alternativo mapeado e tamanho obrigatório",()=>{const e={event:"messages.upsert",instance:"test",data:{key:{id:"test-lid",remoteJid:"123456@lid",remoteJidAlt:"0000000000@s.whatsapp.net"},message:{conversation:"oi"}}};assert.equal(normalizeEvent(e).jid,"0000000000@s.whatsapp.net");assert.equal(normalizeEvent({...e,data:{...e.data,key:{id:"test-lid",remoteJid:"123456@lid"}}}),null);assert.throws(()=>prepareOrder(seed(),{customer:"C",address:"A",zone:"Centro",method:"Pix",items:[{product:1,qty:1}]}),/Qual tamanho/)});

test("contingência sem repetição e catálogo de modelos",async()=>{assert.deepEqual(providerOrder({provider:"nvidia",fallback:"kilo"}),["nvidia","kilo"]);assert.deepEqual(providerOrder({provider:"openrouter",fallback:"nvidia"}),["openrouter","nvidia"]);assert.deepEqual(providerOrder({provider:"gemini",fallback_routes:{gemini:"nvidia"}}),["nvidia"]);const r=await listModels("nvidia","fake",async()=>({ok:true,json:async()=>({data:[{id:"test-chat"},{id:"test-embed"}]})}));assert.deepEqual(r.models.map(m=>m.id),["test-chat","test-embed"]);await assert.rejects(()=>listModels("groq","fake",async()=>{throw Error("Groq não deve ser consultado como provedor conversacional")}),/Configure a chave do provedor/);for(const [provider,host] of [["kilo","ai-gateway.kilo.ai"],["openrouter","openrouter.ai"]]){const models=await listModels(provider,"fake",async url=>{assert.equal(new URL(url).hostname,host);return {ok:true,json:async()=>({data:[{id:"provider/model",supported_parameters:["response_format"]},{id:"unverified/model"},{id:"inactive",active:false}]})}});assert.deepEqual(models.models.map(x=>x.id),["provider/model","unverified/model"]);assert.equal(models.models[0].kind,"chat");assert.equal(models.models[1].kind,"unverified")}await assert.rejects(()=>listModels("nvidia","fake",async()=>({ok:false,status:401})));});

test("Evolution: listagem, criação, pareamento e dados mínimos",async()=>{const cfg={EVOLUTION_URL:"https://evolution.example.com",EVOLUTION_API_KEY:"fake",EVOLUTION_INSTANCE:"pizzaria"},calls=[];const mock=async(url,opts)=>{calls.push({url,opts});return {ok:true,json:async()=>url.endsWith("fetchInstances")?[{name:"pizzaria",connectionStatus:"open",token:"never-return"}]:{instance:{state:"connecting"},qrcode:{base64:"data:image/png;base64,AAAA",pairingCode:"ABCD1234"}}}};const list=await evolutionManage(cfg,"list",{},mock);assert.deepEqual(list.instances,[{name:"pizzaria",state:"open"}]);const created=await evolutionManage(cfg,"create",{name:"teste"},mock);assert.equal(JSON.parse(calls[1].opts.body).integration,"WHATSAPP-BAILEYS");assert.equal(created.pairing,"ABCD1234");await evolutionManage(cfg,"connect",{name:"teste",number:"550000000000"},mock);assert.match(calls[2].url,/number=550000000000$/);await assert.rejects(()=>evolutionManage(cfg,"create",{name:"../wrong"},mock));await assert.rejects(()=>evolutionManage({...cfg,EVOLUTION_URL:"http://localhost"},"list",{},mock));});

test("webhook exclusivo: verifica, configura e preserva destino externo",async()=>{const cfg={EVOLUTION_URL:"https://evolution.example.com",EVOLUTION_API_KEY:"fake",EVOLUTION_INSTANCE:"pizzaria",WEBHOOK_SECRET:"x".repeat(32),settings:{enabled:false}};let current={enabled:false,url:""},writes=0;const mock=async(url,opts)=>{if(url.includes("/set/")){writes++;current=JSON.parse(opts.body).webhook;return {ok:true,json:async()=>({})}}return {ok:true,json:async()=>current}};assert.equal((await evolutionWebhook(cfg,"status",mock)).empty,true);assert.equal((await evolutionWebhook(cfg,"configure",mock)).verified,true);assert.equal(writes,1);await evolutionWebhook(cfg,"configure",mock);assert.equal(writes,1);current={enabled:true,url:"https://other.example.com/hook",events:["MESSAGES_UPSERT"]};await assert.rejects(()=>evolutionWebhook(cfg,"configure",mock));assert.equal(writes,1);current={enabled:false,url:""};await assert.rejects(()=>evolutionWebhook({...cfg,settings:{enabled:true}},"configure",mock));assert.equal(writes,1);});

test("diagnóstico Evolution 2.3.8 não expõe segredos nem altera o servidor",async()=>{const cfg={EVOLUTION_URL:"https://evolution.example.com",EVOLUTION_API_KEY:"fake"};let methods=[];const mock=async(url,opts)=>{methods.push(opts.method);return {ok:true,json:async()=>url.includes("/fetchInstances?instanceName=pizzaflow")?[{name:"pizzaflow",connectionStatus:"open",token:"private"}]:{version:"2.3.8",clientName:"private"}}};assert.deepEqual(await evolutionDiagnostic(cfg,mock),{version:"2.3.8",expected:"2.3.8",versionMatch:true,authenticated:true,instanceExists:true});assert.deepEqual(methods,["GET","GET"]);await assert.rejects(()=>evolutionDiagnostic(cfg,async()=>({ok:true,json:async()=>({version:"unknown"})})));});

test("instância exclusiva: reutiliza aberta, cria ausente, pareia existente; sem listagem geral",async()=>{const cfg={EVOLUTION_URL:"https://evolution.example.com",EVOLUTION_API_KEY:"fake",settings:{enabled:false}};let present=true,open=true,calls=[];const mock=async(url,opts)=>{calls.push([url,opts.method,opts.body]);if(url.includes("fetchInstances")){assert.match(url,/\?instanceName=pizzaflow$/);return present?{ok:true,json:async()=>[{name:"pizzaflow",integration:"WHATSAPP-BAILEYS",connectionStatus:open?"open":"close",token:"secret"}]}:{ok:false,status:404,json:async()=>({response:{message:['Instance "pizzaflow" not found']}})}}if(url.includes("connectionState"))return {ok:true,json:async()=>({instance:{state:open?"open":"close"}})};if(url.endsWith("/create")){present=true;assert.equal(JSON.parse(opts.body).instanceName,"pizzaflow");return {ok:true,json:async()=>({qrcode:{base64:"data:image/png;base64,AAAA"}})}}return {ok:true,json:async()=>({pairingCode:"ABCD1234"})}};
const existing=await connectPizzaFlow(cfg,"connect","",mock);assert.equal(existing.state,"open");assert.equal(calls.length,2);assert.ok(calls.every(x=>x[1]==="GET"));open=false;calls=[];assert.equal((await connectPizzaFlow(cfg,"connect","5511999999999",mock)).pairing,"ABCD1234");assert.match(calls.at(-1)[0],/connect\/pizzaflow\?number=5511999999999$/);present=false;calls=[];const status=await connectPizzaFlow(cfg,"status","",mock);assert.equal(status.exists,false);assert.equal(calls.length,1);const created=await connectPizzaFlow(cfg,"connect","",mock);assert.equal(created.created,true);assert.ok(created.qr);assert.equal(calls.filter(x=>x[1]==="POST").length,1);await assert.rejects(()=>connectPizzaFlow(cfg,"connect","",async()=>({ok:false,status:401,json:async()=>({})})));let creates=0;const coexist=await connectPizzaFlow(cfg,"connect","",async(url,opts)=>{if(url.includes("fetchInstances"))return {ok:true,json:async()=>[{name:"other"}]};if(url.endsWith("/create")){creates++;return {ok:true,json:async()=>({qrcode:{base64:"data:image/png;base64,AAAA"}})}}return {ok:true,json:async()=>({pairingCode:"ABCD1234"})}});assert.equal(coexist.created,true);assert.equal(creates,1);});

test("NVIDIA: saída JSON Schema, orçamento e parser tolerante a cercas",async()=>{let body;const r=await chat("nvidia","nvidia/nemotron-3.5-super-vl-120b-a12b","fake","test",async(url,opts)=>{body=JSON.parse(opts.body);return {ok:true,json:async()=>({choices:[{finish_reason:"stop",message:{content:'{"reply":"OK","order":null}'}}]})}});assert.equal(body.max_tokens,2048);assert.equal(body.reasoning_effort,"low");assert.equal(body.temperature,0.2);assert.equal(body.top_p,0.95);assert.deepEqual(body.chat_template_kwargs,{enable_thinking:false});assert.equal(body.response_format.type,"json_schema");assert.equal(body.response_format.json_schema.name,"pizza_flow_response");assert.equal(r.reply,"OK");assert.deepEqual(parseModelObject('```json\n{"intent":"conversation"}\n```'),{intent:"conversation"});assert.throws(()=>parseModelObject("texto sem JSON"),/MODEL_JSON/);});

test("formatação WhatsApp preserva preço e lista, divide em até três partes",()=>{assert.equal(whatsappText("## Cardápio\n- **Pizza** R$ 45,00"),"*Cardápio*\n• *Pizza* R$ 45,00");const text=["A".repeat(300),"B".repeat(300),"C".repeat(300),"D".repeat(300)].join("\n\n");const parts=whatsappParts(text);assert.equal(parts.length,3);assert.equal(parts.join("\n\n"),text);assert.equal(whatsappParts("Olá! Tudo bem?").length,1);const review="*Confira seu pedido:*\n• 1× Calabresa · Grande — R$ 48,00\n\nSubtotal: R$ 48,00\nEntrega: R$ 5,00\n*Total: R$ 53,00*\n\nQual é o seu nome?";assert.deepEqual(whatsappParts(review),[review])});
test("envio sequencial, checagem entre partes, sem repetir envio incerto",async()=>{const cfg={EVOLUTION_URL:"https://example.com",EVOLUTION_API_KEY:"fake",EVOLUTION_INSTANCE:"pizzaflow"},calls=[];const mock=async(url,opts)=>{calls.push(JSON.parse(opts.body));return {ok:true,json:async()=>({key:{id:"test"}})}};let checks=0;const r=await sendWhatsAppText(cfg,"5500000000000","A".repeat(350)+"\n\n"+"B".repeat(350),{fetcher:mock,before:async()=>++checks===1});assert.equal(r.status,"stopped");assert.equal(calls.length,1);assert.equal(calls[0].linkPreview,false);assert.ok(calls[0].delay<=1100);let tries=0;await assert.rejects(()=>sendWhatsAppText(cfg,"5500000000000","Olá",{fetcher:async()=>{tries++;return {ok:false,status:503}}}));assert.equal(tries,1)});
test("mídia aprovada e respostas antigas de botões continuam legíveis sem envio de botões",async()=>{const cfg={EVOLUTION_URL:"https://example.com",EVOLUTION_API_KEY:"fake",EVOLUTION_INSTANCE:"pizzaflow"},calls=[];const mock=async(url,opts)=>{calls.push({url,body:JSON.parse(opts.body)});return {ok:true,json:async()=>({})}};assert.equal(wantsMenuImage("Manda foto do cardápio"),true);assert.equal(wantsMenuImage("O cardápio porfavor"),true);assert.equal(wantsMenuImage("Não quero foto do cardápio"),false);await sendMenuImage(cfg,"5500000000000",{mime:"image/png",data:"iVBORw0KGgoAAA=="},mock);assert.equal(calls[0].body.mediatype,"image");await assert.rejects(()=>sendMenuImage(cfg,"5500000000000",{mime:"image/png",data:"https://example.com/photo"},mock));assert.equal(calls.length,1);assert.equal(interactiveReply({buttonsResponseMessage:{selectedButtonId:"pf:menu"}}),"Quero ver o cardápio")});

test("alternativa textual dos botões não confunde quantidade com opção",()=>{assert.equal(normalizeMenuChoice("menu 1"),"Quero ver o cardápio");assert.equal(normalizeMenuChoice("1"),"1");assert.equal(interactiveReply({buttonsResponseMessage:{selectedButtonId:"constructor"}}),"");});

test("assistente administrativo propõe preço sem alterar estado e recusa ações fora do escopo",async()=>{const state=seed(),before=JSON.stringify(state),cfg={provider:"nvidia",instructions:"Seja cordial"},env={NVIDIA_API_KEY:"fake",NVIDIA_MODEL:"fake"};const mock=o=>async()=>({ok:true,json:async()=>({choices:[{message:{content:JSON.stringify({reply:"Proposta",order:o})}}]})});const r=await proposeAdminEdit(state,cfg,env,"Alterar Coca-Cola para 9 reais",mock({kind:"product",id:6,value:{price:900}}));assert.equal(r.proposal.value.price,900);assert.equal(r.proposal.expected.price,state.products.find(p=>p.id===6).price);assert.equal(JSON.stringify(state),before);await assert.rejects(()=>proposeAdminEdit(state,cfg,env,"mude custo",mock({kind:"product",id:6,value:{cost:100}})));await assert.rejects(()=>proposeAdminEdit(state,cfg,env,"mude usuário",mock({kind:"user",id:1,value:{role:"admin"}})));const i=await proposeAdminEdit(state,cfg,env,"seja objetiva",mock({kind:"instructions",value:"Seja objetiva"}));assert.equal(i.proposal.expected,"Seja cordial")});

test("administrative proposals expand safe scope without changing state",async()=>{
 const s=seed(),cfg={provider:"nvidia",instructions:"Seja cordial",hours:{"5":{open:"18:00",close:"23:00"}},training:{about:"",faq:[]}},env={NVIDIA_API_KEY:"fake",NVIDIA_MODEL:"fake"},before=JSON.stringify(s);
 const mock=o=>async()=>({ok:true,json:async()=>({choices:[{message:{content:JSON.stringify({reply:"Revise",order:o})}}]})});
 const n=await proposeAdminEdit(s,cfg,env,"Cadastre Suco de uva por 9 reais",mock({kind:"new_product",value:{name:"Suco de uva",category:"Bebida",price:900,prices:{}}}));assert.equal(n.proposal.value.price,900);assert.equal(n.proposal.value.control,true);assert.equal(n.proposal.expected,null);
 const pizza=await proposeAdminEdit(s,cfg,env,"Cadastre pizza especial M 45 e G 60",mock({kind:"new_product",value:{name:"Especial",category:"Pizza",prices:{M:4500,G:6000}}}));assert.equal(pizza.proposal.value.price,4500);
 const z=await proposeAdminEdit(s,cfg,env,"Centro 6 reais",mock({kind:"zone",name:"Centro",value:{fee:600}}));assert.equal(z.proposal.expected.fee,500);assert.equal(z.proposal.value.fee,600);
 const h=await proposeAdminEdit(s,cfg,env,"Sexta 17 às 23",mock({kind:"hours",day:"5",value:{open:"17:00",close:"23:00"}}));assert.equal(h.proposal.expected.open,"18:00");assert.equal(h.proposal.value.open,"17:00");
 const faq=await proposeAdminEdit(s,cfg,env,"Tem estacionamento? Sim",mock({kind:"faq",value:{q:"Tem estacionamento?",a:"Sim"}}));assert.equal(faq.proposal.value.faq.length,1);assert.equal(cfg.training.faq.length,0);
 await assert.rejects(()=>proposeAdminEdit(s,cfg,env,"Cadastro duplicado",mock({kind:"new_product",value:{name:s.products[0].name,category:"Pizza",prices:{M:100}}})));
 await assert.rejects(()=>proposeAdminEdit(s,cfg,env,"Zona inexistente",mock({kind:"zone",name:"Bairro inexistente",value:{fee:1}})));
 await assert.rejects(()=>proposeAdminEdit(s,cfg,env,"Horário inválido",mock({kind:"hours",day:"5",value:{open:"25:00",close:"23:00"}})));
 await assert.rejects(()=>proposeAdminEdit(s,cfg,env,"Pix antes",mock({kind:"faq",value:{q:"Aceita Pix?",a:"Pague antes"}})));
 assert.equal(JSON.stringify(s),before);
});


test("NVIDIA chat preserves the unified top-level decision contract",async()=>{
 const mock=async()=>({ok:true,json:async()=>({choices:[{message:{content:'{"intent":"inquiry","reply":"Vou conferir para você.","actions":[],"clarification":null,"dadosParciais":null}'}}]})});
 const result=await chat("nvidia","modelo","fake","teste",mock);
 assert.equal(result.order.intent,"inquiry");
 assert.deepEqual(result.order.actions,[]);
 assert.equal(result.reply,"Vou conferir para você.");
});


test("Nemotron chat disables deep thinking and caps generated output for routine WhatsApp turns",async()=>{
 let body=null;
 const result=await chat("nvidia","nvidia/nemotron-3.5-super-vl-120b-a12b","test-key","Interprete esta mensagem.",async(url,init)=>{
  body=JSON.parse(init.body);
  return {ok:true,json:async()=>({choices:[{finish_reason:"stop",message:{content:'{"reply":"Certo.","order":null}'}}]})};
 },"",[],0.2);
 assert.equal(result.reply,"Certo.");
 assert.equal(body.max_tokens,2048);
 assert.deepEqual(body.chat_template_kwargs,{enable_thinking:false});
 assert.equal(body.reasoning_effort,"low");
});


test("HTTP JSON helper preserves Retry-After for bounded upstream backoff",async()=>{
 await assert.rejects(
  ()=>httpJson("https://provider.invalid",{}, {},async()=>({
   ok:false,status:429,
   headers:{get:name=>name.toLowerCase()==="retry-after"?"37":null}
  })),
  error=>{
   assert.equal(error.message,"Provedor HTTP 429");
   assert.equal(error.status,429);
   assert.equal(error.retryAfter,"37");
   return true;
  }
 );
});
