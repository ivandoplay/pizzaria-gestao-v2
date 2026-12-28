import {change} from "../core.js";
import {randomUUID} from "node:crypto";

// ============================================================================
// Provedores com fallback (ordem de tentativa)
// ============================================================================
export const providers=["nvidia","gemini","groq"];
export const methods=["Pix","Dinheiro","Cartão"];

// ============================================================================
// Normalização do webhook da Evolution (igual ao original)
// ============================================================================
export function normalizeEvent(body){
  if(String(body?.event||"").toLowerCase().replaceAll("_",".")!=="messages.upsert")return null;
  const d=body.data,k=d?.key,m=d?.message;if(!k||k.fromMe||!/^[A-Za-z0-9_.:-]{1,160}$/.test(k.id||"")||["__proto__","constructor","prototype"].includes(k.id)||!m||!(/^\d{8,16}@s\.whatsapp\.net$/.test(k.remoteJid||"")))return null;
  return {id:String(k.id).slice(0,160),jid:k.remoteJid,name:String(d.pushName||"Cliente").slice(0,100),text:String(m.conversation||m.extendedTextMessage?.text||"").slice(0,4000),audio:!!m.audioMessage,raw:d,instance:String(body.instance||"")};
}

// ============================================================================
// Preparação de pedido (usa o núcleo de negócios para validar preços/estoque)
// ============================================================================
export function prepareOrder(state,input){
  if(!input||!Array.isArray(input.items)||!input.items.length||input.items.length>30||!methods.includes(input.method))throw Error("Informe itens e forma de pagamento.");
  const clean=v=>typeof v==="string"?v.trim().slice(0,200):"";
  const zone=state.zones.find(z=>z.name.toLowerCase()===clean(input.zone).toLowerCase());
  if(!zone)throw Error("Qual é o bairro? Atendemos: "+state.zones.map(z=>z.name).join(", ")+".");
  const customer=clean(input.customer),address=clean(input.address);if(!customer||!address)throw Error("Informe seu nome e endereço completo.");
  const items=input.items.map(x=>{const p=state.products.find(p=>p.id===Number(x.product)&&p.active);if(p?.category==="Pizza"&&!x.size)throw Error("Qual tamanho da pizza você deseja?");return {product:Number(x.product),...(Array.isArray(x.flavors)?{flavors:x.flavors.map(Number)}:{}),second:x.second?Number(x.second):null,qty:Number(x.qty),size:x.size||"M",extras:Array.isArray(x.extras)?x.extras.map(Number):[],note:clean(x.note)}});
  const actor={id:0,name:"WhatsApp",role:"cash"};
  const payload={customer,address,zone:zone.name,method:input.method,items};
  const preview=change(state,actor,"delivery",payload).deliveries.at(-1);
  return {payload,amount:preview.amount,lines:preview.items.map(x=>x.qty+"× "+x.name+" — "+br(x.qty*x.price)),fee:preview.fee};
}

const br=n=>new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"}).format(n/100);

export function summary(order,code){return [...order.lines,"Taxa de entrega: "+br(order.fee),"Total: "+br(order.amount),"Endereço: "+order.payload.address+", "+order.payload.zone+". Pagamento: "+order.payload.method+". Para confirmar, mande: CONFIRMAR "+code].join("\n")}
export function isConfirmation(text,code){return typeof code==="string"&&text.trim().toUpperCase()==="CONFIRMAR "+code}

// ============================================================================
// Memória cumulativa de itens (carrinho conversacional)
// ============================================================================

/**
 * Extrai do draft atual um resumo textual dos itens já acumulados.
 * Usado para a IA saber o que já foi pedido e não repetir ou esquecer.
 */
