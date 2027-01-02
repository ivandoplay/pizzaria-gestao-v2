import {chat,providerOrder,privacyOptionsFor} from "./integrations.js";
import {catalogItem} from "./core.js";
import {AI_AUTONOMY_LIMITS} from "./autonomy.js";
import {selectConversationContext} from "./context-engine.js";
import {selectTrainingBrain} from "./brain.js";
import {agentPolicy,recentDialogue,knowledgeCandidates} from "./conversation.js";
import {buildPersonaSystem} from "./persona.js";

export const TURN_INTENTS = Object.freeze([
  "conversation","inquiry","order_change","checkout","confirmation","clarify"
]);

export const TURN_ACTIONS = Object.freeze([
  "catalog.search","catalog.get_item","store.get_hours","delivery.get_coverage",
  "faq.search","cart.add_items","cart.defer_drink","cart.defer_pizza","cart.update_item","cart.remove_item",
  "cart.get_summary","checkout.set_details","checkout.request_confirmation",
  "orders.confirm","media.send_menu","pricing.quote"
]);
const TURN_OUTPUT_SCHEMA={
 type:"object",
 properties:{
  intent:{type:"string",enum:TURN_INTENTS},
  reply:{type:"string"},
  actions:{type:"array",items:{type:"object",properties:{name:{type:"string",enum:TURN_ACTIONS},arguments:{type:"object",additionalProperties:true}},required:["name","arguments"],additionalProperties:false}},
  clarification:{type:["string","null"]},
  dadosParciais:{type:["object","null"],properties:{customer:{type:["string","null"]},address:{type:["string","null"]},zone:{type:["string","null"]},method:{type:["string","null"]}},required:["customer","address","zone","method"],additionalProperties:false}
 },
 required:["intent","reply","actions","clarification","dadosParciais"],
 additionalProperties:false
};


const object = value => value !== null && typeof value === "object" && !Array.isArray(value);
const clean = (value, max=1000) => String(value ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g,"").trim().slice(0,max);
const norm = value => clean(value,4000).normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/\s+/g," ").trim();

function safeCart(cart) {
  if (!cart || typeof cart !== "object") return null;
  return {
    phase: cart.phase || "collect",
    items: (Array.isArray(cart.items) ? cart.items : []).slice(0,30).map(item => ({
      lineId: item.lineId || null,
      product: item.product,
      qty: item.qty,
      size: item.size || null,
      flavors: Array.isArray(item.flavors) ? item.flavors.slice(0,8) : [],
      extras: Array.isArray(item.extras) ? item.extras.slice(0,2) : [],
      note: clean(item.note,200)
    })),
    awaiting: clean(cart.awaiting,40) || null,
    lastQuestion: clean(cart.lastQuestion,400) || null,
    mode: cart.mode || null,
    method: cart.method || null,
    zone: cart.zone || null,
    hasCustomer: !!cart.customer,
    hasAddress: !!cart.address,
    support: cart.support?.active===true?{active:true,awaiting:clean(cart.support.awaiting,40)||null,orderReference:clean(cart.support.orderReference,40)||null,details:clean(cart.support.details,500)||null,closed:cart.support.closed===true}:null,
    pendingPizza: !!cart.pendingPizza,
    pendingDrink: !!cart.pendingDrink,
    selectedSize: cart.selectedSize || null,
    optionsContext: object(cart.optionsContext) ? {
      kind: cart.optionsContext.kind || null,
      lineId: cart.optionsContext.lineId || null,
      options: Array.isArray(cart.optionsContext.options) ? cart.optionsContext.options.slice(0,20) : []
    } : null
  };
}

