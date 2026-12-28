import { authenticate, configuration, catalog, json, parse } from "https://raw.githubusercontent.com/ivandoplay/pizzaria-gestao-v2/main/supabase/functions/_shared/common.js";
import { seed } from "https://raw.githubusercontent.com/ivandoplay/pizzaria-gestao-v2/main/supabase/functions/_shared/core.js";
import { cartTurn } from "https://raw.githubusercontent.com/ivandoplay/pizzaria-gestao-v2/main/supabase/functions/_shared/cart.js";
import { dialogueOutcome } from "https://raw.githubusercontent.com/ivandoplay/pizzaria-gestao-v2/main/supabase/functions/_shared/conversation.js";
import { resolveChoice } from "https://raw.githubusercontent.com/ivandoplay/pizzaria-gestao-v2/main/supabase/functions/_shared/choices.js";
const cleanHistory = value => Array.isArray(value) ? value.slice(-24).map(x => ({role:x?.role==="assistant"?"assistant":"user",text:String(x?.text||"").slice(0,4000)})) : [];
Deno.serve(async req => {
 if(req.method==="OPTIONS")return new Response("ok",{headers:{"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info","Access-Control-Allow-Methods":"POST, OPTIONS"}});
 if(req.method!=="POST")return json({error:"Método não permitido"},405,true);
 try{
  await authenticate(req);
  const body=await parse(req,48*1024),message=String(body.message||"").trim();
  if(!message||message.length>1800)return json({error:"Mensagem inválida (1–1800 caracteres)."},400,true);
  const history=cleanHistory(body.history),cart=body.cart&&typeof body.cart==="object"?body.cart:null;
  const [cfg,db]=await Promise.all([configuration(),catalog()]);
  if(cfg.settings?.provider!=="nvidia")return json({error:"O provedor principal não está configurado como NVIDIA."},409,true);
  const base=seed(),state={...base,products:db.products.map(p=>({...p,min:p.min_stock,prices:p.size_prices||{}})),pizzaSizes:db.sizes.map(z=>({...z,maxFlavors:z.max_flavors})),zones:db.zones};
  const settings={...cfg.settings,provider:"nvidia",test_mode:true,enabled:true,agent_ops:true,history,customerMemory:null,syntheticMemory:false,instructions:String(cfg.settings?.instructions||"")+"\n\nAMBIENTE DE SIMULAÇÃO ISOLADO: converse normalmente. Não afirme que pedido real foi registrado, pago, enviado à cozinha ou confirmado. Não acione WhatsApp, mídia, impressão, estoque ou equipe. Este endpoint não executa essas ações."};
  const selected=resolveChoice(message,cart);if(!selected.valid)return json({error:"Escolha inválida."},400,true);
  const started=Date.now(),raw=await cartTurn(state,cart,selected.text,settings,cfg),result=dialogueOutcome(raw,cart,settings);
  const reply=result.sendMenuImage?"Não consigo anexar imagem neste ambiente de simulação, mas posso apresentar as opções por texto.":String(result.reply||"Pode me explicar um pouquinho melhor?").slice(0,4000);
  return json({ok:true,reply,cart:result.cart||cart,history:[...history,{role:"user",text:message},{role:"assistant",text:reply}].slice(-24),meta:{rule:result.rule||"cart_turn",fallback:!!result.fallback,handoff:!!result.handoff,silent:!!result.silent,latency_ms:Date.now()-started,provider:"nvidia",isolated:true}},200,true);
 }catch(error){const status=Number(error?.status)||500;console.error("PF_SIMULATION_FAILURE",String(error?.message||error).slice(0,180));return json({error:status===401||status===403?"Acesso administrativo necessário.":"Falha na simulação."},status,true)}
});