export function resumoCarrinho(draft){
  if(!draft||!Array.isArray(draft.itens)||!draft.itens.length)return "Carrinho vazio.";
  const linhas=draft.itens.map((it)=>{
    const nomeBase=it.name||(it.flavors&&it.flavors.length?it.flavors.map(f=>f.name).join(" + "):"Item");
    const sabores=it.flavors&&it.flavors.length?" ("+it.flavors.map(f=>f.name).join(" + ")+")":"";
    const tamanho=it.size?(" · "+it.size.name):"";
    const borda=it.extras&&it.extras.length?(" · borda "+it.extras.map(e=>e.name).join(", ")):"";
    const obs=it.note?" · obs: "+it.note:"";
    return "- "+it.qty+"× "+nomeBase+sabores+tamanho+borda+obs+" = R$ "+((it.qty*(it.preco||0))/100).toFixed(2);
  }).join("\n");
  const total=draft.itens.reduce((s,it)=>s+(it.qty*(it.preco||0)),0);
  return linhas+"\nTotal acumulado: R$ "+(total/100).toFixed(2);
}

/**
 * Normaliza um item vindo da IA para o formato interno do carrinho conversacional.
 */
export function normalizarItemIA(it,produtosMap,tamanhosMap){
  if(!it||!it.product)return null;
  let p=produtosMap.get(it.product);
  if(!p&&typeof it.product==="string"){
    const nome=String(it.product).toLowerCase().replace(/\(.*?\)/g,"").trim();
    p=[...produtosMap.values()].find(x=>x.name.toLowerCase()===nome||nome.includes(x.name.toLowerCase())||x.name.toLowerCase().includes(nome));
  }
  if(!p)return null;
  let size=null;
  if(it.size){
    const s=tamanhosMap.get(it.size);
    if(s)size=s;
    else if(p.category==="Pizza")return null;
  }
  if(p.category==="Pizza"&&!size)return null;
  const flavorsRaw=Array.isArray(it.flavors)?it.flavors:[];
  const flavors=flavorsRaw.map(f=>{
    let fp=produtosMap.get(f);
    if(!fp&&typeof f==="string"){
      const nome=String(f).toLowerCase().replace(/\(.*?\)/g,"").trim();
      fp=[...produtosMap.values()].find(x=>x.name.toLowerCase()===nome||nome.includes(x.name.toLowerCase())||x.name.toLowerCase().includes(nome));
    }
    return fp;
  }).filter(Boolean);
  if(p.category==="Pizza"){
    if(!flavors.length)flavors.push(p);
    if(flavors.length>(size?size.maxFlavors:1))return null;
    if(flavors[0].id!==p.id)flavors.unshift(p);
  }
  const extrasRaw=Array.isArray(it.extras)?it.extras:[];
  const extras=extrasRaw.map(e=>{
    let ep=produtosMap.get(e);
    if(!ep&&typeof e==="string"){
      const nome=String(e).toLowerCase().replace(/\(.*?\)/g,"").trim();
      ep=[...produtosMap.values()].find(x=>x.name.toLowerCase()===nome||nome.includes(x.name.toLowerCase())||x.name.toLowerCase().includes(nome));
    }
    return ep;
  }).filter(Boolean);
  const precoUnitario=p.category==="Pizza"?Math.round(flavors.reduce((s,f)=>s+(f.prices?.[size.code]||0),0)/flavors.length):p.price;
  const precoComBorda=precoUnitario+(extras.reduce((s,e)=>s+e.price,0));
  return {
    product:p.id,
    name:p.name,
    category:p.category,
    size:size?{code:size.code,name:size.name,maxFlavors:size.maxFlavors}:null,
    flavors:flavors.map(f=>({id:f.id,name:f.name,price:f.prices?.[size.code]||f.price})),
    extras:extras.map(e=>({id:e.id,name:e.name,price:e.price})),
    qty:Number.isFinite(it.qty)&&it.qty>=1?Math.min(it.qty,99):1,
    note:String(it.note||"").slice(0,200),
    preco:precoComBorda,
    ...(it.action?{action:it.action}:{}),
    // Verificação de estoque: não adiciona item sem estoque disponível
    ...(p.stock!==null && p.stock < it.qty ? {indisponivel:true, qtyDisponivel:p.stock} : {})
  };
}