function trustedCartQuote(state,cart){
  if(!Array.isArray(cart?.items)||!cart.items.length)return null;
  try{
    const lines=cart.items.map(item=>catalogItem(state,item));
    const subtotal=lines.reduce((sum,line)=>sum+line.price*line.qty,0);
    const onsite=cart.mode==="pickup"||cart.mode==="dine_in";
    const fee=onsite?0:state.zones.find(zone=>norm(zone.name)===norm(cart.zone))?.fee??null;
    return {lines:lines.map(line=>({name:line.name,qty:line.qty,unitPrice:line.price,lineTotal:line.price*line.qty})),subtotal,fee,total:fee===null?null:subtotal+fee};
  }catch{return null;}
}

/** Build the complete, bounded and trusted context for one model decision. */
export function buildTurnContext(state, cart, text, settings={}, personalDataPresent=false) {
  const products = (state?.products || []).filter(p => p.active && (p.stock === null || p.stock > 0)).slice(0,300).map(p => ({
    id:p.id,name:clean(p.name,120),category:clean(p.category,40),
    price:Number.isSafeInteger(p.price) ? p.price : null,
    prices:object(p.prices) ? p.prices : {}
  }));
  const history = recentDialogue(Array.isArray(settings.history) ? settings.history : [], {customer:cart?.customer,address:cart?.address,zone:cart?.zone});
  if (history.at(-1)?.role === "customer" && norm(history.at(-1)?.text) === norm(text)) history.pop();
  const knowledge = knowledgeCandidates(text,settings).slice(0,5).map(({id,question})=>({id,question}));
  const conversationContext=selectConversationContext({message:text,history,cart,hasAudio:settings.hasAudio===true,hasPhoto:settings.hasPhoto===true});
  const trainingBrain=selectTrainingBrain(text,settings.training||{},{history,cart});
  return {
    message:clean(text,4000),
    personalDataPresent:personalDataPresent===true,
    history,
    cart:safeCart(cart),
    cartQuote:trustedCartQuote(state,cart),
    dadosParciais:{hasCustomer:!!cart?.customer,hasAddress:!!cart?.address,hasZone:!!cart?.zone,hasMethod:!!cart?.method},
    catalog:products,
    sizes:(state?.pizzaSizes || []).filter(x=>x.active).slice(0,20).map(x=>({code:x.code,name:x.name,maxFlavors:x.maxFlavors})),
    deliveryAreas:(state?.zones || []).slice(0,100).map(x=>({name:x.name,fee:x.fee})),
    hours:object(settings.hours)?settings.hours:{},
    storeOpen:settings.storeOpen!==false,
    menuMediaAvailable:settings.menu_media_available!==false,
    faqCandidates:knowledge,
    conversationContext,
    trainingBrain,
    toolResults:Array.isArray(settings.toolResults)?settings.toolResults.slice(-12):[],
    agentRuntime:{
      mode:"autonomous",
      modelRound:Number.isSafeInteger(settings.agentRuntime?.modelRound)?Math.max(1,Math.min(AI_AUTONOMY_LIMITS.maxModelRounds,settings.agentRuntime.modelRound)):1,
      maxModelRounds:AI_AUTONOMY_LIMITS.maxModelRounds,
      toolActionsUsed:Number.isSafeInteger(settings.agentRuntime?.toolActionsUsed)?Math.max(0,Math.min(AI_AUTONOMY_LIMITS.maxToolActions,settings.agentRuntime.toolActionsUsed)):0,
      maxToolActions:AI_AUTONOMY_LIMITS.maxToolActions,
      toolActionsRemaining:Math.max(0,AI_AUTONOMY_LIMITS.maxToolActions-(Number.isSafeInteger(settings.agentRuntime?.toolActionsUsed)?Math.max(0,Math.min(AI_AUTONOMY_LIMITS.maxToolActions,settings.agentRuntime.toolActionsUsed)):0))
    },
    policies:{
      testMode:!!settings.test_mode,
      paymentMethods:["Pix","Dinheiro","Cartão"],
      paymentTiming:"Pix, dinheiro ou cartão somente na entrega ou no estabelecimento; nunca antecipado.",
      explicitConfirmationRequired:true,
      humanHandoffAvailable:false
    }
  };
}

