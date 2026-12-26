import {configuration,serviceEvent,catalog,equalSecret,json,parse,rpc} from "../_shared/common.js";
import {seed} from "../_shared/core.js";
import {cartTurn} from "../_shared/cart.js";
import {resolveChoice} from "../_shared/choices.js";
import {normalizeEvent,transcribe,isOpen,closedReply,whatsappText,sendWhatsAppText,wantsMenuImage,sendMenuImage} from "../_shared/integrations.js";
async function process(ev,cfg){
 const init=await serviceEvent("begin",{event:ev.id,jid:ev.jid,name:ev.name,text:ev.audio?"[Áudio]":ev.text});
 if(init.status!=="ready")return init.status;
 const args={id:init.id,event:ev.id};let text=ev.text,reply="",stage="prepare",generationFallback=false,cart=null;
 const number=ev.jid.split("@")[0],before=async()=> (await serviceEvent("check",args)).status==="ready";
 const send=async(value)=>{stage="send";const result=await sendWhatsAppText(cfg,number,value,{before});return result.status==="sent"};
 try{
  if(!cfg.settings.test_mode&&Object.keys(cfg.settings.hours||{}).length&&!isOpen(cfg.settings.hours)){reply=closedReply(cfg.settings.hours);if(await send(reply)){await serviceEvent("finish",{...args,text,reply});return "closed"}await serviceEvent("finish",{...args,text,reply:""});return "human"}
  {
   if(ev.audio&&!cfg.GROQ_API_KEY)reply="Ainda não consigo transcrever áudio. Pode me escrever sua mensagem?";
   else{
    if(ev.audio){try{text=await transcribe(ev,cfg)}catch{text="";reply="Não consegui compreender esse áudio. Pode escrever sua mensagem?"}}
    if(!reply&&text.trim()){
     const db=await catalog(),state={...seed(),products:db.products.map(p=>({...p,min:p.min_stock,prices:p.size_prices})),pizzaSizes:db.sizes.map(z=>({...z,maxFlavors:z.max_flavors})),zones:db.zones};
     const settings={...cfg.settings,agent_ops:true,instructions:String(cfg.settings.instructions||"")+(cfg.settings.test_mode?"\nMODO DE HOMOLOGAÇÃO: apenas simule o atendimento. Não confirme compra, pagamento ou entrega.":"\nATENDIMENTO REAL: pagamento antecipado ainda indisponível. Confirmação e registro são exclusivos do servidor.")};
     if(wantsMenuImage(text)){
      const media=cfg.settings.menu_media_available?await rpc("pf_menu_media_get"):null;
      if(media&&await before()){stage="media_send";await sendMenuImage(cfg,number,media);reply="Enviei a imagem do cardápio. Quer que eu ajude a escolher um sabor?"}
      else if(!media)reply="Ainda não temos uma imagem do cardápio cadastrada. Posso mostrar os sabores e preços por aqui.";
     }
     if(!reply){
      stage="generation";const selected=resolveChoice(text,init.cart);
      if(!selected.valid){reply="Essa opção não está mais disponível. Pode escrever o que deseja?";cart=init.cart||null;}
      else{
       const result=await cartTurn(state,init.cart,selected.text,settings,cfg);cart=result.cart;reply=result.reply;generationFallback=!!result.fallback;if(cart)cart={...cart,choice:null};
       if(!cfg.settings.test_mode&&cart?.phase==="confirmed"){
        if(init.cart?.phase==="confirmed"){reply=init.cart.orderId?"Seu pedido #"+init.cart.orderId+" já está confirmado.":"Seu pedido já está confirmado."}
        else if(ev.audio){cart={...init.cart,choice:null};reply="Para confirmar, responda por texto: Sim."}
        else{stage="commit_cart";const committed=await serviceEvent("commit_cart",{...args,text});
         if(committed.status==="closed"){cart=init.cart;reply=closedReply(cfg.settings.hours)}
         else if(committed.status!=="ready"||!committed.orderId)throw Error("Registro não verificado");
         else{cart={...cart,orderId:committed.orderId};reply="*Pedido #"+committed.orderId+" confirmado!*\n\nTotal: "+(committed.amount/100).toLocaleString("pt-BR",{style:"currency",currency:"BRL"})+"\n"+(cart.mode==="pickup"?"Retirada no balcão.":"Entrega no endereço informado.")+"\nSeu pedido foi enviado para a fila da cozinha."}
        }
       }
      }
      stage="prepare";
     }
    }
    if(!reply)reply="Pode me enviar sua mensagem em texto?";
   }
   reply=whatsappText(reply);
   if((await serviceEvent("check",args)).status!=="ready"){await serviceEvent("finish",{...args,text,reply:""});return "human"}
   if(!await send(reply)){await serviceEvent("finish",{...args,text,reply:""});return "human"}
   stage="finish";await serviceEvent("finish",{...args,text,reply,test_mode:!!cfg.settings.test_mode,...(cart?{cart}:{})});return cfg.settings.test_mode?(generationFallback?"test_fallback":"test_reply"):(generationFallback?"live_fallback":cart?.orderId?"order_confirmed":"live_reply");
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