/**
 * Mescla itens novos com o carrinho existente.
 * Suporta ações por item via novo.action: "add" (padrão), "remove", "setQty".
 * "remove": remove o item correspondente pelo product (e size.code quando houver).
 * "setQty": define a quantidade; 0 remove o item.
 * "mudarTamanho": troca o tamanho do item correspondente pelo product.
 */
export function mesclarItens(carrinhoExistente,novosItens){
  const carrinho=[...(carrinhoExistente||[])];
  for(const novo of novosItens||[]){
    if(novo.action==="remove"){
      const idx=carrinho.findIndex(c=>c.product===novo.product&&(!c.size||!novo.size||(c.size&&novo.size&&c.size.code===novo.size.code)));
      if(idx>=0) carrinho.splice(idx,1);
      continue;
    }
    if(novo.action==="setQty"){
      const item=carrinho.find(c=>c.product===novo.product&&(!c.size||!novo.size||(c.size&&novo.size&&c.size.code===novo.size.code)));
      if(item){item.qty=Math.max(0,Math.min(99,novo.qty||0));if(item.qty<=0)carrinho.splice(carrinho.indexOf(item),1);}
      continue;
    }
    if(novo.action==="mudarTamanho"){
      const item=carrinho.find(c=>c.product===novo.product);
      if(item&&novo.size)item.size=novo.size;
      continue;
    }
    const igual=carrinho.find(c=>{
      if(c.product!==novo.product)return false;
      const tamIgual=(!c.size&&!novo.size)||(c.size&&novo.size&&c.size.code===novo.size.code);
      if(!tamIgual)return false;
      const cFlavors=c.flavors?c.flavors.map(f=>f.id).sort():[];
      const nFlavors=novo.flavors?novo.flavors.map(f=>f.id).sort():[];
      if(JSON.stringify(cFlavors)!==JSON.stringify(nFlavors))return false;
      const cExtras=c.extras?c.extras.map(e=>e.id).sort():[];
      const nExtras=novo.extras?novo.extras.map(e=>e.id).sort():[];
      if(JSON.stringify(cExtras)!==JSON.stringify(nExtras))return false;
      return true;
    });
    if(igual){
      igual.qty=Math.min(99,igual.qty+(novo.qty||1));
      if(novo.note)igual.note=(igual.note?igual.note+"; ":"")+novo.note;
    }else{
      carrinho.push({...novo,id:randomUUID(),qty:novo.qty||1});
    }
  }
  return carrinho;
}

/**
 * Ajusta um item existente no carrinho: remove, altera quantidade ou muda tamanho.
 * action: "remove" | "setQty" | "mudarTamanho"
 */
export function ajustarItem(carrinho, produtoId, action, novaQty, novoSize){
  const carrinhoAtual=[...(carrinho||[])];
  const item=carrinhoAtual.find(c=>c.product===produtoId);
  if(!item) return {ok:false, erro:"Item não encontrado no carrinho."};
  if(action==="remove"){
    return {ok:true, carrinho:carrinhoAtual.filter(c=>c.product!==produtoId), removido:item};
  }
  if(action==="setQty"){
    if(!Number.isInteger(novaQty)||novaQty<0||novaQty>99) return {ok:false, erro:"Quantidade inválida."};
    if(novaQty===0) return {ok:true, carrinho:carrinhoAtual.filter(c=>c.product!==produtoId), removido:item};
    item.qty=novaQty;
    return {ok:true, carrinho:carrinhoAtual, ajustado:item};
  }
  if(action==="mudarTamanho"){
    if(!novoSize) return {ok:false, erro:"Informe o novo tamanho."};
    item.size=novoSize;
    return {ok:true, carrinho:carrinhoAtual, ajustado:item};
  }
  return {ok:false, erro:"Ação desconhecida."};
}

/**
 * Contexto aprimorado: inclui resumo do carrinho acumulado para a IA não esquecer.
 */