function validAction(action) {
  if (!object(action) || !TURN_ACTIONS.includes(action.name) || !object(action.arguments)) return false;
  const a=action.arguments;
  switch(action.name) {
    case "catalog.search": return typeof a.query==="string" && a.query.trim().length>0 && a.query.length<=200 && (a.category==null || typeof a.category==="string");
    case "catalog.get_item": return Number.isSafeInteger(a.product_id)||typeof a.product_id==="string"&&a.product_id.trim().length>0&&a.product_id.length<=120;
    case "store.get_hours": return true;
    case "delivery.get_coverage": return a.neighborhood==null || typeof a.neighborhood==="string" && a.neighborhood.length<=120;
    case "faq.search": return typeof a.query==="string" && a.query.trim().length>0 && a.query.length<=300;
    case "cart.add_items": return Array.isArray(a.items) && a.items.length>0 && a.items.length<=20 && a.items.every(x=>object(x)&&(Number.isSafeInteger(x.product)||typeof x.product==="string"&&x.product.trim().length>0&&x.product.length<=120)&&Number.isSafeInteger(x.qty)&&x.qty>0&&x.qty<=99&&typeof x.evidence==="string"&&x.evidence.length<=500&&(!x.flavors||Array.isArray(x.flavors)&&x.flavors.length<=3&&x.flavors.every(v=>Number.isSafeInteger(v)||typeof v==="string"&&v.length<=120))&&(!x.extras||Array.isArray(x.extras)&&x.extras.length<=1&&x.extras.every(v=>Number.isSafeInteger(v)||typeof v==="string"&&v.length<=120)));
    case "cart.defer_drink": return typeof a.evidence==="string" && a.evidence.length>0 && a.evidence.length<=500;
    case "cart.defer_pizza": return typeof a.evidence==="string" && a.evidence.length>0 && a.evidence.length<=500 && (a.size==null || typeof a.size==="string" && a.size.length<=16) && typeof a.clarification==="string" && a.clarification.trim().length>0 && a.clarification.length<=400;
    case "cart.update_item": return typeof a.line_id==="string" && /^i[1-9]\d{0,8}$/.test(a.line_id) && object(a.fields) && Object.keys(a.fields).length>0 && typeof a.evidence==="string";
    case "cart.remove_item": return typeof a.line_id==="string" && /^i[1-9]\d{0,8}$/.test(a.line_id) && typeof a.evidence==="string";
    case "cart.get_summary": return true;
    case "checkout.set_details": return object(a.fields) && Object.keys(a.fields).length>0 && typeof a.evidence==="string";
    case "checkout.request_confirmation": return true;
    case "orders.confirm": return true;
    case "media.send_menu": return true;
    case "pricing.quote": return true;
    default: return false;
  }
}

