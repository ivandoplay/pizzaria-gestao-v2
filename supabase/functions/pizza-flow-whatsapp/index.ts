import {configuration,serviceEvent,catalog,equalSecret,json,parse,rpc} from "../_shared/common.js";
import {seed} from "../_shared/core.js";
import {cartTurn} from "../_shared/cart.js";
import {makeChoices,resolveChoice,fallbackChoices,sendChoices} from "../_shared/choices.js";
import {normalizeEvent,prepareOrder,summary,isConfirmation,respond,evolution,transcribe,isOpen,closedReply,whatsappText,sendWhatsAppText,wantsMenuImage,sendMenuImage} from "../_shared/integrations.js";
function code(){const n=new Uint32Array(1);crypto.getRandomValues(n);return String(100000+n[0]%900000)}
async function process(ev,cfg){
 const init=await serviceEvent("begin",{event:ev.id,jid:ev.jid,name:ev.name,text:ev.audio?"[Áudio]":ev.text});
 if(init.status!=="ready")return init.status;
 const args={id:init.id,event:ev.id};let text=ev.text,reply="",stage="prepare",generationFallback=false,cart=null,choice=null;
 const number=ev.jid.split("@")[0],before=async()=> (await serviceEvent("check",args)).status==="ready";
 const send=async(value)=>{stage="send";const result=await sendWhatsAppText(cfg,number,value,{before});return result.status==="sent"};
 try{
  if(cfg.settings.test_mode){
   if(ev.audio&&!cfg.GROQ_API_KEY)reply="Ainda não consigo transcrever áudio neste teste. Pode me escrever sua mensagem?";
   else{
    if(ev.audio){try{text=await transcribe(ev,cfg)}catch{text="";reply="Não consegui compreender esse áudio. Pode escrever sua mensagem?"}}
    if(!reply&&text.trim()){
     const db=await catalog(),state={...seed(),products:db.products.map(p=>({...p,min:p.min_stock,prices:p.size_prices})),pizzaSizes:db.sizes.map(z=>({...z,maxFlavors:z.max_flavors})),zones:db.zones};
     const settings={...cfg.settings,instructions:String(cfg.settings.instructions||"")+"\nMODO DE HOMOLOGAÇÃO: apenas simule o atendimento. Não confirme compra, pagamento ou entrega. Não solicite dados pessoais desnecessários."};
     if(wantsMenuImage(text)){
      const media=cfg.settings.menu_media_available?await rpc("pf_menu_media_get"):null;
      if(media&&await before()){stage="media_send";await sendMenuImage(cfg,number,media);reply="Enviei a imagem do cardápio. Quer que eu ajude a escolher um sabor?"}
      else if(!media)reply="Ainda não temos uma imagem do cardápio cadastrada. Posso mostrar os sabores e preços por aqui.";
     }
     if(!reply){
      stage="generation";const selected=resolveChoice(text,init.cart);
      if(!selected.valid){reply="Essa opção não está mais disponível. Pode escrever o que deseja?";cart=init.cart||null;}
      else{const result=await cartTurn(state,init.cart,selected.text,settings,cfg);cart=result.cart;reply=result.reply;generationFallback=!!result.fallback;if(cart&&!generationFallback){choice=makeChoices(reply,cart,crypto.randomUUID());cart={...cart,choice};reply+=fallbackChoices(choice)}}
      stage="prepare";
     }
    }
    if(!reply)reply="Pode me enviar sua mensagem em texto?";
   }
   reply=whatsappText(reply);
   if((await serviceEvent("check",args)).status!=="ready"){await serviceEvent("finish",{...args,text,reply:""});return "human"}
   if(!await send(reply)){await serviceEvent("finish",{...args,text,reply:""});return "human"}
   if(choice){try{if(await before()){const ok=await sendChoices(cfg,number,choice);console.log("PF_NATIVE_BUTTON",choice.kind,ok?"accepted":"fallback_text")}}catch{console.warn("PF_NATIVE_BUTTON_SKIPPED")}}
   stage="finish";await serviceEvent("finish",{...args,text,reply,...(cart?{cart}:{})});return generationFallback?"test_fallback":"test_reply";
  }
  if(!isOpen(cfg.settings.hours)){reply=closedReply(cfg.settings.hours);await serviceEvent("draft",{...args,draft:null});if((await serviceEvent("check",args)).status!=="ready"){await serviceEvent("finish",{...args,text,reply:""});return "human"}if(!await send(reply)){await serviceEvent("finish",{...args,text,reply:""});return "human"}await serviceEvent("finish",{...args,text,reply});return "closed"}
  if(ev.audio)text=await transcribe(ev,cfg);
  if(!text.trim())text="[Mensagem sem texto reconhecível]";
  if(init.draft&&isConfirmation(text,init.draft.code)){
   try{
    const confirmed=await serviceEvent("confirm",{...args,text});
    if(confirmed.status==="closed"){await serviceEvent("draft",{...args,draft:null});reply=closedReply(cfg.settings.hours)}else if(confirmed.status!=="ready"){await serviceEvent("finish",{...args,text,reply:""});return "human"}
    else reply="Pedido #"+confirmed.orderId+" confirmado e encaminhado à cozinha. Pagamento na entrega.";
   }catch{
    await serviceEvent("draft",{...args,draft:null});
    reply="O cardápio, o estoque ou o preço mudou. Envie novamente o pedido para eu conferir os valores.";
   }
  }else{
   const db=await catalog(),state={...seed(),products:db.products.map(p=>({...p,min:p.min_stock,prices:p.size_prices})),pizzaSizes:db.sizes.map(z=>({...z,maxFlavors:z.max_flavors})),zones:db.zones};
   const conversation={history:[...(init.history||[]),{role:"customer",text}],draft:init.draft};
   const answer=await respond(state,conversation,cfg.settings,cfg);
   if(answer.order){
    try{const order=prepareOrder(state,answer.order),draft={...order,code:code()};
     const stored=await serviceEvent("draft",{...args,draft});
     if(stored.status==="closed"){await serviceEvent("draft",{...args,draft:null});reply=closedReply(cfg.settings.hours)}else if(stored.status!=="ready"){await serviceEvent("finish",{...args,text,reply:""});return "human"}
     else reply=summary(order,draft.code);
    }catch(e){await serviceEvent("draft",{...args,draft:null});reply=String(e.message||"Confira os dados do pedido.").slice(0,1200)}
   }else{await serviceEvent("draft",{...args,draft:null});reply=answer.reply||"Pode me informar seu pedido e bairro?"}
  }
  if((await serviceEvent("check",args)).status!=="ready"){await serviceEvent("finish",{...args,text,reply:""});return "human"}
  if(!await send(reply)){await serviceEvent("finish",{...args,text,reply:""});return "human"}
  await serviceEvent("finish",{...args,text,reply});return "done";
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
  const incoming=(Array.isArray(body.data)?body.data.slice(0,10):[body.data]).some(data=>!!normalizeEvent({...body,data}));
  if(!incoming)return json({status:"ignored"});
  await rpc("pf_webhook_observe",{p_status:cfg.settings.enabled?"received":"disabled"});
  if(!cfg.settings.enabled)return json({status:"disabled"});
  const entries=Array.isArray(body.data)?body.data.slice(0,10):[body.data];let statuses=[];
  for(const data of entries){const event=normalizeEvent({...body,data});if(!event||event.instance!==cfg.EVOLUTION_INSTANCE)continue;statuses.push(await process(event,cfg));}
  await rpc("pf_webhook_observe",{p_status:statuses.length?statuses.at(-1):"ignored"});
  return json({received:true,statuses},statuses.includes("busy")?503:200);
 }catch{return json({error:"Falha ao processar webhook"},503)}
});