export function context(state,conversation){
  const produtosMap=new Map(state.products.filter(p=>p.active).map(p=>[p.id,p]));
  const tamanhosMap=new Map((state.pizzaSizes||[]).filter(z=>z.active).map(z=>[z.code,z]));
  const catalogo=state.products.filter(x=>x.active&&(x.stock===null||x.stock>0)).map(({id,name,category,price,prices,stock})=>
    ({id,name,category,priceCents:category==="Pizza"?undefined:price,pricesBySize:category==="Pizza"?prices:undefined,availableUnits:stock}));
  const draft=conversation.draft||{};
  const itensCarrinho=draft.itens||[];
  return {
    catalog:catalogo,
    sizes:(state.pizzaSizes||[]).filter(z=>z.active),
    zones:state.zones,
    history:conversation.history.slice(-20),
    draft:draft.payload||null,
    carrinhoAtual:itensCarrinho.map(it=>({
      name:it.name,
      qty:it.qty,
      size:it.size?it.size.name:null,
      sabores:it.flavors?it.flavors.map(f=>f.name).join(" + "):null,
      extras:it.extras?it.extras.map(e=>e.name).join(", "):null,
      preco:it.preco||0,
      subtotal:it.qty*(it.preco||0)
    })),
    resumoCarrinho:resumoCarrinho(draft),
    totalCarrinho:itensCarrinho.reduce((s,it)=>s+(it.qty*(it.preco||0)),0)
  };
}

// ============================================================================
// Cliente HTTP genérico
// ============================================================================
export async function httpJson(url,body,headers={},fetcher=fetch){
  const res=await fetcher(url,{method:"POST",headers:{"Content-Type":"application/json",...headers},body:JSON.stringify(body),signal:AbortSignal.timeout(25000),redirect:"error"});
  if(!res.ok)throw Error("Provedor HTTP "+res.status);
  return res.json();
}

