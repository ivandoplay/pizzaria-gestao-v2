import {authenticate,createUser,configuration,serviceEvent,json,parse,cors,catalog,rpc} from "../_shared/common.js";
import {evolution,chat,listModels,evolutionManage,evolutionWebhook,evolutionDiagnostic,connectPizzaFlow,PIZZA_FLOW_INSTANCE,testNativeButtons,proposeAdminEdit} from "../_shared/integrations.js";
import {cartTurn} from "../_shared/cart.js";
import {seed} from "../_shared/core.js";
import {humanRequest,dialogueOutcome,syntheticCustomer} from "../_shared/conversation.js";
Deno.serve(async req=>{
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers:cors});
 if(req.method!=="POST")return json({error:"Método não permitido"},405,true);
 try{
  const actor=await authenticate(req);
  const b=await parse(req,32000);
  if(b.operation==="diagnostics")return json(await rpc("pf_ai_diagnostics"),200,true);
  if(b.operation==="simulate"){
   // Admin-only sandbox. Does not call serviceEvent, Evolution, queue, or any mutation RPC.
   if(typeof b.text!=="string"||!b.text.trim()||b.text.length>2000||b.cart!=null&&(!Array.isArray(b.cart.items)||b.cart.items.length>30)||b.history!=null&&!Array.isArray(b.history))return json({error:"Mensagem ou sessão de teste inválida"},400,true);
   const cfg=await configuration(),db=await catalog(),state={...seed(),products:db.products.map(p=>({...p,min:p.min_stock,prices:p.size_prices})),pizzaSizes:db.sizes.map(z=>({...z,maxFlavors:z.max_flavors})),zones:db.zones};
   const profile=String(b.memoryProfile||"none");
   if(!["none","returning","changed-address","previous-order"].includes(profile))return json({error:"Perfil fictício inválido"},400,true);
   const decisions: {provider:string,accepted:boolean|null,intent:string|null,reason:string|null}[]=[];
   const settings={...cfg.settings,agent_ops:true,test_mode:true,syntheticMemory:profile!=="none",customerMemory:syntheticCustomer(state,profile),history:(b.history||[]).slice(-12),onDecision:(entry:any)=>{if(decisions.length<6&&["gemini","nvidia","groq"].includes(entry?.provider))decisions.push({provider:entry.provider,accepted:typeof entry.accepted==="boolean"?entry.accepted:null,intent:["update","info","clarify","missing_or_invalid"].includes(entry.intent)?entry.intent:null,reason:typeof entry.reason==="string"?entry.reason.slice(0,100):null});}};
   if(humanRequest(b.text))return json({reply:"Vou encaminhar para nossa equipe. [Simulação: nenhum alerta enviado.]",cart:b.cart||null,handoff:true},200,true);
   const started=Date.now();const result=dialogueOutcome(await cartTurn(state,b.cart||null,b.text,settings,cfg),b.cart||null,settings);
   return json({reply:result.reply||"",cart:result.cart,silent:!!result.silent,fallback:!!result.fallback,handoff:!!result.handoff,trace:{policyVersion:cfg.settings.ai_policy_version||1,rule:result.rule||"existing_engine",durationMs:Date.now()-started,decisions}},200,true);
  }
  if(b.operation==="create_user")return json({user:await createUser(actor,b)},200,true);
  if(b.operation==="human_reply"){
   if(!Number.isSafeInteger(b.id)||typeof b.text!=="string"||!b.text.trim()||b.text.length>1500)return json({error:"Mensagem inválida"},400,true);
   const c=await serviceEvent("human_context",{id:b.id});
   const cfg=await configuration();
   await evolution(cfg,"message/sendText",{number:c.jid.split("@")[0],text:b.text});
   await serviceEvent("human_sent",{id:b.id,text:b.text});
   return json({ok:true},200,true);
  }
  if(b.operation==="test_buttons"){
   const cfg=await configuration(),number=String(b.number||"");
   if(cfg.EVOLUTION_INSTANCE!==PIZZA_FLOW_INSTANCE||!cfg.settings.test_mode||!/^\d{8,16}$/.test(number)||b.confirm!==true)return json({error:"Confirme um número de teste em modo de homologação."},400,true);
   try{return json(await testNativeButtons(cfg,number),200,true)}catch{return json({error:"Botões não confirmados. O menu em texto pode já ter sido enviado; confira o WhatsApp antes de repetir."},400,true)}
  }
  if(b.operation==="propose_edit"){
   const cfg=await configuration();try{return json(await proposeAdminEdit(await catalog(),cfg.settings,cfg,b.request),200,true)}catch{return json({error:"Não foi possível gerar uma proposta válida. Confira o provedor e descreva uma alteração de cada vez."},400,true)}
  }
  if(b.operation==="list_models"){
   const cfg=await configuration(),p=b.provider;
   if(!["gemini","groq","nvidia"].includes(p))return json({error:"Provedor inválido"},400,true);
   try{return json(await listModels(p,typeof b.key==="string"&&b.key.trim()?b.key.trim().slice(0,2048):cfg[p.toUpperCase()+"_API_KEY"]),200,true)}catch{return json({error:"Não foi possível listar modelos. Confira a chave e a disponibilidade da API."},400,true)}
  }
  if(b.operation==="evolution_diagnostic"){
   const cfg=await configuration();try{return json(await evolutionDiagnostic(cfg),200,true)}catch{return json({error:"Diagnóstico não concluído. Confira URL HTTPS, chave e resposta do servidor Evolution."},400,true)}
  }
  if(b.operation==="evolution_webhook"){
   const cfg=await configuration();if(cfg.EVOLUTION_INSTANCE!==PIZZA_FLOW_INSTANCE)return json({error:"Conecte primeiro a instância pizzaflow."},400,true);try{return json(await evolutionWebhook(cfg,b.action),200,true)}catch{return json({error:"Webhook não alterado ou não confirmado. Confira a instância exclusiva, o segredo e a versão Evolution. Não substituímos webhooks de outros sistemas."},400,true)}
  }
  if(b.operation==="evolution_manage"){
   const cfg=await configuration();
   if(!["status","connect"].includes(b.action))return json({error:"Somente a instância pizzaflow é permitida."},400,true);
   try{return json(await connectPizzaFlow(cfg,b.action,String(b.number||"")),200,true)}catch{return json({error:"Não foi possível concluir a conexão de pizzaflow. Confira a chave, a versão e o estado da instância; tente consultar o status antes de repetir."},400,true)}
  }
  if(b.operation==="test_provider"){
   const cfg=await configuration(),provider=b.provider;
   if(provider==="evolution"){if(cfg.EVOLUTION_INSTANCE!==PIZZA_FLOW_INSTANCE)return json({ok:false,error:"Conecte a instância pizzaflow."},200,true);
    const u=new URL(cfg.EVOLUTION_URL);if(u.protocol!=="https:"||u.username||u.password||u.search||u.hash||!u.hostname.includes(".")||/^(?:\d+\.|localhost\.|.*\.local$|.*\.internal$|.*\.localhost$)/i.test(u.hostname))throw Error("Domínio inválido");
    const r=await fetch(u.href.replace(/\/$/,"")+"/instance/connectionState/"+encodeURIComponent(cfg.EVOLUTION_INSTANCE),{headers:{apikey:cfg.EVOLUTION_API_KEY},signal:AbortSignal.timeout(15000),redirect:"error"});
    if(!r.ok)return json({ok:false,error:"Evolution recusou o teste"},200,true);
    const result=await r.json();return json({ok:result.instance?.state==="open",state:result.instance?.state||"desconhecido"},200,true);
   }
   if(!["gemini","nvidia","groq"].includes(provider))return json({error:"Provedor inválido"},400,true);
   const model=cfg[provider.toUpperCase()+"_MODEL"]||(provider===cfg.settings.provider?cfg.settings.model:null);
   const result=await chat(provider,model,cfg[provider.toUpperCase()+"_API_KEY"],'Retorne apenas {"reply":"OK","order":null}. Não processe nenhum pedido.');
   return json({ok:!!result.reply},200,true);
  }
  return json({error:"Operação inválida"},400,true);
 }catch(e){return json({error:e.status===401?"Sessão inválida":e.status===403?"Acesso negado":"Operação não concluída; verifique configuração e logs do projeto."},e.status===401?401:e.status===403?403:400,true)}
});