/** Validate model output before any action can reach the executor. */
export function validateTurnDecision(raw, context) {
  if (!object(raw) || !TURN_INTENTS.includes(raw.intent)) throw Error("TURN_SCHEMA_INTENT");
  const reply=clean(raw.reply,1200);
  const clarification=clean(raw.clarification,400);
  const actions=Array.isArray(raw.actions)?raw.actions:[];
  const dadosParciais=raw.dadosParciais && object(raw.dadosParciais) ? {
    customer: typeof raw.dadosParciais.customer === "string" ? clean(raw.dadosParciais.customer,100) : null,
    address: typeof raw.dadosParciais.address === "string" ? clean(raw.dadosParciais.address,200) : null,
    zone: typeof raw.dadosParciais.zone === "string" ? clean(raw.dadosParciais.zone,100) : null,
    method: typeof raw.dadosParciais.method === "string" ? clean(raw.dadosParciais.method,20) : null
  } : null;
  if(actions.length>12 || actions.some(action=>!validAction(action))) throw Error("TURN_SCHEMA_ACTION");
  if(actions.length===0&&!reply&&!clarification) throw Error("TURN_REPLY_EMPTY");
  if(raw.intent==="confirmation" && (actions.length!==1 || actions[0].name!=="orders.confirm")) throw Error("TURN_CONFIRMATION_ACTION");
  if(raw.intent==="clarify" && !clarification && !reply) throw Error("TURN_CLARIFICATION_EMPTY");
  if(raw.intent==="order_change" && actions.length===0 && !clarification && !(context.toolResults||[]).some(r=>r?.ok===true&&["cart.add_items","cart.update_item","cart.remove_item"].includes(r.action))) throw Error("TURN_ORDER_ACTION_REQUIRED");

  if(["conversation","inquiry"].includes(raw.intent) && actions.some(a=>["cart.add_items","cart.defer_drink","cart.defer_pizza","cart.update_item","cart.remove_item","checkout.set_details","orders.confirm"].includes(a.name))) throw Error("TURN_INTENT_ACTION_MISMATCH");
  if(actions.some(a=>a.name==="orders.confirm") && raw.intent!=="confirmation") throw Error("TURN_CONFIRMATION_INTENT_MISMATCH");
  // Evidence must be copied from the current customer turn, never inferred from history.
  for(const action of actions) {
    const evidence=action.arguments.evidence;
    if(evidence!=null && (!norm(context.message).includes(norm(evidence)) || norm(evidence).length<2)) throw Error("TURN_EVIDENCE_MISMATCH");
    if(action.name==="cart.add_items") for(const item of action.arguments.items) {
      if(!norm(context.message).includes(norm(item.evidence))) throw Error("TURN_EVIDENCE_MISMATCH");
    }
  }
  const toolResults=context.toolResults||[];
  const trustedCents=new Set([
    ...(context.cartQuote?[context.cartQuote.subtotal,context.cartQuote.fee,context.cartQuote.total,...context.cartQuote.lines.flatMap(line=>[line.unitPrice,line.lineTotal])]:[]),
    ...(context.catalog||[]).flatMap(item=>[item.price,...Object.values(item.prices||{})]),
    ...(context.deliveryAreas||[]).map(area=>area.fee),
    ...toolResults.flatMap(result=>[
      ...(Array.isArray(result?.items)?result.items.flatMap(item=>[item.price,...Object.values(item.prices||{})]):[]),
      ...(Array.isArray(result?.areas)?result.areas.map(area=>area.fee):[]),
      result?.quote?.total,result?.quote?.subtotal,result?.quote?.fee,
      ...(Array.isArray(result?.quote?.lines)?result.quote.lines.map(line=>line.total??line.price):[])
    ])
  ].filter(Number.isSafeInteger));
  const trustedToolText=toolResults.flatMap(result=>[
    result?.summary,result?.text,
    ...(Array.isArray(result?.knowledge)?result.knowledge.map(item=>item?.answer):[])
  ]).filter(value=>typeof value==="string").join("\n");
  for(const match of trustedToolText.matchAll(/R\$\s*(\d{1,3}(?:\.\d{3})*|\d+)(?:,(\d{2}))?/gi)){
    const whole=Number(match[1].replace(/\./g,"")),fraction=Number((match[2]||"").padEnd(2,"0"));
    trustedCents.add(whole*100+fraction);
  }
  for(const match of reply.matchAll(/R\$\s*(\d{1,3}(?:\.\d{3})*|\d+)(?:,(\d{2}))?/gi)){
    const whole=Number(match[1].replace(/\./g,"")),fraction=Number((match[2]||"").padEnd(2,"0"));
    if(!trustedCents.has(whole*100+fraction))throw Error("TURN_UNGROUNDED_PRICE");
  }
  return {intent:raw.intent,reply,actions,clarification:clarification||null,dadosParciais};
}


