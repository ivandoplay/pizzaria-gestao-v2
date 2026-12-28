import {configuration,serviceEvent,catalog,equalSecret,json,parse,rpc} from "../_shared/common.js";
import {seed} from "../_shared/core.js";
import {cartTurn} from "../_shared/cart.js";
import {makeChoices,resolveChoice,fallbackChoices} from "../_shared/choices.js";
import {normalizeEvent,transcribe,isOpen,closedReply,whatsappText,sendWhatsAppText,wantsMenuImage,sendMenuImage,evolution} from "../_shared/integrations.js";
const queue=(op,data={})=>rpc("pf_queue",{p_op:op,p_data:data});
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
import {humanRequest,dialogueOutcome} from "../_shared/conversation.js";
async function reserve(jid,text){return (await queue("reserve",{jid,text})).id}
async function sent(reservation,response){if(reservation)await queue("sent",{reservation,id:response?.key?.id||response?.data?.key?.id||""})}
async function trySendMenuImage(cfg,number,media,jid,before){
 try{
  if(!media||!await before())return false;
  const reservation=await reserve(jid,"🍕 Nosso cardápio 🍕");
  const response=await sendMenuImage(cfg,number,media);
  await sent(reservation,response);
  return true;
 }catch(error){console.warn("PF_MENU_MEDIA_FAILURE",String(error?.message||error).slice(0,120));return false}
}
async function sendAlert(cfg){
 const a=await queue("alert_claim");if(a.status!=="ready")return;
 try{
  const dest=a.destination,number=dest,body="*Pizza Flow — atendimento humano*\nMotivo: "+a.reason+"\nContato: https://wa.me/"+a.jid.split("@")[0]+"\nConfira a conversa no WhatsApp antes de responder.";
  const jid=dest.endsWith("@g.us")?dest:dest+"@s.whatsapp.net";
  if(jid===a.jid)throw Error("Destino igual ao cliente");
  const r=await reserve(jid,body);const response=await evolution(cfg,"message/sendText",{number,text:body,linkPreview:false});await sent(r,response);
  await queue("alert_complete",{id:a.id,result:"sent"});
 }catch{await queue("alert_complete",{id:a.id,result:"uncertain"});console.warn("PF_ALERT_UNCERTAIN")}
}
function outbound(body,data){
 const e=String(body.event||"").toLowerCase().replaceAll("_",".");if(!["messages.upsert","send.message"].includes(e)||!data?.key?.fromMe)return null;
 const k=data.key,jid=[k.remoteJid,k.remoteJidAlt].find(v=>/^\d{8,16}@s\.whatsapp\.net$/.test(v||""));
 const id=String(k.id||""),m=data.message||{};if(!jid||!/^[A-Za-z0-9_.:-]{1,160}$/.test(id))return null;
 const ts=Number(data.messageTimestamp||0);if(ts>0&&Date.now()/1000-ts>600)return null;
 const text=String(m.conversation||m.extendedTextMessage?.text||m.imageMessage?.caption||m.documentMessage?.caption||"[Mídia]").slice(0,4000);
 return {id,jid,text};
}
async function drain(cfg,jid){
 const statuses=[];const started=Date.now();
 for(let i=0;i<3&&Date.now()-started<70000;i++){
  const b=await queue("claim",jid?{jid}:{});if(b.status!=="ready")break;
  const entries=b.entries||[],first=entries[0];let status="uncertain";
  try{if(!first)throw Error("Lote vazio");const ev={...first,id:b.batch,text:entries.map(x=>x.text).filter(Boolean).join("\n").slice(0,4000),fragmentCount:entries.length};
   status=await process(ev,await configuration());
  }catch{console.warn("PF_BATCH_UNCERTAIN")}
  await queue("complete",{batch:b.batch,result:status});statuses.push(status);
  if(status==="busy")break;
 }
 try{await sendAlert(await configuration())}catch{console.warn("PF_ALERT_QUEUE")}
 return statuses;
}
async function process(ev,cfg){
 const init=await serviceEvent("begin",{event:ev.id,jid:ev.jid,name:ev.name,text:ev.audio?"[Áudio]":ev.text});
 if(init.status!=="ready")return init.status;
 const args={id:init.id,event:ev.id};let text=ev.text,reply="",stage="prepare",generationFallback=false,cart=null,handoff="",choice=null;
 const number=ev.jid.split("@")[0],before=async()=> (await serviceEvent("check",args)).status==="ready";
 const send=async(value)=>{stage="send";const result=await sendWhatsAppText(cfg,number,value,{before,onSending:t=>reserve(ev.jid,t),onSent:sent});return result.status==="sent"};
 try{
  const closed=!cfg.settings.test_mode&&Object.keys(cfg.settings.hours||{}).length&&!isOpen(cfg.settings.hours);
  {
   if(humanRequest(text)){handoff="Cliente solicitou atendimento humano ou relatou problema no pedido.";reply=closed?"Vou registrar sua solicitação para nossa equipe. Estamos fora do horário e o retorno ocorrerá quando houver atendimento.":"Vou interromper o atendimento automático para que nossa equipe possa ajudar.";cart=init.cart?.phase==="review"?{...init.cart,phase:"collect",quote:null,awaiting:""}:init.cart;}
   else if(ev.audio&&!cfg.GROQ_API_KEY)reply="Ainda não consigo transcrever áudio. Pode me escrever sua mensagem?";
   else{
    if(ev.audio){try{text=await transcribe(ev,cfg)}catch{text="";reply="Não consegui compreender esse áudio. Pode escrever sua mensagem?"}}
    if(!reply&&ev.audio&&humanRequest(text)){handoff="Cliente solicitou atendimento humano ou relatou problema no pedido por áudio.";reply=closed?"Vou registrar sua solicitação para nossa equipe. Estamos fora do horário e o retorno ocorrerá quando houver atendimento.":"Vou interromper o atendimento automático para que nossa equipe possa ajudar.";cart=init.cart?.phase==="review"?{...init.cart,phase:"collect",quote:null,awaiting:""}:init.cart;}
    if(!reply&&closed){reply=closedReply(cfg.settings.hours);if(await send(reply)){await serviceEvent("finish",{...args,text,reply});return "closed"}await serviceEvent("finish",{...args,text,reply:""});return "human"}
    if(!reply&&text.trim()){
     const db=await catalog(),state={...seed(),products:db.products.map(p=>({...p,min:p.min_stock,prices:p.size_prices})),pizzaSizes:db.sizes.map(z=>({...z,maxFlavors:z.max_flavors})),zones:db.zones};
     const settings={...cfg.settings,agent_ops:true,history:init.history||[],customerMemory:init.memory||null,instructions:String(cfg.settings.instructions||"")+(cfg.settings.test_mode?"\nMODO DE HOMOLOGAÇÃO: apenas simule o atendimento. Não confirme compra, pagamento ou entrega.":"\nATENDIMENTO REAL: Pix somente na entrega ou no estabelecimento. Pergunte forma de pagamento somente para entrega. Não solicite chave, comprovante ou pagamento antecipado. Confirmação e registro são exclusivos do servidor.")};
     if(wantsMenuImage(text)){
      const media=cfg.settings.menu_media_available?await rpc("pf_menu_media_get"):null;
      if(media){stage="media_send";if(await trySendMenuImage(cfg,number,media,ev.jid,before))reply="Aqui está 😍 Me manda seu pedido que eu já anoto pra você!";else text="cardápio completo";}
      else text="cardápio completo";
     }
     if(!reply){
      stage="generation";const selected=resolveChoice(text,init.cart);
      if(!selected.valid){reply="Essa opção não está mais disponível. Pode escrever o que deseja?";cart=init.cart?{...init.cart,awaiting:"",lastQuestion:"",choice:null,optionsContext:null}:null;}
      else{
       const started=Date.now(),result=dialogueOutcome(await cartTurn(state,init.cart,selected.text,settings,cfg),init.cart,settings);cart=result.cart;reply=result.reply;if(result.silent){await serviceEvent("finish",{...args,text,reply:"",test_mode:!!cfg.settings.test_mode,cart});return "silent"}if(result.sendMenuImage){const media=cfg.settings.menu_media_available?await rpc("pf_menu_media_get"):null;stage="media_send";if(media&&await trySendMenuImage(cfg,number,media,ev.jid,before))reply="Aqui está 😍 Me manda seu pedido que eu já anoto pra você!";else{const fallback=await cartTurn(state,cart,"cardápio completo",settings,cfg);cart=fallback.cart;reply=fallback.sendMenuImage?"Não consegui enviar a imagem agora, mas posso te passar o cardápio por texto.":fallback.reply||"Não consegui enviar a imagem agora. Posso te ajudar com alguma opção específica?";}}generationFallback=!!result.fallback||generationFallback;if(result.handoff)handoff=result.handoffReason||"Cliente solicitou atendimento humano.";console.log("PF_DIALOGUE_DECISION",JSON.stringify({thread:init.id,rule:result.rule||"existing_engine",before:init.cart?.phase||"new",after:cart?.phase||"none",providerConfigured:settings.provider,fallback:generationFallback,handoff:!!handoff,durationMs:Date.now()-started}));
       // Text-only choices: preserve numbered replies without sending WhatsApp interactive messages
       if(cart&&!generationFallback&&!handoff){
        choice=makeChoices(reply,cart,crypto.randomUUID());
        if(choice){cart={...cart,choice};reply+=fallbackChoices(choice);}
       } else if(cart) { cart={...cart,choice:null}; }
       if(!cfg.settings.test_mode&&!handoff&&cart?.phase==="confirmed"){
        if(init.cart?.phase==="confirmed"){if(!result.preserveQuestion&&/já foi registrado|já está confirmado/.test(reply))reply=init.cart.orderId?"Seu pedido #"+init.cart.orderId+" já está confirmado. Para outro pedido, envie Novo pedido.":"Seu pedido já está confirmado."}
        else if(ev.audio||ev.fragmentCount>1){cart={...init.cart,choice:null};reply="Para confirmar o orçamento, envie uma mensagem separada com Sim."}
        else{stage="commit_cart";const committed=await serviceEvent("commit_cart",{...args,text});
         if(committed.status==="closed"){cart=init.cart;reply=closedReply(cfg.settings.hours)}
         else if(committed.status==="human"){cart=init.cart;reply="";handoff="Atendimento assumido pela equipe.";}else if(committed.status!=="ready"||!committed.orderId)throw Error("Registro não verificado");
         else{cart={...cart,orderId:committed.orderId};reply="*Pedido #"+committed.orderId+" confirmado!*\n\nTotal: "+(committed.amount/100).toLocaleString("pt-BR",{style:"currency",currency:"BRL"})+"\n"+(cart.mode==="pickup"?"Retirada no balcão.":cart.mode==="dine_in"?"Consumo no local.":"Entrega no endereço informado.")+"\nSeu pedido foi enviado para a fila da cozinha."}
        }
       }
      }
      stage="prepare";
     }
    }
    if(!reply)reply="Pode me enviar sua mensagem em texto?";
   }
   // Replies that bypass cartTurn (media, unsupported audio, stale choices) must
   // invalidate an earlier confirmation before sending a different question.
   if(!cart&&init.cart?.phase==="review")cart={...init.cart,awaiting:"",lastQuestion:"",choice:null,optionsContext:null};
   reply=whatsappText(reply);
   if((await serviceEvent("check",args)).status!=="ready"){await serviceEvent("finish",{...args,text,reply:""});return "human"}
   if(!await send(reply)){await serviceEvent("finish",{...args,text,reply:""});return "human"}

   stage="finish";await serviceEvent("finish",{...args,text,reply,test_mode:!!cfg.settings.test_mode,...(cart?{cart}:{}),...(handoff?{handoff}:{})});if(handoff)return "human";return cfg.settings.test_mode?(generationFallback?"test_fallback":"test_reply"):(generationFallback?"live_fallback":cart?.orderId?"order_confirmed":"live_reply");
  }
 }catch{console.warn("PF_PROCESS_FAILURE",stage);try{await serviceEvent("fail",{...args,reason:"Atendimento pausado: falha na etapa "+stage+"; confira antes de reenviar."})}catch{}return "uncertain"}
}
Deno.serve(async req=>{
 if(req.method!=="POST")return json({error:"Método não permitido"},405);
 try{
  const cfg=await configuration();
  const token=(req.headers.get("authorization")||"").replace(/^Bearer /i,"")||req.headers.get("x-pf-webhook-secret");
  if(!await equalSecret(token,cfg.WEBHOOK_SECRET))return json({error:"Não autorizado"},401);
  const body=await parse(req);
  if(body.instance!==cfg.EVOLUTION_INSTANCE||body.instance!=="pizzaflow")return json({status:"ignored"});
  if(body.event==="pf.queue.drain"){
   const statuses=await drain(cfg);if(statuses.length)await rpc("pf_webhook_observe",{p_status:statuses.at(-1)});
   return json({status:"drained",statuses});
  }
  const entries=Array.isArray(body.data)?body.data:[body.data];let statuses=[],jids=new Set();
  for(const data of entries){const own=outbound(body,data);if(own){statuses.push((await queue("outbound",own)).status);continue}
   const ev=normalizeEvent({...body,data});if(!ev||ev.instance!==cfg.EVOLUTION_INSTANCE)continue;
   if(!cfg.settings.enabled){statuses.push("disabled");continue}
   const minimal={id:ev.id,jid:ev.jid,name:ev.name,text:ev.text,audio:ev.audio,media:!!(data.message?.imageMessage||data.message?.documentMessage),raw:ev.audio?{key:ev.raw.key}:null,instance:ev.instance};
   const r=await queue("enqueue",minimal);statuses.push(r.status);if(r.status==="queued"||r.status==="duplicate")jids.add(ev.jid);
  }
  if(jids.size){await rpc("pf_webhook_observe",{p_status:"received"});await sleep(2300);
   for(const jid of [...jids].slice(0,3))statuses.push(...await drain(cfg,jid));
  }
  if(statuses.length)await rpc("pf_webhook_observe",{p_status:statuses.at(-1)});
  return json({status:statuses.length?"accepted":"ignored",statuses});
 }catch{return json({error:"Falha ao processar webhook"},503)}
});