// ============================================================================
// Chat com provedores (NVIDIA / Gemini / Groq) com fallback
// ============================================================================
export async function chat(provider,model,key,prompt,fetcher=fetch){
  if(!model||!key)throw Error("Modelo ou chave ausente para "+provider);
  let text;
  if(provider==="gemini"){
    const r=await httpJson("https://generativelanguage.googleapis.com/v1beta/models/"+encodeURIComponent(model.replace(/^models\//,""))+":generateContent",{contents:[{parts:[{text:prompt}]}],generationConfig:{responseMimeType:"application/json",temperature:0.2}},{ "x-goog-api-key":key},fetcher);
    text=r.candidates?.[0]?.content?.parts?.map(p=>p.text||"").join("");
  }else if(provider==="groq"){
    const r=await httpJson("https://api.groq.com/openai/v1/chat/completions",{model,messages:[{role:"system",content:"Responda somente com um objeto JSON válido."},{role:"user",content:prompt}],temperature:0.2,stream:false},{Authorization:"Bearer "+key},fetcher);
    text=r.choices?.[0]?.message?.content;
  }else{
    // nvidia (padrão)
    const r=await httpJson("https://integrate.api.nvidia.com/v1/chat/completions",{model,messages:[{role:"system",content:"Responda somente com um objeto JSON válido."},{role:"user",content:prompt}],temperature:0.2,stream:false},{Authorization:"Bearer "+key},fetcher);
    text=r.choices?.[0]?.message?.content;
  }
  const data=JSON.parse(String(text||"").trim().replace(/^```(?:json)?\s*|\s*```$/g,""));if(!data||typeof data!=="object"||Array.isArray(data))throw Error("Resposta inválida");
  return {reply:typeof data.reply==="string"?data.reply.slice(0,1500):"",order:data.order||null,itensNovos:Array.isArray(data.itensNovos)?data.itensNovos:[]};
}

// ============================================================================
// Orquestração da resposta com memória e fallback
// ============================================================================
export async function respond(state,conversation,settings,env,fetcher=fetch){
  const produtosMap=new Map(state.products.filter(p=>p.active).map(p=>[p.id,p]));
  const tamanhosMap=new Map((state.pizzaSizes||[]).filter(z=>z.active).map(z=>[z.code,z]));
  const ctx=context(state,conversation);

  // Prompt com memória de carrinho acumulado e tom humanizado
  const prompt=[
    "Você é o atendente da pizzaria no WhatsApp. Atenda como uma pessoa real, direta e simpática.",
    "",
    "- Escreva como fala, não como um robô. Use frases curtas.",
    "- Não use palavras como: revoluciona, inovadora, ecossistema, seamless, impulsionar, transformar, completa, intuitiva.",
    "- Não comece com \"Olá!\" ou \"Boa tarde!\" a menos que o cliente tenha começado assim.",
    "- Não use em-dash (—). Use vírgula, ponto ou parênteses.",
    "- Não diga \"nossa solução oferece\" nem \"nossa plataforma\". Fale direto: \"você pode...\"",
    "- Não invente preços, estoque ou taxas. Use apenas o catálogo abaixo.",
    "- O cliente fala em várias mensagens. Cada mensagem pode adicionar, remover ou alterar itens.",
    "- Para pizzas, exija tamanho explícito se a mensagem não tiver. Não assuma tamanho.",
    "- Liste sabores em flavors, com product igual ao primeiro sabor. Respeite maxFlavors.",
    "- No campo itensNovos, liste apenas os itens NOVOS desta mensagem (não repita o que já está no carrinho).",
    "- Para remover item, use action:\"remove\". Para mudar quantidade, action:\"setQty\". Para mudar tamanho de pizza, action:\"mudarTamanho\" com o novo size.",
    "- Quando tiver itens, nome, endereço, bairro e forma de pagamento, proponha order preenchido.",
    "- Caso falte dado (nome, endereço, bairro, pagamento), use order:null e preencha dadosParciais com o que o cliente já disse.",
    "- No campo itensNovos, liste apenas os itens NOVOS desta mensagem (não repita o que já está no carrinho).",
    "- No campo dadosParciais, informe {customer,address,zone,method} com apenas o que o cliente disse nesta mensagem. Não repita o que já sabemos.",
    "- Para remover item, use action:\"remove\". Para mudar quantidade, action:\"setQty\". Para mudar tamanho de pizza, action:\"mudarTamanho\" com o novo size.",
    "- Nunca peça senha, dados de cartão ou chave de API.",
    "- Responda SOMENTE com um objeto JSON válido: {reply:string, order:null|{customer,address,zone,method,items:[{product,qty,size,flavors,extras,note}]}, itensNovos:[{product,qty,size,flavors,extras,note,action?:string}], dadosParciais:{customer?,address?,zone?,method?}}",
    "",
    "=== CATÁLOGO ===",
    ctx.catalog.map(p=>`${p.name} (${p.category}): R$ ${br(p.priceCents||0)}`).join("\n"),
    "",
    "=== TAMANHOS DE PIZZA ===",
    ctx.sizes.map(z=>`${z.name} (${z.code}): até ${z.maxFlavors} sabores`).join("\n"),
    "",
    "=== BAIRROS E TAXAS ===",
    ctx.zones.map(z=>`${z.name}: R$ ${(z.fee/100).toFixed(2)}`).join("\n"),
    "",
    "=== CARRINHO ATUAL ===",
    ctx.resumoCarrinho,
    "",
    "Orientação comercial: "+String(settings.instructions||"").slice(0,800),
    "",
    "Histórico recente: "+JSON.stringify(ctx.history.map(h=>h.role+": "+h.text).slice(-10)),
    "",
    "Mensagem atual do cliente: "+(conversation.message||"")
  ].join("\n");

  // Ordem de tentativa: provedor principal primeiro, depois fallback
  const ordem=[settings.provider||"nvidia","gemini","groq"].filter((v,i,arr)=>arr.indexOf(v)===i);
  const chaves={nvidia:env.NVIDIA_API_KEY,gemini:env.GEMINI_API_KEY,groq:env.GROQ_API_KEY};
  const modelos={nvidia:env.NVIDIA_MODEL||settings.model,gemini:env.GEMINI_MODEL||"gemini-1.5-flash",groq:env.GROQ_MODEL||"groq/mixtral-8x7b-32768"};

  let ultimoErro=null;
  for(const provedor of ordem){
    const chave=chaves[provedor];
    const modelo=modelos[provedor];
    if(!chave||!modelo){ultimoErro="Provedor "+provedor+" sem chave ou modelo configurado.";continue;}
    try{
      const resultado=await chat(provedor,modelo,chave,prompt,fetcher);
      // Normaliza itensNovos para o formato interno
      const itensNovos=resultado.itensNovos.map(it=>normalizarItemIA(it,produtosMap,tamanhosMap)).filter(Boolean);
      // Remove itens sem estoque disponível e avisa no reply
      const indisponiveis=itensNovos.filter(it=>it.indisponivel);
      const validos=itensNovos.filter(it=>!it.indisponivel);
      let replyAjustado=resultado.reply;
      if(indisponiveis.length){
        replyAjustado=(resultado.reply||"")+"\n\nEstes itens não têm estoque suficiente e não foram adicionados: "+indisponiveis.map(it=>it.name+" (disponível: "+it.qtyDisponivel+")").join(", ")+".\n";
      }
      return {reply:replyAjustado,order:resultado.order,itensNovos:validos};
    }catch(e){
      ultimoErro=e.message;
      continue;
    }
  }
  throw Error("Nenhum provedor de conversa respondeu. Último erro: "+ultimoErro);
}

// ============================================================================
// Evolution API (igual ao original)
// ============================================================================
export async function evolution(env,path,body,fetcher=fetch){
  if(!env.EVOLUTION_URL||!env.EVOLUTION_API_KEY||!env.EVOLUTION_INSTANCE)throw Error("Evolution não configurada");
  const base=new URL(env.EVOLUTION_URL);if(base.protocol!=="https:"&&!(env.PF_ALLOW_HTTP_EVOLUTION==="1"&&base.protocol==="http:"))throw Error("Evolution exige HTTPS");
  return httpJson(base.href.replace(/\/$/,"")+"/"+path+"/"+encodeURIComponent(env.EVOLUTION_INSTANCE),body,{apikey:env.EVOLUTION_API_KEY},fetcher);
}

// ============================================================================
// Transcrição de áudio via Groq (igual ao original)
// ============================================================================
export async function transcribe(event,env,fetcher=fetch){
  if(!env.GROQ_API_KEY)throw Error("Groq não configurado");
  const media=await evolution(env,"chat/getBase64FromMediaMessage",{message:{key:event.raw.key},convertToMp4:false},fetcher);
  const base64=String(media.base64||"").replace(/^data:[^,]+/,"");if(!base64||base64.length>14000000||!/^[A-Za-z0-9+/=\r\n]+$/.test(base64))throw Error("Áudio inválido ou muito grande");
  const mime=String(media.mimetype||"audio/ogg").split(";")[0],ext=({"audio/ogg":"ogg","audio/mpeg":"mp3","audio/mp4":"m4a","audio/wav":"wav","audio/webm":"webm"})[mime];if(!ext)throw Error("Formato de áudio não suportado");
  const form=new FormData();form.append("file",new Blob([Buffer.from(base64,"base64")],{type:mime}),"audio."+ext);form.append("model",env.GROQ_AUDIO_MODEL||"whisper-large-v3-turbo");form.append("language","pt");
  const r=await fetcher("https://api.groq.com/openai/v1/audio/transcriptions",{method:"POST",headers:{Authorization:"Bearer "+env.GROQ_API_KEY},body:form,signal:AbortSignal.timeout(30000),redirect:"error"});if(!r.ok)throw Error("Falha na transcrição");return String((await r.json()).text||"").slice(0,4000);
}