/** One model interpretation for every conversational turn. No social-only side engine. */
export async function interpretTurn(state, cart, text, settings, env, fetcher=fetch, audit=null) {
  const privacy=privacyOptionsFor(env,text,settings.history,cart);
  const context=buildTurnContext(state,cart,text,settings,privacy.sensitive);
  let prompt=buildPersonaSystem(settings,text,cart)+"\n\nCONTEXTO CONFIÁVEL:\n"+JSON.stringify(context);
  const providers=providerOrder(settings).filter(p=>!!env[p.toUpperCase()+"_API_KEY"]&&!!(env[p.toUpperCase()+"_MODEL"]||(p==="nvidia"?settings.model:null))).slice(0,3);
  const configuredAttempts=settings.ai_policy?.provider_attempts;
  const maxAttemptsPerProvider=[1,2,3].includes(configuredAttempts)?configuredAttempts:2;
  for(const provider of providers) {
    const model=env[provider.toUpperCase()+"_MODEL"]||(provider===settings.provider?settings.model:null);
    for(let attempt=0;attempt<maxAttemptsPerProvider;attempt++) {
      const attemptStarted=Date.now();
      try {
        const result=await chat(provider,model,env[provider.toUpperCase()+"_API_KEY"],prompt,fetcher,agentPolicy(settings),[],settings.creativity??0.72,TURN_OUTPUT_SCHEMA,settings.reasoningEffort||"low",privacy);
        const decision=validateTurnDecision(result.order,context);
        if(audit) audit({provider,model:result.resolvedModel||model,intent:decision.intent,actionCount:decision.actions.length,accepted:true,attempt:attempt+1,durationMs:Date.now()-attemptStarted});
        return {...decision,provider,model:result.resolvedModel||model,context};
      } catch(error) {
        const message=String(error?.message||error);
        const invalidDecision=/^TURN_/.test(message);
        const retryIntentMismatch=message==="TURN_INTENT_ACTION_MISMATCH"&&attempt===0&&maxAttemptsPerProvider>1;
        if(attempt<maxAttemptsPerProvider-1&&invalidDecision&&(message!=="TURN_INTENT_ACTION_MISMATCH"||retryIntentMismatch)){
          console.warn("PF_UNIFIED_ENGINE_REPLAN",provider,message.slice(0,100));
          const priceCorrection=message==="TURN_UNGROUNDED_PRICE"?" Para dúvidas de preço, use catalog.search e aguarde os valores retornados. Não escreva nenhum valor monetário em reply sem fonte no catálogo ou em toolResults; se não conseguir consultar, faça uma pergunta objetiva sem preço.":"";
          const mismatchCorrection=message==="TURN_INTENT_ACTION_MISMATCH"?" A intenção e as ações precisam ser compatíveis: para adicionar ou alterar itens, use intent order_change; para conversa ou informação, não envie ações de carrinho. Reemita uma decisão coerente com o pedido do cliente.":"";
          prompt+="\n\nCORREÇÃO OBRIGATÓRIA: sua decisão anterior foi rejeitada pelo validador: "+message+". Releia o contexto atualizado e produza uma nova decisão válida. Não repita a ação inválida. orders.confirm só pode ser usado quando o cliente responder afirmativamente ao resumo atual e o carrinho estiver aguardando confirmação. Se intent for order_change, execute uma ferramenta de carrinho ou preencha clarification com a pergunta necessária; não responda com saudação genérica."+mismatchCorrection+priceCorrection;
          continue;
        }
        if(invalidDecision){
          console.warn("PF_UNIFIED_ENGINE_FAILOVER",provider,message.slice(0,100));
          break;
        }
        const transient=/^Provedor HTTP (?:408|425|429|5\d\d)$/.test(message)||/fetch failed|connection reset|network error/i.test(message);
        if(transient) {
          console.warn("PF_UNIFIED_ENGINE_FAILOVER",provider,message.slice(0,80));
          break;
        }
        if(audit) audit({provider,accepted:false,reason:/^TURN_/.test(message)?message:message.slice(0,120),attempt:attempt+1,durationMs:Date.now()-attemptStarted});
        console.warn("PF_UNIFIED_ENGINE_REJECT",provider,message.slice(0,120));
        break;
      }
    }
  }
  return null;
}
