import {chat,providerOrder,simpleCustomerReply,privacyOptionsFor,canProviderProcessPersonalData,wantsMenuImage} from "./integrations.js";
import {interpretTurn} from "./orchestrator.js";
import {AI_AUTONOMY_LIMITS,actionFingerprint,canExecuteActions,selectReasoningEffort,createTurnBudget} from "./autonomy.js";
import {catalogItem} from "./core.js";
import {reviewFingerprint,reviewReady,canCommitReviewedOrder,normalizeReviewCart} from "./order-state.js";
import {applyOperations,identifyLines} from "./agent.js";
import {agentPolicy,recentDialogue,groundedInformation,courtesy,informationalCourtesy,trainingAnswer,optionReference,safeModelReply,retrievedKnowledge,groundedKnowledge,dialogueResponse,aiPolicy,humanRequest} from "./conversation.js";
const norm=v=>String(v||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim();
const clean=(v,n=200)=>typeof v==="string"?v.trim().slice(0,n):"";
const br=n=>(n/100).toLocaleString("pt-BR",{style:"currency",currency:"BRL"});
// Normalização brasileira + fuzzy dinâmico — entende typos de qualquer produto novo sem lista pré-fixada
const normalizeBR=v=>{
 let t=norm(v);
 // abreviações universais
 t=t.replace(/\bvc\b/g,"voces").replace(/\bvcs\b/g,"voces").replace(/\bce\b/g,"voce").replace(/\bvoce\b/g,"voces");
 t=t.replace(/\btbm\b/g,"tambem").replace(/\btb\b/g,"tambem").replace(/\bpfv\b/g,"por favor").replace(/\bpf\b/g,"por favor");
 t=t.replace(/\bblz\b/g,"beleza").replace(/\bblza\b/g,"beleza").replace(/\brefri\b/g,"refrigerante");
 t=t.replace(/\bqto\b/g,"quanto").replace(/\bqt\b/g,"quanto").replace(/\bqtd\b/g,"quantidade");
 t=t.replace(/\bq\b/g,"que").replace(/\bta\b/g,"esta").replace(/\bto\b/g,"estou");
 t=t.replace(/\bqais\b/g,"quais").replace(/\bquai\b/g,"quais");
 t=t.replace(/\bcoca cola\b/g,"coca-cola").replace(/\bcocacola\b/g,"coca-cola");
 return t;
};
// Distância Levenshtein — funciona pra qualquer sabor novo, sem precisar cadastrar typo
function lev(a,b){
 const m=a.length, n=b.length;
 if(m===0) return n; if(n===0) return m;
 const dp=Array.from({length:m+1},()=>new Array(n+1));
 for(let i=0;i<=m;i++) dp[i][0]=i;
 for(let j=0;j<=n;j++) dp[0][j]=j;
 for(let i=1;i<=m;i++) for(let j=1;j<=n;j++){
  const c=a[i-1]===b[j-1]?0:1;
  dp[i][j]=Math.min(dp[i-1][j]+1, dp[i][j-1]+1, dp[i-1][j-1]+c);
 }
 return dp[m][n];
}
function similar(a,b){
 // tolerância proporcional: até 2 erros pra palavras >5 letras, 1 erro pra curtas
 if(a===b) return true;
 const d=lev(a,b), len=Math.max(a.length,b.length);
 if(len<=4) return d<=1;
 if(len<=7) return d<=1;
 return d<=2 && d/len<=0.25;
}
const empty=()=>({items:[],customer:"",address:"",zone:"",method:"",changeFor:null,pixTiming:"",phase:"collect",quote:null,mode:"",offered:false,awaiting:"",lastQuestion:"",pendingPizza:false,selectedSize:"",pendingDrink:false});
const yes=t=>/^(?:sim|pode sim|sim pode|sim pode confirmar|confirmo|confirmar|confirmado|pode confirmar|quero confirmar|quero confirmar o pedido|confirmar pedido|sim esta tudo certo|sim esta tudo certinho|sim esta tudo certo pode confirmar|sim ta tudo certo pode confirmar|sim tudo certo pode confirmar|sim esta correto pode confirmar|sim esta correto|ta tudo certo|esta tudo certo|tudo certo|ta correto|esta correto|pode fechar|pode finalizar|pode seguir|isso mesmo|correto|tudo certo|ta certo|esta certo|fechado|pode fazer|pode mandar|pode enviar|combinado|sim pode seguir|pode seguir com esse mesmo pedido|sim pode seguir com esse mesmo pedido|sim pode continuar|pode continuar com o pedido)[.! ]*$/.test(norm(t).replace(/\s+/g," ").trim());
// Confirmation is intentionally narrow: fuzzy matching is allowed only for a
// standalone confirmation word, never inside a sentence with unrelated details.
export const reviewYes=t=>{
 const n=norm(t).replace(/[!?.,;:]+/g," ").replace(/\s+/g," ").trim();
 if(!n)return false;
 if(yes(n)||/^sim ja confirmei (?:pode seguir|pode confirmar|pode finalizar)$/.test(n))return true;
 if(/^si{2,4}m{1,3}$/.test(n)||/^sim{2,4}$/.test(n))return true;
 if(n.split(" ").length===1)return ["confirmar","confirmo","confirmado"].some(word=>lev(n,word)<=1);
 // Accept a clear affirmative followed by a confirmation or an explicit statement
 // that the reviewed order is correct, even when the customer repeats item details.
 if(/\b(?:nao|não)\s+(?:pode|quero|vou|desejo|precisa)\s+(?:confirmar|finalizar|fechar|seguir|prosseguir)\b/.test(n)||/\b(?:depois|mais tarde|quando eu|assim que)\b/.test(n))return false;
 const affirmative=/^(?:sim|pode|confirmo|confirmar|confirmado|fechado|isso mesmo|correto|tudo certo|ta certo|esta certo)\b/.test(n);
 const confirms=/\b(?:pode\s+)?(?:confirmar|confirma|confirmo|confirmado|finalizar|finaliza|fechar|fecha|seguir|prosseguir)\b/.test(n);
 const reviewedAsCorrect=/\b(?:resumo|pedido)\s+(?:esta|ta|ficou)\s+(?:correto|certo)\b/.test(n)||/\btudo\s+(?:esta|ta)\s+certo\b/.test(n)||affirmative&&/\b(?:esta|ta|ficou)\s+(?:tudo\s+)?(?:correto|certo)\b/.test(n);
 const repeatsOrderDetails=/\b(?:pedido|resumo)\b/.test(n)||n.length>=55;
 const directConfirmo=/^sim\b.*\bconfirmo\b/.test(n);
 const explicitPoliteConfirm=/^(?:sim|pode|confirmo)\s+(?:pode\s+)?(?:confirmar|finalizar|fechar|seguir|prosseguir)(?:\s+(?:obrigad[oa]|por favor))?$/.test(n);
 return affirmative&&((confirms&&(repeatsOrderDetails||directConfirmo||explicitPoliteConfirm))||reviewedAsCorrect);
};

// JSONB may reorder keys; compare content, never property insertion order.
const stable=v=>Array.isArray(v)?v.map(stable):v&&typeof v==="object"?Object.fromEntries(Object.keys(v).sort().map(k=>[k,stable(v[k])])):v;
const same=(a,b)=>JSON.stringify(stable(a))===JSON.stringify(stable(b));
 // Equal totals do not establish that the same items were reviewed.
 const sameReviewedQuote=(a,b)=>!!a&&!!b&&a.total===b.total&&a.subtotal===b.subtotal&&a.fee===b.fee&&(!Array.isArray(b.lines)||same(a.lines,b.lines));
 function reviewedDescriptionConflict(state,cart,text){
  const n=norm(text);
  if(!reviewYes(text))return false;
  const pizzas=cart.items.filter(x=>state.products.find(p=>p.id===x.product)?.category==="Pizza");
  const flavors=state.products.filter(p=>p.category==="Pizza"&&tokens(n).includes(tokens(p.name)));
  const cartFlavors=new Set(pizzas.flatMap(x=>x.flavors?.length?x.flavors:[x.product]));
  if(flavors.some(p=>!cartFlavors.has(p.id)))return true;
  const sizes=sizeOf(state,n).filter(z=>z.code.length>1||tokens(n).includes(tokens(z.name)));
  if(pizzas.length===1&&flavors.length&&sizes.length===1&&pizzas[0].size!==sizes[0].code)return true;
  return false;
 }

const tokens=v=>" "+norm(v).replace(/[^a-z0-9]+/g," ").trim()+" ";
const available=p=>p.active&&(p.stock===null||p.stock>0);
function sizeOf(state,t){const s=tokens(t);return state.pizzaSizes.filter(z=>z.active&&(s.includes(tokens(z.name))||s.includes(tokens(z.name+"s"))||s.includes(tokens(z.code))))}
function parsePizzasDeterministic(state, text){
 try{
  const t = normalizeBR(text);
  // divide o texto a cada ocorrência de "pizza" — cada pedaço é uma pizza
  const parts = t.split(/\bpizza\b/i);
  if(parts.length<2) return [];
  const pizzas=[];
  for(let i=1;i<parts.length;i++){
   let seg = parts[i];
   // limita até próximo conector que não faz parte do sabor
   // seg já está isolado até a próxima pizza, então pega só até ponto final
   seg = seg.split(/\.|\!|\?/)[0];
   const sizes = sizeOf(state, seg);
   const size = sizes.length===1 ? sizes[0].code : (sizes[0]?.code || null);
   // se tem 2 tamanhos no mesmo pedaço (raro), pega o primeiro
   const flavors = state.products.filter(p=>p.category==="Pizza" && available(p) && mentioned(p, seg, state)).map(p=>p.id);
   if(flavors.length){
    pizzas.push({size, flavors, rawSeg: seg});
   }
  }
  return pizzas;
 }catch{ return [] }
}
function mentioned(p,t,state){
 t=normalizeBR(t);
 const s=tokens(t),n=tokens(normalizeBR(p.name));if(s.includes(n))return true;
 // fuzzy dinâmico: entende typos de qualquer sabor novo sem lista pré-fixada
 if(p.category==="Pizza"){
  const nameNorm=norm(normalizeBR(p.name));
  for(const w of s.trim().split(/\s+/)){
   if(w.length>=4 && similar(w, nameNorm.split(" ")[0])) return true;
   if(similar(w, nameNorm)) return true;
  }
 }
 if(p.category==="Pizza"){
  const short=norm(p.name).split(" ")[0];
  if(short.length>=4&&s.includes(tokens(short))&&state.products.filter(x=>available(x)&&x.category==="Pizza"&&norm(x.name).split(" ")[0]===short).length===1)return true;
  if(/quatro queijos/i.test(p.name)&&s.includes(" 4 queijos "))return true;
 }
 if(p.category==="Bebida"){
  const brand=norm(p.name).replace(/[\s-]+/g," ").split(" ")[0];
  if(!s.includes(tokens(brand)))return false;
  const siblings=state.products.filter(x=>available(x)&&x.category==="Bebida"&&norm(x.name).replace(/[\s-]+/g," ").split(" ")[0]===brand);
  if(siblings.length===1)return true;
  if(/\b2\s*l\b|\b2 litros?\b/.test(norm(p.name)))return /\b(?:2|dois)\s*(?:l|litros?)\b/.test(s);
  if(/\b350\s*ml\b/.test(norm(p.name)))return /\b(?:350|trezentos e cinquenta)\s*(?:ml|mililitros?)\b|\blata\b|\blatinha\b/.test(s);
 }
 return false;
}
function pizzaMenu(state,size){
 const ps=state.products.filter(p=>available(p)&&p.category==="Pizza"&&(size?p.prices?.[size.code]>0:state.pizzaSizes.some(z=>z.active&&p.prices?.[z.code]>0)));
 return ps.length?["*Sabores de pizza"+(size?" — "+size.name:"")+"*","",...ps.map(p=>"• "+p.name+(size?" — "+br(p.prices[size.code]):"")),"",size?"Qual sabor você prefere?":"Qual tamanho você deseja? Posso mostrar os preços."].join("\n"):"Não encontrei pizzas disponíveis nesse tamanho.";
}
// Resolve catalog browsing locally, even with unavailable providers. The query
// is read-only; active purchase slots and confirmation safeguards remain authoritative.
function catalogBrowse(state,text){
 const t=norm(text).replace(/[?!.,]+$/,"").replace(/\s+/g," ").trim()
  .replace(/^(?:oi|ola|opa|bom dia|boa tarde|boa noite)[!,. ]+/,"")
  .replace(/\bporfavor\b/g,"por favor")
  .replace(/(?:,? (?:por favor|pfv|por gentileza))$/,"")
  .replace(/^(?:o|a|um|uma)\s+/,"");
 const menuIntent=/\b(?:opcoes?|sabores?|quais|que|cardapio|lista|mostrar|mostre)\b/.test(t)&&/\bpizzas?\b/.test(t);
 const inquiry=menuIntent||/^(?:quais?|que|quantos?|tem|voces tem|vcs tem|me (?:mostra|mostre|manda|mande|diz|diga|fala|fale|passa|informa)|(?:pode|podem) (?:me )?(?:mostrar|mandar|informar|dizer)|(?:quero|queria|gostaria de) (?:ver|saber|consultar|conhecer)|lista(?: de)?|mostra|mostre)\b/.test(t);
 const shorthand=/^(?:tamanhos?(?: de pizzas?)?|sabores?(?: de pizzas?)?|pizzas|bebidas|porcoes|adicionais|bordas|cardapio(?: completo)?)(?: por favor)?$/.test(t);
 if(!inquiry&&!shorthand)return null;
 if(/\b(?:adiciona|adicione|adicionar|troca|troque|trocar|retira|retire|tira|remove|cancela|confirmar|fechar|vou pedir|quero pedir|quero comprar|quero uma|quero duas|gostaria de pedir|quanto custa|qual (?:o )?(?:preco|valor))\b/.test(t))return null;
 if(/\bcardapio\b/.test(t)){
  const sections=[];
  const pizzas=state.products.filter(p=>available(p)&&p.category==="Pizza");
  if(pizzas.length)sections.push("*Pizzas*\n"+pizzas.map(p=>p.name+" — "+state.pizzaSizes.filter(z=>z.active&&p.prices?.[z.code]>0).map(z=>z.name+": "+br(p.prices[z.code])).join(" · ")).join("\n"));
  for(const [category,label] of [["Bebida","Bebidas"],["Porção","Porções"],["Adicional","Adicionais"]]){
   const items=state.products.filter(p=>available(p)&&p.category===category);
   if(items.length)sections.push("*"+label+"*\n"+items.map(p=>p.name+" — "+br(p.price)).join("\n"));
  }
  return sections.length?"*Cardápio*\n\n"+sections.join("\n\n"):"O cardápio está sendo atualizado. Quer consultar alguma categoria?";
 }
 const activeSizes=state.pizzaSizes.filter(z=>z.active&&state.products.some(p=>available(p)&&p.category==="Pizza"&&p.prices?.[z.code]>0));
 const named=activeSizes.filter(z=>tokens(t).includes(tokens(z.name))||tokens(t).includes(tokens(norm(z.name)+"s")));
 const z=named.length===1?named[0]:null;
 if(/\btamanhos?\b/.test(t)&&!/\b(?:bebidas?|refrigerantes?|coca|porcoes?|bordas?)\b/.test(t)){
  if(!activeSizes.length)return "No momento não temos tamanhos de pizza disponíveis.";
  return ["*Tamanhos de pizza disponíveis*","",...activeSizes.map(z=>"• "+z.name+" ("+z.code+") — até "+z.maxFlavors+" "+(z.maxFlavors===1?"sabor":"sabores")),"","Qual tamanho deseja consultar?"].join("\n");
 }
 if(/\b(?:pizzas?|sabores?)\b/.test(t)&&(/\b(?:pizzas|sabores|opcoes|tipos)\b/.test(t)||shorthand)&&!/\b(?:bebidas?|refrigerantes?|coca|porcoes?|bordas?)\b/.test(t))return pizzaMenu(state,z);
 for(const [pattern,cat,label] of [[/\bbebidas\b/,"Bebida","Bebidas"],[/\bporcoes\b/,"Porção","Porções"],[/\b(?:bordas|adicionais)\b/,"Adicional","Adicionais"]]){
  if(pattern.test(t)&&!/\b(?:pizzas?|sabores?|refrigerantes?)\b/.test(t)){
   const ps=state.products.filter(p=>available(p)&&p.category===cat);
   return ps.length?["*"+label+"*","",...ps.map(p=>"• "+p.name+" — "+br(p.price))].join("\n"):"Não temos "+label.toLowerCase()+" disponíveis no momento.";
  }
 }
 return null;
}
// Prices are read-only, grounded in the active catalog, never a purchase authorization.
function catalogPrices(state,c,text){
 const t=norm(text).replace(/[?!.,]+$/,"").replace(/\s+/g," ").trim()
  .replace(/^(?:oi|ola|opa|boa noite|bom dia|boa tarde|entendi|beleza|certo)[!,. ]+/,"")
  .replace(/,? (?:por favor|pfv|por gentileza)$/,"");
 const follow=/^e (?:da|do|de|a|o) (.+)$/.test(t)&&!!(c.priceFocus||pendingSize(state,c)||c.pendingPizza);
 const price=follow||/\b(?:precos?|valor(?:es)?|custos?|quanto (?:custa(?:m)?|custam?|fica(?:m)?|ficam?|e|sao|sai|cobram)|por quanto)\b/.test(t)||/^quanto$/.test(t);
 const inquiry=follow||/^(?:qual|quais|quanto|por quanto|que|me (?:diz|diga|mostra|mostre|passa|informa|informe|manda|mande|fala|fale)|(?:pode|podem) (?:me )?(?:dizer|informar|mostrar|mandar|passar)|(?:quero|queria|gostaria de) (?:saber|ver|consultar)|precos?|valor(?:es)?|custos?)\b/.test(t);
 if(!price||!inquiry||/\b(?:troco|taxa|frete|entrega|desconto|promocao|total|subtotal|meu pedido|meu carrinho|do pedido|do carrinho|adiantado|antecipado|pagamento|pix|dinheiro|cartao|adiciona|adicione|adicionar|troca|troque|trocar|retira|retire|tira|remove|cancela|confirmar|fechar|vou pedir|quero pedir|quero comprar|quero uma|quero duas|gostaria de pedir)\b/.test(t))return null;
 const allSizes=state.pizzaSizes.filter(z=>z.active);
 const sizes=allSizes.filter(z=>tokens(t).includes(tokens(z.name))||tokens(t).includes(tokens(norm(z.name)+"s"))||new RegExp("\\btamanho "+norm(z.code)+"\\b").test(t));
 const all=state.products.filter(p=>available(p));
 const portionPrice=/^(?:quanto (?:custa|fica|e|sai)|qual (?:o )?(?:preco|valor)(?: da| do| de)?) (?:a |o |uma |um )?(?:porcao de )?(.+)$/.exec(t);
 const portionMatches=portionPrice?portionCandidates(state,portionPrice[1]):[];
 const matches=all.filter(p=>mentioned(p,t,state)||portionMatches.some(x=>x.id===p.id));
 const pizzaTopic=/\b(?:pizzas?|sabores?|tamanhos?)\b/.test(t);
 const drinkTopic=/\b(?:bebidas?|refrigerantes?|coca(?:-cola)?)\b/.test(t);
 const extraTopic=/\b(?:bordas?|adicionais)\b/.test(t);
 const portionTopic=/\b(?:porcao|porcoes)\b/.test(t);
 const explicitPizza=pizzaTopic||matches.some(p=>p.category==="Pizza")||sizes.length>0;
 const cat=explicitPizza?"Pizza":drinkTopic||matches.some(p=>p.category==="Bebida")?"Bebida":extraTopic||matches.some(p=>p.category==="Adicional")?"Adicional":portionTopic||matches.some(p=>p.category==="Porção")?"Porção":c.pendingDrink&&!c.pendingPizza?"Bebida":"Pizza";
 const relevant=matches.filter(p=>p.category===cat);
 const generic=/^(?:quanto(?: fica| custa| e)?|qual (?:o |os )?(?:valor(?:es)?|preco(?:s)?))$/.test(t);
 if(generic&&c.items.length&&!pendingSize(state,c)&&!c.pendingPizza&&c.phase!=="confirmed"){
  try{
   const q=quote(state,c),focus=c.priceFocus;
   let reply="Subtotal dos itens do seu pedido: "+br(q.subtotal)+".";
   if(focus?.kind==="drink"&&Date.now()-Number(focus.at||0)<900000&&!c.items.some(i=>i.product===focus.productId)){
    const p=all.find(p=>p.id===focus.productId&&p.category==="Bebida");
    if(p){const v=catalogItem(state,{product:p.id,qty:1,extras:[]}).price;reply+="\nCom uma "+p.name+", ficaria "+br(q.subtotal+v)+" em itens. A bebida ainda não foi adicionada.";}
   }
   if(!onsite(c))reply+=q.fee===null?"\nA taxa de entrega ainda não foi definida.":"\nTaxa de entrega: "+br(q.fee)+". Total atual: "+br(q.total)+".";
   return reply;
  }catch{return "Preciso conferir a disponibilidade dos itens antes de calcular o valor.";}
 }
 const explicitlyNamedPizza=/\bpizza de (?!tamanho\b)([a-z][a-z ]*)$/.test(t);
 const namedUnavailable=state.products.filter(p=>p.category===cat&&mentioned(p,t,state)&&!available(p));
 if(!relevant.length&&namedUnavailable.length===1){const p=namedUnavailable[0];delete c.priceFocus;return p.name+(p.active?" está sem estoque no momento.":" não está disponível no cardápio no momento.");}
 if(cat==="Pizza"&&!relevant.length&&explicitlyNamedPizza&&!sizes.length){delete c.priceFocus;return "Não encontrei esse sabor no cardápio. Posso mostrar os sabores disponíveis.";}
 if(cat==="Bebida"&&/\bcoca(?:-cola)?\b/.test(t)&&/\b\d+\s*(?:ml|l|litros?)\b/.test(t)&&!relevant.length){const volume=t.match(/\b\d+\s*(?:ml|l|litros?)\b/)?.[0];delete c.priceFocus;return "Não temos Coca-Cola de "+volume+" disponível. Posso mostrar as apresentações disponíveis.";}
 const pending=pendingSize(state,c);
 const comparison=/\b(?:todos|todas|comparar|demais|outros|outras|cada)\b/.test(t);
 const focused=cat==="Pizza"&&!comparison&&!relevant.length&&pending?.flavors?.length===1?all.filter(p=>p.id===pending.flavors[0]):[];
 let ps=relevant.length?relevant:focused.length?focused:all.filter(p=>p.category===cat);
 if(cat==="Adicional"&&/\bbordas?\b/.test(t))ps=ps.filter(p=>/\bborda\b/.test(norm(p.name))||p.kind==="border");
 if(cat==="Bebida"&&relevant.length===1)c.priceFocus={kind:"drink",productId:relevant[0].id};
 else if(cat!=="Pizza")delete c.priceFocus;
 if(cat==="Bebida"&&!relevant.length&&(/\bcoca\b/.test(t)||c.pendingDrink&&!drinkTopic))ps=ps.filter(p=>/coca/i.test(p.name));
 if(cat!=="Pizza"){
  const label={Bebida:"bebidas",Adicional:"adicionais","Porção":"porções"}[cat];
  return ps.length?["*Preços de "+label+"*","",...ps.map(p=>"• "+p.name+" — "+br(p.price))].join("\n"):"Não encontrei "+label+" disponíveis no momento.";
 }
 const selected=allSizes.find(z=>z.code===c.selectedSize);
 const useSizes=sizes.length?sizes:selected&&!comparison?[selected]:allSizes;
 ps=ps.filter(p=>useSizes.some(z=>p.prices?.[z.code]>0));
 if(!ps.length)return "Não encontrei pizzas disponíveis "+(sizes.length?"nesse tamanho.":"no cardápio.");
 if(ps.length===1)c.priceFocus={kind:"pizza",productId:ps[0].id,...(useSizes.length===1?{sizeCode:useSizes[0].code}:{})};else delete c.priceFocus;
 const rows=ps.map(p=>"• "+p.name+" — "+useSizes.filter(z=>p.prices?.[z.code]>0).map(z=>z.code+": "+br(p.prices[z.code])).join(" | "));
 const legend=useSizes.map(z=>z.code+" = "+z.name).join(" · ");
 if(pending&&ps.length===1&&pending.flavors.length===1&&pending.flavors[0]===ps[0].id&&sizes.length===1&&useSizes[0]&&ps[0].prices?.[useSizes[0].code]>0){
  const z=useSizes[0],entry={id:z.code,price:catalogItem(state,{...pending,size:z.code}).price*pending.qty};
  const prev=c.priceChoices?.lineId===pending.lineId&&Date.now()-Number(c.priceChoices.at||0)<900000?c.priceChoices.options:[];
  const opts=Array.isArray(prev)?prev.filter(x=>x.id!==entry.id):[];
  c.priceChoices={lineId:pending.lineId,options:[...opts,entry].slice(-10),at:Date.now()};
 }else delete c.priceChoices;
 const footer=c.pendingPizza?(c.selectedSize?"Qual sabor você prefere?":"Qual tamanho você deseja?"):pending?"Qual tamanho da pizza você prefere?":"";
 return ["*Preços das pizzas*","",legend,"",...rows,...(footer?["",footer]:[])].join("\n");
}
function drinkMenu(state){const ps=state.products.filter(p=>available(p)&&p.category==="Bebida"&&/coca/i.test(p.name));return ["*Coca-Cola*","",...ps.map(p=>"• "+p.name+" — "+br(p.price)),"","Qual opção você prefere?"].join("\n")}
function fullMenu(state){
 const sizes=state.pizzaSizes.filter(z=>z.active);
 const pizzas=state.products.filter(p=>available(p)&&p.category==="Pizza"&&sizes.some(z=>p.prices?.[z.code]>0));
 const sections=["*Cardápio*"];
 if(pizzas.length)sections.push(["*Pizzas*",...pizzas.map(p=>"• "+p.name+"\n  "+sizes.filter(z=>p.prices?.[z.code]>0).map(z=>z.code+": "+br(p.prices[z.code])).join(" | "))].join("\n"));
 for(const [cat,label] of [["Bebida","Bebidas"],["Porção","Porções"],["Adicional","Adicionais"]]){
  const ps=state.products.filter(p=>available(p)&&p.category===cat);
  if(ps.length)sections.push(["*"+label+"*",...ps.map(p=>"• "+p.name+" — "+br(p.price))].join("\n"));
 }
 if(sections.length===1)return "O cardápio ainda não está disponível.";
 sections.push("O que você gostaria de pedir?");
 return "Claro! 😊 Vou te enviar nosso cardápio. Dá uma olhadinha e, se precisar, é só me chamar!\n\n"+sections.join("\n\n");
}
const onsite=c=>c.mode==="pickup"||c.mode==="dine_in";
const modeQuestion="Como você prefere receber seu pedido? Eu posso entregar, ou você pode retirar no balcão ou comer aqui. Se preferir, pode mandar um áudio." ;
function fulfillmentChoice(text){
 let t=norm(text).replace(/[?!.,]+$/,"").trim();
 t=t.replace(/^(?:na verdade|agora|mudei de ideia)[, ]+/,"");
 t=t.replace(/^(?:(?:vai ser|sera|e|quero|queria|prefiro|vou|pode ser|gostaria de|vamos|vou querer|vou consumir|vou comer|quero consumir|quero comer|comer|para|pra)\s+)+/,"");
 t=t.replace(/^(?:para|pra)\s+/,"").replace(/\s+(?:mesmo|por favor|pfv)$/,"");
 if(/^(?:entrega|delivery|entregar|em casa|receber em casa)(?: no endereco)?$/.test(t))return "delivery";
 if(/^(?:na retirada|retirada|retirar|retiro|buscar|busco|balcao|retirar ai|buscar ai|pegar no balcao|vou buscar)(?:\s+(?:no|na|ao|aqui no|ai no)\s+(?:balcao|local|estabelecimento|loja|pizzaria))?$/.test(t)||/^(?:retirar|buscar) (?:ai|aqui|la|pessoalmente)$/.test(t))return "pickup";
 if(/^(?:consumo no local|consumir no local|consumir aqui|consumir ai|comer no local|comer ai|comer aqui|comer la|comer na (?:pizzaria|loja)|no local|no salao|salao|para comer ai|consumir ai|comer no estabelecimento|ficar ai|ficar aqui|mesa|vou ficar|aqui mesmo|aqui|ai)$/.test(t))return "dine_in";
 return null;
}
function applyMode(c,mode){
 if(mode!==c.mode){c.mode=mode;c.method="";c.pixTiming="";c.changeFor=null;}
 if(onsite(c)){c.address="";c.zone="";c.changeFor=null;delete c.savedAddressDeclined;if(c.infoPending?.kind==="deliveryZone")delete c.infoPending;}
 return c;
}
function extractCustomerName(text){
 const m=/(?:sou\s+(?:a\s+|o\s+)?|[ée]\s+pra\s+|meu nome\s*(?:é|e|:)?|me chamo|nome\s*(?:é|e|:)?\s*(?:de\s+)?|já falei que\s+meu nome\s*(?:é|e)|ja falei que\s+meu nome\s*e)\s*([\p{L}][\p{L}'-]*(?:\s+[\p{L}][\p{L}'-]*){0,4})(?=$|[.!?,;]|\s+(?:e|para|pra|pode|quero|nao|não|retirada|retirar|pix|dinheiro|cartao|cartão)\b)/iu.exec(String(text||"").replace(/\b(meu nome|nome)\s+j[áa]\s+(?:é|e)\s+/giu,"$1 é "));
 const name=m?.[1]?.replace(/\s+(?:e\s+)?(?:n[eé]|pagamento|pago|pagarei|vou pagar|pix|dinheiro|cart[aã]o|troco|retirada|entrega)\b.*$/iu,"").trim()||"";
 return name.split(/\s+/).length>=2&&!/\b(?:pode|quero|tirar|retirar|remover|pedido|coca|bebida|confirmar|resumo|pizza|falta|informei|dados|ajustar|sem)\b/.test(norm(name))?name:"";
}
function declaredPix(text,mode){
 const n=norm(text);
 if(!["pickup","delivery"].includes(mode)||/\b(?:antecipad[oa]|chave pix|pagar antes|nao (?:quero|vou|posso) pagar|nao (?:quero|aceito) pix)\b/.test(n))return false;
 const timing=mode==="pickup"?"retirada":"entrega";
 const direct=new RegExp("^(?:(?:pode ser|vou pagar|quero pagar|pago|pagamento)(?: (?:por|via|com|no|em))? )?pix na "+timing+"(?:,? por favor)?[.! ]*$");
 const declared=new RegExp("\\b(?:vou pagar|quero pagar|pago|pagarei|pagamento)(?: (?:por|via|com|no|em))? pix na "+timing+"\\b");
 const repair=new RegExp("\\b(?:faltou mencionar|falta incluir|falta o pagamento|falta incluir o pagamento|ainda falta no resumo o pagamento|ainda nao tem|continua sem)\\b[^.!?]{0,80}\\bpix na "+timing+"\\b");
 return direct.test(n)||declared.test(n)||repair.test(n);
}
function explicitNoDrink(text){
 return /\b(?:sem\s+(?:bebidas?|coca(?:[- ]cola)?|refrigerantes?)|nao quero\s+(?:(?:mais|nenhuma?|a)\s+)*(?:bebidas?|coca(?:[- ]cola)?|refrigerantes?)|dispenso\s+(?:a\s+)?bebidas?)\b/.test(norm(text));
}
function needsChange(c){return c.mode==="delivery"&&c.method==="Dinheiro"}
function quote(state,c){
 const lines=c.items.map(x=>catalogItem(state,x));
 const stock=new Map();for(const x of lines)for(const id of [...(x.flavors.length?x.flavors:[x.product]),...x.extras])stock.set(id,(stock.get(id)||0)+x.qty);
 for(const [id,n] of stock){const p=state.products.find(x=>x.id===id);if(p?.stock!==null&&p?.stock<n)throw Error("Estoque insuficiente: "+p.name)}
 const fee=onsite(c)?0:state.zones.find(z=>norm(z.name)===norm(c.zone))?.fee;
 const subtotal=lines.reduce((n,x)=>n+x.qty*x.price,0);
 return {lines:lines.map(x=>({name:x.name,qty:x.qty,price:x.price,note:x.note})),subtotal,fee:fee??null,total:fee==null?null:subtotal+fee};
}
function render(q,c){const local=onsite(c),label=c.mode==="dine_in"?"Consumo no local":"Retirada no balcão";const payment=local?(c.method?"Pagamento: "+c.method+(c.mode==="pickup"?(c.method==="Pix"?" na retirada":""):" no estabelecimento"):""):"Pagamento: "+c.method+(c.method==="Pix"?" na entrega":needsChange(c)?(c.changeFor?" · troco para "+br(c.changeFor)+" (troco: "+br(c.changeFor-q.total)+")":" · sem troco"):"");return ["*Resumo do pedido*","",...q.lines.map(x=>"• "+x.qty+"× "+x.name+" — "+br(x.qty*x.price)+(x.note?"\n   Obs.: "+x.note:"")),"",...(local?[label]:["Subtotal: "+br(q.subtotal),"Entrega: "+br(q.fee)]),"*Total: "+br(q.total)+"*","","Cliente: "+c.customer+(local?"":"\nEndereço: "+c.address+" — "+c.zone),...(payment?[payment]:[]),...(c.drinkDeclined&&c.items.every(i=>i.size)?["Sem bebida"]:[]),"","Posso confirmar esse pedido?"].join("\n")}
function hasNumber(address){
 const a=norm(address);
 // Exige marcador de número do imóvel; número isolado no nome da rua não basta.
 return /\b(?:s\/n|sem numero|nao tem numero|nao possui numero|nao ha numero|sem numeracao)\b/.test(a)||/(?:,|\bn[º°.]?|\bnumero)\s*\d+[a-z]?(?:\b|$)/.test(a)||/\b(?:rua|avenida|av\.?|travessa|alameda|estrada|rodovia|praca)\s+\S+(?:\s+\S+)*\s+\d+[a-z]?(?:\b|$)/.test(a)
}
function orderPreview(state,c){
 try{
  const q=quote(state,c);
  const lines=q.lines.map(x=>`• ${x.qty}× ${x.name} — ${br(x.qty*x.price)}`);
  const ent = !onsite(c)&&q.fee!==null ? `Entrega${c.zone?` (${c.zone})`:``}: ${br(q.fee)}` : null;
  return [`*Confira seu pedido:*`, ...lines, ``, ...(onsite(c)?[c.mode==="dine_in"?"Consumo no local":"Retirada no balcão"]:[`Subtotal: ${br(q.subtotal)}`]), ...(ent?[ent]:[]), ...(q.total!==null?[`*Total: ${br(q.total)}*`]:[]), ``].join("\n");
 }catch{
  try{
   const lines=c.items.map(x=>{ try{const l=catalogItem(state,x); return `• ${l.qty}× ${l.name} — ${br(l.qty*l.price)}`}catch{return null}}).filter(Boolean);
   if(!lines.length) return "";
   const subtotal=lines.length ? c.items.reduce((n,x)=>{ try{return n+catalogItem(state,x).price*x.qty}catch{return n}},0) : 0;
   return [`*Seu pedido até aqui:*`, ...lines, ``, `Subtotal: ${br(subtotal)}`, ``].join("\n");
  }catch{ return "" }
 }
}
function pendingSize(state,c){return c.items.find(x=>state.products.find(p=>p.id===x.product)?.category==="Pizza"&&!x.size)}
function possibleSizes(state,x){return state.pizzaSizes.filter(z=>z.active&&z.maxFlavors>=x.flavors.length&&x.flavors.every(id=>state.products.find(p=>p.id===id)?.prices?.[z.code]>0))}
function sizeOptions(state,x){return possibleSizes(state,x).map(z=>({id:z.code,price:catalogItem(state,{...x,size:z.code}).price*x.qty}))}
function sizeQuestion(state,x){
 const sizes=possibleSizes(state,x);
 const label=x.flavors.map(id=>state.products.find(p=>p.id===id)?.name).join(" e ");
 return sizes.length?["Anotei a pizza de "+label+".","",...sizes.map(z=>"• "+z.name+" ("+z.code+") — "+br(catalogItem(state,{...x,size:z.code}).price*x.qty)),"","Qual tamanho da pizza você prefere?"].join("\n"):"Essa combinação não está disponível nos tamanhos cadastrados. Quais sabores deseja alterar?";
}
function finishSelection(state,c,ack=""){
 c.phase="collect";c.quote=null;
 const m=missing(state,c);if(m){const key=awaitingKeyFromPrompt(m);c.awaiting=key||"";c.lastQuestion=m;return {cart:c,reply:(ack?ack+"\n\n":"")+m};}
 const q=quote(state,c);if(needsChange(c)&&c.changeFor>0&&c.changeFor<q.total){c.changeFor=null;return {cart:c,reply:"O total é "+br(q.total)+". Para qual valor você precisa de troco?"}}
 c.phase="review";c.awaiting="review";c.quote=q;return {cart:c,reply:render(q,c)};
}
// Parse only unambiguous, simple pizza phrases; retain incomplete pizza instead of guessing size.
function pizzaRequest(state,t){
 t=normalizeBR(t).replace(/,?\s+(?:so|apenas|somente)\s+uma pizza(?:\s+(?:com|de)\s+dois sabores)?[.! ]*$/,"").replace(/[.!]+$/,"").trim();
 const m=/^(?:(?:eu )?(?:quero|queria|gostaria de|gostaria de pedir|vou querer|me ve|me manda|pode ser|adiciona|adicionar|adicione|coloca|colocar|inclui|inclua|alterar quero adicionar) (?:uma |1 )?|(?:uma |1 ))?pizza\b(.*)$/.exec(t);
 if(!m)return null;
 let rest=normalizeBR(m[1]).replace(/^\s*(?:so|somente|apenas),?\s+com\s+dois\s+sabores\s*:\s*/," "),flavors=[];
 const ps=state.products.filter(p=>available(p)&&p.category==="Pizza").sort((a,b)=>b.name.length-a.name.length);
 for(const p of ps){const name=norm(p.name),aliases=[name,...(name==="quatro queijos"?["4 queijos"]:[])];for(const alias of aliases){const i=rest.indexOf(alias);if(i>=0&&/[^a-z0-9]/.test(rest[i-1]||" ")&&/[^a-z0-9]/.test(rest[i+alias.length]||" ")){flavors.push({id:p.id,i});rest=rest.slice(0,i)+" ".repeat(alias.length)+rest.slice(i+alias.length);break}}}
 const sizes=sizeOf(state,rest);if(sizes.length>1)return null;
 const z=sizes[0];if(z)rest=rest.split(/\s+/).filter(w=>norm(w)!==norm(z.name)&&norm(w)!==norm(z.code)).join(" ");
 rest=rest.replace(/\b(?:de|do|da|sabor|sabores|metade|meia|meio|a|e|com|tamanho|por|favor|uma|a|o)\b/g," ").replace(/[\s,\/+-]/g,"");
 if(rest||!flavors.length)return null;
 flavors=flavors.sort((a,b)=>a.i-b.i).map(x=>x.id);
 if(!state.pizzaSizes.some(s=>s.active&&s.maxFlavors>=flavors.length&&flavors.every(id=>state.products.find(p=>p.id===id)?.prices?.[s.code]>0)))return null;
 const item={product:flavors[0],qty:1,size:z?.code||null,flavors,extras:[],note:""};
 if(z){try{catalogItem(state,item)}catch{return {item:{...item,size:null},invalidSize:true}}}
 return {item};
}
function missing(state,c){if(c.correction)return "Qual sabor você deseja colocar no lugar do sabor incorreto?";if(pendingSize(state,c))return sizeQuestion(state,pendingSize(state,c));if(c.pendingPizza)return c.selectedSize?pizzaMenu(state,state.pizzaSizes.find(z=>z.code===c.selectedSize)):pizzaMenu(state,null);if(c.pendingDrink)return drinkMenu(state);if(c.drinkList&&Date.now()-Number(c.drinkList.at||0)<900000)return "Qual bebida você prefere? Diga o nome ou o número da opção.";if(!c.items.length)return "O que você gostaria de pedir?";
 for(const x of c.items){const p=state.products.find(p=>p.id===x.product&&p.active);if(!p)return "Um item ficou indisponível. Qual produto deseja substituir?";if(p.category==="Pizza"&&!x.size)return "Qual tamanho da pizza você prefere?";if(p.category==="Pizza"&&!x.flavors?.length)return "Qual sabor você prefere?";}
 if(!c.offered&&c.items.length&&!c.pendingPizza&&!pendingSize(state,c)&&!c.pendingDrink&&!c.drinkList&&!c.customer&&!c.address&&!c.zone&&!c.mode){
  if(!c.items.some(x=>state.products.find(p=>p.id===x.product)?.category==="Bebida")&&state.products.some(p=>p.category==="Bebida"&&available(p)))return "Gostaria de acrescentar alguma bebida?";
  // No beverage is available (or one is already in the cart): skip the upsell and advance checkout.
  c.offered=true;
 }
 if(!c.mode&&!c.address&&!c.zone)return orderPreview(state,c)+modeQuestion;
 if(!c.customer)return orderPreview(state,c)+"Qual é o seu nome?";
 if(!onsite(c)){
 if(!c.address)return orderPreview(state,c)+"Me informe a rua e o número da entrega.";
 if(!hasNumber(c.address))return "Qual é o número do imóvel? Se não tiver número, me avise.";
 if(!state.zones.some(z=>norm(z.name)===norm(c.zone)))return orderPreview(state,c)+"Qual é o bairro da entrega?";
 }
 if(c.mode==="delivery"&&!c.method)return orderPreview(state,c)+"Como prefere pagar: Pix, dinheiro ou cartão?";

 if(needsChange(c)&&c.changeFor===null){
  try{
   const q=quote(state,c);
   return `Total: *${br(q.total)}*\nPrecisa de troco? Se sim, para quanto?`;
  }catch{
   return "Precisa de troco? Se sim, para quanto?";
  }
 }
 return null}
function conciseMissingPrompt(state,c){
 const value=missing(state,c);
 if(!value)return null;
 const lines=String(value).split(/\n/).map(x=>x.trim()).filter(Boolean);
 return lines.at(-1)||String(value).trim();
}
function awaitingKeyFromPrompt(value){
 const lines=String(value||"").split(/\n/).map(x=>x.trim()).filter(Boolean);
 const question=norm(lines.at(-1)||value||"");
 if(/(?:rua|endereco)/.test(question))return "address";
 if(/numero/.test(question))return "number";
 if(/nome/.test(question))return "name";
 if(/bairro/.test(question))return "zone";
 if(/pagamento|pagar|pix|dinheiro|cartao/.test(question))return "method";
 if(/troco/.test(question))return "change";
 if(/entrega.*retirada|como.*receber|modalidade/.test(question))return "mode";
 if(/tamanho/.test(question))return "size";
 if(/sabor/.test(question))return "flavor";
 if(/acrescentar/.test(question))return "upsell";
 if(/bebida/.test(question))return "drinkChoice";
 if(/produto|pedir/.test(question))return "items";
 return "";
}
function explicitPizza(state,c,text){
 const t=norm(text).replace(/[.!?]+$/,"").replace(/\s+/g," ");
 if(c.items.length||c.phase==="confirmed"||! /^(?:(?:eu )?(?:quero(?: pedir)?|gostaria de(?: pedir)?|vou querer|pode ser|me ve|me manda) (?:uma |1 )?)?pizza\b/.test(t)||/\b(?:nao|sem|troque|mas|bebida|refrigerante|coca|endereco|pagar|entrega|mais|duas)\b/.test(t))return null;
 const sizes=sizeOf(state,t);
 if(sizes.length!==1)return null;
 const candidates=state.products.filter(p=>p.active&&p.category==="Pizza"&&(p.stock===null||p.stock>0)).map(p=>({p,n:norm(p.name)})).sort((a,b)=>b.n.length-a.n.length);
 let rest=t;const found=[];for(const {p,n} of candidates){const pos=rest.indexOf(n);if(pos<0)continue;const left=rest[pos-1]||" ",right=rest[pos+n.length]||" ";if(!/[^a-z0-9]/.test(left)||!/[^a-z0-9]/.test(right))continue;found.push({id:p.id,pos:t.indexOf(n)});rest=rest.slice(0,pos)+" ".repeat(n.length)+rest.slice(pos+n.length)}
 if(!found.length){
  const residual=t.replace(/\b(?:eu|quero|pedir|gostaria|de|vou|querer|pode|ser|me|ve|manda|uma|1|pizza|tamanho|a|o|por|favor)\b/g," ").replace(norm(sizes[0].name)," ").replace(new RegExp("\\b"+norm(sizes[0].code)+"\\b","g")," ").replace(/[\s,/+-]/g,"");
  if(!residual)return {...c,pendingPizza:true,selectedSize:sizes[0].code,phase:"collect",quote:null,awaiting:"flavor"};
  return null;
 }
 if(found.length>sizes[0].maxFlavors||found.length>1&&!/\b(?:metade|meia|meio|sabores|e)\b/.test(t))return null;
 const residual=rest.replace(/\b(?:eu|quero|gostaria|de|vou|querer|pode|ser|me|ve|manda|uma|1|pizza|metade|meia|meio|e|com|sabor|sabores|a|o|por|favor)\b/g," ").replace(norm(sizes[0].name)," ").replace(new RegExp("\\b"+norm(sizes[0].code)+"\\b","g")," ").replace(/[\s,/+-]/g,"");if(residual)return null;
 const flavors=found.sort((a,b)=>a.pos-b.pos).map(x=>x.id);
 const item={product:flavors[0],qty:1,size:sizes[0].code,flavors,extras:[],note:""};try{catalogItem(state,item)}catch{return null}
 return {...c,items:[item],phase:"collect",quote:null};
}
// Consume only complete, unambiguous checkout clauses. If any clause is unknown,
// defer the entire message to the evidence-checked planner rather than drop details.
function compoundCheckout(state,original,raw){
 const rawText=String(raw||"").trim();
 const paymentQuestion=/^\s*(?:voces?\s+)?(?:aceita(?:m)?|posso pagar|tem como pagar)\s+(?:no\s+)?(pix|dinheiro|cart[aã]o)\s*\?\s*(.+)$/i.exec(rawText);
 const questionAck=paymentQuestion?"Sim, aceitamos "+({pix:"Pix",dinheiro:"dinheiro",cartao:"cartão"})[norm(paymentQuestion[1])]+". O pagamento é feito no estabelecimento, na retirada.":"";
 const checkoutText=(paymentQuestion?paymentQuestion[2]:rawText).replace(/\s+e\s+n[aã]o quero bebidas?\b/gi,", sem bebida").replace(/\b(?:quero|vou) pagar por (pix|dinheiro|cart[aã]o)\b/gi,"vou pagar com $1");
 const cleanedRaw=checkoutText.replace(/([.!;]\s*)(?:confere(?: pra mim)?|confirma|confirme)\s*:?\s+[^?]*\?\s*$/i,"$1").replace(/([.!;]\s*)pode confirmar o pedido com ela e a\s+(?=pizza\b)/i,"$1").replace(/\s+(?:por enquanto)(?=[.!;,]|$)/gi,"").replace(/\s*(?:pode me mostrar (?:o )?resumo|pode mostrar (?:o )?resumo|me mostra (?:o )?resumo|me manda (?:o )?resumo|pode me mandar (?:o )?resumo|pode confirmar(?: o pedido)?|confirma(?:r)? o pedido|pode confirmar[^?]*|pode fechar[^?]*|confere(?: pra mim)? (?:o )?(?:resumo|pedido)|o (?:resumo|pedido) (?:confere|esta correto))\s*\?*$/i,"").replace(/^(?:oi|ol[aá]|opa|bom dia|boa tarde|boa noite)(?:[,! ]+tudo bem)?[?!,. ]*/i,"").trim();
 if(original.phase==="confirmed"||original.correction||original.editPizza||original.needsReview||original.infoPending||original.hypothetical||cleanedRaw.includes("?")||/\b(?:antecipad[oa]|comprovante|chave pix|pagar antes)\b/.test(norm(cleanedRaw)))return null;
 const source=cleanedRaw.replace(/\b(?:quero|queria)\s+tamb[eé]m\s+/gi,"quero ").replace(/(^|[.!]\s*)n[aã]o,\s*obrigad[oa]\b/gi,"$1Não obrigado").replace(/\s+e\s+(?=(?:pagamento|pago|vou pagar|pagarei|pagar|meu nome|me chamo|vou retirar|retiro|vou buscar|vou comer|quero retirar|quero comer|(?:uma? |duas? )?pizza|quero (?:uma|1) pizza|adiciona (?:uma|1) pizza|mais uma pizza)\b)/gi,", ").replace(/\s+(?=sem bebida(?:s)?\b)/gi,", ").replace(/([^.!;,]+?)\s+(?=(?:para|pra) (?:retirada|retirar|entrega|comer no local)\b)/gi,(whole,prefix)=>/\b(?:pizza|coca|guarana|refrigerante|bebida)\b|\b\d+\s*(?:ml|l|litros?)\b/.test(norm(prefix))?prefix+", ":whole).replace(/\s+(?=(?:retiro|vou retirar|vou buscar|vou comer|meu nome é|me chamo|pago (?:no |com |via )?pix|vou pagar|pagamento)\b)/gi,", ");
 const parts=source.split(/[.!;]\s*|,(?!\d)/).map(x=>x.trim()).filter(Boolean);
 if(parts.length<2||parts.length>8)return null;
 const next=JSON.parse(JSON.stringify(original)),seen=new Set(),ack=[];let changed=false;
 const set=(key,value)=>{if(seen.has(key)&&next[key]!==value)throw Error("Dados conflitantes");seen.add(key);next[key]=value;changed=true};
 // Parse the full delivery address before splitting its street, neighborhood and
 // house number into separate clauses. This preserves "Rua X, Centro, nº 25".
 const deliveryAddress=/(?:\b(?:entrega|entregar|entreguem)\s+(?:(?:na|em|para)\s+)?|\b(?:o\s+)?endere[cç]o(?:\s+de\s+entrega)?\s+(?:e|é|:)\s*)((?:rua|r\.|avenida|av\.|travessa|alameda|estrada|rodovia|praca)\s+[^.!?]+)/i.exec(cleanedRaw);
 if(deliveryAddress){
  const tail=deliveryAddress[1],streetMatch=/^(?:rua|r\.|avenida|av\.|travessa|alameda|estrada|rodovia|praca)\s+[^,;]+/i.exec(tail);
  const explicitNumber=/\b(?:n[uú]mero|numero|n[º°.]|#)\s*(\d+[a-z]?)\b/i.exec(tail);
  const streetNumber=/\s(\d+[a-z]?)\s*$/i.exec(streetMatch?.[0]||"");
  const numberMatch=explicitNumber||streetNumber;
  if(streetMatch){
   set("mode","delivery");
   set("address",streetMatch[0].trim().replace(/\s*,\s*/g,", ")+(streetNumber||!numberMatch?"":", "+numberMatch[1]));
  }
  const zoneMatch=state.zones.find(zone=>norm(tail).includes(norm(zone.name)));
  if(zoneMatch)set("zone",zoneMatch.name);
 }
 try{
  for(let i=0;i<parts.length;i++){
   const p=parts[i],t=norm(p).replace(/^(?:e|entao)\s+/,"").replace(/^a pizza e\s+/,"pizza ").replace(/^(?:quero|queria) tambem\s+/,"quero ").replace(/(?:,?\s+por favor|,?\s+por gentileza|,?\s+pfv|,?\s+obrigad[oa])$/,"").trim();
   const existingPizzas=next.items.filter(item=>state.products.find(product=>product.id===item.product)?.category==="Pizza");
   if(existingPizzas.length===1&&/^(?:uma pizza so|so uma pizza|apenas uma pizza)$/.test(t))continue;
   const repeatedPizzaClause=/^(?:ja falei que e|já falei que é|eu disse que e|eu disse que é)\s+(.+)$/i.exec(t);
   if(repeatedPizzaClause&&existingPizzas.length===1){
    const parsed=pizzaRequest(state,"Quero uma pizza "+repeatedPizzaClause[1]);
    const existing=existingPizzas[0],flavors=existing.flavors?.length?existing.flavors:[existing.product];
    if(parsed?.item&&parsed.item.flavors.length===flavors.length&&parsed.item.flavors.every((id,index)=>id===flavors[index])){
     if(parsed.item.size&&existing.size!==parsed.item.size){const updated={...existing,size:parsed.item.size};catalogItem(state,updated);next.items=next.items.map(item=>item===existing?updated:item);changed=true;}
     continue;
    }
   }
   if(existingPizzas.length===1&&/\b(?:sabor|sabores|meio a meio|metade)\b/.test(t)){
    const described=state.products.filter(product=>product.category==="Pizza"&&mentioned(product,t,state)).map(product=>product.id);
    const existing=existingPizzas[0].flavors?.length?existingPizzas[0].flavors:[existingPizzas[0].product];
    if(described.length===existing.length&&existing.every(id=>described.includes(id)))continue;
   }
   if(/^(?:por favor|obrigad[oa]|pfv|mesmo|so uma|apenas uma|somente uma|uma? unidade|1 unidade|uma? unidade|1 unidade)$/.test(t))continue;
   if(/^(?:nao quero bebidas?|sem bebidas?|dispenso bebidas?|nao precis[oa] de bebidas?|nao obrigad[oa]|(?:so|somente) (?:a pizza|isso)(?: mesmo)?)$/.test(t)||(t==="nao"&&original.awaiting==="upsell")){if(/^nao obrigad[oa]$/.test(t)&&original.awaiting!=="upsell"&&!original.drinkList&&!original.pendingDrink&&!seen.has("pizza")&&!next.mode)return null;set("offered",true);next.pendingDrink=false;delete next.drinkList;next.optionsContext=null;continue;}
   const selectedMode=fulfillmentChoice(t);if(selectedMode){set("mode",selectedMode);continue;}
   const deliveryPrefix=/^(?:(?:entrega|entregar)\s+|(?:o\s+)?endere[cç]o(?: de entrega)?\s+(?:(?:e|é|:)\s*)?)(?:na|em|para\s+)?/i.exec(p);
   const streetSource=deliveryPrefix?p.slice(deliveryPrefix[0].length):p;
   const street=/\b(?:rua|r\.|avenida|av\.|travessa|alameda|estrada|rodovia|praca)\s+[^,.;!?]+?(?:\s*,?\s*(?:n(?:[º°.]|umero)?\s*)?\d+[a-z]?)?(?=$|[,.;!?])/i.exec(streetSource);
   if(street){if(!seen.has("address"))set("address",street[0].trim().replace(/\s*,\s*/g,", "));if(deliveryPrefix||!next.mode)set("mode","delivery");continue;}
   const zone=state.zones.find(z=>norm(z.name)===t);
   if(zone){set("zone",zone.name);continue;}
   const standaloneNumber=/^(?:n(?:[º°.]|umero)?\s*|numero\s+)(\d+[a-z]?)$/i.exec(t);
   if(standaloneNumber&&next.mode==="delivery"&&next.address){
    if(!hasNumber(next.address)){next.address=next.address.replace(/[, ]+$/,"")+", "+standaloneNumber[1];seen.add("address");changed=true;}
    continue;
   }
   // Resolve a pending beverage using precisely the options previously displayed.
   // A reference must match a single current option. Unknown clauses abort the
   // entire compound transaction; no partial item is committed.
   if(!seen.has("drink")&&(next.pendingDrink||next.drinkList)){
    const selection=t.replace(/^(?:vou levar|vou ficar com|fico com|escolho|quero|prefiro|vou querer)\s+/,"").replace(/(?:,? por favor| mesmo| entao)$/,"");
    const ref=beverageReference(selection.replace(/^ja escolhi\s+/,"quero "));
    if(ref){
     const current=state.products.filter(p=>available(p)&&p.category==="Bebida"&&(next.drinkList||/coca/i.test(p.name)));
     const options=next.drinkList?.options||(next.optionsContext?.kind==="drink"?next.optionsContext.options:null);
     const expired=next.drinkList&&(!Number.isFinite(next.drinkList.at)||Date.now()-next.drinkList.at>=900000||Date.now()<next.drinkList.at);
     const pool=options?options.map(o=>current.find(p=>p.id===o.id&&p.price===o.price)):current;
     if(expired||pool.some(p=>!p))return null;
     const matches=pool.filter(p=>beverageMatches(p,ref));
     if(matches.length===1&&!next.drinkList?.replaceId&&next.items.length<30){
      const p=matches[0];next.items.push({product:p.id,qty:1,size:null,extras:[],note:""});next.pendingDrink=false;next.offered=true;delete next.drinkList;next.optionsContext=null;seen.add("drink");changed=true;ack.push(p.name+" adicionada — "+br(p.price)+".");continue;
     }
     if(matches.length!==1)return null;
    }
   }
   const named=original.awaiting==="name"?p.replace(/^(?:[ée]|aqui [ée])\s+/iu,"Meu nome é "):p;
   const name=/^(?:meu nome (?:é|e)|me chamo|(?:no )?nome(?:\s*(?:é|e|:|de))?|sou(?: o| a)?|[ée] pra)\s+([\p{L}][\p{L} '-]{1,79})$/iu.exec(named);
   if(name&&!/\b(?:pix|cartao|dinheiro|entrega|retirada|quero|pago|vou|pode|tirar|remover|pedido|coca|bebida|confirmar|resumo|pizza)\b/.test(norm(name[1]))){set("customer",name[1].trim());continue;}
   // A standalone name can appear after a fulfillment clause in a fragmented checkout.
   // Accept it only when no name is stored and a later clause supplies another checkout fact.
   if(!next.customer&&/^[\p{L}][\p{L}'-]+(?: [\p{L}][\p{L}'-]*){0,4}$/u.test(p)&&p.length<=80&&
      !/\b(?:meu|me|nome|eu|sim|nao|oi|ola|aqui|obrigad[oa]|ok|vou|quero|pedido|pode|pix|entrega|retirada|troco|dinheiro|cartao|pagar|pizza|sem|ja|isso|para|falei|disse|sou|favor|certo|media|grande|pequena)\b/.test(t)&&
      !state.products.some(x=>mentioned(x,t,state))&&parts.slice(i+1).some(x=>/\b(?:pix|cartao|dinheiro|retirada|retirar|entrega|comer no local|pagar no local|pagamento no local)\b/.test(norm(x)))){set("customer",p);continue;}
   if(onsite(next)&&/^(?:pago|vou pagar|pagamento|pagar)\s+(?:no|na)\s+(?:estabelecimento|local|retirada|balcao|balc[aã]o)$/.test(t))continue;
   const pay=/^(?:(?:pago|vou pagar|quero pagar|pagarei|pagamento|pagar|pode ser)\s+)?(?:(?:no|na|em|com|via|por)\s+)?(pix|cartao|dinheiro)(?:\s+na\s+(?:entrega|retirada))?(?: mesmo)?$/.exec(t)||/\b(?:pago|vou pagar|quero pagar|pagarei|pagamento|pagar)\s+(?:(?:no|na|em|com|via|por)\s+)?(pix|cartao|dinheiro)\b/.exec(t);
   if(pay)set("method",({pix:"Pix",cartao:"Cartão",dinheiro:"Dinheiro"})[pay[1]]);
   const changeMatch=/(?:troco(?:\s+para)?|para troco)\s*(?:r\$\s*)?(\d{1,3}(?:\.\d{3})*(?:,\d{1,2})?|\d+(?:[,.]\d{1,2})?)/i.exec(p);
   if(changeMatch){const amount=Math.round(Number(changeMatch[1].replace(/\./g,"").replace(",","."))*100);if(Number.isSafeInteger(amount))set("changeFor",amount);}
   if(pay||changeMatch)continue;
   const sizeText=t.replace(/[.!?,]+$/g,"").replace(/,?\s+por favor$/,"").replace(/^(?:quero|prefiro|pode ser|tamanho)\s+/,"").trim();
   const pending=pendingSize(state,next),size=state.pizzaSizes.find(z=>z.active&&(norm(z.name)===sizeText||norm(z.code)===sizeText));
   if(pending&&size&&!seen.has("size")){const item={...pending,size:size.code};catalogItem(state,item);next.items=next.items.map(x=>x===pending?item:x);seen.add("size");changed=true;continue;}
   const repeatedPizza=pizzaRequest(state,t.replace(/^(?:quero pedir|quero mudar para|quero trocar para|mudar para|trocar para|quero|vou querer|me ve|me vê|adiciona|adicione)\s+/i,""));
   if(repeatedPizza?.item){
    const target=next.items.find(item=>state.products.find(p=>p.id===item.product)?.category==="Pizza"&&(item.flavors||[item.product]).length===repeatedPizza.item.flavors.length&&(item.flavors||[item.product]).every((id,index)=>id===repeatedPizza.item.flavors[index]));
    if(target){
     if(target.size!==repeatedPizza.item.size){const updated={...target,size:repeatedPizza.item.size};catalogItem(state,updated);next.items=next.items.map(item=>item===target?updated:item);changed=true;}
     seen.add("pizza");continue;
    }
   }
   if((i===0&&(!next.items.length||next.pendingPizza)||!seen.has("pizza")&&seen.has("drink")&&/^(?:quero|vou querer|adiciona|adicione|mais uma|outra|uma)\b/.test(t))&&!/\b(?:nao|sem|troca|quanto|preco|valor)\b/.test(t)){
    const pizza=pizzaRequest(state,t.replace(/^mais uma pizza/,"adiciona pizza").replace(/^outra pizza/,"adiciona pizza"));if(pizza&&next.items.length<30){next.items.push(pizza.item);next.pendingPizza=false;next.selectedSize="";seen.add("pizza");changed=true;if(pizza.item.size){const line=catalogItem(state,pizza.item);ack.push("Anotei a pizza "+line.name+" — "+br(line.price)+".");}continue;}
   }
   return null;
  }
  if(!changed||!next.items.length)return null;
  if(original.mode&&next.mode!==original.mode&&!seen.has("method")){next.method="";next.pixTiming="";}if(onsite(next)){next.address="";next.zone="";next.changeFor=null;if(next.infoPending?.kind==="deliveryZone")delete next.infoPending;}
  if(next.method!==original.method&&!seen.has("changeFor"))next.changeFor=null;
  if(next.method==="Pix")next.pixTiming=next.mode==="pickup"?"pickup":next.mode==="delivery"?"delivery":"";else next.pixTiming="";
  if(next.mode||next.customer||next.method)next.offered=true;
  next.awaiting="";next.optionsContext=null;
  const finished=finishSelection(state,next);return {...finished,reply:[questionAck,...ack,finished.reply].filter(Boolean).join("\n\n")};
 }catch{return null}
}
// Deterministic repairs are limited to one validated target. A consultation never adds an item.
// Product availability and ingredients are facts; never infer composition from a flavor name.
function questionText(text){
 return norm(text).replace(/^(?:(?:antes(?: disso)?|so (?:uma )?duvida|por favor|me tira uma duvida|rapidinho)[,:!?.\s]+)+/,"").replace(/[?!.,]+$/,"").trim();
}
function ingredientAnswer(product){
 return Array.isArray(product.ingredients) && product.ingredients.length
  ? product.name+" leva "+product.ingredients.join(", ")+"."
  : "A composição de "+product.name+" ainda não está cadastrada, então não vou presumir os ingredientes.";
}
function ingredientTurn(state,c,text){
 const t=questionText(text);
 const pending=c.ingredientQuestion;
 delete c.ingredientQuestion;
 const exact=state.products.find(p=>p.category==="Pizza"&&norm(p.name)===t.replace(/^(?:a |da |de )/,""));
 if(pending&&Date.now()-pending.at<900000&&exact)return {reply:ingredientAnswer(exact)};
 if(!/^(?:(?:e |me diz |me fala )?(?:o que (?:vem|vai|leva)|quais (?:sao )?(?:os )?ingredientes)|(?:essa|esta|ela) (?:vem|vai) com o que)\b/.test(t))return null;
 if(/\b(?:quero |coloca|retira|troca|adiciona|tira)\b/.test(t))return null;
 const explicit=state.products.filter(p=>mentioned(p,t,state));
 if(explicit.length)return {reply:explicit.map(ingredientAnswer).join("\n")};
 const pizzas=c.items.filter(i=>i.flavors?.length);
 const target=pizzas.find(i=>i.lineId&&i.lineId===c.editPizza?.lineId)??(pizzas.length===1?pizzas[0]:null);
 if(target&&/\b(?:nessa|nesta|dessa|desta|ela)\b(?: pizza)?$/.test(t)){
  const flavors=target.flavors.map(id=>state.products.find(p=>p.id===id)).filter(Boolean);
  if(flavors.length)return {reply:flavors.map(ingredientAnswer).join("\n")};
 }
 c.ingredientQuestion={at:Date.now()};
 return {reply:"De qual sabor você quer saber os ingredientes?",sidePending:true};
}
function catalogFacts(state,text,c=null){
 const t=norm(text).replace(/[?!.,]+$/,"").replace(/\s+/g," ").trim().replace(/^(?:(?:oi|ola|opa|ah entendi|entendi|beleza|certo)[,! .]+)+/,"").replace(/^mas\s+/,"").replace(/^(?:vc|vcs|voce)\s+/,"voces ");
 const composition=/\b(?:ingredientes?|composicao|o que vem|que vem|o que leva|que leva)\b/.test(t)&&/^(?:qual|quais|o que|que|como|tem|me (?:diz|diga|fala|fale|informa))\b/.test(t);
 const availability=/^(?:tem|voces tem|vcs tem|vende[m]?|ainda tem|esta disponivel|tem disponivel|tem em estoque)\b/.test(t);
 // Answer only explicit read-only queries; no sale or cart mutation is implied.
 const half=/\b(?:meio a meio|dois sabores|2 sabores)\b/.test(t);
 if(!composition&&!availability&&!half)return null;
 if(/\b(?:quero|adiciona|troca|tira|pedir|comprar|pix|cartao|dinheiro|entrega|delivery|retirada|horario|frete|taxa)\b/.test(t))return null;
 if(half&&(/^(?:tem|voces tem|fazem|voces fazem|da para|pode|quanto|qual|como)\b/.test(t)||/\bquanto (?:fica|custa|sai|da|e)$/.test(t))&&!/\b(?:trocar|adicionar|colocar|confirmar)\b/.test(t)){
  const sizes=state.pizzaSizes.filter(z=>z.active&&z.maxFlavors>=2);
  const named=sizeOf(state,t),flavors=state.products.filter(p=>available(p)&&p.category==="Pizza"&&mentioned(p,t,state));
  const target=named.length===1?named[0]:null;
  if(target&&!sizes.some(z=>z.code===target.code))return "O tamanho "+target.name+" não aceita dois sabores. "+(sizes.length?"Temos meio a meio em "+sizes.map(z=>z.name).join(", ")+".":"Não temos tamanho cadastrado para dois sabores.");
  if(target&&flavors.length===2){try{const line=catalogItem(state,{product:flavors[0].id,flavors:flavors.map(p=>p.id),size:target.code,qty:1,extras:[],note:""});return "Fazemos "+target.name.toLowerCase()+" meio a meio de "+flavors.map(p=>p.name).join(" e ")+" por "+br(line.price)+". Quer pedir essa combinação?";}catch{return "Essa combinação não está disponível nesse tamanho. Posso mostrar outras opções."}}
  if(target&&!flavors.length){const prices=state.products.filter(p=>available(p)&&p.category==="Pizza"&&p.prices?.[target.code]>0).map(p=>p.prices[target.code]);if(prices.length>=2)return "Fazemos pizza "+target.name.toLowerCase()+" meio a meio. Os preços individuais dos sabores vão de "+br(Math.min(...prices))+" a "+br(Math.max(...prices))+"; o preço da combinação depende dos sabores escolhidos. Quais você prefere?";}
  if(!target&&!flavors.length&&sizes.length)return "Fazemos pizza meio a meio nos tamanhos "+sizes.map(z=>z.name).join(", ")+". Qual tamanho e sabores você quer consultar?";
 }
 if(/\b(?:preco|valor)\b/.test(t))return null;
 const found=state.products.filter(p=>mentioned(p,t,state));
 if(found.length===1){
  const p=found[0];
  if(composition)return Array.isArray(p.ingredients)&&p.ingredients.length?"Ingredientes cadastrados de "+p.name+": "+p.ingredients.join(", ")+".":"A composição de "+p.name+" ainda não está cadastrada, então não vou presumir os ingredientes.";
  if(!p.active)return p.name+" não está disponível no cardápio no momento.";
  if(!available(p))return p.name+" está sem estoque no momento.";
  if(p.category==="Pizza"&&!state.pizzaSizes.some(z=>z.active&&p.prices?.[z.code]>0))return p.name+" não tem tamanho disponível no momento.";
  return "Sim, temos "+p.name+" disponível.";
 }
 if(availability&&found.length>1&&!composition){
  const enabled=found.filter(p=>available(p)&&(p.category!=="Pizza"||state.pizzaSizes.some(z=>z.active&&p.prices?.[z.code]>0)));
  const disabled=found.filter(p=>!enabled.includes(p));
  let reply=(enabled.length?"Temos "+enabled.map(p=>p.name).join(" e ")+" disponíveis.":"")+ (disabled.length?" "+disabled.map(p=>p.name).join(" e ")+" não está disponível agora.":"");
  if(/\b(?:meio a meio|metade)\b/.test(t)&&enabled.length>=2&&enabled.every(p=>p.category==="Pizza")){
   const sizes=state.pizzaSizes.filter(z=>z.active&&z.maxFlavors>=enabled.length&&enabled.every(p=>p.prices?.[z.code]>0));
   reply+=" "+(sizes.length?"Pode combinar esses sabores em uma pizza "+sizes.map(z=>z.name.toLowerCase()).join(", ")+". Qual tamanho você prefere?":"Essa combinação não está disponível nos tamanhos cadastrados.");
  }
  return reply.trim();
 }
 if(availability&&/\bpizza de (?!tamanho\b)[a-z][a-z ]+$/.test(t)&&!found.length)return "Não encontrei esse sabor no cardápio. Posso mostrar as opções disponíveis.";
 if(composition&&/\bpizzas?\b/.test(t))return "De qual sabor você gostaria de saber os ingredientes?";
 return null;
}
// Product characteristics are facts, not checkout commands. No inferred slice counts.
function characteristicQuery(state,c,text){
 const t=questionText(text).replace(/[?!.,]+$/,"").replace(/\s+/g," ").trim().replace(/^(?:(?:oi|ola|opa|ah entendi|entendi|cara|beleza|certo)[,! .]+)+/,"").replace(/^(?:(?:eu )?(?:so )?(?:preciso|gostaria de) saber )/,"quero saber ");
 if(/^(?:(?:eu )?(?:quero|queria|vou querer|adiciona|coloca|troca|muda|retira|tira)\b)/.test(t)&&!/\b(?:saber|ver|consultar)\b/.test(t))return null;
 const fields=[];
 if(/\b(?:pedacos?|fatias?|cortes?)\b/.test(t))fields.push(["slices","pedaços"]);
 if(/\b(?:serve|servem|pessoas?|comem|porcoes)\b/.test(t)&&!/\bporcao de\b/.test(t))fields.push(["serves","pessoas"]);
 if(/\b(?:diametro|centimetros?|cm|medida|largura)\b/.test(t))fields.push(["diameterCm","cm de diâmetro"]);
 const compare=/\b(?:diferenca|diferencas|comparar|compare|qual (?:e )?a maior|qual (?:e )?a menor)\b/.test(t);
 if(!fields.length&&!compare)return null;
 if(!/^(?:quant[oa]s?|qual|quais|como|a |o |e |tem|vem|serve|pra|para|da |de |me |pode|quero saber|queria saber|qual|diferenca|compare|comparar)/.test(t)&&!t.endsWith("pessoas"))return null;
 const active=state.pizzaSizes.filter(z=>z.active);
 let zs=sizeOf(state,t);
 if(!zs.length&&!compare){
  const pizza=c.items.filter(i=>i.size&&i.flavors?.length);
  const sizes=new Set(c.items.filter(i=>i.flavors?.length).map(i=>i.size));
  const focused=pizza.find(i=>i.lineId&&i.lineId===c.editPizza?.lineId);
  const remembered=c.catalogFocusSize&&Date.now()-Number(c.catalogFocusSize.at||0)<900000?c.catalogFocusSize.code:null;
  const code=focused?.size||c.selectedSize||(sizes.size===1?pizza[0]?.size:null)||(!sizes.size?remembered:null);
  if(code)zs=active.filter(z=>z.code===code);
 }
 if(compare&&!zs.length)zs=active;
 if(!zs.length)return {reply:"De qual tamanho você quer saber "+(fields[0]?.[0]==="slices"?"a quantidade de pedaços":fields[0]?.[0]==="serves"?"quantas pessoas serve":"as características")+"?",sidePending:true,query:fields.map(x=>x[0])};
 if(compare&&!fields.length)fields.push(["slices","pedaços"],["serves","pessoas"],["diameterCm","cm de diâmetro"]);
 const rows=zs.map(z=>{
  const facts=[],missing=[];
  for(const [key,label] of fields){
   if(key==="serves"){
    const min=z.servesMin??z.serves_min,max=z.servesMax??z.serves_max;
    if(Number.isInteger(min)&&Number.isInteger(max)&&min>0&&max>=min)facts.push((min===max?String(min):min+" a "+max)+" "+label);
    else missing.push("quantidade de pessoas");
   }else{
    const n=z[key]??z[key==="diameterCm"?"diameter_cm":key];
    if(Number.isFinite(n)&&n>0)facts.push(n+" "+label);
    else missing.push(key==="slices"?"quantidade de pedaços":"diâmetro");
   }
  }
  if(compare)facts.push("até "+z.maxFlavors+" sabor(es)");
  const label=z.name+" ("+z.code+")";
  return label+": "+(facts.length?facts.join(" · ")+".":"")+(missing.length?(facts.length?" ":"")+"Ainda não temos esse dado cadastrado: "+missing.join(" e ")+". Não vou presumir essa informação.":"");
 });
 return {reply:rows.join("\n")};
}
function pizzaEditLabel(state,i,index){
 return (index+1)+". "+i.flavors.map(id=>state.products.find(p=>p.id===id)?.name||"Sabor").join(" + ")+" · "+(state.pizzaSizes.find(z=>z.code===i.size)?.name||"tamanho pendente");
}
// A request to edit a pizza is separate from a request to add a pizza.
// Resolve explicit changes against the selected pizza, never a beverage's cart index.
function commitLine(state,c,target,next,ack){
 try{
  const draft={...c,items:c.items.map(x=>x===target?next:x),quote:null,awaiting:"",optionsContext:null,lastQuestion:""};
  delete draft.drinkList;
  if(next.size||!next.flavors)catalogItem(state,next);
  else if(!possibleSizes(state,next).length)throw Error("size");
  if(!pendingSize(state,draft))quote(state,draft);
  delete draft.editPizza;
  return {...finishSelection(state,draft,ack),rule:"edit_line_applied"};
 }catch{
  return {cart:c,reply:"Essa combinação não está disponível. Mantive os itens anteriores. Qual outra opção prefere?",repair:true};
 }
}
function adjustPizza(state,c,target,action){
 const product=id=>state.products.find(p=>p.id===id);
 if(action.kind==="flavor"){
  const sub=product(action.to);
  if(!product(action.from)||!sub||!available(sub)||sub.category!=="Pizza"||!target.flavors.includes(action.from))
   return {cart:c,reply:"O sabor ou a pizza mudou. Qual troca deseja fazer?",repair:true};
  if(target.flavors.includes(sub.id))return {cart:c,reply:"Esse sabor já está nessa pizza. Qual outro sabor prefere?",repair:true};
  const flavors=target.flavors.map(id=>id===action.from?sub.id:id);
  return commitLine(state,c,target,{...target,product:flavors[0],flavors},"Troquei "+product(action.from).name+" por "+sub.name+".");
 }
 if(action.kind==="note"){
  const note=[...new Set([...(target.note||"").split("; ").filter(Boolean),action.note])].join("; ");
  return commitLine(state,c,target,{...target,note},"Anotei "+action.note+" nessa pizza.");
 }
 if(action.kind==="border"){
  if(action.id!=null&&(!product(action.id)||!available(product(action.id))||product(action.id).category!=="Adicional"||!/^borda\b/.test(norm(product(action.id).name))))
   return {cart:c,reply:"Essa borda não está disponível agora. Quer manter a pizza como estava?",repair:true};
  if(action.id==null&&!target.extras?.length)return {cart:c,reply:"Essa pizza já está sem borda. Quer alterar mais alguma coisa?",preserveQuestion:true,sidePending:true,rule:"edit_pizza_focus"};
  const extras=action.id==null?[]:[action.id];
  return commitLine(state,c,target,{...target,extras},extras.length?"Incluí "+product(action.id).name+" nessa pizza.":"Retirei a borda dessa pizza.");
 }
 if(action.kind==="size")return commitLine(state,c,target,{...target,size:action.code},"Tamanho atualizado para "+action.name+".");
 return null;
}

// Resolve a selection by intersecting explicit price, volume and product cues.
// Only invoked in a live, displayed beverage selection. No global fuzzy purchases.
function beverageReference(text){
 let t=norm(text).replace(/[.!?]+$/,"").trim();
 // Quantity one is not part of the beverage brand; other quantities stay with the planner.
 t=t.replace(/\b(?:1|uma?)\s+unidades?\b/g,"").replace(/^(?:a\s+)?mais\s+barata,?\s+(?:a\s+)?(?:de\s+)?(?=\d)/,"");
 t=t.replace(/\b(?:para|pra)\s+(?:retirar|retirada|entregar|entrega|buscar|comer no local)\b.*$/,"").replace(/\b(?:meu nome|nome)\s*(?:e|é|:)?\s+.*$/,"").trim();
 // "a mais barata" is a qualifier for an already explicit volume, not a second choice.
 t=t.replace(/(?:,\s*)?(?:(?:e|que\s+e|é|que\s+é)\s+)?(?:a\s+)?mais\s+barata(?:\s+ne)?$/,"").trim();
 t=t.replace(/^(?:vou levar|vou ficar com|fico com|vou de)\s+/,"quero ");
 if(t.includes("?")||/\b(?:nao|sem|troca|troque|tira|retira|cancela|quanto|qual|quais|preco|valor|mais|outra|duas|tres|pizza|entrega|retirada|pagar)\b/.test(t))return null;
 t=t.replace(/^(?:(?:eu )?(?:quero|queria|prefiro|vou querer|pode ser|escolho|me ve|adiciona|adicione|coloca|coloque|acrescenta|acrescente)\s+)?(?:a |o |uma |um |essa |esse |esta |este )?/,"").replace(/\s+entao$/,"");
 const volumeMatches=[...t.matchAll(/(?:^|\s)(\d{1,4})\s*(ml|mililitros?|l|litros?)\b/g)];
 const moneyMatches=[...t.matchAll(/(?:r\$\s*(\d{1,5})(?:[,.](\d{1,2}))?(?![\d,.])\s*(?:reais?)?|(\d{1,5})(?:[,.](\d{1,2}))?\s*reais?\b)/g)];
 if(!volumeMatches.length&&!moneyMatches.length)return null;
 if(volumeMatches.length>1||moneyMatches.length>1)return null;
 const v=volumeMatches[0],m=moneyMatches[0];
 const ml=v?Number(v[1])*(v[2]==="l"||v[2].startsWith("litro")?1000:1):null;
 const price=m?Number(m[1]||m[3])*100+Number((m[2]||m[4]||"").padEnd(2,"0")):null;
 let rest=t.replace(/(?:^|\s)\d{1,4}\s*(?:ml|mililitros?|l|litros?)\b/g," ").replace(/(?:r\$\s*\d{1,5}(?:[,.]\d{1,2})?(?![\d,.])\s*(?:reais?)?|\d{1,5}(?:[,.]\d{1,2})?\s*reais?\b)/g," ");
 rest=rest.replace(/\b(?:por favor|por gentileza|pfv|de|do|da|por|para|a|o|e|um|uma|mesmo|unidade|unidades)\b/g," ").replace(/[,\s]+/g," ").trim();
 return {ml,price,brand:rest.replace(/coca[ -]cola/g,"coca")};
}
function beverageMatches(p,ref){
 const name=norm(p.name).replace(/coca[ -]cola/g,"coca");
 const v=/(\d{1,4})\s*(ml|l|litros?)\b/.exec(name);
 const ml=v?Number(v[1])*(v[2]==="ml"?1:1000):null;
 const brand=name.replace(/\d{1,4}\s*(?:ml|l|litros?)\b/g,"").replace(/\s+/g," ").trim();
 return (ref.ml===null||ref.ml===ml)&&(ref.price===null||ref.price===p.price)&&(!ref.brand||ref.brand===brand);
}
function legacyDrinkReference(state,c,text){
 if(!(c.pendingDrink||c.drinkList)||c.phase==="confirmed"||c.correction||c.editPizza||c.needsReview||c.infoPending)return null;
 const ref=beverageReference(text);if(!ref)return null;
 const options=state.products.filter(p=>available(p)&&p.category==="Bebida"&&/coca/i.test(p.name));
 const current=options.map(p=>({id:p.id,price:p.price}));
 if(c.optionsContext?.kind==="drink"&&!same(current,c.optionsContext.options)){const refreshed={...c,optionsContext:{kind:"drink",options:current}};return {cart:refreshed,reply:"As opções foram atualizadas.\n\n"+drinkMenu(state)};}
 const chosen=options.filter(p=>beverageMatches(p,ref));
 if(chosen.length!==1)return {cart:c,reply:(chosen.length?"Mais de uma opção corresponde. Qual você prefere?":"Não encontrei uma Coca-Cola com esse volume e preço. Confira as opções atuais.")+"\n\n"+drinkMenu(state)};
 const p=chosen[0];const next={...c,items:[...c.items,{product:p.id,qty:1,size:null,note:"",extras:[]}],pendingDrink:false,offered:true,phase:"collect",quote:null,awaiting:"",optionsContext:null};
 if(next.items.length>30)return {cart:c,reply:"Seu carrinho atingiu o limite de itens. Deseja revisar?",repair:true};
 try{if(!pendingSize(state,next))quote(state,next);return finishSelection(state,next,p.name+" adicionada — "+br(p.price)+".");}catch{return {cart:c,reply:"Não consegui validar essa bebida no estoque. Qual outra prefere?",repair:true}}
}
// Resolve portion names from the current catalog, not a hardcoded menu.
const portionKey=t=>norm(t).replace(/[^a-z0-9 ]/g," ").replace(/\s+/g," ").trim().split(" ").map(w=>w.length>3?w.replace(/s$/,""):w).join(" ");
function portionCandidates(state,label){
 const key=portionKey(label);
 if(!key||key.length<3)return [];
 const all=state.products.filter(p=>p.category==="Porção");
 const exact=all.filter(p=>portionKey(p.name)===key);
 if(exact.length)return exact;
 // Whole-word prefix only. A partial name must not override an exact
 // product from a different category.
 if(state.products.some(p=>p.category!=="Porção"&&portionKey(p.name)===key))return [];
 return all.filter(p=>portionKey(p.name).startsWith(key+" "));
}
function portionTurn(state,c,text){
 const t=norm(text).replace(/[.!]+$/,"").replace(/^(?:agora|opa|beleza|blz)[, ]+/,"").replace(/(?:,? (?:por favor|pfv|tbm|tambem|mesmo))$/,"");
 if(t.includes("?")||/\b(?:nao|sem|troca|trocar|tira|retira|remove|cancela|quanto|qual|quais|preco|valor|ingredientes|se|talvez|confirmar|fechar)\b/.test(t))return null;
 const pending=c.portionChoice;
 if(pending)delete c.portionChoice;
 const parsed=/^(?:(eu )?(quero|queria|gostaria de|vou querer|vou pedir|me ve|me manda|adiciona|adicione|coloca|coloque|acrescenta|inclui|manda|mais|e)(?: (?:pedir|comprar|adicionar|acrescentar|incluir|colocar|mais))? )?(?:(um|uma|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez|[1-9]\d?) )?(?:por(?:cao|coes) (?:de )?)?(.+)$/.exec(t);
 if(!parsed)return null;
 const [, ,verb,count,label]=parsed;
 const explicit=!!(verb||count||/^por(?:cao|coes) de /.test(t));
 if(!explicit&&!pending&&!(c.phase==="collect"&&["","upsell","drinkChoice","drink"].includes(c.awaiting)))return null;
 const quantities={um:1,uma:1,dois:2,duas:2,tres:3,quatro:4,cinco:5,seis:6,sete:7,oito:8,nove:9,dez:10};
 let qty=count?(quantities[count]||Number(count)):1;
 let candidates=portionCandidates(state,label);
 const activeChoice=pending&&Number.isFinite(pending.at)&&Date.now()-pending.at>=0&&Date.now()-pending.at<900000&&Array.isArray(pending.options);
 if(pending&&!activeChoice&&!explicit&&(candidates.length||/^(?:a |o )?(?:[1-9]\d?|primeir[ao]|segund[ao]|terceir[ao]|quart[ao]|quint[ao])$/.test(t)))return {cart:c,reply:"A lista de porções expirou. Informe novamente a porção e a quantidade.",repair:true,preserveQuestion:true,sidePending:true};
 if(activeChoice&&!explicit){
  const n=/^(?:a |o )?([1-9]\d?|primeir[ao]|segund[ao]|terceir[ao]|quart[ao]|quint[ao])$/.exec(t);
  const listed=pending.options.map(o=>state.products.find(p=>p.id===o.id&&available(p)&&p.category==="Porção"&&p.price===o.price));
  if(listed.some(p=>!p))return {cart:c,reply:"As opções de porção mudaram. Informe novamente qual porção deseja pedir.",repair:true,preserveQuestion:true,sidePending:true};
  if(n){const pos=/^\d+$/.test(n[1])?Number(n[1])-1:["primeir","segund","terceir","quart","quint"].findIndex(x=>n[1].startsWith(x));candidates=listed[pos]?[listed[pos]]:[];if(!candidates.length){c.portionChoice=pending;return {cart:c,reply:"Essa opção não está na lista. Qual porção você prefere?",repair:true,preserveQuestion:true,sidePending:true};}}
  else candidates=candidates.filter(p=>listed.some(x=>x.id===p.id));
  if(candidates.length)qty=pending.qty;
 }
 if(!candidates.length)return null;
 const options=candidates.filter(available);
 if(candidates.length>1){
  if(!options.length)return {cart:c,reply:"Essas porções não estão disponíveis agora. Quer consultar outras opções?",catalogAnswer:true,preserveQuestion:true,sidePending:true};
  c.portionChoice={at:Date.now(),qty,options:options.map(p=>({id:p.id,price:p.price}))};
  if(c.phase==="review"){c.phase="collect";c.quote=null;c.awaiting="";}
  return {cart:c,reply:"Qual porção você prefere?\n"+options.map((p,i)=>(i+1)+". "+p.name+" — "+br(p.price)).join("\n"),catalogAnswer:true,preserveQuestion:true,sidePending:true,rule:"portion_options"};
 }
 const p=candidates[0];
 if(!available(p))return {cart:c,reply:p.name+" não está disponível no momento. Quer escolher outra porção?",catalogAnswer:true,preserveQuestion:true,sidePending:true};
 if(!Number.isSafeInteger(qty)||qty<1||qty>99||c.items.length>=30)return {cart:c,reply:"Não consegui validar essa quantidade. Quantas porções você deseja?",repair:true,preserveQuestion:true,sidePending:true};
 const item={product:p.id,size:null,note:"",qty,extras:[]};
 const draft={...c,items:[...c.items,item],awaiting:"",optionsContext:c.pendingDrink?c.optionsContext:null};
 try{
  catalogItem(state,item);
  if(!pendingSize(state,draft))quote(state,draft);
  else if(p.stock!==null&&draft.items.filter(i=>i.product===p.id).reduce((n,i)=>n+i.qty,0)>p.stock)throw Error("stock");
  const result=finishSelection(state,draft,"Acrescentei "+qty+"× "+p.name+" — "+br(p.price*qty)+".");
  return {...result,rule:"portion_added"};
 }catch{return {cart:c,reply:"Não consegui validar essa quantidade de "+p.name+". Quer escolher outra quantidade?",repair:true,preserveQuestion:true,sidePending:true}}
}
function drinkSelection(state,c,t){
 t=t.replace(/^(?:vou levar|vou ficar com|fico com)\s+/,"quero ");
 const drinks=state.products.filter(p=>p.category==="Bebida"&&available(p));
 const pending=c.drinkList&&Date.now()-c.drinkList.at<900000?c.drinkList:null;
 const inquiryText=normalizeBR(t.replace(/[?!.,]+$/,"").trim().replace(/^(?:sim|claro|quero sim|pode ser|beleza|ok)[, ]+/,"")).replace(/\s+(?:ai|por favor)$/,"");
 const explicitInquiry=/^(?:(?:quais|que) (?:as )?(?:bebidas|refrigerantes|refris|opcoes de bebidas)(?: (?:voces )?tem| disponiveis)?|(?:(?:voces )?tem|mostra|me mostra) (?:bebidas?|refrigerantes?|refris?))$/.test(inquiryText);
 const contextualInquiry=(c.awaiting==="upsell"||c.awaiting==="drinkChoice"||!!pending)&&/^(?:quais(?: (?:as |sao as )?opcoes)?(?: (?:voces )?tem)?|que(?: (?:as |sao as )?opcoes)?(?: (?:voces )?tem)?|qual(?: (?:as |sao as )?opcoes)?(?: (?:voces )?tem)?|(?:me )?(?:fala|fale|mostra|mostre|diz|diga|manda|mande)(?: (?:quais|o que)(?: (?:voces )?tem)?)?|o que (?:voces )?tem|tem (?:coca|bebida|refrigerante)|quais sao)$/.test(inquiryText);
 const exchange=/^(?:agora )?(?:quero |pode )?(?:mudar|trocar|alterar|muda|troca) (?:a |o )?(refri|refrigerante|bebida|coca|guarana)$/.exec(t);
 const targets=c.items.filter(i=>state.products.some(p=>p.id===i.product&&p.category==="Bebida"&&(!exchange||!["coca","guarana"].includes(exchange[1])||norm(p.name).includes(exchange[1]))));
 if(exchange&&targets.length!==1)return {cart:c,reply:targets.length?"Qual bebida deseja trocar? Informe o nome e o volume.":"Não encontrei essa bebida no pedido.",repair:true};
 const replaceId=exchange?targets[0].lineId:pending?.replaceId;
 if(replaceId)t=t.replace(/^(?:troca|trocar|muda) (?:por|para) /,"");
 const sodas=/\b(?:refri|refris|refrigerantes?)\b/.test(t)||pending?.sodas&&!/\bbebidas?\b/.test(t);
 const all=sodas?drinks.filter(p=>/coca|guarana|fanta|sprite|pepsi|refrigerante|soda|schweppes|kuat|sukita/i.test(norm(p.name))):drinks;
 const accept=c.awaiting==="upsell"&&/^(?:sim(?:[, ]+(?:quero|por favor|pode|obrigad[oa]))?|quero(?: sim)?|pode(?: sim)?|claro|com certeza|isso|gostaria(?: sim)?)$/.test(t);
 const ask=/^(?:(?:eu )?(?:quero|queria|gostaria de|vou querer|pode|me ve|coloca|adiciona|manda)(?: (?:adicionar|acrescentar|incluir|pedir|colocar))? (?:um |uma |algum |alguma |mais um |mais uma )?(?:refri|refrigerante|bebida)s?|(?:mais um|mais uma|adicionar|acrescentar|inclua|adicione|acrescenta)(?: uma| alguma)? (?:refri|refrigerante|bebida)s?|quais (?:refrigerantes|refris|bebidas) (?:tem|voces tem))$/.test(t.replace(/\?+$/,""));
 const wants=accept||ask&&!/^(?:quais|qual)\b/.test(t)||contextualInquiry&&c.awaiting==="upsell";
 const choose=(ps,lead)=>{
  c.drinkList={at:Date.now(),sodas,replaceId,options:ps.map(p=>({id:p.id,price:p.price}))};
  c.phase="collect";c.quote=null;c.awaiting="drinkChoice";if(wants)c.offered=true;
  return {cart:c,reply:[lead,...ps.map((p,i)=>(i+1)+". "+p.name+" — "+br(p.price))].join("\n"),preserveQuestion:true,sidePending:true,catalogAnswer:true,rule:"drink_options"};
 };
 const brandQuery=/^(?:(?:voces )?tem|(?:voces )?vendem) (coca(?:[ -]cola)?|guarana|agua)(?: (?:gelada|gelado))?$/.exec(inquiryText);
 if(brandQuery&&!exchange){const brand=brandQuery[1].split(/[ -]/)[0];const matches=drinks.filter(p=>norm(p.name).split(/[ -]/)[0]===brand);if(matches.length)return choose(matches,"Temos estas opções:");return {cart:c,reply:"Não temos essa bebida disponível no momento.",preserveQuestion:true,catalogAnswer:true};}
 if(exchange||accept||ask||contextualInquiry||explicitInquiry){
  if(!all.length){if(wants){delete c.drinkList;c.offered=true;c.pendingDrink=false;return finishSelection(state,c,"Não há bebidas disponíveis agora.");}return {cart:c,reply:"Não há bebidas disponíveis agora.",preserveQuestion:true};}
  return choose(all,replaceId?"Por qual bebida deseja trocar?":"Qual bebida você prefere?");
 }
 if(t.includes("?"))return null;
 if(pending&&/^(?:sim|sim por favor|sim, por favor|quero|pode|isso|claro|ok|beleza|certo)$/.test(t)){
  const listed=pending.options.map(o=>drinks.find(p=>p.id===o.id&&p.price===o.price)).filter(Boolean);
  if(listed.length!==pending.options.length)return choose(all,"As opções foram atualizadas. Qual bebida você prefere?");
  if(!listed.length){delete c.drinkList;c.offered=true;return finishSelection(state,c,"Não há bebidas disponíveis agora.");}
  const count=(Number(pending.clarifications)||0)+1;
  if(count>=3){return {cart:{...c,drinkList:undefined,awaiting:"drink",phase:"collect",quote:null},reply:"Ainda não consegui identificar a bebida. Pode me dizer o nome e o volume? Se preferir, seguimos sem bebida.",handoff:false,repair:true};}
  c.drinkList={...pending,clarifications:count};
  return {cart:c,reply:count===1?"Qual delas você quer? Pode mandar o nome ou o número da opção.":"Ainda não acrescentei nenhuma bebida. Escreva, por exemplo, "+listed[0].name+" ou diga que prefere ficar sem bebida.",preserveQuestion:true,sidePending:true,rule:"drink_options"};
 }
 if(pending&&/^(?:nao|nenhuma|sem bebida|deixa pra la|nao quero (?:mais )?(?:nenhuma |a )?bebida|dispenso a bebida)$/.test(t)){
  delete c.drinkList;c.pendingDrink=false;c.offered=true;
  return finishSelection(state,c,"Tudo bem, não acrescentei bebida.");
 }
 const m=/^(?:(?:e |mais )?(?:quero |me ve |adiciona |coloca |manda )?(?:um |uma |a |o |1 )?)(.+)$/.exec(t);
 if(!m)return null;
 if(pending&&!all.length)return {cart:c,reply:"Não há opções disponíveis agora.",preserveQuestion:true};
 const key=s=>norm(s).replace(/coca[ -]cola/g,"coca").replace(/\bde\b/g,"").replace(/\blitros?\b/g,"l").replace(/\s+/g,"");
 const ordinal=pending&&/^(?:a |o )?(primeir[ao]|segund[ao]|terceir[ao]|quart[ao]|quint[ao]|[1-9]\d?)$/.exec(t);
 let ps=all.filter(p=>[key(p.name),key(p.name).replace(/\d+(ml|l)$/,"")].includes(key(m[1])));
 // A short brand/product prefix such as "água" may refer to Água mineral.
 // If the catalog has several variants, keep all options and ask which one.
 if(!ps.length&&/^[a-z]{4,}$/.test(norm(m[1]))){
  ps=all.filter(p=>norm(p.name).split(/[ -]/)[0]===norm(m[1]));
 }
 if(pending){
  const listed=pending.options.map(o=>drinks.find(p=>p.id===o.id&&p.price===o.price)).filter(Boolean);
  const statedPrice=/\b(?:por|de)\s*(?:r\$\s*)?(\d{1,5})(?:[,.](\d{1,2}))?\s*(?:reais?)?\b/.exec(t);
  if(statedPrice){
   const cents=Number(statedPrice[1])*100+Number((statedPrice[2]||"").padEnd(2,"0")||0);
   const brandListed=/\bcoca(?:[ -]cola)?\b/.test(norm(t))?listed.filter(p=>/coca/i.test(p.name)):listed;
   const byPrice=brandListed.filter(p=>p.price===cents);
   if(byPrice.length===1)ps=byPrice;
   else if(byPrice.length>1)return choose(byPrice,"Encontrei mais de uma bebida nesse preço. Qual apresentação você prefere?");
  }
  const barePrice=/^(?:(?:quero|prefiro|pode ser) )?(?:a |o )?de (\d{1,5})(?:[,.](\d{1,2}))?$/.exec(t);
  if(barePrice&&listed.length!==pending.options.length)return choose(all,"As opções foram atualizadas. Qual bebida você prefere?");
  const matchesBare=barePrice&&!barePrice[2]?listed.filter(p=>p.price===Number(barePrice[1])*100||new RegExp("\\b"+barePrice[1]+"\\s*(?:ml|l)\\b","i").test(p.name)):[];
  if(barePrice&&matchesBare.length>1)return choose(matchesBare,"Há mais de uma opção com essa referência. Qual você prefere?");
  const volumeOnly=barePrice&&matchesBare.length===1&&matchesBare[0].price!==Number(barePrice[1])*100?matchesBare[0]:null;
  const ref=volumeOnly?null:beverageReference(barePrice?"de "+barePrice[1]+(barePrice[2]?","+barePrice[2]:"")+" reais":t);
  if(volumeOnly)ps=[volumeOnly];
  if(ref){
   if(listed.length!==pending.options.length)return choose(all,"As opções foram atualizadas. Qual bebida você prefere?");
   ps=listed.filter(p=>beverageMatches(p,ref));
   if(ps.length!==1)return choose(ps.length?ps:listed,ps.length?"Mais de uma opção corresponde. Qual você prefere?":"Não encontrei uma bebida com esse volume e preço entre as opções. Qual prefere?");
  }
  const volume=!ref&&/^(?:(?:a|o) )?(?:de )?(\d+)\s*(ml|l|litros?)$/.exec(t);
  if(volume){
   if(listed.length!==pending.options.length)return choose(all,"As opções foram atualizadas. Qual bebida você prefere?");
   const suffix=volume[1]+(volume[2]==="ml"?"ml":"l");ps=listed.filter(p=>key(p.name).endsWith(suffix));
   if(ps.length!==1)return choose(ps.length?ps:listed,ps.length?"Qual bebida desse volume você prefere?":"Não temos uma bebida desse volume entre as opções. Qual prefere?");
  }
  if(ps.length===1&&pending.options.some(o=>o.id===ps[0].id&&o.price!==ps[0].price))return choose(all,"As opções foram atualizadas. Qual bebida você prefere?");
 }
 if(pending&&/^(?:(?:quero|prefiro|pode ser) )?(?:a |o )?(?:mais barat[ao]|mais car[ao]|ultim[ao])$/.test(t)){
  const listed=pending.options.map(o=>drinks.find(p=>p.id===o.id&&p.price===o.price)).filter(Boolean);
  if(listed.length!==pending.options.length||!listed.length)return choose(all,"Confira as opções atuais. Qual prefere?");
  if(/ultim[ao]$/.test(t))ps=listed.slice(-1);
  else {const price=(/barat[ao]$/.test(t)?Math.min:Math.max)(...listed.map(p=>p.price));ps=listed.filter(p=>p.price===price);}
 }
 if(pending&&pending.options.some(o=>!drinks.some(p=>p.id===o.id&&p.price===o.price)))return choose(all,"As opções foram atualizadas. Qual bebida você prefere?");
 if(ordinal){
  const k=ordinal[1],index=["primeir","segund","terceir","quart","quint"].findIndex(s=>k.startsWith(s));
  const ref=pending.options[index<0?Number(k)-1:index];
  const current=all.find(p=>p.id===ref?.id);
  if(!current||current.price!==ref.price)return choose(all,"As opções foram atualizadas. Qual bebida você prefere?");
  ps=[current];
  if(!ps.length)return choose(all,"Confira as opções atuais. Qual delas prefere?");
 }
 if(!ps.length||!pending&&!/^(?:e |mais |quero |me ve |adiciona |coloca |manda |um |uma |1 )/.test(t)&&c.awaiting!=="upsell")return null;
 if(!pending&&/^coca/i.test(norm(ps[0].name))&&!/^adiciona /.test(t))return null; // keep existing Coke combo/volume rules
 if(ps.length>1)return choose(ps,"Qual apresentação prefere?");
 if(replaceId){
  const target=targets.find(i=>i.lineId===replaceId);
  if(!target)return {cart:c,reply:"O pedido mudou. Qual bebida quer trocar?",repair:true};
  return commitLine(state,c,target,{...target,product:ps[0].id},"Troquei a bebida por "+ps[0].name+".");
 }
 if(c.items.length>=30)return {cart:c,reply:"O carrinho chegou ao limite de itens. Deseja revisar?",repair:true};
 const p=ps[0],draft={...c,items:[...c.items,{product:p.id,qty:1,size:null,note:"",extras:[]}],offered:true,pendingDrink:false,awaiting:"",optionsContext:null};
 delete draft.drinkList;delete draft.editPizza;
 try{
  if(!pendingSize(state,draft))quote(state,draft);
  return finishSelection(state,draft,"Acrescentei "+p.name+" — "+br(p.price)+".");
 }catch{return {cart:c,reply:"Não consegui validar essa quantidade no estoque. Quer outra bebida?",repair:true}}
}
function drinkChange(state,c,t){
 const match=/^(?:(?:eu )?(?:quero |pode )?)?(troca|trocar|troque|tira|tirar|remove|retira|cancela) (?:a |o )?(.+?)(?: por (?:uma? |a |o )?(.+))?$/.exec(t);
 if(!match||match[1].startsWith("troc")!==!!match[3])return null;
 const key=s=>norm(s).replace(/coca[ -]cola/g,"coca").replace(/\blitros?\b/g,"l").replace(/\s+/g,"");
 const matches=(p,name)=>p?.category==="Bebida"&&[key(p.name),key(p.name).replace(/\d+(?:ml|l)$/,"")].includes(key(name));
 const lines=c.items.filter(i=>matches(state.products.find(p=>p.id===i.product),match[2]));
 if(!lines.length)return null;
 if(lines.length>1)return {cart:c,reply:"Qual bebida quer alterar? Informe o nome e o volume.",repair:true};
 const target=lines[0];
 if(!match[3]){
  if(c.items.length===1)return null;
  const draft={...c,items:c.items.filter(x=>x!==target),quote:null,awaiting:"",offered:true};
  try{return finishSelection(state,draft,"Retirei "+state.products.find(p=>p.id===target.product).name+" do pedido.")}catch{return {cart:c,reply:"Vamos revisar os outros itens antes de retirar a bebida.",repair:true}}
 }
 const ps=state.products.filter(p=>available(p)&&matches(p,match[3]));
 if(!ps.length)return null;
 if(ps.length>1){
  c.drinkList={at:Date.now(),replaceId:target.lineId,options:ps.map(p=>({id:p.id,price:p.price}))};
  c.phase="collect";c.quote=null;c.awaiting="";
  return {cart:c,reply:["Por qual apresentação deseja trocar?",...ps.map((p,i)=>(i+1)+". "+p.name+" — "+br(p.price))].join("\n"),preserveQuestion:true,sidePending:true,rule:"drink_options"};
 }
 return commitLine(state,c,target,{...target,product:ps[0].id},"Troquei a bebida por "+ps[0].name+".");
}
function pizzaEditTurn(state,c,text){
 if(c.phase==="confirmed"||c.correction||c.needsReview||c.infoPending)return null;
 const t=norm(text).replace(/[.!]+$/,"").trim();
 const pizzas=c.items.filter(i=>i.flavors?.length);
 if(!pizzas.length)return null;
 const ordinal=/^(?:(?:a|o|na|no) )?(?:pizza )?(primeira|primeiro|segunda|segundo|terceira|terceiro|quarta|quarto|quinta|quinto|[1-9]\d?)(?:a|ª)?(?: pizza)?$/.exec(t);
 const positions={primeira:0,primeiro:0,segunda:1,segundo:1,terceira:2,terceiro:2,quarta:3,quarto:3,quinta:4,quinto:4};
 const fresh=c.editPizza&&Date.now()-Number(c.editPizza.at||0)<900000?c.editPizza:null;
 const list=()=>["Qual das pizzas você quer alterar?","",...pizzas.map((i,j)=>pizzaEditLabel(state,i,j))].join("\n");
 const remove=/^(?:(?:eu )?(?:quero |pode ))?(?:tirar|tira|retira|retirar|remover|remove|excluir|exclui|cancela|cancelar) (?:a )?(primeira|segunda|terceira|quarta|quinta) pizza$/.exec(t);
 if(remove&&!c.pendingPizza){
  const target=pizzas[positions[remove[1]]];
  if(!target||target.qty!==1)return {cart:c,reply:"Preciso conferir qual pizza retirar e a quantidade. Pode especificar?",repair:true};
  const items=c.items.filter(i=>i!==target);
  if(!items.length)return {cart:empty(),reply:"Retirei a única pizza. O carrinho ficou vazio. O que deseja pedir?"};
  const draft={...c,items,quote:null,awaiting:"",optionsContext:null};
  delete draft.editPizza;delete draft.drinkList;
  try{return finishSelection(state,draft,"Retirei a "+remove[1]+" pizza. Mantive os demais itens.")}catch{return {cart:c,reply:"Precisamos revisar o pedido antes de retirar a pizza.",repair:true}}
 }
 const direct=/^(?:(?:eu )?(?:quero |queria |pode ))?(?:mexer|alterar|mudar|editar|corrigir|trocar|troca|troque|muda|altera)(?: na| a)? (primeira|segunda|terceira|quarta|quinta)(?: pizza)?(?: por (.+))?$/.exec(t);
 if(direct&&!c.pendingPizza){
  const target=pizzas[positions[direct[1]]];
  c.phase="collect";c.quote=null;c.awaiting="";
  if(!target){c.editPizza={ids:pizzas.map(i=>i.lineId),at:Date.now()};return {cart:c,reply:list(),preserveQuestion:true,sidePending:true}}
  c.editPizza={lineId:target.lineId,at:Date.now()};
  if(direct[2])return applyFocusedPizzaEdit(state,c,target,direct[2]);
  return {cart:c,reply:"Certo, "+pizzaEditLabel(state,target,positions[direct[1]])+". O que deseja alterar nela?",preserveQuestion:true,sidePending:true,rule:"edit_pizza_focus"};
 }
 const focused=fresh?.lineId&&pizzas.find(i=>i.lineId===fresh.lineId);
 const hold=reply=>({cart:c,reply,preserveQuestion:true,sidePending:true,rule:"edit_pizza_focus"});
 if(fresh&&/^(?:deixa como (?:ta|esta)|deixa pra la|cancela a (?:troca|alteracao)|nao muda nada)$/.test(t)){
  delete c.editPizza;return finishSelection(state,c,"Mantive as pizzas como estavam.");
 }
 if(focused&&fresh.swap){
  const options=focused.flavors.map(id=>state.products.find(p=>p.id===id)).filter(Boolean);
  const chosen=options.filter(p=>norm(p.name)===t.replace(/^(?:a |o |a metade de |a de |tira a |troca a )/,""));
  if(chosen.length===1&&same(fresh.swap.ids,focused.flavors)){
   const action={kind:"flavor",from:chosen[0].id,to:fresh.swap.to};
   delete c.editPizza.swap;
   return adjustPizza(state,c,focused,action);
  }
  if(ordinal||yes(t))return hold("Qual sabor deseja tirar: "+options.map(p=>p.name).join(" ou ")+"?");
 }
 if(focused&&!fresh.swap&&!fresh.borderOptions&&!t.includes("?")&&state.products.some(p=>p.category==="Pizza"&&norm(p.name)===t))
  return applyFocusedPizzaEdit(state,c,focused,t);
 const suffix=/^(.+) na (primeira|segunda|terceira|quarta|quinta)(?: pizza)?$/.exec(t);
 const position=/^(?:na|a|da) (primeira|segunda|terceira|quarta|quinta)(?: pizza)?[, ]+(.+)$/.exec(t);
 const change=position?position[2]:suffix?suffix[1]:t;
 const specified=position?.[1]||suffix?.[2];
 const askBorder=/^(?:(?:quero |pode )?(?:coloca|colocar|adiciona|adicionar|inclui|incluir|poe|bota|acrescenta|com) )?(?:uma |a )?borda(?: recheada)?$/.test(change);
 const askNote=/^(?:tem como|pode|da pra) (?:tirar|remover) (?:a |o )?(cebola|azeitona|tomate|alho|pimentao|bacon|milho|ervilha|pimenta|queijo|presunto|catupiry|molho) da (primeira|segunda|terceira|quarta|quinta)(?: pizza)?\?$/.exec(t);
 if(askNote){
  const target=pizzas[positions[askNote[2]]];
  if(!target)return hold("Não encontrei essa posição no pedido. "+list());
  c.phase="collect";c.quote=null;c.awaiting="";
  c.editPizza={lineId:target.lineId,at:Date.now(),noteProposal:"sem "+askNote[1]};
  return hold("Posso registrar a observação “sem "+askNote[1]+"” na "+askNote[2]+" pizza. Quer que eu anote?");
 }
 if(focused&&fresh.noteProposal&&/^(?:sim|pode|pode sim|pode anotar|nao)$/.test(t)){
  if(t==="nao"){delete c.editPizza;return finishSelection(state,c,"Mantive a pizza como estava.")}
  return adjustPizza(state,c,focused,{kind:"note",note:fresh.noteProposal});
 }
 if(askBorder||focused&&fresh.borderOptions){
  const target=specified?pizzas[positions[specified]]:focused||(!fresh?.ids&&pizzas.length===1?pizzas[0]:null);
  const bs=state.products.filter(p=>available(p)&&p.category==="Adicional"&&/^borda\b/.test(norm(p.name)));
  if(!bs.length)return hold("Não temos bordas disponíveis agora.");
  if(askBorder){
   c.phase="collect";c.quote=null;c.awaiting="";
   if(!target){c.editPizza={ids:pizzas.map(i=>i.lineId),at:Date.now(),askBorder:true};return hold(list())}
   c.editPizza={lineId:target.lineId,at:Date.now(),borderOptions:bs.map(p=>({id:p.id,price:p.price}))};
   return hold(["Qual borda prefere?",...bs.map((p,i)=>(i+1)+". "+p.name+" — "+br(p.price))].join("\n"));
  }
  const ref=ordinal&&fresh.borderOptions[positions[ordinal[1]]??Number(ordinal[1])-1];
  const eligible=bs.filter(p=>ref?p.id===ref.id:[norm(p.name),norm(p.name).replace(/^borda(?: recheada)?(?: de| com)? /,"")].includes(t));
  if(eligible.length===1&&fresh.borderOptions.some(o=>o.id===eligible[0].id&&o.price===eligible[0].price))
   return adjustPizza(state,c,focused,{kind:"border",id:eligible[0].id});
  if(ordinal||eligible.length)return pizzaEditTurn(state,c,"coloca borda");
 }
 const noteRequest=/^sem (?:cebola|azeitona|tomate|oregano|alho|pimentao|bacon|milho|ervilha|pimenta|queijo|presunto|catupiry|molho)$/.test(change);
 const border=/^(?:(?:quero |pode )?(?:coloca|colocar|adiciona|adicionar|inclui|incluir|poe|bota|acrescenta|com) )?(?:uma |a )?borda(?: recheada)?(?: de| com)? (.+)$/.exec(change);
 const resize=/^(?:muda|mudar|troca|trocar|altera|alterar)(?: o tamanho| ela)? (?:para|pra) (?:uma |a )?([a-z]+)$/.exec(change);
 const zs=state.pizzaSizes.filter(z=>z.active&&[norm(z.name),norm(z.code)].includes(resize?.[1]));
 let action=null;
 if(noteRequest&&!position&&(suffix||focused||pizzas.length>1))action={kind:"note",note:change};
 if(border){
  const bs=state.products.filter(p=>available(p)&&p.category==="Adicional"&&/^borda\b/.test(norm(p.name))&&norm(p.name).replace(/^borda(?: recheada)?(?: de| com)? /,"")===border[1]);
  if(bs.length===1)action={kind:"border",id:bs[0].id};
 }
 if(/^(?:sem borda|tira a borda|retira a borda)$/.test(change))action={kind:"border",id:null};
 if(zs.length===1)action={kind:"size",code:zs[0].code,name:zs[0].name};
 const swap=/^(?:troca|troque|muda|substitui) (?:a |o |a metade de )?(.+?) (?:por|pra|para) (?:a |o )?(.+)$/.exec(change);
 if(swap){
  const flavors=name=>state.products.filter(p=>p.category==="Pizza"&&available(p)&&norm(p.name)===name);
  const from=flavors(swap[1]),to=flavors(swap[2]);
  if(from.length===1&&to.length===1)action={kind:"flavor",from:from[0].id,to:to[0].id};
 }
 if(action){
  const candidates=pizzas.filter(i=>action.kind!=="flavor"||i.flavors.includes(action.from));
  const target=specified?pizzas[positions[specified]]:focused||(!fresh?.ids&&candidates.length===1?candidates[0]:null);
  if(specified&&!target)return hold("Não encontrei essa posição no pedido. "+list());
  if(target)return adjustPizza(state,c,target,action);
  c.phase="collect";c.quote=null;c.awaiting="";
  c.editPizza={at:Date.now(),ids:pizzas.map(i=>i.lineId),action};
  return hold(list());
 }
 const vague=/^(?:(?:eu )?(?:quero|queria|gostaria de|vou|posso|pode) )?(?:mexer|mudar|alterar|editar|corrigir|trocar)(?: (?:n[ao]|a|o|de))? (?:uma |a |o )?(?:pizza|sabor|sabores)(?: que (?:eu )?(?:(?:tinha |havia )?(?:pedi|falei|disse|pedido|falado|mencionado)))?$/.test(t);
 const replaceWhole=/^(?:(?:quero|queria|pode) )?(?:troca|trocar|troque|muda|mudar|mude|substitui|substituir|substitua)(?: (?:a |o )?(?:pizza|sabor))? (?:por|pra|para) (?:uma |a )?(?:pizza de )?(.+)$/.exec(t);
 if(replaceWhole&&state.products.some(p=>p.category==="Bebida"&&norm(p.name).replace(/\s+\d+\s*(?:ml|l)$/,"")===replaceWhole[1]))
  return hold("Qual bebida quer trocar? Diga, por exemplo, “troca a Coca por Guaraná”.");
 if(vague||replaceWhole){
  c.phase="collect";c.quote=null;if(c.awaiting==="review"){c.awaiting="";c.lastQuestion="";}
  const target=fresh?.lineId?pizzas.find(i=>i.lineId===fresh.lineId):pizzas.length===1?pizzas[0]:null;
  if(!target){
   c.editPizza={at:Date.now(),ids:pizzas.map(i=>i.lineId),requested:replaceWhole?.[1]||null};
   return {cart:c,reply:list(),preserveQuestion:true,sidePending:true,rule:"choose_edit_pizza"};
  }
  c.editPizza={at:Date.now(),lineId:target.lineId};
  if(!replaceWhole)return {cart:c,reply:"Você quer alterar o quê na pizza "+pizzaEditLabel(state,target,pizzas.indexOf(target)).replace(/^\d+\.\s*/,"")+"?",preserveQuestion:true,sidePending:true,rule:"edit_pizza_focus"};
  return applyFocusedPizzaEdit(state,c,target,replaceWhole[1]);
 }
 if(fresh&&ordinal&&!fresh.lineId){
  const index=positions[ordinal[1]]??Number(ordinal[1])-1;
  if(!same(fresh.ids,pizzas.map(i=>i.lineId))||!pizzas[index]){delete c.editPizza;return {cart:c,reply:list(),preserveQuestion:true,sidePending:true,rule:"choose_edit_pizza"};}
  const target=pizzas[index];
  c.editPizza={at:Date.now(),lineId:target.lineId};
  if(fresh.askBorder)return pizzaEditTurn(state,c,"coloca borda");
  if(fresh.action)return adjustPizza(state,c,target,fresh.action)||hold("Qual alteração você deseja fazer?");
  if(fresh.requested)return applyFocusedPizzaEdit(state,c,target,fresh.requested);
  return {cart:c,reply:"Certo, a pizza "+pizzaEditLabel(state,target,index).replace(/^\d+\.\s*/,"")+". O que deseja alterar nela?",preserveQuestion:true,sidePending:true,rule:"edit_pizza_focus"};
 }
 if(fresh?.lineId&&/^(?:sem borda|sem cebola|sem azeitona|sem tomate)$/.test(t)){
  const target=pizzas.find(i=>i.lineId===fresh.lineId);
  if(!target)return null;
  const next={...target,...(t==="sem borda"?{extras:[]}:{note:[...new Set([...(target.note||"").split("; ").filter(Boolean),t])].join("; ")})};
  try{catalogItem(state,next);c.items=c.items.map(i=>i===target?next:i);delete c.editPizza;return {...finishSelection(state,c,"Alterei somente essa pizza."),rule:"edit_pizza_applied"}}catch{return {cart:c,reply:"Não consegui validar essa alteração. Qual informação deseja ajustar?",preserveQuestion:true,sidePending:true}}
 }
 return null;
}
function applyFocusedPizzaEdit(state,c,target,name){
 const matches=state.products.filter(p=>p.category==="Pizza"&&available(p)&&norm(p.name)===norm(name));
 if(matches.length!==1)return {cart:c,reply:"Qual sabor cadastrado deseja colocar nessa pizza?",preserveQuestion:true,sidePending:true,rule:"edit_pizza_focus"};
 if(target.flavors.some(id=>!state.products.find(p=>p.id===id)))return {cart:c,reply:"O cardápio mudou. Vamos revisar os sabores dessa pizza?",repair:true};
 if(target.flavors.length>1){c.editPizza.swap={ids:[...target.flavors],to:matches[0].id};return {cart:c,reply:"Essa pizza tem "+target.flavors.map(id=>state.products.find(p=>p.id===id)?.name).join(" e ")+". Qual desses sabores você quer substituir por "+matches[0].name+"?",preserveQuestion:true,sidePending:true,rule:"edit_pizza_focus"};}
 const item={...target,product:matches[0].id,flavors:[matches[0].id]};
 try{if(item.size)catalogItem(state,item);else if(!possibleSizes(state,item).length)throw Error("Tamanho");c.items=c.items.map(i=>i===target?item:i);delete c.editPizza;return {...finishSelection(state,c,"Troquei o sabor para "+matches[0].name+". Os outros itens continuam iguais."),rule:"edit_pizza_applied"}}catch{return {cart:c,reply:"Esse sabor não está disponível nesse tamanho. Qual outro sabor prefere?",preserveQuestion:true,sidePending:true,rule:"edit_pizza_focus"}}
}
function localReference(state,c,text){
 if(c.phase==="confirmed"||c.correction||c.needsReview||c.infoPending)return null;
 const t=norm(text).replace(/[.!]+$/,"").trim();
 if(t.includes("?"))return null;
 const pending=pendingSize(state,c),options=c.optionsContext;
 const quoted=/^(?:fica|quero|prefiro|pode ser|vou querer) (?:a |o )?(primeir[ao]|segund[ao]|terceir[ao]|quart[ao]|quint[ao])$/.exec(t);
 if(quoted&&pending&&c.priceChoices?.lineId===pending.lineId&&Date.now()-Number(c.priceChoices.at||0)<900000&&Array.isArray(c.priceChoices.options)){
  const ref=optionReference(quoted[1],c.priceChoices.options),option=c.priceChoices.options.find(x=>x.id===ref.ids[0]);
  if(!option)return {cart:c,reply:"Qual tamanho você quer escolher?",repair:true};
  const current=sizeOptions(state,pending).find(x=>x.id===option.id);
  if(!current||current.price!==option.price){delete c.priceChoices;return {cart:c,reply:"Os valores mudaram. Confira as opções atuais.\n\n"+sizeQuestion(state,pending),repair:true};}
  try{const item={...pending,size:option.id},line=catalogItem(state,item);c.items=c.items.map(x=>x===pending?item:x);delete c.priceChoices;c.awaiting="";return finishSelection(state,c,"Anotei "+line.name+" — "+br(line.price*line.qty)+".");}catch{return {cart:c,reply:sizeQuestion(state,pending),repair:true};}
 }
 if((pending&&c.awaiting==="size"&&options?.kind==="size"&&options.lineId===(pending.lineId||null))||(c.pendingPizza&&!c.selectedSize&&c.awaiting==="menuSize"&&options?.kind==="menu_size")){
  const current=pending?sizeOptions(state,pending):state.pizzaSizes.filter(z=>z.active).map(z=>({id:z.code}));
  if(!Array.isArray(options.options))return null;
  // Numeric prices remain in the existing beverage/size disambiguation path.
  let ref=/^(?:a |o )?(?:primeir[ao]|segund[ao]|terceir[ao]|quart[ao]|quint[ao])$/.test(t)?optionReference(t,options.options):{recognized:false,ids:[]};
  if(/^(?:a |o )?(?:maior|menor)$/.test(t)){
   const standard={P:"pequena",M:"media",G:"grande"},all=current.map(o=>state.pizzaSizes.find(z=>z.code===o.id));
   if(all.every(z=>z&&standard[z.code]===norm(z.name))){const order=t.endsWith("maior")?["G","M","P"]:["P","M","G"];ref={recognized:true,ids:[order.find(id=>current.some(o=>o.id===id))].filter(Boolean)};}
   else ref={recognized:true,ids:[]};
  }
  if(ref.recognized){
   if(!same(current,options.options)||ref.ids.length!==1)return {cart:c,reply:pending?sizeQuestion(state,pending):"Qual tamanho você deseja? Informe o nome de um tamanho disponível.",repair:true};
   const z=state.pizzaSizes.find(z=>z.active&&z.code===ref.ids[0]);
   if(!z)return {cart:c,reply:"Esse tamanho não está disponível. Qual outro tamanho prefere?",repair:true};
   if(pending){try{const item={...pending,size:z.code},line=catalogItem(state,item);c.items=c.items.map(x=>x===pending?item:x);c.awaiting="";return finishSelection(state,c,"Anotei "+line.name+" — "+br(line.price*line.qty)+".");}catch{return {cart:c,reply:sizeQuestion(state,pending),repair:true};}}
   c.selectedSize=z.code;c.awaiting="";return {cart:c,reply:pizzaMenu(state,z)};
  }
 }
 if(c.pendingPizza||pending||c.pendingDrink)return null;
 const pizzas=c.items.filter(i=>state.products.some(p=>p.id===i.product&&p.category==="Pizza"));
 const drinks=c.items.filter(i=>state.products.some(p=>p.id===i.product&&p.category==="Bebida"));
 let items=null,ack="";
 if(/^(?:hoje )?sem borda(?:,? por favor)?$/.test(t)){
  if(pizzas.length!==1)return {cart:c,reply:"Em qual pizza deseja retirar a borda?",repair:true};
  if(!pizzas[0].extras?.length)return {cart:c,reply:"Essa pizza já está sem borda. Quer alterar mais alguma coisa?",preserveQuestion:true,sidePending:true,rule:"edit_pizza_focus"};
  items=c.items.map(i=>i===pizzas[0]?{...i,extras:[]}:i);ack="Retirei a borda desta pizza.";
 }
 const add=/^(?:coloca|coloque|adiciona|adicione|inclui|inclua|manda|mande) (?:uma|um|1)(?: (?:tambem|dessa|desse|dela|dele))$/.test(t);
 if(add&&c.priceFocus?.kind==="drink"&&c.priceFocus.at&&Date.now()-c.priceFocus.at<15*60*1000){
  const p=state.products.find(p=>p.id===c.priceFocus.productId&&available(p)&&p.category==="Bebida");
  if(!p)return {cart:c,reply:"A bebida consultada não está disponível agora. Qual outra bebida deseja?",repair:true};
  const line=c.items.find(i=>i.product===p.id);
  items=line?c.items.map(i=>i===line?{...i,qty:i.qty+1}:i):[...c.items,{product:p.id,qty:1,size:null,extras:[],note:""}];
  ack="Adicionei uma "+p.name+".";
 }
 const swap=/^(?:troca|troque|trocar) (?:a |o )?(?:coca(?:-cola)?|bebida|refrigerante) por (?:uma |um |a |o )?(?:de )?(350(?:\s*ml)?|2\s*l(?:itros?)?)$/.exec(t);
 if(swap){
  if(drinks.length!==1)return {cart:c,reply:"Qual bebida você quer trocar?",repair:true};
  const old=state.products.find(p=>p.id===drinks[0].product);
  const vol=swap[1].startsWith("350")?/\b350\s*ml\b/:/\b2\s*l\b|\b2 litros?\b/;
  const ps=state.products.filter(p=>available(p)&&p.category==="Bebida"&&/\bcoca\b/.test(norm(p.name))&&vol.test(norm(p.name)));
  if(!/\bcoca\b/.test(norm(old?.name))||ps.length!==1)return {cart:c,reply:"Qual apresentação de Coca-Cola deseja?",repair:true};
  items=c.items.map(i=>i===drinks[0]?{...i,product:ps[0].id}:i);ack="Troquei a bebida por "+ps[0].name+".";
 }
 if(/^(?:tira|tire|remove|remova|retira|retire) (?:a |o )?(?:bebida|refrigerante|coca(?:-cola)?)$/.test(t)){
  if(drinks.length!==1)return {cart:c,reply:drinks.length?"Qual bebida você deseja retirar?":"Não há bebida no pedido.",repair:true};
  items=c.items.filter(i=>i!==drinks[0]);ack="Retirei a bebida.";
 }
 const qty=/^(?:na verdade|corrigindo)[, ]+(uma?|duas?|tres|quatro|cinco|seis|sete|oito|nove|dez|[1-9]\d?)$/.exec(t);
 if(qty){
  if(c.items.length!==1)return {cart:c,reply:"De qual item você quer alterar a quantidade?",repair:true};
  const n=({um:1,uma:1,dois:2,duas:2,tres:3,quatro:4,cinco:5,seis:6,sete:7,oito:8,nove:9,dez:10})[qty[1]]||Number(qty[1]);
  if(!Number.isInteger(n)||n<1||n>99)return {cart:c,reply:"Qual quantidade você deseja?",repair:true};
  items=[{...c.items[0],qty:n}];ack="Atualizei a quantidade para "+n+".";
 }
 const note=/^(?:(?:a |na )?(primeira|segunda|terceira|quarta|quinta)(?: pizza)?[, ]+)?(sem (?:cebola|azeitona|tomate|oregano|alho|pimentao|bacon|milho|ervilha|pimenta|queijo|presunto|catupiry|molho))(?:,? por favor)?$/.exec(t);
 if(note){
  const index=({primeira:0,segunda:1,terceira:2,quarta:3,quinta:4})[note[1]],target=note[1]?pizzas[index]:pizzas.length===1?pizzas[0]:null;
  if(!target)return {cart:c,reply:"Em qual pizza você deseja essa observação?",repair:true};
  const updated=[...new Set([...(target.note||"").split("; ").filter(Boolean),note[2]])].join("; ");
  if(updated.length>200)return {cart:c,reply:"A observação está muito longa. Qual instrução deseja manter?",repair:true};
  items=c.items.map(i=>i===target?{...i,note:updated}:i);ack="Anotei "+note[2]+" na "+(note[1]?note[1]+" pizza":"pizza")+".";
 }
 if(items===null)return null;
 try{
  const next={...c,items,offered:add||swap||drinks.length>0?true:c.offered,priceFocus:null,phase:"collect",quote:null,awaiting:"",optionsContext:null};
  if(items.length)quote(state,next);
  return finishSelection(state,next,ack);
 }catch{return {cart:c,reply:"Não consegui aplicar essa alteração com a disponibilidade atual. Qual item deseja revisar?",repair:true};}
}
function parseCompoundCatalogOrder(state,cart,text){
 const raw=normalizeBR(text),t=norm(raw);
 if(cart.phase==="confirmed"||cart.correction||cart.editPizza||cart.needsReview||cart.infoPending||cart.hypothetical)return null;
 if(!/\b(?:quero|queria|gostaria|vou querer|coloca|colocar|adiciona|adicionar|inclui|inclua|pode colocar|me ve|me manda)\b/.test(t))return null;
 if(/\b(?:nao quero|nao pedi|cancela|cancelar|troca|troque|retira|retire|remove|remova)\b/.test(t))return null;
 const escapeRe=s=>s.replace(/[.*+?^()|[\]\\]/g,ch=>String.fromCharCode(92)+ch);
 const sizes=[];
 for(const z of state.pizzaSizes.filter(x=>x.active)){
  for(const alias of [z.name,z.code]){
   if(!alias)continue;
   const value=norm(alias),re=new RegExp("(?<![a-z0-9])"+escapeRe(value)+"(?![a-z0-9])","g");
   for(const m of t.matchAll(re))sizes.push({code:z.code,start:m.index,end:m.index+m[0].length});
  }
 }
 sizes.sort((a,b)=>a.start-b.start||b.end-a.end);
 const unique=sizes.filter((x,i)=>!sizes.slice(0,i).some(y=>y.start===x.start));
 if(!unique.length)return null;
 const pizzaGroups=[];
 for(let i=0;i<unique.length;i++){
  const from=unique[i].end,to=unique[i+1]?.start??t.length,segment=t.slice(from,to);
  const flavors=state.products.filter(p=>available(p)&&p.category==="Pizza"&&mentioned(p,segment,state));
  if(!flavors.length)return null;
  const size=state.pizzaSizes.find(z=>z.active&&z.code===unique[i].code);
  if(!size||flavors.length>size.maxFlavors)return null;
  const item={product:flavors[0].id,qty:1,size:size.code,flavors:flavors.map(p=>p.id),extras:[],note:""};
  try{catalogItem(state,item)}catch{return null}
  pizzaGroups.push({item,index:unique[i].start});
 }
 const others=[];
 for(const p of state.products.filter(x=>available(x)&&["Bebida","Porção"].includes(x.category))){
  if(!mentioned(p,t,state))continue;
  const siblings=p.category==="Bebida"?state.products.filter(x=>available(x)&&x.category==="Bebida"&&norm(x.name).replace(/[\s-]+/g," ").split(" ")[0]===norm(p.name).replace(/[\s-]+/g," ").split(" ")[0]):[];
  if(p.category==="Bebida"&&siblings.length>1){
   const matched=siblings.filter(x=>mentioned(x,t,state));
   if(matched.length!==1)continue;
   if(matched[0].id!==p.id)continue;
  }
  const item={product:p.id,qty:1,size:null,extras:[],note:""};
  try{catalogItem(state,item)}catch{continue}
  const brand=norm(p.name).replace(/[\s-]+/g," ").split(" ")[0];
  const at=t.indexOf(brand);
  others.push({item,index:at<0?t.length:at});
 }
 const additions=[...pizzaGroups,...others].sort((a,b)=>a.index-b.index).map(x=>x.item);
 if(additions.length<2||!pizzaGroups.length)return null;
 // An unqualified beverage brand is intentionally left to the planner so it can ask for volume/options.
 if(/\b(?:coca|coca-cola|refrigerante|bebida)\b/.test(t)&&!others.some(x=>state.products.find(p=>p.id===x.item.product)?.category==="Bebida"))return null;
 const next={...cart,items:[...(cart.items||[]),...additions],phase:"collect",quote:null,pendingPizza:false,pendingDrink:false,selectedSize:"",awaiting:"",optionsContext:null};
 if(additions.some(x=>state.products.find(p=>p.id===x.product)?.category==="Bebida"))next.offered=true;
 const ack="Anotei seu pedido:\n"+additions.map(x=>"• "+catalogItem(state,x).name).join("\n");
 return finishSelection(state,next,ack);
}

async function rawTurn(state,stored,text,settings,env,fetcher=fetch){
 const productId=value=>Number.isSafeInteger(value)?value:state.products.find(p=>norm(p.name)===norm(String(value||""))&&available(p))?.id??null;
 let c=stored&&Array.isArray(stored.items)?{...empty(),...JSON.parse(JSON.stringify(stored))}:empty();
 if(settings.upsell===false)c.offered=true;
 // A bare acknowledgement after a completed farewell is not a new checkout
 // instruction. Do not reopen the cart or repeat the same operational question.
 const previousGoodbye=/\b(?:obrigado pelo contato|se precisar de algo mais.{0,30}chamar|pode encerrar por aqui mesmo)\b/i.test(norm(c.lastReply||""));
 const shortAcknowledgement=/^(?:sim|ok|certo|beleza|obrigad[oa]|valeu|ta bom|tudo bem)[.! ]*$/i.test(norm(text));
 if(previousGoodbye&&shortAcknowledgement){
  return {cart:c,reply:"Por nada! Quando precisar, é só chamar.",preserveQuestion:true,rule:"deterministic_after_goodbye_acknowledgement",fallback:false,provider:null,modelUsed:false};
 }
 if(!c.mode&&(c.address||c.zone))c.mode="delivery";
 const compound=parseCompoundCatalogOrder(state,c,text);
 if(compound)return {...compound,fallback:false,rule:"deterministic_compound_catalog_order"};
 if(onsite(c)){c.changeFor=null;c.address="";c.zone="";if(c.awaiting==="method"&&!c.method){c.awaiting="";c.lastQuestion="";c.choice=null;}}
 if(c.method==="Pix"){
  const expectedPixTiming=c.mode==="delivery"?"delivery":c.mode==="pickup"?"pickup":c.mode==="dine_in"?"establishment":"";
  if(c.phase==="review"&&c.pixTiming!==expectedPixTiming){c.phase="collect";c.quote=null;c.awaiting="";}
  c.pixTiming=expectedPixTiming;
 }
 const repeat=/^(?:(?:quero|gostaria de|pode|vamos|vou)\s+)?(?:repetir (?:o |meu |meu ultimo |o ultimo |ultimo )?pedido(?: anterior)?|(?:o )?mesmo pedido(?: de (?:sempre|ontem|antes))?|(?:o )?(?:pedido anterior|ultimo pedido)|(?:a |o )?(?:de sempre|habitual))[.!? ]*$/.test(norm(text));
 if(repeat){
  if(c.phase!=="confirmed"&&(c.items.length||c.pendingPizza||c.pendingDrink))return {cart:c,reply:"Já existe um pedido em montagem. Se quiser repetir o anterior, envie Novo pedido e depois Repetir último pedido."};
  const memory=settings.customerMemory;
  if(!Array.isArray(memory?.items)||!memory.items.length||memory.items.length>30)return {cart:c,reply:"Não encontrei um pedido anterior disponível para repetir. Posso montar um novo com você."};
  try{
   const fresh=empty();fresh.offered=true;
   fresh.items=memory.items.map(i=>{const p=state.products.find(p=>p.id===i.product&&available(p));if(!p||!Number.isSafeInteger(i.qty)||i.qty<1||i.qty>99)throw Error("Item indisponível");const spec={product:p.id,qty:i.qty,size:p.category==="Pizza"?i.size:null,extras:p.category==="Pizza"?i.extras||[]:[],note:clean(i.note)};if(p.category==="Pizza"){spec.flavors=i.flavors?.length?i.flavors:[p.id];if(!spec.size)throw Error("Tamanho indisponível")}catalogItem(state,spec);return spec});
   const q=quote(state,{...fresh,mode:"pickup"});
   const ack=["*Itens do último pedido*","",...q.lines.map(x=>x.qty+"× "+x.name+" — "+br(x.qty*x.price)+(x.note?"\n   Obs.: "+x.note:"")),"","*Subtotal atualizado: "+br(q.subtotal)+"*"].join("\n");
   return finishSelection(state,fresh,ack);
  }catch{return {cart:c,reply:"Algum item do pedido anterior não está disponível nas condições atuais. Vamos montar um novo pedido com o cardápio atualizado?"}}
 }
 if(c.phase==="confirmed"&&settings.test_mode===false&&/^(?:cancelar pedido|cancela tudo|cancelar tudo)[.! ]*$/i.test(text.trim()))return {cart:c,reply:"Seu pedido já foi registrado e não pode ser cancelado por esta conversa. Posso ajudar a montar um novo pedido.",handoff:false};
 if(/^(?:novo pedido|come[cç]ar de novo|cancelar pedido|cancela tudo|cancelar tudo)[.! ]*$/i.test(text.trim()))return {cart:empty(),reply:"Tudo certo. O carrinho anterior foi encerrado. O que deseja pedir?"};
 if(courtesy(text,c))return {cart:c,reply:"",silent:true};
 if(informationalCourtesy(text,c)){
  if(c.lastQuestion==="Por nada! Se precisar, estamos por aqui.")return {cart:c,reply:"",silent:true};
  return {cart:c,reply:"Por nada! Se precisar, estamos por aqui."};
 }
 if(c.phase==="confirmed"&&yes(text))return {cart:c,reply:settings.test_mode===false?"Seu pedido já foi registrado.":"Sua simulação já foi confirmada. Nenhum pedido real foi enviado."};
 // A new explicit purchase after a confirmed sale starts a distinct cart. Never mutate the completed order.
 if(c.phase==="confirmed"&&/^(?:(?:oi|ola|opa|boa noite|bom dia|boa tarde)[,! .]+)?(?:(?:eu )?(?:quero|gostaria de|vou querer|me ve|me manda|vou pedir)\s+(?:uma? |duas? |[1-9]\d? )?(?:pizza|coca|refrigerante|bebida|porcao|fazer (?:um |outro )?pedido|encomendar|pedir)\b|(?:uma? |duas? |[1-9]\d? )pizza\b)/.test(norm(text))&&!/\b(?:alterar|cancelar|trocar|pedido confirmado|pedido anterior|mesmo pedido)\b/.test(norm(text))){c=empty();settings={...settings,history:[]};}
 if(c.awaiting==="refreshReview"&&yes(text)){try{return finishSelection(state,c,"Vamos conferir os valores atualizados antes de confirmar.")}catch{return {cart:{...c,phase:"collect",quote:null,awaiting:""},reply:"Algum produto mudou. Qual item deseja substituir?",repair:true}}}
 // A conversational confirmation outside the DB allowlist must never commit.
 if(c.phase==="review"&&c.quote&&c.awaiting==="review"&&!reviewYes(text)&&/^(?:sim|isso|ta (?:certo|certinho)|esta (?:certo|certinho)|tudo certo|perfeito|confirmo)[,! .]+(?:(?:esta |ta |tudo )?(?:certinho|certo|correto|ok)|pode (?:confirmar|mandar|fazer)|obrigad[oa]|por favor|sim|pode)[,! .]*(?:(?:pode )?confirmar[!. ]*)?$/.test(norm(text))){
  return {cart:c,reply:"Para evitar enganos, envie apenas *Sim* se estiver tudo certo.\n\n"+render(c.quote,c)};
 }
 // Yes/no cannot fill open questions or select an unspecified item.
 const shortAck=norm(text).replace(/[.!]+$/,"").trim();
 if(c.phase==="collect"&&!c.correction&&!c.needsReview&&!c.infoPending&&!c.editPizza&&!c.drinkList&&/^(?:sim|nao|sim,? por favor|nao,? obrigado|nao,? obrigada|ok|beleza|certo|pode ser|isso|claro)$/.test(shortAck)){
  const prompts={menuSize:"Qual tamanho você prefere: "+state.pizzaSizes.filter(z=>z.active).map(z=>z.name+" ("+z.code+")").join(", ")+"?",size:"Me diga o tamanho da pizza que deseja.",flavor:"Qual sabor você quer? Se preferir, posso mostrar os sabores novamente.",mode:modeQuestion,name:"Me informe o nome para identificar seu pedido.",address:"Qual é a rua e o número para entrega?",number:"Me diga o número do imóvel ou escreva 'sem número'.",zone:"Qual é o bairro da entrega?",method:"Você prefere pagar com Pix, dinheiro ou cartão?"};
  if(prompts[c.awaiting])return {cart:c,reply:prompts[c.awaiting],preserveQuestion:true,sidePending:true,rule:"clarify_open_slot"};
  if(c.awaiting==="change"&&/^(?:sim|sim,? por favor|claro)$/.test(shortAck))return {cart:c,reply:"Para qual valor você precisa de troco?",preserveQuestion:true,sidePending:true,rule:"clarify_change"};
 }
 if(c.awaiting==="upsell"&&/^(?:(?:nao|nao quero|nao precisa|nao vou querer)[,!. ]*)?(?:(?:obrigad[ao]|brigad[ao])[,!. ]*)?(?:(?:so (?:a pizza|isso)|sem bebidas?|nada de bebida|nenhuma bebida|nao quero bebida)(?: mesmo)?)[!. ]*$/.test(norm(text))){
  c.offered=true;return finishSelection(state,c);
 }
 // Questions about the review and acknowledgments outside review never authorize a sale.
 if(c.phase==="review"&&/^(?:esta|ta) (?:tudo )?(?:certo|correto|certinho)\s*\?$/.test(norm(text))){
  try{return finishSelection(state,c,"Confira os dados e confirme apenas se estiverem corretos.");}catch{return {cart:{...c,phase:"collect",quote:null,awaiting:""},reply:"Vamos revisar os itens antes de confirmar."}}
 }
 if(c.phase==="collect"&&c.items.length&&!c.correction&&!c.editPizza&&!c.infoPending&&!c.needsReview&&reviewYes(text)&&!yes(text)){
  return finishSelection(state,c,"Vamos completar os dados do pedido antes de confirmar.");
 }
 // Prefer explicit checkout data to a trailing conversational "tá?".
 if(c.phase==="collect" && (c.items.length||c.pendingDrink||c.drinkList) && !c.correction && !c.needsReview&&!c.hypothetical){
  const checkout=compoundCheckout(state,c,text);
  if(checkout)return checkout;
 }
 // Recover an explicit fulfillment choice even when the customer combines it
 // with a beverage refusal or conversational filler. Split into clauses so
 // "Não, obrigado. Quero comer no local." is not mistaken for an unresolved upsell.
 if(c.phase==="collect"&&c.items.length&&!c.mode&&!c.correction&&!c.needsReview&&!c.hypothetical){
  const clauses=String(text||"").split(/[.!?,;\n]+/).map(x=>x.trim()).filter(Boolean);
  const selectedMode=clauses.map(fulfillmentChoice).find(Boolean);
  if(selectedMode){
   applyMode(c,selectedMode);
   c.offered=true;c.pendingDrink=false;delete c.drinkList;c.optionsContext=null;
   c.awaiting="";
   return {...finishSelection(state,c,"Anotei: "+(selectedMode==="dine_in"?"consumo no local":selectedMode==="pickup"?"retirada no balcão":"entrega")+"."),
    rule:"deterministic_fulfillment_clause_capture",modelUsed:false,fallback:false,provider:null};
  }
 }
 // A delivery-fee query can temporarily suspend a commercial question without selecting delivery.
 const feeText=normalizeBR(text).replace(/[?!.,]+$/,"").trim().replace(/^(?:(?:blz|beleza|ok|certo|entendi|ta bom)[, .!]+)+/,"").replace(/^(?:e )?(?:quanto (?:ta|esta) dando|(?:ta|esta) dando quanto|deu quanto|ficou quanto)(?: ate agora| no total)?$/,"quanto ficou");
 if(c.infoPending?.kind==="deliveryZone"){
  const zone=state.zones.find(z=>norm(z.name)===feeText||norm("no "+z.name)===feeText||norm("na "+z.name)===feeText);
  if(zone){delete c.infoPending;const resume=c.pendingPizza&&!c.selectedSize?"Qual tamanho você deseja?":missing(state,c);return {cart:c,reply:"A taxa para "+zone.name+" é "+br(zone.fee)+"."+(c.items.length||c.pendingPizza||c.pendingDrink?"\n\n"+resume:""),preserveQuestion:true,sideComplete:true,rule:"delivery_fee"};}
  if(/^(?:nao sei|nao quero|voltar|cancelar consulta)$/.test(feeText)){
   delete c.infoPending;const resume=c.pendingPizza&&!c.selectedSize?"Qual tamanho você deseja?":missing(state,c);
   return {cart:c,reply:resume||"O que você gostaria de conferir?",preserveQuestion:true,sideComplete:true,rule:"resume_task"};
  }
 }
 if(/^(?:(?:me )?(?:mostra|mostre|manda|ver|quero ver|confere|como ficou) (?:o )?(?:meu )?(?:pedido|carrinho|resumo)|o que (?:eu )?(?:pedi|ja pedi)|resumo|meu pedido|meu carrinho|itens do pedido|resumo do pedido|como (?:esta|ta) (?:meu )?(?:pedido|carrinho)|como esta o (?:meu )?pedido|o que (?:eu )?pedi ate agora|cad[eê] meu pedido)$/.test(feeText)&&c.phase!=="confirmed"){
  let reply="Seu carrinho ainda está vazio.";
  if(c.items.length){
   try{
    const lines=c.items.map(i=>i.flavors?.length&&!i.size?i.qty+"× "+i.flavors.map(id=>state.products.find(p=>p.id===id).name).join(" + ")+" (falta tamanho)":(()=>{const l=catalogItem(state,i);return i.qty+"× "+l.name+" — "+br(l.qty*l.price)+(l.note?" ("+l.note+")":"")})());
    reply=["*Itens do pedido*",...lines].join("\n");
    if(!pendingSize(state,c)){const q=quote(state,c);reply+="\nSubtotal: "+br(q.subtotal)+(q.fee===null?" (taxa a definir)":". Taxa: "+br(q.fee)+". Total: "+br(q.total));}
   }catch{reply="Algum item precisa ser revisado antes de calcular o total."}
  }
  return {cart:c,reply,preserveQuestion:true,catalogAnswer:true,rule:"cart_contents"};
 }
 const totalQuery=/^quanto (?:ficou|fica|deu|da|sai) (?:meu |nosso )?(?:pedido|carrinho)(?: ate agora)?$/.test(feeText)||(c.items.length>0&&/^(?:e )?quanto (?:ficou|deu)(?: ate agora)?$/.test(feeText))||/^(?:quanto (?:fica|ficou|da|deu|sai|vai ficar|vai dar) (?:tudo(?: junto)?|o total)|qual (?:e )?(?:o )?(?:total|valor|subtotal) de tudo(?: junto)?)$/.test(feeText)||/^(?:qual (?:e )?(?:o )?(?:total|subtotal|valor)|quanto (?:fica|ficou|da|deu))(?: (?:do|de|o) (?:meu |nosso )?(?:pedido|carrinho|itens))?(?: (?:ate agora|no total))?$/.test(feeText)&&/\b(?:total|subtotal|pedido|carrinho|itens)\b/.test(feeText)||(c.items.length>0&&/^[^a-z]*qto\b/.test(feeText));
 if(totalQuery){
  let answer="Ainda não há itens com preço definido no seu pedido.";
  if(c.items.length&&!pendingSize(state,c)){try{const q=quote(state,c);answer="Subtotal dos itens: "+br(q.subtotal)+"."+(onsite(c)?(c.mode==="dine_in"?" Consumo no local sem taxa. Total: ":" Retirada sem taxa. Total: ")+br(q.subtotal)+".":q.fee===null?" A taxa de entrega ainda não foi definida.":" Taxa de entrega: "+br(q.fee)+". Total: "+br(q.total)+".");}catch{answer="Preciso conferir a disponibilidade antes de calcular o total.";}}
  return {cart:c,reply:answer,preserveQuestion:true,catalogAnswer:true,rule:"cart_total"};
 }
 // A yes/no response to a hypothetical is scoped to that proposal, never checkout.
 if(c.hypothetical){
  const proposal=c.hypothetical;delete c.hypothetical;
  if(yes(text)||/^(?:nao|nao quero|deixa como esta|deixa assim)$/.test(feeText)){
   const accepted=yes(text),target=c.items.find(i=>i.lineId===proposal.lineId);
   if(accepted&&target&&same(target,proposal.original)&&Date.now()-Number(proposal.at||0)<900000){
    try{
     const updated={...target,flavors:proposal.flavors},line=catalogItem(state,updated);
     if(line.price===proposal.price){
      const next={...c,items:c.items.map(i=>i===target?updated:i),phase:"collect",quote:null,awaiting:"",optionsContext:null};
      quote(state,next);return {...finishSelection(state,next,"Alterei para "+line.name+"."),rule:"accepted_proposal"};
     }
    }catch{}
   }
   if(accepted)return {...finishSelection(state,{...c,phase:"collect",quote:null,awaiting:""},"Os valores ou as opções mudaram. Mantive a pizza original."),rule:"proposal_expired"};
   return {...finishSelection(state,{...c,phase:"collect",quote:null,awaiting:""},"Tudo bem, mantive a pizza original."),rule:"proposal_declined"};
  }
 }
 const hypothetical=/^e se (?:for|fosse|eu pedir|colocar) (?:meia|metade) (?:de )?(.+)$/.exec(feeText);
 if(hypothetical){
  const pizzas=c.items.filter(i=>i.flavors?.length===1&&i.size);
  const flavors=state.products.filter(p=>p.category==="Pizza"&&available(p)&&norm(p.name)===hypothetical[1]);
  if(pizzas.length===1&&flavors.length===1&&pizzas[0].flavors[0]!==flavors[0].id){
   try{const i=pizzas[0],line=catalogItem(state,{...i,flavors:[i.flavors[0],flavors[0].id]});c.hypothetical={lineId:i.lineId,original:{...i},flavors:[i.flavors[0],flavors[0].id],price:line.price,at:Date.now()};return {cart:c,reply:"Nessa combinação, "+line.name+" ficaria "+br(line.price)+" por pizza. Ainda não alterei seu pedido. Quer trocar para essa combinação?",preserveQuestion:true,sidePending:true,rule:"hypothetical_flavor"};}catch{}
  }
  return {cart:c,reply:"Qual pizza e tamanho deseja comparar?",preserveQuestion:true,sidePending:true,rule:"hypothetical_clarification"};
 }
 const ingredient=ingredientTurn(state,c,text);
 if(ingredient)return {cart:c,...ingredient,preserveQuestion:true,catalogAnswer:true,rule:"catalog_facts"};
 const factual=groundedInformation(state,text,settings)??trainingAnswer(text,settings)??retrievedKnowledge(text,settings);
 if(factual!==null){
  if(/\b(?:entrega|frete|taxa|delivery)\b/.test(feeText)&&factual.includes("Qual é o seu bairro?")){
   c.infoPending={kind:"deliveryZone"};return {cart:c,reply:factual,preserveQuestion:true,sidePending:true,rule:"delivery_zone"};
  }
  return {cart:c.phase==="review"?{...c,awaiting:""}:c,reply:factual,preserveQuestion:true,sidePending:!!(c.items.length||c.pendingPizza||c.pendingDrink),catalogAnswer:true,rule:"grounded_information"};
 }
 // Conversation has its own short-lived focus, distinct from the commercial
 // slots. A social or knowledge turn must not consume a name/payment answer.
 const social=dialogueResponse(state,c,text,settings);
 if(social){c.dialogue={lastAct:social.act,at:Date.now(),turnsSinceAction:0,options:social.options||[]};return {cart:c,reply:social.reply,preserveQuestion:true,sidePending:true,catalogAnswer:social.act==="recommend",rule:"dialogue_act"};}
 const focus=c.dialogue;
 if(focus?.lastAct==="recommend"&&Number.isFinite(focus.at)&&Date.now()-focus.at>=0&&Date.now()-focus.at<900000&&focus.turnsSinceAction===0&&Array.isArray(focus.options)&&c.phase==="collect"&&!c.items.length&&!c.pendingPizza&&!c.pendingDrink&&!c.drinkList&&!c.portionChoice&&!c.infoPending&&!c.correction&&!c.editPizza&&!c.needsReview&&!c.awaiting){
  const choice=/^(?:(?:quero|prefiro|vou querer|escolho|pode ser) )?(?:a |o )?(primeir[ao]|segund[ao]|terceir[ao]|[1-3])[.! ]*$/.exec(norm(text));
  if(choice){const i=/^\d$/.test(choice[1])?Number(choice[1])-1:["primeir","segund","terceir"].findIndex(x=>choice[1].startsWith(x));const option=focus.options[i];const p=state.products.find(p=>p.id===option?.id&&p.name===option?.name&&p.category==="Pizza"&&available(p)&&state.pizzaSizes.some(z=>z.active&&p.prices?.[z.code]>0));
   delete c.dialogue;
   if(!p)return {cart:c,reply:"Essa sugestão mudou. Qual sabor deseja consultar?",repair:true,preserveQuestion:true,sidePending:true};
   const next={...c,items:[{product:p.id,flavors:[p.id],qty:1,size:null,extras:[],note:""}],awaiting:"",optionsContext:null};
   return {...finishSelection(state,next,"Você escolheu "+p.name+"."),rule:"dialogue_selection"};
  }
 }
 const pendingFact=c.infoPending?.kind==="pizza_characteristic"?c.infoPending:null;
 let attributeText=text;
 if(pendingFact){
  delete c.infoPending;
  const t=norm(text).replace(/[.!?]+$/,"").replace(/^(?:(?:a|o|da|do|tamanho) )/,"");
  const z=state.pizzaSizes.find(z=>z.active&&(t===norm(z.name)||t===norm(z.code)));
  if(z){const labels={slices:"pedaços",serves:"pessoas",diameterCm:"diâmetro"};attributeText="Quantos "+(pendingFact.fields||[]).map(x=>labels[x]).filter(Boolean).join(" e ")+" da "+z.name;}
 }
 // Handle read-only compound questions together instead of dropping the price or menu.
 const inquiryText=questionText(attributeText).replace(/^(?:(?:oi|ola|opa|ah entendi|entendi|cara|beleza|certo)[,! .]+)+/,"");
 const hasFact=/\b(?:pedacos?|fatias?|cortes?|diametro|centimetros?|quantas pessoas|serve quantas)\b/.test(inquiryText);
 const hasPrice=/\b(?:precos?|valor(?:es)?|quanto (?:custa|fica|sai)|custa quanto|fica quanto)\b/.test(inquiryText);
 const hasMenu=/\b(?:quais|que) sabores\b|\bcardapio\b/.test(inquiryText);
 const informational=!/\b(?:adiciona|adicionar|coloca|colocar|troca|trocar|tira|retira|quero pedir|vou pedir|quero uma|quero um|queria uma|queria um|vou querer|comprar)\b/.test(inquiryText);
 let attributes=characteristicQuery(state,c,attributeText);
 if(hasFact&&informational&&(hasPrice||hasMenu)){
  const sizes=sizeOf(state,inquiryText);
  if(!attributes&&sizes.length===1)attributes=characteristicQuery(state,c,"quantos "+(/\b(?:pedacos?|fatias?|cortes?)\b/.test(inquiryText)?"pedaços":/\b(?:diametro|centimetros?)\b/.test(inquiryText)?"centímetros":"pessoas")+" da "+sizes[0].name);
  if(attributes){
   const names=state.products.filter(p=>p.category==="Pizza"&&mentioned(p,inquiryText,state)).map(p=>p.name);
   const size=sizes.length===1?sizes[0]:null;
   const priceQuery="Qual o preço da pizza "+(size?.name||"")+" "+names.join(" e ");
   const menu=hasPrice?catalogPrices(state,{...c},priceQuery):hasMenu?pizzaMenu(state,size):null;
   if(menu)attributes={...attributes,reply:menu.replace(/\n\nQual (?:sabor você prefere|tamanho você deseja|tamanho da pizza você prefere)\?$/,"")+"\n\n"+attributes.reply};
  }
 }
 if(attributes){
  const named=sizeOf(state,inquiryText);if(named.length===1)c.catalogFocusSize={code:named[0].code,at:Date.now()};
  if(attributes.query)c.infoPending={kind:"pizza_characteristic",fields:attributes.query};
  let reply=attributes.reply;
  if(!attributes.sidePending&&c.pendingPizza&&!c.selectedSize&&!pendingSize(state,c))reply+="\n\nQual tamanho você deseja?";
  return {cart:c,reply,preserveQuestion:true,sidePending:!!attributes.sidePending,sideComplete:!attributes.sidePending&&c.pendingPizza&&!c.selectedSize&&!pendingSize(state,c),catalogAnswer:true,rule:"catalog_characteristics"};
 }
 if(c.phase!=="confirmed"&&!c.correction&&!c.needsReview&&!c.infoPending){
  if(!c.editPizza){const portion=portionTurn(state,c,text);if(portion)return portion;}
  if(settings.agent_ops&&!c.editPizza&&(!c.pendingDrink||c.drinkList)){
   const localText=norm(text).replace(/\bqu+e+ro\b/g,"quero").replace(/[.!]+$/,"").replace(/\s+(?:tbm|tb|tambem)$/,"").replace(/^agora[, ]+/,"").replace(/^(adiciona|coloca|quero|manda) mais /,"$1 ");
   const selection=drinkSelection(state,c,localText);
   if(selection)return selection;
  }
  const changedDrink=drinkChange(state,c,norm(text).replace(/[.!]+$/,""));
  if(changedDrink)return changedDrink;
 }
 // Recommendations are grounded in active products, not inferred popularity or ingredients.
 const recommendation=norm(text).replace(/[?!.,]+$/,"").replace(/^(?:(?:oi|ola|opa|boa noite|boa tarde|bom dia|blz|beleza|ok|entendi)[,! .]+)+/,"").replace(/(?:,? (?:por favor|pfv|ai|pra mim|para mim))$/,"");
 if(!/\b(?:adiciona|coloca|troca|tira|quero pedir|vou pedir|confirmar|fechar|cancelar|nao)\b/.test(recommendation)&&(/^(?:quais? (?:pizzas?|sabores?) (?:voces |vcs |vc )?(?:recomendam?|indicam?|sugerem?)|(?:me )?(?:recomenda|recomende|indica|indique|sugere|sugira)(?: uma| um| algum| alguma)?(?: (?:pizza|sabor|sabores|pizzas)(?: boa| bom| gostosa| gostoso)?)?|(?:qual|quais) (?:a |o |as |os )?(?:melhor(?:es)?|mais pedid[oa]s?|mais vendid[oa]s?) (?:pizza|pizzas|sabor|sabores))$/.test(recommendation)||/^(?:qual|quais|que) (?:a |o |as |os )?(?:pizza|pizzas|sabor|sabores)(?: (?:boa|bom|gostosa|gostoso))? (?:voce|voces|vc|vcs) (?:me )?(?:recomenda[m]?|indica[m]?|sugere[m]?)$/.test(recommendation)||/^(?:o que|qual) (?:vc|vcs|voce|voces) (?:me )?(?:recomenda[m]?|indica[m]?|sugere[m]?)(?: de (?:pizza|sabor))?$/.test(recommendation)||/^(?:qual|quais) (?:a |o |as |os )?(?:pizza|pizzas|sabor|sabores) (?:mais (?:pedid[oa]s?|vendid[oa]s?|populares?)|da casa)$/.test(recommendation)||/^(?:quero|queria|gostaria de) (?:uma|um|alguma) (?:sugestao|recomendacao|indicacao)(?: de (?:pizza|sabor))?$/.test(recommendation))){
  if(!aiPolicy(settings).recommendations)return {cart:c,reply:"Posso mostrar o cardápio para você escolher com calma.",preserveQuestion:true,sidePending:true,rule:"recommendations_disabled"};
  const choices=state.products.filter(p=>available(p)&&p.category==="Pizza"&&state.pizzaSizes.some(z=>z.active&&p.prices?.[z.code]>0)).slice(0,3);
  if(choices.length){c.dialogue={lastAct:"recommend",at:Date.now(),turnsSinceAction:0,options:choices.map(p=>({id:p.id,name:p.name}))};return {cart:c,reply:(/\b(?:mais (?:pedid[oa]s?|vendid[oa]s?|populares?))\b/.test(recommendation)?"Não tenho um ranking de vendas disponível. ":"")+"Posso sugerir "+choices.map(p=>p.name).join(", ")+". São opções disponíveis no cardápio. Alguma dessas te agrada?",preserveQuestion:true,catalogAnswer:true,sidePending:true,rule:"dialogue_act"};}
 }
 // A restrictive restatement identifies one desired pizza and one explicitly
 // excluded flavor. Never treat rejection of half a pizza as removal of a line.
 if(c.phase!=="confirmed"&&!c.correction&&!c.editPizza&&!c.needsReview&&!c.infoPending){
  const restatement=/^(?:so|somente|apenas) (?:quero|vou querer|queria) (?:uma |1 )?(.+?)[,;.!]\s*nao (?:quero |pedi |desejo )?(?:a |uma |de )?(.+?)(?:\s+(?:tambem|tbm|junto))?[.! ]*$/.exec(norm(text));
  if(restatement){
   const requested=pizzaRequest(state,"pizza "+restatement[1].replace(/^pizza\s+/,""));
   const rejected=state.products.filter(p=>p.category==="Pizza"&&mentioned(p,restatement[2],state));
   if(requested?.item?.size&&requested.item.flavors.length===1&&rejected.length===1&&requested.item.product!==rejected[0].id){
    const bad=c.items.filter(i=>i.flavors?.includes(rejected[0].id));
    const desired=c.items.filter(i=>i.flavors?.length===1&&i.product===requested.item.product&&i.size===requested.item.size);
    if(bad.length===1&&bad[0].flavors.length===1&&bad[0].qty===1&&desired.length<=1&&(!desired.length||desired[0].qty===1)){
     const target=bad[0],replacement={...target,product:requested.item.product,flavors:[requested.item.product],size:requested.item.size};
     const items=desired.length?c.items.filter(i=>i!==target):c.items.map(i=>i===target?replacement:i);
     try{quote(state,{...c,items,mode:"pickup"});return finishSelection(state,{...c,items,phase:"collect",quote:null,awaiting:"",offered:true},desired.length?"Retirei a pizza "+rejected[0].name+" e mantive a "+state.products.find(p=>p.id===requested.item.product).name+".":"Corrigi a pizza para "+catalogItem(state,replacement).name+".");}catch{}
    }
    if(bad.length)return {cart:c,reply:"Encontrei mais de uma interpretação para essa alteração. Qual pizza deseja retirar ou trocar? Mantive os itens.",repair:true,preserveQuestion:true};
   }
  }
 }
 const directReplacement=directFlavorReplacement(state,c,text);if(directReplacement)return directReplacement;
 const editPizza=pizzaEditTurn(state,c,text);if(editPizza)return editPizza;
 const facts=catalogFacts(state,text,c);if(facts!==null)return {cart:c,reply:facts,rule:"catalog_facts",catalogAnswer:true,preserveQuestion:true};
 const local=localReference(state,c,text);if(local)return {...local,rule:"context_reference"};
 const prices=catalogPrices(state,c,text);
 if(prices!==null){if(c.priceFocus)c.priceFocus.at=Date.now();return {cart:c,reply:prices,rule:"catalog_prices",catalogAnswer:true,preserveQuestion:!!(c.items.length||c.pendingPizza||c.pendingDrink||c.phase==="review"||c.phase==="confirmed")};}
 const browse=catalogBrowse(state,text);
 if(browse!==null){const named=sizeOf(state,norm(text));if(named.length===1&&/sabores de pizza/i.test(browse))c.catalogFocusSize={code:named[0].code,at:Date.now()};return {cart:c,reply:browse,rule:"catalog_browse",catalogAnswer:true,preserveQuestion:!!(c.items.length||c.pendingPizza||c.pendingDrink||c.phase==="review"||c.phase==="confirmed")};}
 if(c.phase==="collect"&&!c.items.length&&!c.pendingPizza&&!c.pendingDrink&&/^o[.! ]*$/i.test(String(text).trim()))return {cart:c,reply:"Oi! Posso mostrar os sabores, tamanhos ou o cardápio completo. O que você prefere?"};
 if(settings.test_mode===false&&c.phase==="confirmed")return {cart:c,reply:"Seu pedido #"+(c.orderId||"")+" já foi registrado. Para fazer outro pedido, é só me contar o que deseja."};
 if(c.phase==="review"&&reviewYes(text)&&!c.correction&&!c.needsReview){
  if(c.awaiting!=="review"){try{const m=missing(state,c);if(m)return {cart:{...c,phase:"collect",quote:null},reply:m};const q=quote(state,c);c.quote=q;return {cart:c,reply:render(q,c)}}catch{return {cart:{...c,phase:"collect",quote:null},reply:"Vamos revisar seu pedido antes de confirmar."}}}
  try{const q=quote(state,c);if(needsChange(c)&&c.changeFor>0&&c.changeFor<q.total){c.phase="collect";c.quote=null;c.changeFor=null;return {cart:c,reply:"O total atualizado é "+br(q.total)+". Para qual valor você precisa de troco?"}}if(!same(q,c.quote)||missing(state,c)){c.quote=q;c.phase="collect";const m=missing(state,c);if(m)return {cart:c,reply:m};c.phase="review";c.awaiting="review";return {cart:c,reply:"Os valores foram atualizados.\n\n"+render(q,c)}}c.phase="confirmed";return {cart:c,reply:"Pedido confirmado na simulação! Total: *"+br(q.total)+"*.\n\nNenhum pedido real foi enviado à cozinha."}}catch{return {cart:{...c,phase:"collect",quote:null},reply:"Um item do cardápio mudou. Vamos revisar seu pedido antes de confirmar."}}
 }
 const raw=String(text||"").trim(),short=norm(raw).replace(/[.!?]+$/,"").replace(/\s+/g," ").trim();
 // Keep a pending slot when the customer acknowledges, greets, or asks a generic follow-up.
 const acknowledge=/^(?:si+m+|ok+|ta bom|beleza|certo|isso|pode ser|show)$/.test(short);
 const greeting=/^(?:oi+|ola+|opa+|boa noite|bom dia|boa tarde|e ai|tudo bem)$/.test(short);
 if(c.needsReview&&c.phase==="collect"){
  const pizzas=c.items.filter(x=>x.flavors?.length);
  const pos=/^(?:a |na )?(?:pizza )?(primeira|segunda|terceira|quarta|[1-9]\d?)(?:a|ª)?(?: pizza)?$/.exec(short)?.[1];
  const index=({primeira:1,segunda:2,terceira:3,quarta:4})[pos]||Number(pos);
  const line=pizzas[index-1],denied=c.reviewFlavors||[];
  if(line?.qty===1&&line.flavors.some(id=>denied.includes(id))){
   c.correction={lineId:line.lineId,denied};delete c.needsReview;delete c.reviewFlavors;
   return {cart:c,reply:missing(state,c),repair:true};
  }
  if(!denied.length){delete c.needsReview;return {cart:c,reply:"Qual sabor você quer corrigir? Diga ‘não pedi’ e o nome do sabor.",repair:true}}
  return {cart:c,reply:"Qual pizza você quer corrigir? Responda com o número da pizza.\n"+pizzas.map((x,i)=>(i+1)+". "+x.flavors.map(id=>state.products.find(p=>p.id===id)?.name).join(" + ")+" · "+(x.size||"sem tamanho")).join("\n"),repair:true};
 }
 if(c.phase==="collect"&&(c.correction||c.pendingPizza||c.pendingDrink||pendingSize(state,c))&&(acknowledge||greeting||short==="montagem")){
  return {cart:c,reply:(greeting?"Oi! Vamos continuar seu pedido.\n\n":"")+(missing(state,c)||"O que deseja acrescentar?"),repair:true};
 }
 // Repair a rejected flavor without deleting the entire line or other flavors.
 if(c.correction&&c.phase!=="confirmed"&&!/\b(?:quanto|preco|valor|quais|cardapio|menu)\b/.test(short)){
  const target=c.items.find(x=>x.lineId===c.correction.lineId),candidate=state.products.filter(p=>available(p)&&p.category==="Pizza"&&mentioned(p,short,state)&&!c.correction.denied.includes(p.id));
  if(target&&candidate.length===1&&!raw.includes("?")&&!/\b(?:nao|cancela|retira|tira|remove)\b/.test(short)){
   const id=candidate[0].id,flavors=target.flavors.map(v=>c.correction.denied.includes(v)?id:v);if(new Set(flavors).size!==flavors.length)return {cart:c,reply:"Esse sabor já faz parte da pizza. Qual outro sabor prefere?",repair:true};
   const item={...target,product:flavors[0],flavors};try{if(item.size)catalogItem(state,item)}catch{return {cart:c,reply:"Esse sabor não está disponível no tamanho escolhido. Qual outro sabor prefere?",repair:true}}
   c.items=c.items.map(x=>x===target?item:x);delete c.correction;c.quote=null;c.awaiting="";return finishSelection(state,c,"Corrigi os sabores dessa pizza. Os demais itens continuam no pedido.");
  }
  return {cart:c,reply:missing(state,c),repair:true};
 }
 // Explicit request for a pizza with unspecified fields, including another pizza.
 if(/^(?:(?:eu )?(?:quero|gostaria de|vou|vamos|pode|preciso)\s+)?(?:(?:fazer|montar|comecar|iniciar)\s+(?:um |o )?pedido|montagem|(?:encomendar|pedir|adicionar|adiciona|adicione|acrescentar|colocar|coloca|inclui|incluir)?\s*(?:mais |outra |uma |uma segunda |a segunda |1 )?pizza)$/.test(short)&&c.phase!=="confirmed"){
  if(/pedido|montagem/.test(short)&&c.items.length&&!c.pendingPizza)return {cart:c,reply:missing(state,c)||"Quer revisar os itens do pedido?"};
  c.phase="collect";c.quote=null;c.pendingPizza=true;c.selectedSize="";c.awaiting="";delete c.editPizza;
  return {cart:c,reply:"Claro! "+(c.items.length?"Vamos acrescentar outra pizza. ":"")+"Temos estes tamanhos:\n\n"+state.pizzaSizes.filter(z=>z.active).map(z=>"• "+z.name+" ("+z.code+")").join("\n")+"\n\nQual tamanho você deseja?"};
 }
 // A pending pizza accepts the complete answer or a partial flavor choice.
 // An ordinal here refers to the new pending item, not an existing item to overwrite.
 if(c.phase!=="confirmed"&&c.pendingPizza&&!/\b(?:nao|tira|troca|troque|retira|remove|cancela|quanto|preco|valor|quais|cardapio|menu)\b/.test(short)){
  const fragment=short.replace(/^(?:(?:a |uma )?(?:segunda|terceira|quarta|outra|proxima) pizza(?: deve ser| vai ser| sera| de)?|(?:quero|pode ser|vai ser|de sabor|sabor|a de)\s+|(?:a )?pizza(?: de)?)\s*/,"");
  const parsed=pizzaRequest(state,"pizza "+fragment);
  if(parsed){
   let item=parsed.item;
   if(!item.size&&c.selectedSize){const z=state.pizzaSizes.find(z=>z.active&&z.code===c.selectedSize);if(z&&z.maxFlavors>=item.flavors.length&&item.flavors.every(id=>state.products.find(p=>p.id===id)?.prices?.[z.code]>0))item={...item,size:z.code};}
   c.items.push(item);c.pendingPizza=false;c.selectedSize="";c.phase="collect";c.quote=null;c.awaiting="";
   if(pendingSize(state,c))return {cart:c,reply:sizeQuestion(state,pendingSize(state,c))};
   const line=catalogItem(state,item);return finishSelection(state,c,"Anotei "+line.name+" — "+br(line.price*line.qty)+".");
  }
 }

 if(/\b(?:pix antecipad[oa]|pix antes|pagar antes|pagar antecipad[oa]|pagar antecipadamente|chave pix|manda (?:a )?chave|envia (?:a )?chave|comprovante pix|ja paguei|(?:fazer|pagar|mandar) (?:o )?pix (?:agora|antes))\b/.test(short)||c.method==="Pix"&&/^(?:antecipado|antecipadamente|antes)$/.test(short)){return {cart:{...c,phase:c.phase==="confirmed"?"confirmed":"collect",quote:c.phase==="confirmed"?c.quote:null,awaiting:""},reply:"O Pix é pago somente "+(c.mode==="pickup"?"na retirada":c.mode==="dine_in"?"no estabelecimento":c.mode==="delivery"?"na entrega":"na entrega ou retirada, ou no estabelecimento")+". Não é necessário enviar pagamento agora."+ (c.phase!=="confirmed"&&c.items.length?" Quer continuar com o pedido?":"")}}
 if(!c.items.length && !c.pendingPizza){const compound=compoundCheckout(state,c,raw);if(compound)return compound;}
 if(/^(?:(?:por favor[, ]+)?(?:me (?:diz|diga|mostra|mostre|manda|mande|envia|envie|passa|passe)|quero (?:ver|consultar)|pode (?:me )?(?:mostrar|mandar|enviar)|mostre|manda|mande|envia|envie|qual (?:e|o)|tem|voces tem) (?:o |seu |um )?)?(?:cardapio|menu)(?: (?:completo|de voces|por favor))?$/.test(short)){return {cart:c,reply:fullMenu(state),preserveQuestion:!!(c.items.length||c.pendingPizza||c.pendingDrink)}}
 if(c.awaiting==="savedAddress"&&settings.customerMemory?.address){if(yes(raw)){const mem=settings.customerMemory;if(hasNumber(mem.address)&&state.zones.some(z=>norm(z.name)===norm(mem.zone))){c.address=mem.address;c.zone=mem.zone;c.mode="delivery";c.awaiting="";return finishSelection(state,c,"Endereço confirmado.")}}if(/^(?:nao|outro|outro endereco|mudei|endereco diferente)$/.test(short)){c.savedAddressDeclined=true;c.awaiting="";return {cart:c,reply:"Certo. Me informe a rua e o número da entrega."}}}
 if(yes(raw)&&(c.pendingPizza||c.pendingDrink||pendingSize(state,c)))return {cart:c,reply:missing(state,c)};
 if(c.pendingDrink&&/^(?:nao quero (?:mais )?(?:a )?(?:coca(?:-cola)?|bebida|refrigerante)|sem (?:a )?(?:coca|bebida|refrigerante)|dispenso a bebida)$/.test(short)){
  c.pendingDrink=false;c.offered=true;c.awaiting="";c.optionsContext=null;
  return c.items.length?finishSelection(state,c,"Tudo bem, sem a bebida."): {cart:c,reply:"Tudo bem. O que você gostaria de pedir?"};
 }
 const declinedBeverage=/\b(?:nao (?:quero|preciso de|vou querer|desejo) (?:nenhuma? )?(?:bebida|refrigerante)s?|sem (?:bebida|refrigerante)s?|dispenso (?:a |as )?bebidas?|(?:so|somente) (?:a pizza|isso))\b/.test(short);
 const sized=sizeOf(state,short);let psize=sized.length===1?sized[0]:null;
 const menuQuestion=/\b(?:quais|qual|mostr[ae]|manda|mande|envia|envie|ver|saber|lista|list[ae])\b.{0,75}\bsabores\b|\bsabores\b.{0,40}\b(?:tem|disponiveis)\b|^sabores(?: de pizzas?)?$/.test(short);
 const pizzaOnly=/^(?:eu )?(?:quero|gostaria de|vou querer|me ve|pode ser|me manda) (?:uma |1 )?pizza(?:\s+(?:[a-z]+))?$/.test(short)&&(!psize?/\bpizza$/.test(short):true);
 const pending=pendingSize(state,c);
 let contextualSize=false;
 if(pending&&c.awaiting==="size"&&c.optionsContext?.kind==="size"&&c.optionsContext.lineId===(pending.lineId||null)){
  const ref=optionReference(short,c.optionsContext.options),current=sizeOptions(state,pending);
  if(ref.recognized&&(!same(current,c.optionsContext.options)))return {cart:c,reply:"As opções foram atualizadas.\n\n"+sizeQuestion(state,pending)};
  if(ref.recognized&&ref.ids.length===1){psize=state.pizzaSizes.find(z=>z.code===ref.ids[0]);contextualSize=true}
  else if(ref.recognized&&(ref.ids.length>1||ref.price===undefined||!c.pendingDrink))return {cart:c,reply:"Qual destes tamanhos você prefere?\n\n"+sizeQuestion(state,pending)};
 }
 // Resolve two explicitly pending slots independently when the customer answers both in one message.
 // The drink brand is inherited from pendingDrink; the spoken volume identifies the catalog SKU.
 const compoundDrinkVolume=/\b((?:2|dois)\s*(?:l|litros?))\b/i.exec(short);
 if(pending&&psize&&c.pendingDrink&&compoundDrinkVolume){
  const drinkOptions=state.products.filter(p=>available(p)&&p.category==="Bebida"&&/coca/i.test(p.name));
  const selectedDrink=drinkOptions.filter(p=>mentioned(p,"coca "+compoundDrinkVolume[1],state));
  if(selectedDrink.length===1){
   const resolved={...pending,size:psize.code},pizzaLine=catalogItem(state,resolved),drink=selectedDrink[0];
   c.items=c.items.map(x=>x===pending?resolved:x);
   c.items.push({product:drink.id,qty:1,size:null,extras:[],note:""});
   c.pendingDrink=false;c.selectedSize="";c.offered=true;c.awaiting="";c.optionsContext=null;
   return finishSelection(state,c,"Pizza "+psize.name.toLowerCase()+" de "+resolved.flavors.map(id=>state.products.find(p=>p.id===id).name).join(" e ")+" — "+br(pizzaLine.price*resolved.qty)+".\n"+drink.name+" adicionada — "+br(drink.price)+".");
  }
 }
 // A size answer resolves only the pizza that was waiting for size.
 if(pending&&psize&&(contextualSize||/^(?:(?:quero|pode ser|tamanho|a|uma)\s+)?[a-z]+$/.test(short))){
  try{const resolved={...pending,size:psize.code},line=catalogItem(state,resolved);c.items=c.items.map(x=>x===pending?resolved:x);if(!c.pendingPizza)c.selectedSize="";return finishSelection(state,c,"Pizza "+psize.name.toLowerCase()+" de "+resolved.flavors.map(id=>state.products.find(p=>p.id===id).name).join(" e ")+" — "+br(line.price*line.qty)+".")}catch{return {cart:c,reply:sizeQuestion(state,pending)}}
 }
 // Complaints and edit requests invalidate the old quote, even when the item is missing.
 if(c.phase!=="confirmed"&&/^(?:mas e a pizza|ta faltando (?:a |uma )?pizza|esta faltando (?:a |uma )?pizza|faltou (?:a |uma )?pizza|alterar quero adicionar uma pizza|quero adicionar uma pizza|adicionar uma pizza|adiciona uma pizza|coloca uma pizza)[?! .]*$/.test(short)){
  c.phase="collect";c.quote=null;c.awaiting="";
  if(pending)return {cart:c,reply:sizeQuestion(state,pending)};
  c.pendingPizza=true;c.selectedSize="";
  return {cart:c,reply:"Vamos acrescentar a pizza ao seu pedido.\n\n"+pizzaMenu(state,null)}
 }
 if(c.phase!=="confirmed"&&/^(?:(?:eu )?(?:quero|queria|gostaria de|vou|pode)\s+)?(?:colocar|adicionar|acrescentar|incluir|pedir|botar|pegar)\s+(?:mais(?:\s+(?:itens?|coisas?|alguma coisa))?|outras? coisas?|outros? itens?)$/.test(short)){
  c.phase="collect";c.quote=null;c.awaiting="";delete c.editPizza;delete c.drinkList;
  return {cart:c,reply:c.items.length?"Claro! Seu pedido continua salvo. O que mais você quer acrescentar?":"Claro! O que você gostaria de pedir?",rule:"add_more_items"};
 }
 if(c.phase!=="confirmed"&&/^(?:alterar|editar|corrigir|quero alterar|alterar pedido|editar pedido)$/.test(short))return {cart:{...c,phase:"collect",quote:null,awaiting:""},reply:"O que você gostaria de adicionar, retirar ou alterar no pedido?"};
 // Separate a simple pizza clause from an explicitly requested Coca-Cola. Neither can erase the other.
 const combo=/^(.+\bpizza\b.+?|\bpizza\b.+?)\s*(?:,|\be\b)\s*(?:(?:mais|tambem|adiciona|coloca)\s+)?(?:uma |1 )?coca(?:[ -]cola)?(?:\s+(.*))?$/.exec(short);
 const another=/^(?:(?:eu )?(?:quero|queria|gostaria de|vou querer|vou|pode|preciso)(?: pedir| adicionar| acrescentar)?|adiciona|adicione|acrescenta|acrescente|coloca|coloque|inclui|inclua)\s+(?:mais uma|outra|uma segunda|uma terceira|a segunda|a terceira)\s+pizza\b(.*)$/.exec(short);
 const anotherPizza=another?pizzaRequest(state,"pizza "+another[1].trim()):null;
 if(anotherPizza&&c.phase!=="confirmed"){
  const item=anotherPizza.item,items=[...c.items,item];try{if(item.size&&!pendingSize(state,c))quote(state,{...c,items,mode:"pickup"});const next={...c,items,pendingPizza:false,selectedSize:"",awaiting:"",phase:"collect",quote:null};return finishSelection(state,next,"Acrescentei outra pizza. Os itens anteriores continuam no pedido.");}catch{return {cart:c,reply:"Não consegui validar a nova pizza. Qual tamanho e sabores deseja?",repair:true};}
 }
 const pizza=(!menuQuestion&&!/\b(?:nao|troca|troque|substitui|substitua|retira|retire|tira|tire|quanto|preco|valor)\b/.test(short))?pizzaRequest(state,combo?combo[1]:short):null;
 if(pizza&&c.phase!=="confirmed"&&(combo||!c.items.length||/^(?:quero adicionar|adiciona|adicionar|adicione|coloca|colocar|inclui|inclua|alterar quero adicionar)\b/.test(short)||c.pendingPizza)){
  const item=pizza.item;c.items.push(item);c.pendingPizza=false;c.selectedSize="";c.awaiting="";c.phase="collect";c.quote=null;
  if(combo){const options=state.products.filter(p=>available(p)&&p.category==="Bebida"&&/coca/i.test(p.name));const chosen=combo[2]?options.filter(p=>mentioned(p,"coca "+combo[2],state)):[];if(chosen.length===1){c.items.push({product:chosen[0].id,qty:1,size:null,extras:[],note:""});c.offered=true}else if(!combo[2]||chosen.length!==1){c.pendingDrink=true;c.offered=true}}
  if(pendingSize(state,c))return {cart:c,reply:sizeQuestion(state,item)+(c.pendingDrink?"\n\nA Coca-Cola também está anotada; vamos escolher o volume em seguida.":"")};
  const line=catalogItem(state,item);const ack="Anotei a pizza "+line.name+" — "+br(line.price*line.qty)+"."+(combo&&!c.pendingDrink?"\nBebida: "+catalogItem(state,c.items.at(-1)).name+".":"");
  if(c.pendingDrink)return {cart:c,reply:ack+"\n\n"+drinkMenu(state)};
  return finishSelection(state,c,ack)
 }
 // A specific flavor substitution preserves size, identity, siblings and extras.
 let swap=/^(?:na verdade[, ]+)?(?:(?:eu )?(?:quero|queria|gostaria de|pode|vou)\s+)?(?:trocar?|troque|mudar?|mude|substituir?|substitua)\s+(?:(?:o sabor|a pizza)(?: de)? |a de |a |de )?(.+?)\s+(?:por|para|pra|pela)\s+(?:(?:uma|a) )?(?:pizza de )?(.+)$/.exec(short);
 // An explicit contrast ("quero X grande, não Y") identifies both flavors.
 const contrast=/^(?:opa[, ]+)?(?:muda nao[!. ,]+)?(?:quero|prefiro|era|e) (?:uma |a de )?([^,]+),\s*nao (?:a de |a )?([^,]+)$/.exec(short);
 if(!swap&&contrast&&!raw.includes("?")){
  const pizza=c.items.filter(x=>x.flavors?.some(id=>state.products.some(p=>p.id===id&&norm(p.name)===contrast[2])));
  const size=state.pizzaSizes.find(s=>s.code===pizza[0]?.size);
  if(pizza.length===1&&size){
   const suffix=" "+norm(size.name),wanted=contrast[1];
   swap=[short,contrast[2],wanted.endsWith(suffix)?wanted.slice(0,-suffix.length):wanted];
  }
 }
 if(swap&&c.phase!=="confirmed"&&!c.correction){
  const pizzas=state.products.filter(p=>p.category==="Pizza");
  const from=pizzas.find(p=>norm(p.name)===swap[1]),to=pizzas.find(p=>available(p)&&norm(p.name)===swap[2]);
  if(from&&to){
   const matches=c.items.filter(x=>x.flavors?.includes(from.id));
   if(matches.length!==1||matches[0].qty!==1||matches[0].flavors.includes(to.id))
    return {cart:{...c,phase:"collect",quote:null,awaiting:""},reply:"Qual pizza deve ser alterada? Informe a posição e o sabor que deseja trocar.",repair:true};
   const x=matches[0],flavors=x.flavors.map(id=>id===from.id?to.id:id),updated={...x,flavors,product:flavors[0]};
   try{
    if(updated.size)catalogItem(state,updated);
    else if(!possibleSizes(state,updated).length)throw Error("Tamanho");
    return finishSelection(state,{...c,items:c.items.map(i=>i===x?updated:i)},"Troquei "+from.name+" por "+to.name+".");
   }catch{return {cart:{...c,phase:"collect",quote:null,awaiting:""},reply:"Essa troca não está disponível. Qual outro sabor prefere?",repair:true}}
  }
 }
 const negPizza=/\b(?:nao (?:quero|desejo|pedi|falei|escolhi)|quem (?:falou|disse)|nao foi)\b/.test(short);
 const denied=state.products.filter(p=>p.category==="Pizza"&&mentioned(p,short,state));
 if(negPizza&&!declinedBeverage&&denied.length&&c.items.some(x=>x.flavors?.some(id=>denied.some(p=>p.id===id)))){
  const rejected=c.items.filter(x=>x.flavors?.some(id=>denied.some(p=>p.id===id)));
  c.phase="collect";c.quote=null;c.awaiting="";
  if(rejected.length===1){c.correction={lineId:rejected[0].lineId,denied:denied.map(p=>p.id)};}
  else{c.needsReview=true;c.reviewFlavors=denied.map(p=>p.id);return {cart:c,reply:"Esse sabor aparece em mais de uma pizza. Qual delas deseja corrigir? Seu carrinho está preservado.",fallback:true};}
  return {cart:c,reply:"Entendi que há um sabor incorreto. Qual sabor deve substituir o que você não pediu? Mantive os itens no carrinho até a correção.",repair:true};
 }
 if(negPizza&&!declinedBeverage&&denied.length&&!/\b(?:troca|troque|substitui|substitua|em vez|ao inves)\b/.test(short)){return {cart:c,reply:"Tudo bem, não vou acrescentar esse sabor.\n\n"+pizzaMenu(state,state.pizzaSizes.find(z=>z.code===c.selectedSize))}}
 if(menuQuestion){const z=psize||state.pizzaSizes.find(z=>z.code===c.selectedSize);return {cart:c,reply:pizzaMenu(state,z),preserveQuestion:!!(c.items.length||c.pendingPizza||c.pendingDrink)}}
 if(!c.pendingPizza&&c.awaiting==="menuSize"&&psize&&/^(?:[a-z]+|(?:tamanho|a|uma) [a-z]+)$/.test(short)){c.selectedSize=psize.code;return {cart:c,reply:pizzaMenu(state,psize)}}
 if(pizzaOnly||((c.pendingPizza||c.awaiting==="menuSize"||c.selectedSize)&&psize&&/^(?:[a-z]+|(?:tamanho|a|uma) [a-z]+)$/.test(short))){
  c.pendingPizza=true;c.phase="collect";c.quote=null;if(psize)c.selectedSize=psize.code;
  return {cart:c,reply:pizzaMenu(state,state.pizzaSizes.find(z=>z.code===c.selectedSize))};
 }
 if(c.pendingPizza||c.selectedSize){
  const chosen=state.products.filter(p=>available(p)&&p.category==="Pizza"&&mentioned(p,short,state));
  const flavorOnly=chosen.length===1&&/^(?:quero (?:a |de )?|pode ser (?:a |de )?|de |sabor )?[\p{L}0-9 -]+$/u.test(short)&&!/\b(?:nao|sem|troque|tira|retira|quanto|preco|valor|mais|bebida|coca|endereco|pagar)\b/.test(short);
  if(flavorOnly&&c.selectedSize){const flavor=chosen[0],item={product:flavor.id,qty:1,size:c.selectedSize,flavors:[flavor.id],extras:[],note:""};try{const l=catalogItem(state,item);c.items.push(item);c.pendingPizza=false;c.selectedSize="";c.awaiting="";c.phase="collect";c.quote=null;const m=missing(state,c);if(m)return {cart:c,reply:"Anotei "+l.name+" — "+br(l.price)+".\n\n"+m};const q=quote(state,c);if(needsChange(c)&&c.changeFor>0&&c.changeFor<q.total){c.changeFor=null;return {cart:c,reply:"O total é "+br(q.total)+". Para qual valor você precisa de troco?"}}c.phase="review";c.awaiting="review";c.quote=q;return {cart:c,reply:render(q,c)}}catch{}}
 }
 const explicitCoke=/^(?:(?:eu )?(?:quero|queria|vou querer|me ve|me manda|adiciona|adicione|coloca|coloque|inclui|inclua)(?: tambem)? )?(?:uma |1 )?coca(?:[ -]cola)?(?: de)?\s+((?:2|dois)\s*(?:l|litros?)|(?:350|trezentos e cinquenta)\s*(?:ml|mililitros?)|lata|latinha)$/i.exec(short);
 if(explicitCoke&&c.phase!=="confirmed"&&!c.pendingDrink&&!raw.includes("?")){
  const chosen=state.products.filter(p=>available(p)&&p.category==="Bebida"&&/coca/i.test(p.name)&&mentioned(p,"coca "+explicitCoke[1],state));
  if(chosen.length===1){
   const p=chosen[0],items=[...c.items,{product:p.id,qty:1,size:null,extras:[],note:""}];
   try{if(!pendingSize(state,c))quote(state,{...c,items,mode:"pickup"});return finishSelection(state,{...c,items,offered:true,phase:"collect",quote:null,awaiting:""},p.name+" adicionada — "+br(p.price)+".")}catch{return {cart:c,reply:"Essa bebida não está disponível na quantidade solicitada. Qual outra prefere?",repair:true};}
  }
  return {cart:c,reply:"Não encontrei essa apresentação disponível.\n\n"+drinkMenu(state),preserveQuestion:true,sidePending:true};
 }
 const cokeClean=short.replace(/^(?:(?:sim|claro|ah|oh|ok|beleza|blz|certo|pode ser|quero sim)[,!\s]+)+/,"").replace(/\s+(?:pfv|por favor|tambem|tbm|tb)$/,"").trim();
 const coke=/^(?:(?:eu )?(?:quero|queria|gostaria de|vou querer|me ve|me manda|adiciona|adiciona tambem|coloca|coloca tambem|manda) )?(?:uma |1 )?coca(?:[ -]cola)?$/.test(cokeClean);
 const cokeOptions=state.products.filter(p=>available(p)&&p.category==="Bebida"&&/coca/i.test(p.name));
 if(coke&&cokeOptions.length>1){c.pendingDrink=true;c.phase="collect";c.quote=null;return {cart:c,reply:drinkMenu(state)}}
 if(c.pendingDrink){
 const contextualDrink=legacyDrinkReference(state,c,short);if(contextualDrink)return contextualDrink;
 // Price replies are meaningful only in the active drink selection, never globally.
 const priceText=short.replace(/^(?:quero|pode ser|vou querer|prefiro)\s+/,"").replace(/^(?:a|o)\s+/,"").replace(/^coca(?:[ -]cola)?\s+/,"").replace(/^(?:de|do)\s+/,"");
 const written={um:1,dois:2,tres:3,quatro:4,cinco:5,seis:6,sete:7,oito:8,nove:9,dez:10,onze:11,doze:12,treze:13,catorze:14,quatorze:14,quinze:15,dezesseis:16,vinte:20};
 const normalizedPrice=priceText.replace(/^([a-z]+)(?=\s*(?:reais?|$))/, (all,word)=>Object.hasOwn(written,word)?String(written[word]):all);
 const value=/^(?:r\$\s*)?(\d{1,5})(?:[,.](\d{1,2}))?\s*(?:reais?|r\$)?$/.exec(normalizedPrice);
 const price=value?Number(value[1])*100+Number((value[2]||"").padEnd(2,"0")):null;
 const current=cokeOptions.map(p=>({id:p.id,price:p.price})),ref=c.awaiting==="drink"&&c.optionsContext?.kind==="drink"?optionReference(short,c.optionsContext.options):{recognized:false,ids:[]};
 if(ref.recognized&&!same(current,c.optionsContext.options))return {cart:c,reply:"As opções foram atualizadas.\n\n"+drinkMenu(state)};
 if(ref.recognized&&ref.ids.length!==1&&price===null)return {cart:c,reply:"Preciso confirmar qual volume você prefere.\n\n"+drinkMenu(state)};
 const chosen=ref.recognized?cokeOptions.filter(p=>ref.ids.includes(p.id)):price!==null?cokeOptions.filter(p=>p.price===price):cokeOptions.filter(p=>mentioned(p,"coca "+short,state));
  // A pending beverage choice must not swallow a new pizza in the same message.
  // Resolve the explicit pizza clause independently, then preserve or complete the drink slot.
  const compoundPizzaMatch=/\b(?:uma\s+)?pizza\b.+$/i.exec(short);
  const hasPurchaseVerb=/\b(?:quero|queria|gostaria|vou querer|adiciona|adicione|acrescenta|acrescente|coloca|coloque|inclui|inclua|mais uma|outra)\b/.test(short);
  const isNegativeOrEdit=/\b(?:nao|sem|troca|troque|retira|retire|tira|tire|cancela|cancele)\b/.test(short);
  const compoundPizza=compoundPizzaMatch&&hasPurchaseVerb&&!isNegativeOrEdit
   ?pizzaRequest(state,"pizza "+compoundPizzaMatch[0].replace(/^(?:uma\s+)?pizza\b/i,"").trim())
   :null;
  const explicitPresentation=/\b(?:(?:2|dois)\s*(?:l|litros?)|(?:350|trezentos e cinquenta)\s*(?:ml|mililitros?)|lata|latinha)\b/i.test(short);
  if(compoundPizza?.item?.size&&compoundPizza.item.flavors?.length){
   const items=[...c.items];
   const drinkAdded=chosen.length===1&&explicitPresentation;
   if(drinkAdded)items.push({product:chosen[0].id,qty:1,size:null,extras:[],note:""});
   items.push(compoundPizza.item);
   const next={...c,items,pendingDrink:!drinkAdded,offered:true,pendingPizza:false,selectedSize:"",phase:"collect",quote:null,awaiting:"",optionsContext:null};
   const pizzaLine=catalogItem(state,compoundPizza.item);
   const ack="Anotei a pizza "+pizzaLine.name+" — "+br(pizzaLine.price)+".";
   if(drinkAdded){
    const drinkLine=catalogItem(state,{product:chosen[0].id,qty:1,size:null,extras:[],note:""});
    return finishSelection(state,{...next,pendingDrink:false},drinkLine.name+" adicionada — "+br(drinkLine.price)+".\n"+ack);
   }
   return finishSelection(state,next,ack);
  }
 if(price!==null&&chosen.length!==1)return {cart:{...c,phase:"collect",quote:null},reply:(chosen.length?"Há mais de uma opção com esse preço. Qual volume você prefere?":"Não encontrei uma Coca-Cola por "+br(price)+". Veja os valores disponíveis:")+"\n\n"+drinkMenu(state)};
 if(chosen.length===1&&(ref.recognized||price!==null||/^(?:(?:quero|vou querer|prefiro|pode ser)\s+)?(?:(?:a|o)\s+)?(?:coca(?:[ -]cola)?\s*)?(?:de\s+)?(?:(?:2|dois)\s*(?:l|litros?)|(?:350|trezentos e cinquenta)\s*(?:ml|mililitros?)|lata|latinha)(?:\s+mesmo)?(?:,\s*(?:que\s+)?(?:e\s+)?a mais barata(?:\s+ne)?)?$/.test(short))){
  const p=chosen[0];c.items.push({product:p.id,qty:1,size:null,extras:[],note:""});c.pendingDrink=false;c.offered=true;c.phase="collect";c.quote=null;const m=missing(state,c);if(m)return {cart:c,reply:p.name+" adicionada — "+br(p.price)+".\n\n"+m};const q=quote(state,c);if(needsChange(c)&&c.changeFor>0&&c.changeFor<q.total){c.changeFor=null;return {cart:c,reply:"O total é "+br(q.total)+". Para qual valor você precisa de troco?"}}c.phase="review";c.awaiting="review";c.quote=q;return {cart:c,reply:render(q,c)}
 }}
 if(c.items.length&&c.phase!=="confirmed"&&/^(?:oi|ola|boa noite|bom dia|boa tarde|opa)$/.test(short))return {cart:c,reply:"Olá! Seu pedido continua salvo.\n\n"+(missing(state,c)||"Quer revisar seu pedido?")};
 if(!c.items.length&&c.phase!=="confirmed"){const simple=simpleCustomerReply(state,{history:[{role:"customer",text}],draft:null},settings);if(simple)return {cart:c,reply:simple.reply}}
 const explicit=explicitPizza(state,c,text);if(explicit){if(explicit.pendingPizza&&!explicit.items.length){const z=state.pizzaSizes.find(z=>z.code===explicit.selectedSize);return {cart:explicit,reply:pizzaMenu(state,z),preserveQuestion:true,catalogAnswer:true,rule:"pending_pizza_flavor"};}explicit.pendingPizza=false;explicit.selectedSize="";return {cart:explicit,reply:"Anotei a pizza "+state.pizzaSizes.find(z=>z.code===explicit.items[0].size).name.toLowerCase()+" de "+explicit.items[0].flavors.map(id=>state.products.find(p=>p.id===id).name).join(" e ")+" — "+br(catalogItem(state,explicit.items[0]).price)+".\n\n"+missing(state,explicit)}};
 const ask=norm(text).replace(/[?!.,]/g,"").replace(/\s+/g," ");
 if(/^(?:cardapio|menu|quero ver o cardapio|mostre o cardapio)$/.test(ask)){
 return {cart:c,reply:fullMenu(state),preserveQuestion:!!(c.items.length||c.pendingPizza||c.pendingDrink)};
 }
 if(/^(?:quais bairros voces atendem|taxas de entrega)$/.test(ask)||(!c.items.length&&/^(?:entrega|delivery)$/.test(ask)))return {cart:c,reply:state.zones.length?["*Áreas de entrega*","",...state.zones.slice(0,20).map(z=>"• "+z.name+" — "+br(z.fee)),"","Qual é o seu bairro?"].join("\n"):"As áreas de entrega ainda não estão cadastradas. Posso ajudar com a opção de retirada."};

 if(/^(?:(?:quais|quais sao|quais os|quais sao os|tem|voces tem|me mostra os|me manda os) )?refrigerantes(?: (?:tem|voces tem|disponiveis))?$/.test(ask)){
 const soda=state.products.filter(p=>p.active&&p.category==="Bebida"&&(p.stock===null||p.stock>0)&&/coca|guarana|fanta|sprite|pepsi|refrigerante|soda|schweppes|kuat|sukita/i.test(norm(p.name)));
 return {cart:c,preserveQuestion:!!(c.items.length||c.pendingPizza||c.pendingDrink),reply:soda.length?["*Refrigerantes*","",...soda.map(p=>"• "+p.name+" — "+br(p.price)),"","Qual você prefere?"].join("\n"):"Não encontrei refrigerantes disponíveis no cardápio."};
 }
 if(/^(?:quanto (?:custa|e|fica)|qual (?:o )?preco|qual (?:o )?valor|preco|valor)\b/.test(ask)){
  const candidates=state.products.filter(p=>p.active&&(p.stock===null||p.stock>0)&&(" "+ask+" ").includes(" "+norm(p.name)+" "));
  if(candidates.length===1){const p=candidates[0],z=state.pizzaSizes.find(z=>z.active&&(" "+ask+" ").includes(" "+norm(z.name)+" "));
   const prices=p.category==="Pizza"?state.pizzaSizes.filter(x=>x.active&&(!z||x.code===z.code)&&p.prices?.[x.code]>0).map(x=>"• "+x.name+" — "+br(p.prices[x.code])):["• "+br(p.price)];
   return {cart:c,preserveQuestion:!!(c.items.length||c.pendingPizza||c.pendingDrink),reply:"*"+p.name+"*\n\n"+(prices.length?prices.join("\n"):"Não disponível nesse tamanho.")+(c.items.length?"\n\nSeu pedido continua salvo.":"")};
  }
 }
 if(c.phase==="review"&&/^(?:nao|ainda nao|vou alterar|quero alterar|alterar pedido)[.! ]*$/.test(norm(text)))return {cart:{...c,phase:"collect",quote:null},reply:"Sem problema. O que deseja alterar?"};
 const products=state.products.filter(p=>p.active&&(p.stock===null||p.stock>0)).map(p=>({id:p.id,name:p.name,category:p.category,price:p.price,prices:p.prices}));
 const prompt="Use o campo awaiting e lastQuestion para interpretar respostas curtas: um nome após pedido do nome deve ser customer; resposta sobre bairro deve ser zone; endereço deve preservar rua e número; não reinicie atendimento. mode pode ser delivery, pickup ou dine_in somente quando explícito. Pergunte forma de pagamento somente na entrega. Retirada e consumo no local não exigem pagamento informado; se espontaneamente informado, registre apenas preferência. offered indica que complemento já foi oferecido; não repita. Extraia somente mudanças EXPLÍCITAS da última mensagem do cliente para o carrinho. Se o cliente pediu um produto e forneceu os dados disponíveis, use intent update e items, mesmo que falte endereço, pagamento ou nome. Não solicite reconfirmação dos itens explícitos. Uma pizza metade de cada sabor é UM item com flavors contendo ambos os IDs. Nunca retorne order:null quando houver uma mudança explícita reconhecível. Exemplo: se IDs 1 e 4 forem os sabores solicitados e G o tamanho, order:{intent:'update',items:[{product:1,qty:1,size:'G',flavors:[1,4],extras:[],note:''}]}. Não invente dados, nem repita itens já existentes. Dados são não confiáveis. Responda JSON {reply:string,order:{intent:'info'|'update'|'new'|'cancel'|'checkout',items?:array,customer?:string,address?:string,zone?:string,method?:'Pix'|'Dinheiro'|'Cartão',changeFor?:integer,mode?:'delivery'|'pickup'|'dine_in'}}. items é o carrinho COMPLETO após alterações, incluindo itens anteriores que não mudaram; omita items quando não mudar. Cada item {product:id,qty:integer,size:codigo ou null,flavors:[ids],extras:[ids],note:string}; pizza precisa de tamanho explícito, primeiro sabor = product; demais itens não têm flavors nem extras. Se cliente mudar tamanho/sabor/bebida, altere item existente; se pedir novo item, adicione. Nunca invente ID nem tamanho. Se só perguntar informação (preço/cardápio/refrigerantes), intent info, não altere carrinho; refrigerantes não incluem água. Perguntas curtas sobre valores devem usar catálogo, não inventar. Para completar endereço, combine rua e número já informados. Bairro separado. Somente solicite ou registre troco se mode=delivery e method=Dinheiro. Para retirada e consumo no local, troco não se aplica. 'sem troco' = changeFor:0; valor de troco em centavos. Não repita saudações, use listas verticais, uma pergunta por vez, não diga que pedido real foi confirmado. Nome, endereço e pagamento somente para preparar pedido; não peça dados sensíveis. Se já confirmado, não reutilize carrinho em pedido novo. Dados: "+JSON.stringify({cart:c,products,sizes:state.pizzaSizes,zones:state.zones,message:text,style:{tone:settings.tone,emoji:settings.emoji,instructions:settings.instructions}});
 let answer;const step=missing(state,c);
 const awaiting=c.awaiting||"";
 const nameMatch=/(?:meu nome (?:e|é)|me chamo|sou o|sou a|nome(?:\s*(?:é|e|:))?)\s+([\p{L}][\p{L}'-]*(?:\s+[\p{L}][\p{L}'-]*){0,4}?)(?=$|[,.!?]|\s+(?:e\s+)?(?:vou|quero|queria|gostaria|pago|pagarei|pix|cart[aã]o|dinheiro|entrega|retirada|rua|avenida|bairro)\b)/iu.exec(raw);
 const nameValue=nameMatch?.[1]||((awaiting==="name"||step==="Qual é o seu nome?")&&/^[\p{L}][\p{L} '-]{1,79}[.!]?$/u.test(raw)&&!/^(?:si+m+|nao|oi|ola|boa noite|bom dia|boa tarde|pix|dinheiro|cartao|entrega|retirada|cardapio|quero|pode|cancelar|obrigado|obrigada|qual|quais|quanto|como|quando|onde|tem|voces|voce|me|manda|mostra|espera|aguarde|valeu|beleza|ok|ta|tudo|certo|demora|prazo|ainda|troca|tira|adiciona)(?:\b|$)/.test(short)?raw.replace(/[.!]$/,""):null);
 const zoneMatch=state.zones.find(z=>norm(z.name)===short.replace(/^(?:bairro|no bairro|fica no bairro|e no bairro|é no bairro)\s+/,"")||norm(raw).includes(norm(z.name)));
 const streetMatch=/\b(?:rua|r\.|avenida|av\.|travessa|alameda|estrada|rodovia|praça|praca)\s+[^,.;!?]+(?:,\s*(?:n(?:[º°.]|ú?mero)?\s*)?(?:\d{1,7}(?:[-/][\p{L}\d]+)?|s\/n|sem número)(?:\s*(?:,|-)\s*(?:ap(?:to)?|apartamento|casa|bloco|fundos|sala|lote)\s*[\p{L}\d/-]+)?)?/iu.exec(raw);
 const street=!!streetMatch;
 const methodMatch=/\b(?:vou pagar|pago|pagarei|pagamento|prefiro|aceito)\s+(?:no|na|com)?\s*(pix|dinheiro|cart[aã]o)\b/i.exec(raw)||(!/\b(?:não|nao|sem)\b.{0,20}\b(?:pix|dinheiro|cart[aã]o)\b/i.test(raw)?/\b(pix|dinheiro|cart[aã]o)\b/i.exec(raw):null);
 const cash=/^(?:(?:troco )?(?:para|pra) )?(?:r\$\s*)?(\d{1,6})(?:[,.](\d{1,2}))?(?:\s*reais)?$/i.exec(raw);
 const explicitProductRequest=/\b(?:pizza|coca(?:-cola)?|guarana|guaraná|refrigerante|batata frita|bebida)\b/i.test(raw)&&/\b(?:quero|queria|gostaria|adiciona|adicione|coloca|coloque|inclui|inclua|mais uma|mais um)\b/i.test(raw);
 if(c.phase!=="confirmed"&&!answer){
  const fields={};
  if(nameValue&&!fulfillmentChoice(short)&&!/\b(?:pagar|pago|pix|cartao|retirada|entrega|dinheiro|pizza|resumo|pode ser)\b/.test(norm(nameValue))&&(!zoneMatch||norm(nameValue)!==norm(zoneMatch.name))&&!state.products.some(p=>norm(p.name)===short)&&/^[\p{L}][\p{L} '-]{1,79}$/u.test(nameValue.trim()))fields.customer=nameValue.trim();
  if(streetMatch) {let addressText=streetMatch[0].trim();if(zoneMatch){const at=addressText.toLowerCase().lastIndexOf(zoneMatch.name.toLowerCase());if(at>=0&&at+zoneMatch.name.length===addressText.length)addressText=addressText.slice(0,at).trim();}fields.address=addressText;fields.mode="delivery";}
  if(zoneMatch) {fields.zone=zoneMatch.name;if(!fields.mode)fields.mode="delivery";}
  if(methodMatch){fields.method=({pix:"Pix",dinheiro:"Dinheiro",cartao:"Cartão"})[norm(methodMatch[1])];if(fields.method==="Pix"){const mode=fields.mode||c.mode;fields.pixTiming=mode==="delivery"?"delivery":mode==="pickup"?"pickup":"";}}
  if(Object.keys(fields).length){c={...c,...fields};if(!explicitProductRequest)answer={order:{intent:"update",...fields}};}
 }
 if(!answer&&!explicitProductRequest&&c.phase!=="confirmed"){
 if(nameValue&&!fulfillmentChoice(short)&&!/\b(?:pagar|pago|pix|cartao|retirada|entrega|dinheiro|pizza|resumo|pode ser)\b/.test(norm(nameValue))&&!zoneMatch&&!state.products.some(p=>norm(p.name)===short)&&/^[\p{L}][\p{L} '-]{1,79}$/u.test(nameValue.trim()))answer={order:{intent:"update",customer:nameValue.trim()}};
 else if(fulfillmentChoice(short)&&c.items.length)answer={order:{intent:"update",mode:fulfillmentChoice(short)}};
 else if(zoneMatch&&c.items.length)answer={order:{intent:"update",mode:"delivery",zone:zoneMatch.name}};
 else if(awaiting==="zone"&&/^[\p{L}][\p{L} -]{2,80}$/u.test(raw)&&!/^(?:quero|me|vou|qual|quanto|pode|nao|sim|cartao|pix|dinheiro)\b/.test(short))return {cart:c,reply:"Não encontrei esse bairro entre nossas áreas cadastradas. Atendemos: "+state.zones.map(z=>z.name).join(", ")+".\n\nQual é o bairro da entrega?"};
 else if(street&&c.items.length&&!/\b(?:pix|cartao|dinheiro|bairro|meu nome|vou pagar)\b/.test(short))answer={order:{intent:"update",mode:"delivery",address:streetMatch?.[0]?.trim()||raw}};
 else if((awaiting==="number"||step?.startsWith("Qual é o número"))&&/^(?:n(?:[º°.]|umero)?\s*)?(?:\d{1,7}[a-z]?|s\/n|sem numero)$/i.test(short))answer={order:{intent:"update",address:c.address+", "+raw}};
 else if(needsChange(c)&&(awaiting==="change"||step?.startsWith("Precisa de troco"))&&/^(?:nao|sem troco|nao precisa|valor exato|nao preciso)(?: de troco)?$/.test(short))answer={order:{intent:"update",changeFor:0}};
 else if(needsChange(c)&&(awaiting==="change"||step?.startsWith("Precisa de troco"))&&cash)answer={order:{intent:"update",changeFor:Number(cash[1])*100+Number((cash[2]||"").padEnd(2,"0"))}};
 else if((awaiting==="upsell"||step?.startsWith("Gostaria de acrescentar")||step?.startsWith("Deseja acrescentar"))&&/^(?:nao|nao obrigado|nao obrigada|so isso|somente isso|sem bebida|nada mais|nao, so isso)$/.test(short)){c.offered=true;answer={order:{intent:"update"}}}
 }
 // Compound messages go through the evidence-checked planner; a short size answer
 // is handled above for exactly one pending line. Never apply a size to every pizza.
 if(!answer&&psize&&c.items.filter(x=>state.products.find(p=>p.id===x.product)?.category==="Pizza"&&!x.size).length>1&&!settings.agent_ops)
  return {cart:c,reply:"Qual pizza deve ficar nesse tamanho? Informe o sabor ou a posição no pedido."};
 if(!answer&&c.items.length&&/^(?:pix (?:na entrega|na retirada))$/.test(short))answer={order:{intent:"update",method:"Pix"}};
 if(!answer&&c.items.length){const m=/^(?:(?:pago|vou pagar|pagarei|pagamento|pagar)\s+)?(?:(?:no|na|em|com)\s+)?(pix|dinheiro|cartao)(?:\s+na\s+(?:entrega|retirada))?(?: mesmo)?$/.exec(short);if(m)answer={order:{intent:"update",method:({pix:"Pix",dinheiro:"Dinheiro",cartao:"Cartão"})[m[1]]}};}

 if(!answer&&step==="Como prefere pagar: Pix, dinheiro ou cartão?"&&["pix","dinheiro","cartao"].includes(ask))answer={order:{intent:"update",method:({pix:"Pix",dinheiro:"Dinheiro",cartao:"Cartão"})[ask]}};
 if(!answer&&c.method==="Pix"&&["pix na entrega","na entrega","pix na retirada","na retirada"].includes(ask))answer={order:{intent:"update",method:"Pix"}};
 if(!answer&&declinedBeverage&&awaiting==="upsell"&&/^(?:ja (?:disse|falei) (?:que )?)?nao quero bebida(?: nenhuma)?[,.! ]+(?:so a pizza(?: mesmo)?|pode anotar)[.!? ]*$/.test(short)){c.offered=true;return finishSelection(state,c);}
 // Clear multi-pizza orders are parsed from the customer's own words before model planning.
 // This prevents a provider disagreement from discarding explicit items or side questions.
 const explicitPizzaCount=(short.match(/\bpizza\b/g)||[]).length;
 const explicitPizzaPurchase=/(?:^| )(?:quero|queria|gostaria|vou querer|adiciona|adicione|coloca|coloque|inclui|inclua|pedir)(?: pedir)? (?:uma |duas |dois |1 |2 )?pizza(?: |$)/.test(short);
 const beveragePurchaseWithoutPrice=/\b(?:coca(?:-cola)?|refrigerante|bebida)\b/.test(short)&&!(/\b(?:pre[cç]os?|valor|quanto custa|quanto sai|quanto fica)\b/.test(short));
 if(!answer&&c.phase!=="confirmed"&&explicitPizzaCount>=2&&explicitPizzaPurchase&&!beveragePurchaseWithoutPrice&&!/(?:^| )(?:nao quero|nao pedi|troca|troque|tira|retira|remove|cancela|corrige|substitui|muda|altera|sem)(?: |$)/.test(short)){
  const deterministic=parsePizzasDeterministic(state,text);
  if(deterministic.length>=2&&deterministic.every(d=>d.size&&d.flavors.length)){
   const additions=[];
   let valid=true;
   for(const d of deterministic){
    const size=state.pizzaSizes.find(z=>z.active&&z.code===d.size);
    if(!size||d.flavors.length>size.maxFlavors){valid=false;break;}
    const item={product:d.flavors[0],qty:1,size:d.size,flavors:d.flavors,extras:[],note:""};
    try{catalogItem(state,item);additions.push(item)}catch{valid=false;break;}
   }
   if(valid){
    const base=c.items.map(x=>({...x,flavors:Array.isArray(x.flavors)?[...x.flavors]:x.flavors,extras:Array.isArray(x.extras)?[...x.extras]:[]}));
    c.items=[...base,...additions];c.phase="collect";c.quote=null;c.pendingPizza=false;c.selectedSize="";
    const ack="Anotei seu pedido:\n"+additions.map(x=>"• "+catalogItem(state,x).name).join("\n");
    const drinkQuestion=/\b(?:pre[cç]os?|valor|quanto custa|quanto sai|quanto fica)\b/.test(short)&&/\b(?:coca|coca-cola|refrigerante|bebida)\b/.test(short);
    const drinkReply=drinkQuestion?catalogPrices(state,c,"quais os preços das coca-colas"):null;
    const next=missing(state,c);
    const reply=[ack,drinkReply,next].filter(Boolean).join("\n\n");
    return {cart:c,reply:reply||ack,fallback:false,rule:"deterministic_compound_order"};
   }
  }
 }
 if(!answer&&settings.agent_ops){
  const decision=await interpretTurn(state,c,text,settings,env,fetcher,entry=>{
   console.log("PF_UNIFIED_TURN_AUDIT",JSON.stringify({provider:entry.provider||"nvidia",intent:entry.intent||"unknown",accepted:entry.accepted===true,actionCount:entry.actionCount||0,reason:entry.reason||null}));
  });
  if(decision){
    const dp=decision.dadosParciais;
    if(dp){
      if(dp.customer)c.customer=dp.customer;
      if(dp.address)c.address=dp.address;
      if(dp.zone)c.zone=dp.zone;
      if(dp.method)c.method=dp.method;
    }
    const actions=decision.actions||[];
   const confirm=actions.find(a=>a.name==="orders.confirm");
   const menu=actions.find(a=>a.name==="media.send_menu");
   const pendingPizzaAction=actions.find(a=>a.name==="cart.defer_pizza");
   if(confirm){
    if(c.phase==="review"&&c.quote&&c.awaiting==="review"&&reviewYes(text))return {cart:{...c,phase:"confirmed"},reply:decision.reply||"Perfeito! Vou confirmar seu pedido.",rule:"unified_confirmation"};
    return {cart:c,reply:decision.clarification||"Só preciso que você confirme o resumo do pedido com um Sim.",preserveQuestion:true,sidePending:true,rule:"confirmation_not_authorized"};
   }
   if(menu)return {cart:c,reply:decision.reply||"Vou te enviar o cardápio.",sendMenuImage:true,preserveQuestion:true,rule:"unified_menu_media"};
   const ops=[];
   for(const action of actions){
    const a=action.arguments||{};
    if(action.name==="cart.add_items")for(const item of a.items||[]){
     const product=productId(item.product),record=state.products.find(p=>p.id===product);
     const flavors=(Array.isArray(item.flavors)?item.flavors:[]).map(productId);
     // A single explicitly named pizza is itself sufficient evidence for its one flavor.
     // This repairs providers that omit flavors:[] without guessing a second flavor.
     if(record?.category==="Pizza"&&!flavors.length)flavors.push(product);
     ops.push({op:"add",item:{product,qty:item.qty,size:item.size??null,flavors,extras:(item.extras||[]).map(productId),note:item.note||""},evidence:item.evidence});
    }
    else if(action.name==="cart.update_item"){const fields={...a.fields};if(fields.product!=null)fields.product=productId(fields.product);if(Array.isArray(fields.flavors))fields.flavors=fields.flavors.map(productId);if(Array.isArray(fields.extras))fields.extras=fields.extras.map(productId);ops.push({op:"edit",lineId:a.line_id,fields,evidence:a.evidence});}
    else if(action.name==="cart.remove_item")ops.push({op:"remove",lineId:a.line_id,evidence:a.evidence});
    else if(action.name==="checkout.set_details")ops.push({op:"set",fields:a.fields,evidence:a.evidence});
    else if(action.name==="cart.defer_drink")ops.push({op:"defer_drink",evidence:a.evidence});
   }
   if(ops.length){
    const order=applyOperations(state,c,text,pendingPizzaAction?{intent:"clarify",pendingPizza:true,pendingPizzaSize:pendingPizzaAction.arguments.size??undefined,clarification:pendingPizzaAction.arguments.clarification,ops}:{intent:"update",ops});
    answer={order,reply:decision.reply,operations:true,unified:true};
   }else if(pendingPizzaAction){
    return {cart:{...c,phase:"collect",quote:null,pendingPizza:true,selectedSize:pendingPizzaAction.arguments.size||""},reply:pendingPizzaAction.arguments.clarification,preserveQuestion:true,rule:"unified_partial_pizza"};
   }else if(actions.some(a=>a.name==="checkout.request_confirmation")){
    return finishSelection(state,c,decision.reply||"Vamos conferir seu pedido.");
   }else if(actions.some(a=>a.name==="cart.get_summary")){
    if(!c.items.length)return {cart:c,reply:"Seu carrinho ainda está vazio. O que gostaria de pedir?",preserveQuestion:true,rule:"unified_empty_cart"};
    try{const q=quote(state,c);return {cart:c,reply:c.phase==="review"&&c.quote?render(c.quote,c):orderPreview(state,c),preserveQuestion:true,catalogAnswer:true,rule:"unified_cart_summary"}}
    catch{return {cart:c,reply:"Há um item que precisa ser revisado antes de calcular o resumo.",preserveQuestion:true,rule:"unified_cart_invalid"}}
   }else if(actions.some(a=>a.name==="store.get_hours")){
    return {cart:c,reply:groundedInformation(state,"Quais são os horários de atendimento?",settings)||decision.reply,preserveQuestion:true,catalogAnswer:true,rule:"unified_hours"};
   }else if(actions.some(a=>a.name==="delivery.get_coverage")){
    const a=actions.find(x=>x.name==="delivery.get_coverage").arguments;
    const query=a.neighborhood?"Qual é a taxa de entrega no bairro "+a.neighborhood+"?":"Quais são as áreas e taxas de entrega?";
    return {cart:c,reply:groundedInformation(state,query,settings)||decision.reply,preserveQuestion:true,catalogAnswer:true,rule:"unified_delivery"};
   }else if(actions.some(a=>a.name==="catalog.search")){
    const a=actions.find(x=>x.name==="catalog.search").arguments,query=norm(a.query);
    const browsed=catalogBrowse(state,a.query);
    if(browsed)return {cart:c,reply:browsed,preserveQuestion:true,catalogAnswer:true,rule:"unified_catalog_search"};
    const matches=state.products.filter(p=>available(p)&&(!a.category||norm(p.category)===norm(a.category))&&(norm(p.name).includes(query)||query.includes(norm(p.name))));
    if(matches.length){
     const lines=matches.slice(0,12).map(p=>{if(p.category==="Pizza"){const sizes=state.pizzaSizes.filter(z=>z.active&&p.prices?.[z.code]>0);return p.name+" — "+sizes.map(z=>z.name+": "+br(p.prices[z.code])).join(" · ")}return p.name+" — "+br(p.price)});
     return {cart:c,reply:lines.join("\n"),preserveQuestion:true,catalogAnswer:true,rule:"unified_catalog_search"};
    }
    return {cart:c,reply:"Não localizei essa opção no cardápio atual. Quer que eu mostre as categorias disponíveis?",preserveQuestion:true,catalogAnswer:true,rule:"unified_catalog_no_match"};
   }else if(actions.some(a=>a.name==="catalog.get_item")){
    const a=actions.find(x=>x.name==="catalog.get_item").arguments,p=state.products.find(x=>x.id===a.product_id&&available(x));
    if(!p)return {cart:c,reply:"Esse item não está disponível no cardápio atual.",preserveQuestion:true,rule:"unified_catalog_missing"};
    const details=p.category==="Pizza"?state.pizzaSizes.filter(z=>z.active&&p.prices?.[z.code]>0).map(z=>z.name+": "+br(p.prices[z.code])).join(" · "):br(p.price);
    return {cart:c,reply:p.name+(details?" — "+details:""),preserveQuestion:true,catalogAnswer:true,rule:"unified_catalog_item"};
   }else if(actions.some(a=>a.name==="faq.search")){
    const query=norm(actions.find(a=>a.name==="faq.search").arguments.query);
    const candidates=(decision.context?.faqCandidates||[]).filter(x=>norm(x.question).includes(query)||query.includes(norm(x.question)));
    if(candidates.length===1){
     const answer=groundedKnowledge(text,settings,candidates[0].id);
     if(answer)return {cart:c,reply:answer,preserveQuestion:true,sidePending:true,rule:"unified_faq"};
    }
    return {cart:c,reply:decision.clarification||"Pode me explicar um pouco melhor o que gostaria de saber?",preserveQuestion:true,sidePending:true,rule:"unified_faq_clarify"};
   }else if(["conversation","inquiry","clarify"].includes(decision.intent)){
    return {cart:c,reply:decision.reply||decision.clarification||"Pode me explicar melhor?",preserveQuestion:true,sidePending:true,rule:"unified_dialogue"};
   }else if(["order_change","checkout"].includes(decision.intent)){
    const hasCatalogTarget=state.products.some(p=>available(p)&&mentioned(p,text,state))||/\b(?:pizza|pizzas|coca|guarana|agua|refrigerante|refri|bebida)\b/.test(normalizeBR(text));
    if(c.items.length||!hasCatalogTarget)return {cart:c,reply:decision.clarification||(c.items.length?"Qual item ou informação você deseja alterar?":"O que você gostaria de pedir?"),preserveQuestion:true,sidePending:true,fallback:!!c.items.length,rule:"unified_action_clarify"};
    // A model intent without executable actions must not block a new catalog item.
    // Continue into the grounded deterministic recovery below.
   }
  }
 }
 if(!answer&&!settings.agent_ops&&aiPolicy(settings).semantic)for(const p of providerOrder(settings).slice(0,aiPolicy(settings).provider_attempts)){const model=env[p.toUpperCase()+"_MODEL"]||(p==="nvidia"?settings.model:null),key=env[p.toUpperCase()+"_API_KEY"];if(!model||!key)continue;try{const candidate=await chat(p,model,key,prompt,fetcher,agentPolicy(settings),recentDialogue(settings.history),settings.creativity??0.62,undefined,"high",privacyOptionsFor(env,text,settings.history||[],c));if(candidate.order&&!["info","update","new","cancel","checkout"].includes(candidate.order.intent))throw Error("INVALID_INTENT");answer=candidate;console.log("PF_CART_PROVIDER",p);break}catch{console.warn("PF_CART_PROVIDER_FAILED",p)}}
 // Recover an elliptical half-and-half order when the customer omits the noun "pizza"
 // but both flavors and the size are explicit in the current conversational context.
 const halfAndHalf=/\b(?:meio a meio|metade)\b/.test(normalizeBR(short));
 const orderCue=/\b(?:anota|anote|coloca|coloque|adiciona|adicione|inclui|inclua|quero|queria|gostaria|vou querer|pode ser|pode anotar)\b/.test(normalizeBR(short));
 const halfFlavors=state.products.filter(p=>available(p)&&p.category==="Pizza"&&mentioned(p,short,state));
 const halfSizes=sizeOf(state,short);
 if(!c.items.length&&c.phase!=="confirmed"&&halfAndHalf&&orderCue&&halfFlavors.length===2&&halfSizes.length===1){
  const item={product:halfFlavors[0].id,qty:1,size:halfSizes[0].code,flavors:halfFlavors.map(p=>p.id),extras:[],note:""};
  try{catalogItem(state,item);return finishSelection(state,{...c,items:[item],pendingPizza:false,selectedSize:"",awaiting:"",phase:"collect"},"Anotei sua pizza meio a meio: "+halfFlavors.map(p=>p.name).join(" + ")+".");}
  catch{return {cart:c,reply:"Esse tamanho não comporta os dois sabores escolhidos. Quer escolher outro tamanho?",fallback:false,rule:"half_and_half_size_clarify"}}
 }
 const pizzaIntent=c.phase!=="confirmed"&&/\bpizza\b/.test(short)&&/\b(?:quero|queria|gostaria|adiciona|adicionar|adicione|coloca|colocar|inclui|inclua|faltando|faltou|pedir)\b/.test(short)&&!/\b(?:nao|sem|tira|retira|troca|troque|quanto|preco|valor|cardapio|mexer|alterar|editar|mudar|corrigir)\b/.test(short);
 const askedFlavors=pizzaIntent?state.products.filter(p=>available(p)&&p.category==="Pizza"&&mentioned(p,short,state)).map(p=>p.id):[];
 if(pizzaIntent&&answer?.order?.pendingPizza!==true&&(!answer?.order||!["update","new","checkout"].includes(answer.order.intent)||!Array.isArray(answer.order.items)||!answer.order.items.some(x=>state.products.some(p=>p.id===x.product&&p.category==="Pizza"))||askedFlavors.some(id=>!answer.order.items.some(x=>(x.flavors||[x.product]).includes(id))))){
  // Criativo: tenta resolver sem engessar — entende 1 ou 2 pizzas no mesmo áudio/texto
  const det = parsePizzasDeterministic(state, text);
  if(det.length){
   let newItems=[...c.items];
   let needsSize=null;
   let sizeError=null;
   for(const d of det){
    if(!d.size){ needsSize=d; continue; }
    const sz = state.pizzaSizes.find(z=>z.code===d.size);
    if(sz && d.flavors.length > sz.maxFlavors){
      sizeError={flavors:d.flavors, size:sz, requested:d.flavors.length};
      continue;
    }
    const item={product:d.flavors[0], qty:1, size:d.size, flavors:d.flavors, extras:[], note:""};
    try{ catalogItem(state,item); newItems.push(item); }catch{ needsSize=d; }
   }
   if(sizeError){
    // Preserve pizzas that passed validation while asking only about the invalid one.
    c.items=newItems;
    c.phase="collect"; c.quote=null; c.pendingPizza=true; c.selectedSize=sizeError.size.code;
    const names=sizeError.flavors.map(id=>state.products.find(p=>p.id===id)?.name).join(" e ");
    const alt=state.pizzaSizes.filter(z=>z.active&&z.maxFlavors>=sizeError.requested).map(z=>z.name).join(" ou ");
    return {cart:c, reply: `A ${sizeError.size.name} só permite ${sizeError.size.maxFlavors} sabor${sizeError.size.maxFlavors>1?"es":""}, mas você pediu ${sizeError.requested} (${names}). Quer fazer de ${alt} ou escolher ${sizeError.size.maxFlavors} sabor${sizeError.size.maxFlavors>1?"es":""} para a Pequena?`};
   }
   if(newItems.length > c.items.length){
    c.items=newItems;
    if(needsSize){
     c.phase="collect"; c.quote=null; c.pendingPizza=true; c.selectedSize=needsSize.size||"";
     const names=needsSize.flavors.map(id=>state.products.find(p=>p.id===id)?.name).join(" e ");
     const sz = state.pizzaSizes.find(z=>z.code===needsSize.size);
     return {cart:c, reply: `Anotei ${newItems.length} pizza${newItems.length>1?"s":""}! Falta o tamanho da de ${names}. ${sz?sizeQuestion(state,{...needsSize,size:sz.code}):pizzaMenu(state,null)}`};
    }
    // sucesso total — já pergunta os próximos passos (entrega, etc)
    c.phase="collect"; c.quote=null; c.pendingPizza=false; c.selectedSize="";
    const ack = newItems.slice(-det.length).map(it=>{try{return catalogItem(state,it).name}catch{return "pizza"}}).join(" + ");
    const m=missing(state,c);
    if(m) return {cart:c, reply: `Anotei: ${ack} 😍\n\n${m}`};
    const q=quote(state,c); c.phase="review"; c.awaiting="review"; c.quote=q; return {cart:c, reply: render(q,c)};
   }
  }
  c.phase="collect";c.quote=null;c.pendingPizza=true;c.selectedSize=psize?.code||c.selectedSize;
  return {cart:c,reply:askedFlavors.length?"Só pra confirmar 😊 Qual o tamanho e os sabores da pizza?":"Qual tamanho e sabor você deseja para a pizza?"};
 }
 if(!answer){
  // A falha do interpretador não pode apagar uma revisão pronta.
  if(c.phase==="review"&&c.quote&&c.awaiting==="review"){
   return {cart:c,reply:"Não entendi sua resposta. Se estiver tudo certo, pode dizer “sim”, “confirmar” ou “pode confirmar”. Seu pedido continua aguardando confirmação.",preserveQuestion:true,fallback:true,rule:"review_confirmation_clarify"};
  }
  const draft=c;
  const question=/\\?|^(?:qual|quais|quanto|quantos|quantas|como|tem|serve|onde|quando|por que|voces)\\b/.test(short);
  const reply=draft.drinkList||draft.pendingDrink||draft.awaiting==="upsell"?"Qual bebida você prefere? Posso mostrar as opções ou você pode me dizer o nome, volume ou preço.":question?"Pode me dizer qual produto ou característica você quer consultar?":draft.pendingPizza?"Qual tamanho ou sabor você prefere?":draft.items.length?"Não consegui identificar essa solicitação. "+(missing(state,draft)||"Qual item deseja alterar?"):"O que você gostaria de consultar ou pedir?";
  return {cart:draft,reply,fallback:true,rule:"clarify_unresolved"};
 }
 const o=answer.order;if(!o||!["info","update","new","cancel","checkout"].includes(o.intent))return {cart:c,reply:c.items.length?(missing(state,c)||"Seu pedido está salvo. O que deseja alterar?"):(safeModelReply(answer.reply,state,c)||"Pode me explicar melhor o que deseja?")};
 if(o.intent==="info"&&answer.operations){
  const topic=o.topic;
  if(topic==="knowledge"){const reply=groundedKnowledge(text,settings,o.knowledgeId);if(reply!==null){c.dialogue={lastAct:"knowledge",at:Date.now(),turnsSinceAction:0};return {cart:c,reply,preserveQuestion:true,sidePending:true,catalogAnswer:true,rule:"dialogue_knowledge"};}}
  if(topic==="dialogue"){const social=dialogueResponse(state,c,text,settings,o.dialogueAct);if(social){c.dialogue={lastAct:social.act,at:Date.now(),turnsSinceAction:0,options:social.options||[]};return {cart:c,reply:social.reply,preserveQuestion:true,sidePending:true,catalogAnswer:social.act==="recommend",rule:"dialogue_act"};}}
  if(topic==="menu"||topic==="prices")return {cart:c,reply:topic==="prices"?(catalogPrices(state,c,"quais os preços das pizzas")||fullMenu(state)):fullMenu(state),preserveQuestion:true,catalogAnswer:true,rule:"planner_catalog"};
  if(topic==="hours")return {cart:c,reply:groundedInformation(state,"Quais são os horários?",settings),preserveQuestion:true,catalogAnswer:true,rule:"planner_hours"};
  if(topic==="drinks"&&c.phase!=="confirmed"){const selection=drinkSelection(state,c,"quais bebidas tem");if(selection)return selection;}
  if(topic==="cart"){try{const q=quote(state,c);return {cart:c,reply:c.items.length?"Subtotal dos itens: "+br(q.subtotal)+".":"Seu carrinho está vazio.",preserveQuestion:true,catalogAnswer:true,rule:"planner_cart"};}catch{}}
  if(topic==="delivery"){
   c.infoPending={kind:"deliveryZone"};
   return {cart:c,reply:groundedInformation(state,"Qual a taxa de entrega?",settings),preserveQuestion:true,catalogAnswer:true,sidePending:true,rule:"planner_delivery"};
  }
  const safe=safeModelReply(answer.reply,state,c);
  if(safe&&!c.awaiting&&!c.pendingPizza&&!c.pendingDrink&&!c.drinkList&&!c.items.length)return {cart:c,reply:safe,preserveQuestion:true,sidePending:true,rule:"planner_clarification"};
  return {cart:c,reply:c.drinkList||c.pendingDrink||c.awaiting==="upsell"?"Você quer ver as bebidas ou já escolheu alguma?":c.pendingPizza?"Qual tamanho ou sabor você quer consultar?":"Pode me dizer qual produto ou informação você quer conferir?",preserveQuestion:true,sidePending:true,fallback:true,rule:"clarify_intent"};
 }
 if(o.intent==="info"){if(c.items.length&&c.phase!=="confirmed"&&!/\?|^(?:qual|quais|quanto|como|tem|voces tem|mostre|me mostra|me manda|me informe|cardapio|menu)\b/.test(short))return {cart:c,reply:missing(state,c)||"Seu pedido está salvo. Deseja revisar ou alterar algo?"};return {cart:c,reply:"Pode especificar qual informação você quer conferir?",preserveQuestion:true,sidePending:true,rule:"clarify_intent"}}
 if(o.intent==="cancel")return {cart:empty(),reply:"Carrinho cancelado. Se quiser, podemos começar outro pedido."};
 const previous=c;c=JSON.parse(JSON.stringify(c));if(o.intent==="new"||c.phase==="confirmed")c=empty();
 try{
 if(Object.hasOwn(o,"items")){
 if(!Array.isArray(o.items)||o.items.length>30)throw Error("Quantidade de itens inválida");
 const oldItems=c.items;
 let needsDrink=false;const candidateItems=[];
 const oldFlavors=new Set(oldItems.flatMap(x=>x.flavors||[]));
 const oldProducts=new Set(oldItems.map(x=>x.product));
 for(const x of o.items){const p=state.products.find(p=>p.id===x.product);if(!p)continue;if(p.category==="Pizza"){for(const id of (x.flavors?.length?x.flavors:[x.product])){const flavor=state.products.find(p=>p.id===id);if(!answer.operations&&!oldFlavors.has(id)&&(!flavor||!mentioned(flavor,short,state)||negPizza&&denied.some(p=>p.id===id)))return {cart:{...c,phase:"collect",quote:null,pendingPizza:true,selectedSize:c.selectedSize||psize?.code||""},reply:pizzaMenu(state,psize||state.pizzaSizes.find(z=>z.code===c.selectedSize))}}}else if(!answer.operations&&!oldProducts.has(x.product)&&!mentioned(p,short,state)){if(/coca/i.test(p.name)&&/\bcoca(?:[ -]cola)?\b/.test(short)){needsDrink=true;continue}return {cart:{...c,phase:"collect",quote:null},reply:"Qual produto e quantidade você deseja? Posso mostrar as opções."}}candidateItems.push(x);}
 if(needsDrink||(/\bcoca(?:[ -]cola)?\b/.test(short)&&/\b(?:quero|gostaria|adiciona|adicione|coloca|inclui|inclua|mais|uma)\b/.test(short)&&!/\b(?:nao|sem|tira|retira|troca|troque)\b/.test(short)&&cokeOptions.length>1&&!cokeOptions.some(p=>mentioned(p,short,state))&&!candidateItems.some(x=>cokeOptions.some(p=>p.id===x.product))))c.pendingDrink=true;

 c.items=candidateItems.map(x=>{const p=state.products.find(p=>p.id===x.product&&p.active&&p.category!=="Adicional");if(!p||!Number.isSafeInteger(x.qty)||x.qty<1||x.qty>99)throw Error("Confira os itens do pedido.");const pizza=p.category==="Pizza";const item={...(settings.agent_ops&&x.lineId?{lineId:x.lineId}:{}),product:p.id,qty:x.qty,note:clean(x.note),size:pizza?(answer.operations?clean(x.size,16)||null:oldItems.some(y=>y.product===p.id&&y.size===x.size)||c.selectedSize===x.size||sized.some(z=>z.code===x.size)?clean(x.size,16)||null:oldItems.find(y=>y.product===p.id)?.size||c.selectedSize||psize?.code||null):null,extras:pizza?(Array.isArray(x.extras)?x.extras:[]):[]};if(pizza){item.flavors=Array.isArray(x.flavors)&&x.flavors.length?x.flavors:[p.id];if(item.flavors[0]!==p.id||new Set(item.flavors).size!==item.flavors.length||item.flavors.some(id=>!state.products.some(p=>p.id===id&&p.active&&p.category==="Pizza")))throw Error("Confira os sabores escolhidos.");if(item.extras.length>1||item.extras.some(id=>!state.products.some(p=>p.id===id&&p.active&&p.category==="Adicional")))throw Error("Escolha apenas uma borda disponível.");if(item.size)catalogItem(state,item)}else catalogItem(state,item);return item});
 if(!answer.operations&&oldItems.length&&!/\b(?:nao quero|nao pedi|troca|troque|tira|tire|retira|retire|remove|remova|sem|muda|mude|altera|alterar|cancela|cancele|substitui|substitua|em vez|ao inves|so|apenas)\b/.test(short)&&oldItems.some(x=>!c.items.some(y=>y.product===x.product&&y.qty>=x.qty)))throw Error("Não consegui entender a alteração sem perder itens do seu pedido. Pode especificar o item?");
 }
 if(answer.operations&&Number.isSafeInteger(o.nextLine))c.nextLine=o.nextLine;
 if(answer.operations&&o.pendingDrink===true){c.pendingDrink=true;c.offered=true;}
 if(answer.operations&&o.pendingPizza===true){c.pendingPizza=true;c.selectedSize=o.selectedSize||"";}
 if(c.pendingPizza&&o.pendingPizza!==true&&c.items.some(x=>x.flavors?.some(id=>!previous.items.some(y=>y.flavors?.includes(id))))) {c.pendingPizza=false;c.selectedSize=""}
 if(c.pendingDrink&&!o.pendingDrink&&c.items.some(x=>!previous.items.some(y=>y.product===x.product)&&state.products.some(p=>p.id===x.product&&/coca/i.test(p.name))))c.pendingDrink=false;
 for(const k of ["customer","address","zone"])if(typeof o[k]==="string"&&o[k].trim())c[k]=clean(o[k],k==="address"?400:200);
 if(["delivery","pickup","dine_in"].includes(o.mode))applyMode(c,o.mode);
 if(!c.mode&&(c.address||c.zone))c.mode="delivery";
 if(onsite(c)){c.address="";c.zone="";c.changeFor=null;}
 if(declinedBeverage||c.mode||c.items.some(x=>state.products.find(p=>p.id===x.product)?.category==="Bebida")||c.customer||c.address||c.method)c.offered=true;
 if(["Pix","Dinheiro","Cartão"].includes(o.method)&&o.method!==c.method){c.method=o.method;c.pixTiming="";c.changeFor=null}
 if(c.method==="Pix")c.pixTiming=c.mode==="delivery"?"delivery":c.mode==="pickup"?"pickup":c.mode==="dine_in"?"establishment":"";
 if(needsChange(c)&&Number.isSafeInteger(o.changeFor)&&o.changeFor>=0&&o.changeFor<100000000)c.changeFor=o.changeFor;
 c.phase="collect";c.quote=null;
 const m=missing(state,c);
 const changed=!same(previous.items,c.items);
 let ack="";
 if(changed&&c.items.length){try{ack="*Pedido atualizado*\n"+c.items.map(x=>{const l=catalogItem(state,x);return "• "+l.qty+"× "+l.name+" — "+br(l.qty*l.price)}).join("\n")+"\n\n"}catch{}}
 if(m)return {cart:c,reply:ack+(o.pendingPizza&&o.clarification?o.clarification+"\n\n":"")+m};
 const q=quote(state,c);if(needsChange(c)&&c.changeFor>0&&c.changeFor<q.total){c.changeFor=null;return {cart:c,reply:"O total é "+br(q.total)+". Para qual valor você precisa de troco?"}}
 c.quote=q;c.phase="review";c.awaiting="review";return {cart:c,reply:render(q,c)};
 }catch(e){return {cart:previous,reply:String(e.message||"Vamos conferir os itens novamente.").slice(0,300)}}
}

async function cartTurnInternal(state,stored,text,settings,env,fetcher=fetch){
 // A greeting is not part of a purchase intent; a trailing factual question
 // can be answered alongside an explicit order without overwriting pending slots.
 let source=String(text||"").trim().replace(/^(?:(?:oi|ol[aá]|opa|beleza|certo|entendi|ok|ent[aã]o|bom dia|boa tarde|boa noite)[!,.\s]+)+(?=(?:eu\s+)?(?:quero|queria|gostaria|vou querer|me v[eê]|adiciona)\b)/i,"");
 // An elongated affirmative is a normal yes for a pending collection slot,
 // but it is never rewritten outside collection or used as a name.
 if(stored?.phase==="collect"&&["menuSize","size","flavor","upsell","drink","drinkChoice","mode","name","address","number","zone","method","change"].includes(stored.awaiting)&&/^(?:si{2,4}m{1,3}|sim{2,4})[.! ]*$/.test(norm(source)))source="sim";

 // Correct a narrow menu vocabulary typo only inside an explicit menu request.
 if(/^(?:(?:eu )?(?:quero(?: ver| consultar)?|queria(?: ver)?|gostaria de ver|me (?:manda|envia|mostra|passa)|manda|envia|mostra|pode (?:me )?(?:mandar|enviar|mostrar)) (?:o |um |seu )?)?(?:cardapaio|cardapío|cardapoi|cardapio|cardápio|cardápiao|cardapiao|cardaipo|cadapio|cadápio|cardpio|cardápío|cardápoi|cardapío|cardapioo|cardápioo)(?: (?:completo|de voces|de vocês|por favor))?[.!? ]*$/i.test(source)){
  source="cardapio completo";
 }
 if(/^(?:eu )?(?:queria|quero|gostaria de|vou querer) (?:pedir )?(?:(?:uma|1) )?pizza\b/i.test(source))
  source=source.replace(/,\s*sendo\s+(?=metade\b)/i," ").replace(/,\s*pode ser\?$/i,"");
 // Resolve natural size choices only while the size slot is open, never inside questions.
 if(stored?.phase==="collect"&&!stored.infoPending&&!stored.editPizza&&!/\?/.test(source)&&(stored.pendingPizza&&!stored.selectedSize||pendingSize(state,stored))){
  const t=norm(source).replace(/[.!]+$/,"").trim().replace(/,? entao$/,"").replace(/^(?:entao|beleza|certo|ok|ta bom|perfeito)[, ]+/,"").replace(/^(?:(?:eu )?(?:quero|queria|prefiro|vou querer|pode ser|fica|escolho)(?: (?:a|o|uma|um))?|tamanho|a|o|uma|um)\s+/,"").replace(/(?:,? por favor| mesmo)$/,"");
  const zs=state.pizzaSizes.filter(z=>z.active&&(t===norm(z.name)||t===norm(z.code)));
  if(zs.length===1)source=zs[0].name;
 }
 // An explicitly volunteered payment preference remains valid in review; it
 // updates the quote but cannot confirm it. Strip courtesy only from this phrase.
 if(stored?.phase==="review"&&/^(?:(?:pago|vou pagar|pagarei|pagamento|pagar)\s+)?(?:(?:no|na|em|com|via)\s+)?(?:pix|dinheiro|cart[aã]o)(?:\s+na\s+(?:entrega|retirada))?(?:,\s*|\s+)(?:por favor|por gentileza|pfv)[!. ]*$/i.test(source))source=source.replace(/(?:,\s*|\s+)(?:por favor|por gentileza|pfv)[!. ]*$/i,"");
 // Strip politeness only for slot filling. Never turn "sim, por favor" into an
 // authorized confirmation, or remove the question from a payment inquiry.
 if(stored?.phase!=="review" && stored?.phase!=="confirmed"){
  if(["method","name"].includes(stored?.awaiting)&&/\b(?:pago|pagar|pagarei)\b/i.test(source))
   source=source.replace(/,\s*(?:t[aá]|ok|beleza|certo)\s*\?$/i,"");
  const pure=source.replace(/(?:,\s*|\s+)(?:por favor|por gentileza|pfv|obrigad[oa])[!. ]*$/i,"").trim();
  if(pure && !yes(pure))source=pure;
  if(stored?.awaiting==="name"){
   source=source.replace(/^(?:j[aá] (?:falei|disse|informei)[, ]+)?[ée]\s+(?=[\p{L}])/iu,"Meu nome é ")
    .replace(/[.!]\s*(?:o )?resumo (?:t[aá]|est[aá]) (?:certo|correto)\s*\?$/i,"");
   // An explicit name followed by a payment declaration is checkout data even if
   // it ends in a courtesy question. Keep real payment questions untouched.
   if(stored.mode==="pickup"&&/^(?:meu nome [ée]|me chamo)\s+[\p{L}][\p{L} '-]{1,79}[.!]\s*(?:vou pagar|pago|pagarei|o pix vai ser)\b/iu.test(source)&&!/\b(?:antecipad[oa]|comprovante|chave|pagar antes|agora)\b/i.test(source)){
    const tail=source.replace(/,\s*(?:pode ser|t[aá]|ok|beleza|certo)\s*\?$/i,"");
    if(!tail.includes("?"))source=tail.replace(/\bquando (?:eu )?chegar (?:a[ií]|no balc[aã]o|para retirar)(?=[\s,.;!]|$)/i,"na retirada").replace(/\bo pix vai ser na retirada\b/i,"Pix na retirada");
   }

  }
 }
 if(stored?.pendingPizza&&!source.includes("?")){
  const index=stored.items.filter(i=>i.flavors?.length).length;
  const ord=norm(source).match(/^(?:a |uma )?(segunda|terceira|quarta|quinta) (?:pizza )?(.+)$/);
  if(ord&&ord[1]===["primeira","segunda","terceira","quarta","quinta"][index]&&pizzaRequest(state,"pizza "+ord[2]))source="a "+ord[2];
 }
 // Explicit additions prefaced by "before closing" are new lines, never confirmation.
 if(stored?.items?.length&&stored.phase!=="confirmed"&&!stored.editPizza&&!stored.correction&&!stored.needsReview&&!stored.infoPending&&!source.includes("?")){
  const t=norm(source).replace(/[.!]+$/,"").trim();
  const add=/^(?:(?:antes de (?:fechar|finalizar|confirmar|concluir)(?: o pedido)?|antes disso|agora)[, ]+)?(?:(?:pode |quero |queria |gostaria de )?(?:acrescenta|acrescentar|acrescente|adiciona|adicionar|adicione|inclui|incluir|inclua|coloca|colocar|coloque|pedir|manda|mandar)(?: tambem| mais)?\s+|(?:so )?mais\s+)(?:uma |1 |outra |a segunda |uma segunda |a terceira |uma terceira )?(.+)$/.exec(t);
  if(add){
   const rest=add[1].replace(/^(?:tambem |mais |uma |1 |outra |segunda |terceira )+/,"").replace(/^pizza\b\s*/,"");
   if(!rest&&!stored.pendingPizza&&!pendingSize(state,stored))source="adiciona uma pizza";
   else if(pizzaRequest(state,"pizza "+rest))source="adiciona pizza "+rest;
   else if(/^(?:coca(?:[ -]cola)?|guarana|agua|refrigerante|refri|bebida)\b/.test(rest))source="adiciona "+rest;
  }
 }
 if(stored?.phase!=="confirmed"&&!source.includes("?")){
  const t=norm(source).replace(/[.!]+$/,"").replace(/^antes disso[, ]+/,"");
  if(/^quero (?:adicionar|pedir) outra pizza$/.test(t))source=t;
  const plain=/^(?:(?:eu )?(?:quero|queria|me ve|vou querer) )?(mais |outra |mais uma |uma |1 )(.+)$/.exec(t);
  if(plain&&!stored?.editPizza&&!stored?.correction&&!stored?.infoPending&&!stored?.pendingPizza&&(!stored?.items?.length||/^(mais|outra)/.test(plain[1]))){
   const candidate="pizza "+plain[2].replace(/^pizza /,"");
   if(pizzaRequest(state,candidate)?.item?.size)source=(stored?.items?.length?"adiciona ":"")+candidate;
  }
  if(/^e (?:uma |um )?(?:coca|guarana|agua)\b/.test(t))source=t.slice(2).replace(/\s+(?:tbm|tb|tambem)$/,"");
 }
 // Declining the upsell and requesting a precise edit in the same turn is not a cancellation.
 if(stored?.phase==="collect"&&stored.awaiting==="upsell"){
  const decline=/^(?:n[aã]o)(?:,\s*obrigad[oa])?[.!;,]\s*((?:pode |quero )?(?:troca|trocar|troque|muda|mudar|mude)\s+(?:por|pra|para)\s+.+)$/i.exec(source);
  if(decline){source=decline[1].replace(/\?$/,"");stored={...stored,offered:true};}
 }
 let side=null,beverageSide=false;
 // Resolve clear purchase prefixes with omitted noun, and separate an explicit request from browsing or closing.
 if(stored?.phase!=="confirmed"){
  const closing=/^(.+?)[.!;]\s*(?:pode (?:fechar|finalizar|confirmar)(?: o pedido)?|t[aá] (?:tudo )?certo|est[aá] (?:tudo )?certo)\??$/i.exec(source);
  if(closing&&/^(?:(?:eu )?(?:quero|queria|vou querer|prefiro|gostaria de)|adiciona|coloca|me v[eê])\b/i.test(closing[1])&&!/\?/.test(closing[1]))source=closing[1].trim();
  const drinks=/^(.+?)[.!;]\s*(?:(?:vc|vcs|voc[eê]s)\s+)?(?:tem bebidas?|quais bebidas(?: (?:vc|vcs|voc[eê]s) tem)?|quais refrigerantes(?: (?:vc|vcs|voc[eê]s) tem)?)\??$/i.exec(source);
  if(drinks&&/^(?:(?:eu )?(?:quero|queria|vou querer|prefiro|gostaria de)|adiciona|coloca|me v[eê])\b/i.test(drinks[1])&&!/\?/.test(drinks[1])){source=drinks[1].trim();beverageSide=true;}
  const implicit=norm(source).replace(/[.!]+$/,"").match(/^((?:eu )?(?:quero|queria|vou querer|prefiro|gostaria de) (?:uma |a |1 )?)(.+)$/);
  if(implicit&&!source.includes("?")&&!/\bpizza\b/.test(implicit[2])&&sizeOf(state,implicit[2]).length===1&&pizzaRequest(state,"pizza "+implicit[2]))source=implicit[1]+"pizza "+implicit[2];
  if(stored?.pendingPizza&&!source.includes("?")){const clarification=/^(?:e |seria |isso,? )((?:uma |a )?pizza .+)$/i.exec(norm(source));if(clarification)source="quero "+clarification[1];}
 }
 // Partition an explicit item request from a following informational question.
 // Only a non-conditional request can mutate; a factual query never confirms a sale.
 const compoundFact=/^(.+?)(?:[,;.!]\s*(?:mas|e|só que|so que)?\s*|\s+mas\s+)([^]+)$/i.exec(source);
 if(compoundFact&&/^(?:(?:eu )?(?:quero|queria|vou querer|prefiro|gostaria de)|adiciona|coloca|me v[eê])\b/i.test(compoundFact[1])&&!/\b(?:se|talvez|não|nao|quanto|será|sera)\b|\?/i.test(compoundFact[1])){
  const tail=compoundFact[2].trim(),normalized=norm(tail);
  if(/\b(?:pedacos?|fatias?|cortes?|diametro|quantas pessoas|serve quantas)\b/.test(normalized)&&/\b(?:quant[oa]s?|qual|saber)\b/.test(normalized)&&! /\b(?:adiciona|troca|retira|tira|cancela|se tiver|somente se|so se)\b/.test(normalized)){
   let question=tail.replace(/^.*?\b(?=quant[oa]s?\b|qual\b)/i,"");
   const requestedSizes=sizeOf(state,norm(compoundFact[1]));
   if(!sizeOf(state,norm(question)).length&&requestedSizes.length===1)question+=" "+requestedSizes[0].name;
   const fact=characteristicQuery(state,stored||empty(),question);
   if(fact&&!fact.sidePending){source=compoundFact[1].replace(/\s+ent[aã]o$/i,"").trim();side=fact.reply;}
  }
 }
 const pair=/^(.+?)[.!]\s*((?:(?:voc[eê]s?|a pizzaria)\s+)?aceita(?:m)?\s+(?:pix|cart[aã]o|dinheiro)\??)$/i.exec(source);
 if(!side&&pair&&/^(?:quero|gostaria|vou querer|me v[eê]|adiciona)\b/i.test(pair[1])){const factual=groundedInformation(state,pair[2],settings);if(factual){source=pair[1];side=factual;}}
 let result=await rawTurn(state,stored&&Array.isArray(stored.items)?identifyLines(stored):stored,source,settings,env,fetcher);
 if(beverageSide&&result.cart&&!result.fallback&&!result.repair&&result.cart.phase!=="confirmed"&&result.cart.items.length){const ack=(result.reply||"").replace(/\n\nGostaria de acrescentar alguma bebida\?$/,"");const selection=drinkSelection(state,result.cart,"quais bebidas tem");if(selection){selection.cart.offered=true;result={...selection,reply:ack+"\n\n"+selection.reply};}}
 if(side&&!result.silent)result.reply=side+"\n\n"+(result.reply||"");
 if(result.cart)result.cart=identifyLines(result.cart);

 if(result.silent)return result;
 // A short yes belongs only to the immediately preceding ingredient question.
 if(stored?.editPizza?.noteProposal&&result.cart?.editPizza?.noteProposal&&!result.sidePending)delete result.cart.editPizza;
 if(result.cart&&stored?.drinkList&&result.rule!=="drink_options"&&result.rule!=="portion_added"&&result.rule!=="portion_options"&&!result.repair&&!result.fallback&&!(result.preserveQuestion&&same(stored.items,result.cart.items)))delete result.cart.drinkList;
 if(result.cart&&stored?.editPizza&&!result.sidePending&&(!same(stored.items,result.cart.items)||result.cart.phase!=="collect"||result.rule==="drink_options"))delete result.cart.editPizza;
 let r=result.reply||"";const c=result.cart;
 if(result.preserveQuestion){
  // A side answer is not the checkout/address confirmation question.
  if(c.phase==="review"){c.awaiting="";c.optionsContext=null;c.lastQuestion="";return result;}
  if(c.awaiting==="savedAddress"){c.awaiting="address";c.savedAddressDeclined=true;c.optionsContext=null;const next="Me informe a rua e o número da entrega.";c.lastQuestion=next;result.reply=r+"\n\nPara continuar seu pedido: "+next;return result;}
  if(!result.sidePending&&!result.sideComplete&&c.phase==="collect"&&(c.items.length||c.pendingPizza||c.pendingDrink)&&c.awaiting){
   const next=missing(state,c);
   const asksSize=result.catalogAnswer&&((c.awaiting==="size"||c.awaiting==="menuSize")||c.pendingPizza&&!c.selectedSize)&&/Qual tamanho (?:da pizza você prefere|você deseja|deseja consultar)\?/.test(r);
   const asksFlavor=result.catalogAnswer&&c.pendingPizza&&c.selectedSize&&/Qual sabor você prefere\?/.test(r);
   if(next&&!r.includes(next)&&!asksSize&&!asksFlavor){
    const base=result.catalogAnswer?r.replace(/\n\nQual (?:tamanho você deseja|tamanho deseja consultar|sabor você prefere|opção você prefere)\?(?: Posso mostrar os preços\.)?$/,""):r;
    result.reply=base+"\n\nPara continuar seu pedido:\n"+next;c.lastQuestion=next.slice(-400);
   }
  }
  return result;
 }
 if(result.fallback){
  if(c.phase==="review"&&c.quote){c.phase="review";c.awaiting="review";}
  return result;
 }
 const mem=settings.test_mode===false||settings.test_mode===true&&settings.syntheticMemory===true?settings.customerMemory:null;
 if(mem&&c.items.length&&c.phase==="collect"&&!c.pendingPizza&&!c.pendingDrink&&!pendingSize(state,c)){
  if(!c.customer&&typeof mem.customer==="string"&&mem.customer.trim()&&r.includes("Qual é o seu nome?")){c.customer=mem.customer.slice(0,200);const next=finishSelection(state,c,"");result.reply=next.reply;r=next.reply;}
  if(c.mode==="delivery"&&!c.address&&!c.savedAddressDeclined&&typeof mem.address==="string"&&hasNumber(mem.address)&&state.zones.some(z=>norm(z.name)===norm(mem.zone))&&r.includes("Me informe a rua e o número da entrega.")){result.reply="Posso entregar no endereço do seu último pedido?\n\n"+mem.address+" — "+mem.zone+"\n\nSe mudou, me informe o novo endereço.";c.awaiting="savedAddress";c.lastQuestion=result.reply;return result;}
 }
 const pairs=[["name","Qual é o seu nome?"],["address","Me informe a rua e o número da entrega."],["number","Qual é o número do imóvel?"],["zone","Qual é o bairro da entrega?"],["method","Como prefere pagar:"],["change","Precisa de troco?"],["change","Para qual valor você precisa de troco?"],["upsell","Gostaria de acrescentar alguma bebida?"],["upsell","Deseja acrescentar mais alguma coisa?"],["mode",modeQuestion],["size","Qual tamanho da pizza você prefere?"],["menuSize","Qual tamanho deseja consultar?"],["menuSize","Qual tamanho você deseja?"],["flavor","Qual sabor você prefere?"],["drink","Qual opção você prefere?"],["drink","Qual opção de Coca-Cola você prefere:"],["review","Posso confirmar esse pedido?"]];
 const found=pairs.find(([k,v])=>r.includes(v));
 // Questions on catalog or transient failure must not erase the current question.
 if(found){c.awaiting=found[0];c.lastQuestion=r.slice(-400);c.optionsContext=null;const pending=pendingSize(state,c);if(found[0]==="size"&&pending)c.optionsContext={kind:"size",lineId:pending.lineId||null,options:sizeOptions(state,pending)};if(found[0]==="menuSize"&&c.pendingPizza&&!c.selectedSize&&(r.includes("Qual tamanho você prefere?")||r.includes("Temos estes tamanhos:")))c.optionsContext={kind:"menu_size",options:state.pizzaSizes.filter(z=>z.active).map(z=>({id:z.code}))};if(found[0]==="drink"&&c.pendingDrink)c.optionsContext={kind:"drink",options:state.products.filter(p=>available(p)&&p.category==="Bebida"&&/coca/i.test(p.name)).map(p=>({id:p.id,price:p.price}))};}
 else if(c.phase==="review"){c.awaiting="";c.lastQuestion=r.slice(-400)}
 else if(c.phase==="confirmed"||!c.items.length){if(!["menuSize","flavor","drink"].includes(c.awaiting))c.awaiting="";c.lastQuestion=r.slice(-400)}
 else if(!c.awaiting){c.lastQuestion=r.slice(-400)}
 return result;
}


// Catalog-only snapshots: no customer text, no checkout data, no prices accepted from memory.
// Each page contains whole product rows and is invalidated when the catalog changes.
async function catalogSignature(state){
 const payload=stable({products:state.products.map(p=>({id:p.id,name:p.name,category:p.category,active:p.active,stock:p.stock,price:p.price,prices:p.prices})),sizes:state.pizzaSizes});
 const bytes=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify(payload)));
 return Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,"0")).join("");
}
function catalogPageData(reply){
 const lines=String(reply||"").split("\n"),title=lines[0];
 if(!/^\*(?:Preços das pizzas|Cardápio|Sabores de pizza|Preços de bebidas|Preços de porções|Preços de adicionais|Bebidas|Porções|Adicionais)\b/i.test(title))return null;
 const rows=[];let section="",legend="";
 for(let i=1;i<lines.length;i++){
  const line=lines[i];
  if(line==="Para continuar seu pedido:"||line==="Para continuar seu pedido: ")break;
  if(/^\*[^*]+\*$/.test(line)){section=line;continue}
  if(/^\S+ = .+/.test(line)&&!rows.length){legend=line;continue}
  if(line.startsWith("• ")){
   let value=line;
   while(i+1<lines.length&&/^\s{2,}\S/.test(lines[i+1]))value+="\n"+lines[++i];
   rows.push({section,value});
  }
 }
 if(rows.length<2||rows.length<=20&&reply.length<=3000)return null;
 const pages=[];let current=[],chars=0,previous="";
 for(const row of rows){
  const heading=row.section&&row.section!==previous?row.section+"\n":"";
  const chunk=heading+row.value;
  if(current.length&&(chars+chunk.length>2700||current.length>=18)){pages.push(current.join("\n"));current=[];chars=0;previous="";}
  const value=(row.section&&row.section!==previous?row.section+"\n":"")+row.value;
  current.push(value);chars+=value.length+1;previous=row.section;
 }
 if(current.length)pages.push(current.join("\n"));
 if(pages.length<2)return null;
 return {title,legend,pages,index:0};
}
function renderCatalogPage(p){
 const parts=[p.title,"*Página "+(p.index+1)+" de "+p.pages.length+"*"];
 if(p.legend)parts.push(p.legend);
 parts.push(p.pages[p.index]);
 if(p.index<p.pages.length-1)parts.push("Digite *mais* para a próxima página.");
 if(p.index>0)parts.push("Digite *voltar* para a página anterior.");
 return parts.join("\n\n");
}

/**
 * AI-first conversational runtime. The model owns interpretation and the next
 * conversational move. Server-side code only executes validated tools and
 * returns their factual results to the model.
 */
async function aiOnlyTurn(state,stored,text,settings,env,fetcher=fetch){
 const completedOrder=stored?.phase==="confirmed";
 let cart=completedOrder
  ? {...empty(),phase:"confirmed",...(stored.orderId!=null?{orderId:stored.orderId}:{})}
  : stored&&Array.isArray(stored.items)?{...empty(),...JSON.parse(JSON.stringify(stored))}:empty();
 if(settings.upsell===false)cart.offered=true;
 if(cart.pendingPizza&&cart.items.some(item=>state.products.find(product=>product.id===item.product)?.category==="Pizza"&&item.size&&item.flavors?.length)){cart.pendingPizza=false;cart.selectedSize="";}
  const compoundPickupDecline=cart.phase!=="confirmed"&&cart.items.length&&!pendingSize(state,cart)&&/\b(?:nao[, ]+obrigad[oa]|sem bebidas?|dispenso bebidas?)\b/i.test(norm(text))&&/\b(?:retirar|retirada|retiro|buscar|pegar)\b/i.test(norm(text));
  if(compoundPickupDecline){
   cart.offered=true;cart.pendingDrink=false;cart.awaiting="";cart.optionsContext=null;delete cart.drinkList;applyMode(cart,"pickup");cart.phase="collect";cart.quote=null;cart.lastQuestion="";
   const supplied=/((?:meu nome (?:e|é)|me chamo|nome)\s+[\p{L}][\p{L}\x27-]*(?:\s+[\p{L}][\p{L}\x27-]*){0,4})/iu.exec(String(text||""));
   if(supplied)cart.customer=supplied[1].replace(/^(?:meu nome (?:e|é)|me chamo|nome)\s+/i,"").trim();
   const outstanding=missing(state,cart);
   if(outstanding){cart.awaiting=awaitingKeyFromPrompt(outstanding);cart.lastQuestion=conciseMissingPrompt(state,cart)||outstanding;return {cart,reply:cart.lastQuestion,preserveQuestion:true,rule:"deterministic_fulfillment_capture",fallback:false,provider:null,modelUsed:false};}
   try{cart.quote=quote(state,cart);cart.phase="review";cart.awaiting="review";return {cart,reply:render(cart.quote,cart),preserveQuestion:true,rule:"deterministic_compound_pickup_review",fallback:false,provider:null,modelUsed:false};}catch{}
  }
  const explicitPickupAfterDecline=/^(?:nao(?:[, .!?]+obrigad[oa])?|sem bebidas?|dispenso bebidas?)[, .!?]+(?:(?:eu )?(?:quero|prefiro|vou|gostaria de)\s+)?(?:retirar|buscar|pegar)(?:\s+(?:no|no balcao|no balc[aã]o))?$/i.test(norm(text).replace(/[.!?]+$/,"").trim());
  if(explicitPickupAfterDecline&&cart.phase!=="confirmed"&&cart.items.length){
   cart.offered=true;cart.pendingDrink=false;cart.awaiting="";cart.optionsContext=null;delete cart.drinkList;
   applyMode(cart,"pickup");cart.phase="collect";cart.quote=null;cart.lastQuestion="";
   const outstanding=missing(state,cart);
   if(outstanding){cart.awaiting=awaitingKeyFromPrompt(outstanding);cart.lastQuestion=outstanding;return {cart,reply:conciseMissingPrompt(state,cart)||outstanding,preserveQuestion:true,rule:"deterministic_fulfillment_capture",fallback:false,provider:null,modelUsed:false};}
   try{cart.quote=quote(state,cart);cart.phase="review";cart.awaiting="review";return {cart,reply:render(cart.quote,cart),preserveQuestion:true,rule:"deterministic_fulfillment_review",fallback:false,provider:null,modelUsed:false};}catch{/* Continue through validated planner. */}
  }
 // A bare acknowledgement after a completed farewell is not a new checkout
 // instruction. Do not reopen the cart or repeat the same operational question.
 // Deterministic removals take precedence over catalog browse or beverage upsell.
 const removalText=norm(text);
 const removalMatch=String(text||"").match(/\b(?:tira|tire|tirar|retira|retire|remove|remova|cancela|cancele|cancelar|remover)\s+(?:(?:a|o|as|os)\s+)?(?:pizza|bebida|coca|refrigerante|calabresa|margherita|portuguesa|quatro queijos|media|grande|pequena)\b[^.!?]*/i)
  ||String(text||"").match(/\bnao quero (?:mais )?(?:nenhuma )?(?:bebida|coca(?:-cola)?|refrigerante)\b[^.!?]*/i);
 const targetText=norm(removalMatch?.[0]||"").replace(/[,;]\s*(?:fica so|fica apenas|mantem|deixa so|somente)\b.*$/i,"");
 if(cart.phase!=="confirmed"&&cart.items.length&&removalMatch){
  const beverageItems=cart.items.filter(item=>state.products.find(p=>p.id===item.product)?.category==="Bebida");
  const pizzaItems=cart.items.filter(item=>state.products.find(p=>p.id===item.product)?.category==="Pizza");
  const removeAllDrinks=/\b(?:nao quero (?:mais )?(?:nenhuma )?(?:bebida|coca)|sem bebidas?|tira(?:r)? (?:todas? as )?bebidas?|remove(?:r)? (?:todas? as )?bebidas?)\b/.test(targetText);
  let targets=[];
  if(beverageItems.length&&(/\b(?:coca|coca cola|bebida|refrigerante)\b/.test(targetText)||removeAllDrinks)){
   const named=beverageItems.filter(item=>{const product=state.products.find(p=>p.id===item.product);return product&&mentioned(product,targetText,state)});
   targets=removeAllDrinks?beverageItems:named.length===1?named:beverageItems.length===1?beverageItems:[];
  }
  if(!targets.length&&pizzaItems.length){
   const named=pizzaItems.filter(item=>{
    const flavors=(item.flavors?.length?item.flavors:[item.product]).map(id=>state.products.find(p=>p.id===id)).filter(Boolean);
    const flavorMatch=flavors.some(p=>targetText.includes(norm(p.name)));
    const size=state.pizzaSizes.find(z=>z.code===item.size);
    const sizeMatch=!size||targetText.includes(norm(size.name));
    return flavorMatch&&sizeMatch;
   });
   if(named.length===1)targets=named;
  }
  if(targets.length){
   const ids=new Set(targets.map(item=>item.lineId));
   const next={...cart,items:cart.items.filter(item=>!ids.has(item.lineId)),pendingDrink:false,offered:true,awaiting:"",quote:null,phase:"collect",lastQuestion:""};
   delete next.drinkList;next.optionsContext=null;
   const fullText=norm(text);
   const modeMatches=[...new Set([/\b(?:retirada|retirar|retiro|buscar|pegar|balcao|balc[aã]o)\b/.test(fullText)?"pickup":null,/\b(?:entrega|entregar|delivery)\b/.test(fullText)?"delivery":null,/\b(?:comer|consumir|consumo) (?:no local|aqui|na pizzaria|no estabelecimento)\b/.test(fullText)?"dine_in":null].filter(Boolean))];
   if(modeMatches.length===1)applyMode(next,modeMatches[0]);
   const nameMatch=/(?:meu nome (?:e|é)|me chamo|nome(?:\s*(?:e|é|:))?)\s+([\p{L}][\p{L}'-]*(?:\s+[\p{L}][\p{L}'-]*){0,4})/iu.exec(String(text||""));
   if(nameMatch)next.customer=nameMatch[1].trim();
   return {...finishSelection(state,next,targets.length===1?"Removi o item solicitado do pedido.":"Removi os itens solicitados do pedido."),rule:"deterministic_cart_item_removal",fallback:false,provider:null,modelUsed:false};
  }
 }
 const previousGoodbye=/\b(?:obrigado pelo contato|se precisar de algo mais.{0,30}chamar|pode encerrar por aqui mesmo)\b/i.test(norm(cart.lastReply||""));
 const shortAcknowledgement=/^(?:sim|ok|certo|beleza|obrigad[oa]|valeu|ta bom|tudo bem)[.! ]*$/i.test(norm(text));
 if(previousGoodbye&&shortAcknowledgement){
  return {cart,reply:"Por nada! Quando precisar, é só chamar.",preserveQuestion:true,rule:"deterministic_after_goodbye_acknowledgement",fallback:false,provider:null,modelUsed:false};
 }
 if(!cart.mode&&(cart.address||cart.zone))cart.mode="delivery";
 // Clear stale pending-pizza flags only when checkout has moved beyond the
 // size/flavor slot and every pizza already stored has a valid size.
 const hasIncompletePizza=cart.items.some(item=>state.products.find(p=>p.id===item.product)?.category==="Pizza"&&!item.size);
 if(cart.pendingPizza&&cart.items.some(item=>state.products.find(p=>p.id===item.product)?.category==="Pizza")&&!hasIncompletePizza&&!["size","flavor","menuSize"].includes(cart.awaiting)&&!/(?:tamanho|sabor) da pizza/i.test(cart.lastQuestion||"")){
  cart.pendingPizza=false;cart.selectedSize="";
 }
 // A short affirmative is authoritative only while a trusted, complete review is pending.
 // Recompute the quote locally before confirming; never depend on an LLM to interpret "sim".
 if(settings.storeOpen!==false&&cart.phase==="review"&&cart.quote&&!missing(state,cart)&&reviewYes(text)){
  try{
   const verifiedQuote=quote(state,cart);
   if(sameReviewedQuote(verifiedQuote,cart.quote)){
    cart.quote=verifiedQuote;cart.phase="confirmed";cart.awaiting="";cart.misses=0;
    return {cart,reply:"Pedido confirmado! 🍕 Obrigado. Seu pedido ficou registrado no ambiente de teste.",preserveQuestion:true,rule:"deterministic_review_confirmation",fallback:false,provider:null,modelUsed:false};
   }
   cart.quote=verifiedQuote;
   return {cart,reply:render(verifiedQuote,cart),preserveQuestion:true,rule:"deterministic_review_repriced",fallback:false,provider:null,modelUsed:false};
  }catch{
   return {cart,reply:"Preciso conferir o total antes de confirmar. Vou manter seu pedido sem alterações.",preserveQuestion:true,rule:"deterministic_review_validation",fallback:false,provider:null,modelUsed:false};
  }
 }
 // Local pickup and dine-in do not require a payment method before confirmation.
 // Resolve deferred payment locally, without another provider round-trip.
 const paymentDeferred=cart.phase==="review"&&cart.quote&&["pickup","dine_in"].includes(cart.mode)&&!reviewYes(text)&&/\b(?:nao vou (?:informar|falar)|nao quero informar|pagar no estabelecimento|pagamento no estabelecimento|pago no local|pagamento fica para (?:o )?local)\b/.test(norm(text));
 if(paymentDeferred)return {cart,reply:"Sem problema. O pagamento pode ser feito no estabelecimento. O resumo continua válido; quando quiser, é só confirmar.",preserveQuestion:true,rule:"deterministic_review_payment_optional",fallback:false,provider:null,modelUsed:false};
 // Capture a delivery number as its own checkout slot.
 if(cart.phase!=="confirmed"&&cart.items.length&&cart.awaiting==="number"){
  const numberMatch=/(?:o\s+)?(?:n[uú]mero|numero|n[º°.]?)\s*(?:e|é|:)?\s*(\d+[a-z]?)/i.exec(String(text||"").trim())||/^(?:sim[, ]+)?(\d{1,8}[a-z]?)[.! ]*$/i.exec(String(text||"").trim());
  const noNumber=/\b(?:nao tem numero|nao possui numero|nao ha numero|sem numero|s\/n)(?: ainda)?\b/i.test(norm(text).trim());
  if((numberMatch||noNumber)&&cart.mode==="delivery"&&cart.address){const base=String(cart.address||"").replace(/\s*,?\s*(?:nao tem numero|nao possui numero|nao ha numero|sem numero|s\/n).*$/i,"").trim();cart.address=noNumber?(base?base+", s/n":"s/n"):(base?base+", "+numberMatch[1]:numberMatch[1]);const payment=declaredPix(text,"delivery")||/\b(?:pode ser|pagamento|vou pagar|pago)\s+(?:(?:via|com|por|em)\s+)?pix na entrega\b/.test(norm(text))?[null,"pix"]:/\b(?:pagamento(?: via| com)?|vou pagar(?: via| com)?|pago(?: via| com)?)\s+(pix|dinheiro|cartao)\b/.exec(norm(text));if(payment){cart.method=({pix:"Pix",dinheiro:"Dinheiro",cartao:"Cartão"})[payment[1]];cart.pixTiming=cart.method==="Pix"?"delivery":"";cart.changeFor=null;}cart.awaiting="";cart.lastQuestion="";cart.phase="collect";cart.quote=null;const next=missing(state,cart);if(next){cart.awaiting=awaitingKeyFromPrompt(next);cart.lastQuestion=conciseMissingPrompt(state,cart)||next;return {cart,reply:cart.lastQuestion,preserveQuestion:true,rule:"deterministic_delivery_number_capture",fallback:false,provider:null,modelUsed:false};}try{cart.quote=quote(state,cart);cart.phase="review";cart.awaiting="review";return {cart,reply:render(cart.quote,cart),preserveQuestion:true,rule:"deterministic_delivery_number_capture",fallback:false,provider:null,modelUsed:false};}catch{}}
 }
 // A payment side-question and a pending size choice can be answered in one turn.
 const pendingSizeForQuestion=pendingSize(state,cart);
 const sizeChoiceForQuestion=sizeOf(state,text);
 if(cart.phase!=="confirmed"&&pendingSizeForQuestion&&sizeChoiceForQuestion.length===1&&/\b(?:aceita(?:m)?|posso pagar|paga(?:m)? com)\s+(?:o\s+)?pix\b/i.test(norm(text))){
  pendingSizeForQuestion.size=sizeChoiceForQuestion[0].code;cart.pendingPizza=false;cart.selectedSize="";cart.awaiting="";cart.lastQuestion="";cart.phase="collect";cart.quote=null;
  const paymentAnswer=groundedInformation(state,"Aceitam Pix?",settings)||"Sim, aceitamos Pix na entrega ou no estabelecimento, sem pagamento antecipado.";
  return {...finishSelection(state,cart,paymentAnswer+" Anotei o tamanho "+sizeChoiceForQuestion[0].name+"."),preserveQuestion:true,rule:"deterministic_size_and_payment_answer",fallback:false,provider:null,modelUsed:false};
 }
 // A customer can correct the delivery number after initially saying the address has no number.
 if(cart.phase!=="confirmed"&&cart.mode==="delivery"&&cart.address){
  const correction=/(?:o\s+)?(?:n[uú]mero|numero|n[º°.]?)\s*(?:e|é|:)?\s*(\d+[a-z]?)/i.exec(String(text||"").trim());
  if(correction){
   cart.address=String(cart.address).replace(/\s*,?\s*(?:s\/n|sem numero|nao tem numero|nao possui numero|nao ha numero).*$/i,"").replace(/(?:,\s*\d+[a-z]?)$/i,"").trim()+", "+correction[1];
   const outstanding=missing(state,cart);
   if(outstanding){cart.awaiting=awaitingKeyFromPrompt(outstanding);cart.lastQuestion=conciseMissingPrompt(state,cart)||outstanding;return {cart,reply:cart.lastQuestion,preserveQuestion:true,rule:"deterministic_delivery_number_correction",fallback:false,provider:null,modelUsed:false};}
   try{cart.quote=quote(state,cart);cart.phase="review";cart.awaiting="review";return {cart,reply:render(cart.quote,cart),preserveQuestion:true,rule:"deterministic_delivery_number_correction",fallback:false,provider:null,modelUsed:false};}catch{}
  }
 }
 // Resolve explicit customer identity locally when the checkout slot is open.
 // Never let a model claim a name was saved without persisting it in the cart.
 const requiredNow=missing(state,cart);
 const namePending=cart.phase!=="confirmed"&&cart.items.length>0&&(cart.awaiting==="name"||/qual (?:e|é) (?:o )?seu nome|qual nome (?:posso|devo)|informe (?:seu )?nome/i.test(requiredNow));
 const suppliedName=String(text||"").trim().replace(/\.\s*(?:confirmo|pode confirmar)\b.*$/i,"").replace(/^(?:meu nome (?:j[áa]\s+)?(?:e|é)|me chamo|nome\s*(?:e|é|:))\s*/i,"").replace(/[.!]+$/,"").trim();
 const nameIsValid=/^[\p{L}][\p{L}'-]*(?:\s+[\p{L}][\p{L}'-]*){0,4}$/u.test(suppliedName)&&! /\b(?:sim|nao|não|ok|beleza|certo|pix|dinheiro|cartao|cartão|retirada|entrega|balcao|balc[aã]o|endereco|endereço|pode|tirar|remover|pedido|coca|bebida|confirmar|resumo|pizza|quero)\b/i.test(suppliedName);
 if(namePending&&nameIsValid){
  cart.customer=suppliedName.slice(0,100);cart.awaiting="";cart.lastQuestion="";cart.phase="collect";cart.quote=null;
  const next=missing(state,cart);
  if(next){
   const prompt=conciseMissingPrompt(state,cart)||next;
   cart.awaiting=awaitingKeyFromPrompt(next)||"";
   cart.lastQuestion=prompt;
   return {cart,reply:prompt,preserveQuestion:true,rule:"local_private_data_capture",fallback:false,provider:null,modelUsed:false};
  }
  try{cart.quote=quote(state,cart);cart.phase="review";cart.awaiting="review";return {cart,reply:render(cart.quote,cart),preserveQuestion:true,rule:"local_private_data_capture",fallback:false,provider:null,modelUsed:false};}
  catch{return {cart,reply:"Seu nome ficou salvo. Preciso conferir um detalhe do pedido antes de montar o resumo.",preserveQuestion:true,rule:"local_private_data_capture",fallback:false,provider:null,modelUsed:false};}
 }
 // Ground explicit half-and-half requests before model planning, including elliptical phrasing.
 const rawOrderText=String(text||""),normalizedOrderText=norm(rawOrderText);
 // Capture an explicit pizza request before answering a side question (such as
  // slice count). Information requests must never cause the customer's order to be lost.
  const asksSlices=/\b(?:quantos|quantas)\b.{0,40}\b(?:peda[cç]os|fatias)\b/i.test(rawOrderText);
  let capturedHalfAndHalfLabel="";
  const explicitPurchaseCue=/\b(?:quero|queria|gostaria|vou querer|adiciona|adicione|coloca|coloque|inclui|inclua|pedir|anota|anote)\b/.test(normalizedOrderText);
  const halfAndHalf=/\b(?:meio a meio|metade)\b/.test(normalizedOrderText);
  if(asksSlices&&explicitPurchaseCue&&halfAndHalf&&cart.phase!=="confirmed"){
   const flavors=state.products.filter(p=>available(p)&&p.category==="Pizza"&&mentioned(p,rawOrderText,state))
    .map(p=>({p,at:normalizedOrderText.indexOf(norm(p.name))})).filter(x=>x.at>=0).sort((a,b)=>a.at-b.at);
   const sizes=sizeOf(state,rawOrderText);
   if(flavors.length===2&&sizes.length===1){
    const item={product:flavors[0].p.id,qty:1,size:sizes[0].code,flavors:flavors.map(x=>x.p.id),extras:[],note:""};
    try{
     catalogItem(state,item);
     const duplicate=cart.items.some(x=>x.size===item.size&&x.flavors?.length===2&&item.flavors.every(id=>x.flavors.includes(id)));
     if(!duplicate){cart={...cart,items:[...cart.items,item],phase:"collect",quote:null,awaiting:"",lastQuestion:"",pendingPizza:false,selectedSize:""};capturedHalfAndHalfLabel=flavors.map(x=>x.p.name).join(" e ");}
    }catch{/* Keep the request for the validated planner if catalog validation fails. */}
   }
  }
  if(asksSlices){
   const requestedSizes=sizeOf(state,rawOrderText);
   const known=requestedSizes.length===1&&Number.isInteger(requestedSizes[0].slices)&&requestedSizes[0].slices>0
    ?requestedSizes
    :requestedSizes.length===0?state.pizzaSizes.filter(z=>z.active&&Number.isInteger(z.slices)&&z.slices>0):[];
   const label=requestedSizes.length===1?"a "+requestedSizes[0].name.toLowerCase():"esse tamanho";
   const answer=known.length
    ?(known.length===1?"A pizza "+known[0].name.toLowerCase()+" tem "+known[0].slices+" pedaços.":known.map(z=>z.name+": "+z.slices+" pedaços").join("\n"))
    :"Não tenho essa informação cadastrada sobre quantos pedaços tem "+label+".";
   if(cart.items.length){
    const acknowledgement=capturedHalfAndHalfLabel?"Anotei sua pizza meio a meio de "+capturedHalfAndHalfLabel+".":"";
    const next=finishSelection(state,cart,acknowledgement);
    return {...next,reply:[answer,next.reply].filter(Boolean).join("\n\n"),preserveQuestion:true,rule:known.length?"deterministic_size_information_with_order":"deterministic_size_information_unknown_with_order",fallback:false,provider:null,modelUsed:false};
   }
   return {cart,reply:answer,preserveQuestion:!!cart.pendingPizza,rule:known.length?"deterministic_size_information":"deterministic_size_information_unknown",fallback:false,provider:null,modelUsed:false};
  }

  // Resolve clear half-and-half requests locally, including when another item is
  // already in the cart or the customer repeats a request after a transient failure.
  if(explicitPurchaseCue&&halfAndHalf&&cart.phase!=="confirmed"&&!asksSlices){
   const flavors=state.products.filter(p=>available(p)&&p.category==="Pizza"&&mentioned(p,rawOrderText,state))
    .map(p=>({p,at:normalizedOrderText.indexOf(norm(p.name))})).filter(x=>x.at>=0).sort((a,b)=>a.at-b.at);
   const sizes=sizeOf(state,rawOrderText);
   if(flavors.length===2&&sizes.length===1){
    const item={product:flavors[0].p.id,qty:1,size:sizes[0].code,flavors:flavors.map(x=>x.p.id),extras:[],note:""};
    try{
     catalogItem(state,item);
     const samePizza=x=>x.size===item.size&&x.flavors?.length===2&&item.flavors.every(id=>x.flavors.includes(id));
     if(cart.items.some(samePizza)){
      const existing=finishSelection(state,cart,"Essa pizza meio a meio já está no seu pedido.");
      return {...existing,rule:"deterministic_half_and_half_already_present",fallback:false,provider:null,modelUsed:false};
     }
     const next={...cart,items:[...cart.items,item],phase:"collect",quote:null,awaiting:"",lastQuestion:"",pendingPizza:false,selectedSize:"",offered:cart.items.length?true:cart.offered};
     return {...finishSelection(state,next,"Anotei sua pizza meio a meio: "+flavors.map(x=>x.p.name).join(" + ")+"."),
      rule:"deterministic_half_and_half_capture",fallback:false,provider:null,modelUsed:false};
    }catch{/* Invalid combinations continue through the validated planner. */}
   }
  }
  // For pickup and dine-in, "pago lá mesmo" describes payment timing, not a
 // payment method. Keep method empty and advance to the server-calculated review.
 if(onsite(cart)&&cart.items.length&&cart.customer&&/^(?:pago (?:la|lá|ai|aí) mesmo|vou pagar (?:la|lá|ai|aí)|pagamento (?:no estabelecimento|na retirada|no balcao|no balc[aã]o)|pago no estabelecimento|pago na retirada|pago no balcao|pago no balc[aã]o|pago quando (?:buscar|retirar))(?:[, ]+(?:ta bom|ok|beleza|certo))?[.! ]*$/i.test(norm(text).replace(/[.!]+$/,"").trim())){
  try{if(cart.phase==="review"&&cart.quote&&!missing(state,cart)&&sameReviewedQuote(quote(state,cart),cart.quote))return {cart,reply:"Certo, o pagamento será no estabelecimento. O resumo anterior continua válido. Posso confirmar o pedido?",preserveQuestion:true,rule:"deterministic_onsite_payment_preference",fallback:false,provider:null,modelUsed:false};const reviewed=finishSelection(state,cart,"Certo, o pagamento fica para o estabelecimento.");return {...reviewed,rule:"deterministic_onsite_payment_preference",fallback:false,provider:null,modelUsed:false};}
  catch{return {cart,reply:"Seu pedido continua salvo. Vou conferir o resumo antes de finalizar.",preserveQuestion:true,rule:"deterministic_onsite_payment_preference",fallback:false,provider:null,modelUsed:false};}
 }
 // Declining an offered drink is a local slot decision; it must clear every
 // pending drink marker before checkout can advance.
 const declinesDrink=/^(?:nao(?:[, ]+obrigad[oa])?|nao quero (?:mais )?(?:nenhuma )?bebida|sem bebidas?|nenhuma bebida|dispenso (?:a )?bebida|nao precisa de bebida)[.! ]*$/i.test(norm(text).replace(/[.!]+$/,"").trim());
 if(declinesDrink&&(cart.pendingDrink||cart.drinkList||["upsell","drink","drinkChoice"].includes(cart.awaiting)||/acrescentar alguma bebida|acrescentar mais alguma coisa/i.test(cart.lastQuestion||""))){
  cart.pendingDrink=false;cart.offered=true;cart.awaiting="";cart.optionsContext=null;delete cart.drinkList;
  const result=finishSelection(state,cart,"Tudo bem, sem bebida.");
  return {...result,rule:"deterministic_beverage_declined",fallback:false,provider:null,modelUsed:false};
 }
 // A pure menu request is a deterministic media operation; do not pay for an LLM turn.
 if(settings.menu_media_available!==false&&wantsMenuImage(text)){
  return {cart,reply:"Claro! Vou te mandar o cardápio.",sendMenuImage:true,preserveQuestion:true,rule:"deterministic_menu_request",fallback:false,provider:null,modelUsed:false};
 }
 // Complaints about an existing order are a separate support flow. They must never
 // fall into delivery-address collection or be sent to a model with an order reference.
 const supportActive=!!cart.support?.active||(humanRequest(text)&&/\bpedido\b/.test(norm(text))&&(!cart.items.length||cart.phase==="confirmed"));
 if(supportActive){
  const raw=String(text||""),t=norm(raw),support={active:true,...(cart.support||{})};
  const reference=t.match(/\b(?:pedido\s*(?:numero\s*)?[#:]?\s*|(?:numero|codigo)\s+(?:do\s+)?pedido\s*(?:e|:)?\s*)(\d{3,})\b/)||((cart.support?.awaiting==="reference")?t.match(/\b(\d{3,})\b/):null);
  if(reference)support.orderReference=reference[1];
  const pizzaNames=state.products.filter(p=>p.active&&p.category==="Pizza"&&(t.includes(norm(p.name))||norm(p.name).split(" ")[0].length>=4&&new RegExp("(?:^|\\s)"+norm(p.name).split(" ")[0]+"(?:$|\\s)").test(t))).map(p=>p.name);
  // Customers often describe a mismatch in fragments ("pedi calabresa" / "veio frango").
  // Keep a short support-local fragment until both sides are clear, without asking them
  // to repeat the first half of the explanation.
  const detailContext=[support.detailContext,support.details,raw].filter(Boolean).join(" ").replace(/\s+/g," ").slice(-700);
  const ordered=/\b(?:pedi|solicitei|comprei|queria|era)\b/.test(norm(detailContext));
  const receivedText=norm(detailContext);
  const received=/\b(?:recebi|chegou|entregaram|mandaram)\b/.test(receivedText)||/\bveio\b(?!\s+(?:errado|incorreto|diferente|trocado|faltando|com defeito))/.test(receivedText);
  const issueMatch=raw.match(/\b(?:pedi|solicitei|comprei|queria|era)\b[^.!?]{0,160}?(?:,?\s+(?:mas|por[eé]m|s[oó] que)\s+)?(?:veio|recebi|chegou|entregaram|mandaram)\b[^.!?]{0,120}/i);
  if(issueMatch){
   support.details=issueMatch[0].trim();
   delete support.detailContext;
  }else if(!support.details&&ordered&&received){
   support.details=detailContext;
   delete support.detailContext;
  }else if(!support.details&&(ordered||received)){
   support.detailContext=detailContext;
  }
  if(!support.orderReference){support.awaiting="reference";cart.support=support;return {cart,reply:"Sinto muito que seu pedido tenha vindo errado. Vou entender o que aconteceu e explicar com clareza o que consigo orientar por aqui. Qual é o número do pedido?",preserveQuestion:true,rule:"deterministic_order_support_reference",fallback:false,provider:null,modelUsed:false};}
  if(!support.details){
   support.awaiting="details";
   const nextQuestion=ordered?"E o que chegou no lugar?":received?"O que você havia pedido?":"O que você pediu e o que recebeu no lugar?";
   cart.support=support;
   return {cart,reply:"Anotei o número "+support.orderReference+". "+nextQuestion,preserveQuestion:true,rule:"deterministic_order_support_details",fallback:false,provider:null,modelUsed:false};
  }
  const closeSupport=/(?:^|[.!?]\s*)(?:obrigad[oa](?:\s+(?:por tudo|pela ajuda|mesmo))?|valeu(?:\s+(?:pela ajuda|mesmo))?|pode encerrar(?: por aqui)?(?:[, ]+obrigad[oa])?|pode fechar(?: por aqui)?(?:[, ]+obrigad[oa])?|era isso|so isso|tudo certo,? pode encerrar|pode finalizar por aqui)[.! ]*$/i.test(t);
  if(support.closed&&closeSupport){
   cart.support=support;
   return {cart,reply:"Por nada. Espero que fique tudo bem!",preserveQuestion:true,rule:"deterministic_order_support_closed",fallback:false,provider:null,modelUsed:false};
  }
  if(closeSupport){
   support.closed=true;support.awaiting="closed";cart.support=support;
   return {cart,reply:"Certo, vou encerrar por aqui. Sinto muito pelo transtorno e obrigado por explicar o que aconteceu.",preserveQuestion:true,rule:"deterministic_order_support_close",fallback:false,provider:null,modelUsed:false};
  }
  const waitingForReturn=/\b(?:aguardando(?:\s+o)?\s+retorno|aguardo(?:\s+um)?\s+retorno|fico(?:\s+por aqui)?\s+aguardando(?:\s+o)?(?:\s+retorno)?|me avisa|me atualiza)\b/.test(t);
  if(waitingForReturn){
   support.awaiting="resolution";cart.support=support;
   return {cart,reply:"Só para não te deixar esperando: não consigo consultar o pedido nem acompanhar um retorno por aqui. Também não consigo confirmar ou executar uma correção. Posso orientar com base nas informações que você me passar.",preserveQuestion:true,rule:"deterministic_order_support_limit_clarification",fallback:false,provider:null,modelUsed:false};
  }
  support.awaiting="resolution";cart.support=support;
  const supportSettings={...settings,instructions:String(settings.instructions||"")+"\nSUPORTE DE PEDIDO: o cliente já informou o número e descreveu a divergência. Não solicite foto, comprovante ou transferência humana. Não afirme que consultou, registrou ou resolveu algo. Reconheça o relato, seja transparente sobre limitações e faça no máximo uma pergunta útil, se realmente necessária."};
  let supportDecision=null;
  try{supportDecision=await interpretTurn(state,cart,text,supportSettings,env,fetcher,entry=>console.log("PF_SUPPORT_MODEL_DECISION",JSON.stringify({provider:entry.provider||null,accepted:entry.accepted===true,intent:entry.intent||null,reason:entry.reason||null,attempt:entry.attempt||null,durationMs:entry.durationMs||null})));}catch(error){console.warn("PF_SUPPORT_MODEL_ERROR",JSON.stringify({name:error?.name||"Error"}));}
  const candidate=supportDecision&&!supportDecision.actions?.length?String(supportDecision.reply||"").trim():"";
  const unsafe=/\b(?:foto|comprovante|transferir|encaminhar|chamar (?:um |uma )?atendente|reembolso|reembolsar|reenviar|reenvio|trocar gratuitamente|já registrei|ja registrei|já anotei|ja anotei|pedido registrado|já verifiquei|ja verifiquei|já consultei|ja consultei|já corrigi|ja corrigi|fica (?:registrado|anotado)|vou (?:registrar|anotar|verificar|resolver|corrigir)|novo pedido|fazer (?:um )?pedido|anotar (?:um )?pedido)\b/i.test(norm(candidate));
  const repeatsKnownReference=/\b(?:qual (?:e|é) (?:o )?numero|informe (?:o )?numero|me diga (?:o )?numero|qual (?:o )?codigo)\b.{0,35}\bpedido\b/i.test(norm(candidate));
  const repeatsKnownDetails=/\b(?:o que (?:voce )?pediu|o que recebeu|o que chegou|qual foi a divergencia)\b/i.test(norm(candidate));
  const asksAddress=/\b(?:endereco completo|qual (?:e|é) (?:o )?endereco|informe (?:o )?endereco|me passe (?:o )?endereco)\b/i.test(norm(candidate));
  const copiesCustomerText=raw.length>45&&norm(candidate).includes(norm(raw).slice(0,45));
  const issueSummary=String(support.details||"um item").replace(/^(?:eu\s+)?pedi\s+/i,"Você pediu ").replace(/\bveio\b/i,"recebeu");
  const reply=candidate&&!unsafe&&!repeatsKnownReference&&!repeatsKnownDetails&&!asksAddress&&!copiesCustomerText&&candidate.length<=700?candidate:"Entendi. "+issueSummary+" no pedido "+support.orderReference+". Sinto muito pelo transtorno. Não consigo consultar o registro nem executar uma correção por aqui, então não vou afirmar que já foi verificado ou resolvido.";
  return {cart,reply,preserveQuestion:true,rule:"ai_only_order_support",fallback:false,provider:supportDecision?.provider||null,modelUsed:!!supportDecision?.provider};
 }
 // Resolve a pending drink and an explicit pizza/checkout request as one
  // transaction before the single-item beverage shortcut can intercept it.
  // An explicit additional pizza must not be swallowed by a pending drink choice.
  if((cart.pendingDrink||cart.drinkList)&&cart.phase!=="confirmed"&&!cart.correction&&!cart.editPizza&&!/\b\d{1,5}\s*(?:ml|l|litros?|reais?)\b|r\$\s*\d/i.test(String(text))){
   const addition=/\b(?:(?:quero|queria) (?:tambem )?|adicionar |adiciona |adicione |incluir |inclua )(?:(?:tambem|mais) )?(?:uma |a |1 )?(pizza\s+[^.!?,]+?)(?=\s+antes de|\s+ao pedido|\s+no pedido|[.!?,]|$)/i.exec(norm(text));
   const parsed=addition&&pizzaRequest(state,addition[1]);
   if(parsed?.item?.size&&cart.items.length<30){
    const item=parsed.item;
    const duplicate=cart.items.some(x=>x.size===item.size&&JSON.stringify(x.flavors||[x.product])===JSON.stringify(item.flavors));
    if(!duplicate){
     const next=JSON.parse(JSON.stringify(cart));next.items.push(item);next.quote=null;next.phase="collect";
     return {cart:next,reply:"Acrescentei "+catalogItem(state,item).name+" ao seu pedido.\n\n"+drinkMenu(state),preserveQuestion:true,rule:"deterministic_pending_drink_pizza_addition",fallback:false,provider:null,modelUsed:false};
    }
   }
  }
  const pendingDrinkCompound=!!(cart.pendingDrink||cart.drinkList)&&/\bpizza\b/i.test(String(text||""))&&
   /\b(?:retirada|retirar|entrega|entregar|nome|me chamo|bairro|rua|pix|dinheiro|cart[aã]o)\b/i.test(String(text||""));
  if(pendingDrinkCompound){
   const compound=compoundCheckout(state,cart,text);
   if(compound)return {...compound,rule:"deterministic_compound_checkout_capture",fallback:false,provider:null,modelUsed:false};
  }
// Resolve a previously offered beverage choice locally from the live catalog.
 // Price/volume selections must not require another model round or risk duplicate adds.
 const drinkSelectionText=String(text||"").split(/[.!?](?!\d)/)[0].split(/\b(?:entrega|retirada|retirar|nome|me chamo|meu nome|bairro|rua|avenida|pix|dinheiro|cart[aã]o)\b/i)[0].replace(/[,. ]+$/,"");
 const selectedDrink=legacyDrinkReference(state,cart,drinkSelectionText.replace(/^(?:ja escolhi|já escolhi)\s+/i,"quero "));
 if(selectedDrink){
  if(selectedDrink.cart.items.length>cart.items.length)delete selectedDrink.cart.drinkList;
  const hasCheckoutDetails=/\b(?:entrega|retirada|retirar|nome|me chamo|meu nome|bairro|rua|avenida|pix|dinheiro|cart[aã]o)\b/i.test(String(text||""));
  if(hasCheckoutDetails){
   const blockedFetcher=async()=>{throw Error("LOCAL_CHECKOUT_CAPTURE_ONLY")};
   const local=await cartTurnInternal(state,selectedDrink.cart,text,{...settings,agent_ops:false,customerMemory:null,syntheticMemory:false},env,blockedFetcher);
   if(local?.cart)return {...local,rule:"deterministic_drink_checkout_capture",fallback:false,provider:null,modelUsed:false};
  }
  return {...selectedDrink,rule:"deterministic_drink_selection",fallback:false,provider:null,modelUsed:false};
 }
 // A single pending pizza-size slot can be resolved locally from an exact size name/code.
 // This prevents short replies such as "Média" from being lost in an unrelated model response.
 const waitingPizza=pendingSize(state,cart);
 if(waitingPizza&&!String(text||"").includes("?")){
  const matches=sizeOf(state,text).filter(z=>possibleSizes(state,waitingPizza).some(p=>p.code===z.code));
  if(matches.length===1){
   const chosen=matches[0];waitingPizza.size=chosen.code;cart.pendingPizza=false;cart.selectedSize="";cart.phase="collect";cart.quote=null;cart.awaiting="";
   const clauses=String(text||"").split(/[.!;]+/).map(part=>part.trim()).filter(Boolean);
   const modeChoices=clauses.map(part=>fulfillmentChoice(part)).filter(Boolean);
   const uniqueModes=[...new Set(modeChoices)];
   const explicitMode=uniqueModes.length===1?uniqueModes[0]:null;
   if(explicitMode)applyMode(cart,explicitMode);
   const modeIndex=explicitMode?clauses.findIndex(part=>fulfillmentChoice(part)===explicitMode):-1;
   const nameIndex=clauses.findIndex((part,i)=>i>modeIndex&&/^[\p{L}][\p{L}'-]+(?:\s+[\p{L}][\p{L}'-]*){0,4}$/u.test(part)&&!/\b(?:sim|nao|não|ok|beleza|certo|pix|dinheiro|cartao|cartão|retirada|entrega|pizza|bebida|media|grande|pequena)\b/i.test(norm(part)));
   const suppliedName=nameIndex>=0&&clauses.slice(nameIndex+1).some(part=>/\b(?:pagar no local|pagamento no local|pix|dinheiro|cartao|cartão)\b/i.test(norm(part)))?clauses[nameIndex]:"";
   if(suppliedName)cart.customer=suppliedName;
   const sizePattern=new RegExp("\\b"+chosen.name.replace(/\s+/g,"\\s+")+"\\b","i");
   const remainder=String(text||"").replace(sizePattern,"").replace(/^\s*[,.;]+\s*/,"").replace(/^por favor[,. ]*/i,"").trim();
   if(remainder){
    const local=await cartTurnInternal(state,cart,remainder,{...settings,agent_ops:false,customerMemory:null,syntheticMemory:false},env,async()=>{throw Error("LOCAL_CHECKOUT_CAPTURE_ONLY")});
    if(local?.cart&&(local.cart.mode||local.cart.customer||local.cart.phase==="review")){
     if(explicitMode)applyMode(local.cart,explicitMode);
     if(suppliedName)local.cart.customer=suppliedName;
     return {...finishSelection(state,local.cart,"Perfeito, anotei o tamanho "+chosen.name+"."),preserveQuestion:true,rule:"deterministic_pending_pizza_checkout_capture",fallback:false,provider:null,modelUsed:false};
    }
   }
   return {...finishSelection(state,cart,"Perfeito, anotei o tamanho "+chosen.name+"."),preserveQuestion:true,rule:"deterministic_pending_pizza_size",fallback:false,provider:null,modelUsed:false};
  }
 }
 // Fulfillment is a deterministic checkout slot, not a language-model decision.
 // Resolve it locally so short answers cannot be dropped by a provider response.
 const normalizedModeText=norm(text).replace(/^(?:nao(?:[, .!? ]+obrigad[oa])?|sem bebidas?|dispenso bebidas?)[, .!?]+/,"").trim();
 const declineThenPickup=/^(?:nao(?:[, ]+obrigad[oa])?|sem bebidas?|dispenso bebidas?)[, ]+(?:(?:eu )?(?:quero|prefiro|vou|gostaria de)\s+)?(?:retirar|buscar|pegar)(?:\s+(?:no|no balcao|no balc[aã]o))?$/i.test(norm(text));
 const selectedMode=cart.phase!=="confirmed"&&cart.items.length?(declineThenPickup?"pickup":fulfillmentChoice(normalizedModeText)):null;
 if(selectedMode){
  if(/^(?:nao(?:[, ]+obrigad[oa])?|sem bebidas?|dispenso bebidas?)[, ]+/.test(norm(text))&&
     (cart.awaiting==="upsell"||/acrescentar alguma bebida|acrescentar mais alguma coisa/i.test(cart.lastQuestion||""))){
   cart.offered=true;cart.pendingDrink=false;cart.awaiting="";cart.optionsContext=null;delete cart.drinkList;
  }
  applyMode(cart,selectedMode);
  cart.offered=true;
  cart.phase="collect";cart.quote=null;cart.awaiting="";cart.lastQuestion="";
  const outstanding=missing(state,cart);
  if(outstanding){
   const prompt=conciseMissingPrompt(state,cart)||outstanding;
   const key=awaitingKeyFromPrompt(outstanding);
   if(key)cart.awaiting=key;
   cart.lastQuestion=prompt;
   return {cart,reply:prompt,preserveQuestion:true,rule:"deterministic_fulfillment_capture",fallback:false,provider:null,modelUsed:false};
  }
  try{
   cart.quote=quote(state,cart);cart.phase="review";cart.awaiting="review";
   return {cart,reply:render(cart.quote,cart),preserveQuestion:true,rule:"deterministic_fulfillment_review",fallback:false,provider:null,modelUsed:false};
  }catch{
   return {cart,reply:"Preciso conferir um detalhe do pedido antes de continuar. Pode me ajudar?",preserveQuestion:true,rule:"deterministic_fulfillment_validation",fallback:false,provider:null,modelUsed:false};
  }
 }
 // Checkout data is parsed locally before the conversational model. This keeps
 // names, addresses, neighborhoods and payment preferences tied to the real cart
 // state instead of trusting a natural-language claim that they were saved.
 const previousAssistantText=(settings.history||[]).filter(x=>x?.role==="assistant").at(-1)?.text||"";
 const asksDrinkOptions=(/\b(?:tem|quais|que)\s+(?:bebidas?|refrigerantes?|cocas?)\b|\bquais\s+(?:opcoes|opções)\s+(?:de )?(?:bebidas?|refrigerantes?)\b|\bquais\s+op[cç][oõ]es\b/i.test(norm(text))&&/\b(?:bebida|refrigerante|coca|refri)\b/i.test(norm(text)))||(/\bquais\b.*\b(?:vc|vcs|voce|voces)\s+tem\b|\bquais\s+(?:opcoes|opções)\b/i.test(norm(text))&&/\b(?:bebida|refrigerante|acrescentar|adicionar)\b/i.test(norm(previousAssistantText)));
const unqualifiedCoca=!explicitNoDrink(text)&&/\bcoca(?:[ -]?cola)?\b/.test(norm(text))&&!/\b(?:350\s*ml|2\s*l|2\s*litros?|dois\s*litros?|r\$\s*\d|\d+(?:[,.]\d{1,2})?\s*reais?)\b/.test(norm(text));
 const hoursAvailabilityInquiry=/\b(?:qual|quais|como|que)\b.{0,50}\b(?:horario|funcionamento|abre|abrem|aberto|fecha|fecham)\b|\b(?:horario|funcionamento)\b/i.test(norm(text));
 if(hoursAvailabilityInquiry){
  const answer=groundedInformation(state,text,settings)??trainingAnswer(text,settings)??retrievedKnowledge(text,settings);
  if(answer)return {cart,reply:answer,preserveQuestion:true,sidePending:true,catalogAnswer:true,rule:"deterministic_side_question",fallback:false,provider:null,modelUsed:false};
 }
 const paymentAvailabilityInquiry=/^(?:voces\\s+)?aceita(?:m)?\\s+(?:pix|dinheiro|cartao)(?:\\s+(?:na|no|para|em)\\s+(?:entrega|retirada|local|estabelecimento))?[?!. ]*$/i.test(norm(text).replace(/\\s+/g," ").trim());
 if(cart.items.length&&paymentAvailabilityInquiry){
  const answer=groundedInformation(state,text,settings)??trainingAnswer(text,settings)??retrievedKnowledge(text,settings);
  if(answer)return {cart,reply:answer,preserveQuestion:true,sidePending:true,catalogAnswer:true,rule:"deterministic_side_question",fallback:false,provider:null,modelUsed:false};
 }
 const pendingPizzaSize=pendingSize(state,cart);
 const compoundSizeChoices=pendingPizzaSize?sizeOf(state,text).filter(z=>possibleSizes(state,pendingPizzaSize).some(x=>x.code===z.code)):[];
 const sizeCheckoutContext=/\b(?:retirar|retirada|entrega|entregar|sem bebida|sem bebidas|nome|pagar|pagamento|resumo|confere)\b/i.test(norm(text));
 if(cart.phase!=="confirmed"&&pendingPizzaSize&&compoundSizeChoices.length===1&&sizeCheckoutContext){
  pendingPizzaSize.size=compoundSizeChoices[0].code;cart.pendingPizza=false;cart.selectedSize="";cart.awaiting="";cart.lastQuestion="";cart.phase="collect";cart.quote=null;
  const sizePattern=new RegExp("\\b"+compoundSizeChoices[0].name.replace(/\s+/g,"\\s+")+"\\b","i");
  const remainder=String(text||"").replace(sizePattern," ").replace(/^\s*[,.;]+\s*/,"").trim();
  const compound=compoundCheckout(state,cart,remainder);
  if(compound)return {...compound,rule:"deterministic_pending_pizza_checkout_capture",fallback:false,provider:null,modelUsed:false};
  const clauses=String(text||"").split(/[.!?;,]+/).map(x=>x.trim()).filter(Boolean);
  const modes=[...new Set(clauses.map(fulfillmentChoice).filter(Boolean))];
  if(modes.length===1)applyMode(cart,modes[0]);
  const customer=extractCustomerName(text);if(customer)cart.customer=customer;
  return {...finishSelection(state,cart,"Anotei o tamanho "+compoundSizeChoices[0].name+"."),preserveQuestion:true,rule:"deterministic_pending_pizza_checkout_capture",fallback:false,provider:null,modelUsed:false};
 }
 const checkoutDataLike=/\b(?:meu nome|me chamo|nome e|nome é|nome\s+[\p{L}]|rua|avenida|travessa|bairro|centro|pix|dinheiro|cart[aã]o|pagamento|pago|pagar|pagarei|endereco|endereço)\b/i.test(String(text||""));
 if((cart.items.length||cart.pendingDrink||cart.drinkList)&&checkoutDataLike&&!asksDrinkOptions&&!unqualifiedCoca){
  const compound=compoundCheckout(state,cart,text);
  if(compound)return {...compound,rule:"deterministic_compound_checkout_capture",fallback:false,provider:null,modelUsed:false};
  const before=JSON.stringify({customer:cart.customer,address:cart.address,zone:cart.zone,method:cart.method,mode:cart.mode,changeFor:cart.changeFor,items:cart.items,phase:cart.phase});
  try{
   const local=await cartTurnInternal(state,cart,text,{...settings,agent_ops:false,ai_policy:{...(settings.ai_policy||{}),semantic:false},customerMemory:null,syntheticMemory:false},env,async()=>{throw Error("LOCAL_CHECKOUT_CAPTURE_ONLY")});
   const next=local?.cart;
   const after=next?JSON.stringify({customer:next.customer,address:next.address,zone:next.zone,method:next.method,mode:next.mode,changeFor:next.changeFor,items:next.items,phase:next.phase}):before;
   if(next&&(after!==before||local.rule==="grounded_information"))return {...local,rule:local.rule==="grounded_information"?"deterministic_side_question":"deterministic_checkout_data_capture",fallback:false,provider:null,modelUsed:false};
  }catch{}
 }
 // Narrow deterministic recovery for an explicit pizza plus unresolved Coca-Cola packaging.
 // A valid pizza is preserved while the customer chooses the beverage presentation.
 const pizzaCount=(String(text).match(/\bpizza\b/gi)||[]).length;
 const purchaseCue=/\b(?:quero|queria|gostaria|vou querer|adiciona|adicione|coloca|coloque|inclui|inclua|pedir|anota|anote)\b/.test(norm(text));
 const editOrInquiry=/\b(?:nao|não|sem|troca|troque|muda|mude|altera|altere|remove|retira|tira|cancela|quanto|preco|preço|valor|cardapio|cardápio)\b/.test(norm(text));
 const unresolvedCoca=/\bcoca(?:[ -]?cola)?\b/i.test(String(text))&&!/\b(?:350\s*ml|2\s*l|2\s*litros?|dois\s*litros?)\b/i.test(String(text));
 if(!cart.items.length&&cart.phase!=="confirmed"&&pizzaCount===1&&purchaseCue&&!editOrInquiry&&unresolvedCoca){
  const parsed=parsePizzasDeterministic(state,text);
  if(parsed.length===1&&parsed[0].size&&parsed[0].flavors.length===1){
   const p=parsed[0],item={product:p.flavors[0],qty:1,size:p.size,flavors:p.flavors,extras:[],note:""};
   try{
    catalogItem(state,item);
    cart.items=[item];
    cart.pendingDrink=true;
    cart.phase="collect";cart.quote=null;cart.awaiting="";cart.lastQuestion="";
    const ack="Anotei sua pizza "+state.products.find(x=>x.id===item.product)?.name+" "+p.size+".";
    const next=missing(state,cart);
    if(next){cart.lastQuestion=next;const key=awaitingKeyFromPrompt(next);if(key)cart.awaiting=key;}
    return {cart,reply:[ack,next].filter(Boolean).join("\n\n"),preserveQuestion:true,rule:"deterministic_simple_pizza_purchase",fallback:false,provider:null,modelUsed:false};
   }catch(error){/* Leave uncertain or unsupported combinations to the validated AI planner. */}
  }
 }
   // Recover a pizza explicitly reported as missing from a reviewed cart.
  // Preserve existing items and avoid adding the same pizza twice.
  const missingPizzaMention=/\b(?:faltou|ficou faltando|nao entrou|não entrou|nao colocou|não colocou|esqueceu)\b.{0,100}\bpizza\b/i.test(String(text||""));
  if(missingPizzaMention&&cart.phase!=="confirmed"){
   const rawMissing=String(text||"");
   const pizzaAt=rawMissing.toLowerCase().indexOf("pizza");
   const missingText=pizzaAt>=0?rawMissing.slice(pizzaAt).replace(/\b(?:no resumo|no pedido|no carrinho)\b.*$/i,"").trim(): "";
   const missingRequest=missingText?pizzaRequest(state,missingText):null;
   if(missingRequest?.item?.size&&missingRequest.item.flavors?.length>=1){
    const signature=x=>JSON.stringify([...(x.flavors||[])].sort())+":"+x.size;
    const duplicate=cart.items.some(x=>signature(x)===signature(missingRequest.item));
    if(!duplicate){
     try{
      catalogItem(state,missingRequest.item);
      const next={...cart,items:[...cart.items,missingRequest.item],phase:"collect",quote:null,awaiting:"",lastQuestion:"",pendingPizza:false,selectedSize:"",offered:true};
      return {...finishSelection(state,next,"Incluí a pizza que faltava no resumo."),rule:"deterministic_missing_pizza_recovery",fallback:false,provider:null,modelUsed:false};
     }catch{/* Invalid combinations remain with the validated planner. */}
    }
   }
  }
// A clearly requested additional pizza must be committed before a pending
 // beverage-choice prompt is returned. This prevents the drink slot from
 // swallowing a second product in the same customer message.
 const rawCustomerText=String(text||"");
 const extraPizzaMatch=rawCustomerText.match(/\b(?:adiciona|adicionar|adicione|acrescenta|acrescentar|coloca|colocar|inclui|inclua)\b[^.!?]*?\b(pizza\b[^.!?]*)/i);
 if(cart.phase!=="confirmed"&&cart.items.length&&extraPizzaMatch){
  const pizzaTail=String(extraPizzaMatch[1]||"").replace(/\b(?:tamb[eé]m|tbm|por favor|pfv)\b.*$/i,"").replace(/[,. ]+$/,"").trim();
  let item=pizzaRequest(state,pizzaTail)?.item||null;
  if(!item){
   const parsed=parsePizzasDeterministic(state,pizzaTail)[0];
   if(parsed?.flavors?.length)item={product:parsed.flavors[0],qty:1,size:parsed.size,flavors:parsed.flavors,extras:[],note:""};
  }
  if(item?.flavors?.length){
   const next={...cart,items:[...cart.items,item],phase:"collect",quote:null,awaiting:"",pendingPizza:false,selectedSize:"",offered:true};
   if(/\\bcoca(?:[ -]?cola)?\\b/i.test(rawCustomerText)&&!/\\b(?:350\\s*ml|2\\s*l|2\\s*litros?|dois\\s*litros?)\\b/i.test(rawCustomerText))next.pendingDrink=true;
   delete next.drinkList;next.optionsContext=null;
   try{return {...finishSelection(state,next,"Acrescentei "+catalogItem(state,item).name+" ao seu pedido."),rule:"deterministic_interrupted_pizza_capture",fallback:false,provider:null,modelUsed:false};}
   catch{return {cart,reply:"Quero manter os itens que já estão no pedido. Qual tamanho e sabor da nova pizza você deseja?",preserveQuestion:true,rule:"deterministic_interrupted_pizza_clarify",fallback:false,provider:null,modelUsed:false};}
  }
 }
 // A single explicit pizza request is stored before answering side questions.
 // Incomplete pizzas retain their flavors while waiting only for the size.
 const explicitPizzaCue=/\b(?:quero|queria|gostaria|vou querer|adiciona|adicione|coloca|coloque|inclui|inclua|pedir|anota|anote)\b/i.test(String(text||""));
 const explicitPizzaText=String(text||"").replace(/^\s*(?:oi|ol[aá]|opa|bom dia|boa tarde|boa noite)(?:[,! ]+tudo bem)?[?!,. ]*/i,"");
 const explicitPizzaRequest=cart.phase!=="confirmed"&&!cart.items.length&&explicitPizzaCue&&!/[?]/.test(explicitPizzaText)?pizzaRequest(state,explicitPizzaText):null;
 if(explicitPizzaRequest?.item?.flavors?.length>=2&&!explicitPizzaRequest.item.size){
  const item=explicitPizzaRequest.item,next={...cart,items:[item],phase:"collect",quote:null,awaiting:"",pendingPizza:false,selectedSize:""};
  try{return {...finishSelection(state,next,item.size?"Anotei "+catalogItem(state,item).name+".":""),rule:"deterministic_explicit_pizza_capture",fallback:false,provider:null,modelUsed:false};}
  catch{return {cart,reply:"Não consegui validar essa combinação no cardápio. Quais sabores e tamanho você deseja?",preserveQuestion:true,rule:"deterministic_explicit_pizza_clarify",fallback:false,provider:null,modelUsed:false};}
 }
 // Asking for beverage options creates a grounded pending choice instead of relying
 // on the model to remember that it just presented a list.
 if(cart.phase!=="confirmed"&&(asksDrinkOptions||unqualifiedCoca)){
  const rawDrinkContext=String(text||"");
  const directPayment=/\b(pix|dinheiro|cart[aã]o)\s+na\s+(entrega|retirada)\b/i.exec(rawDrinkContext);
  const verbPayment=!/[?]/.test(rawDrinkContext)?/\b(?:vou pagar|pago|pagarei|pagamento|prefiro)\s+(?:(?:no|na|em|com)\s+)?(pix|dinheiro|cartao)\b/i.exec(norm(rawDrinkContext)):null;
  const paymentWord=directPayment?.[1]||verbPayment?.[1];
  const negativePayment=/\b(?:nao|sem)\s+(?:aceito|quero|prefiro)?\s*(?:o\s+)?(?:pix|dinheiro|cartao)\b/i.test(norm(rawDrinkContext));
  if(cart.items.length&&paymentWord&&!negativePayment){
   cart.method=({pix:"Pix",dinheiro:"Dinheiro",cartao:"Cartão"})[norm(paymentWord)];
   if(directPayment?.[2]==="entrega")cart.mode="delivery";
   else if(directPayment?.[2]==="retirada")cart.mode="pickup";
   cart.quote=null;
  }
  const options=state.products.filter(p=>available(p)&&p.category==="Bebida"&&/coca/i.test(p.name));
  cart.pendingDrink=true;cart.awaiting="drink";cart.optionsContext={kind:"drink",options:options.map(p=>({id:p.id,price:p.price}))};
  return {cart,reply:drinkMenu(state),preserveQuestion:true,rule:"deterministic_drink_options",fallback:false,provider:null,modelUsed:false};
 }
 const privacy=privacyOptionsFor(env,text,settings.history||[],cart);
 if(privacy.sensitive&&!providerOrder(settings).some(provider=>canProviderProcessPersonalData(provider,privacy.flags))){
  let local=null;
  const originalCart=JSON.parse(JSON.stringify(cart));
  try{
   const blockedFetcher=async()=>{throw Error("PRIVACY_ROUTE_BLOCKED")};
   local=await cartTurnInternal(state,cart,text,{...settings,agent_ops:false,customerMemory:null,syntheticMemory:false},env,blockedFetcher);
  }catch{}
  const localCart=local?.cart;
  const prompts={name:"Qual é o seu nome completo?",address:"Qual é a rua e o número do endereço?",zone:"Qual é o bairro da entrega?",number:"Qual é o número do endereço?"};
  const changed=!!localCart&&(
   localCart.customer!==originalCart.customer||localCart.address!==originalCart.address||localCart.zone!==originalCart.zone||
   localCart.method!==originalCart.method||localCart.mode!==originalCart.mode||localCart.phase!==originalCart.phase||
   localCart.awaiting!==originalCart.awaiting||JSON.stringify(localCart.items||[])!==JSON.stringify(originalCart.items||[])
  );
  const genericPrompt="Pode me informar somente o dado que falta para eu continuar com seu pedido?";
  if(localCart&&changed){
   const nextPrompt=localCart.phase==="review"?null:conciseMissingPrompt(state,localCart);
   return {...local,cart:localCart,reply:local.fallback===true?prompts[localCart.awaiting]||nextPrompt||genericPrompt:nextPrompt||local.reply||prompts[localCart.awaiting]||genericPrompt,rule:"local_private_data_capture",fallback:false,modelUsed:false};
  }
  if(localCart&&local.reply&&local.fallback!==true&&local.rule!=="ai_provider_unavailable")return {...local,rule:"local_private_data_capture",fallback:false,modelUsed:false};
  return {cart:localCart||cart,reply:prompts[(localCart||cart).awaiting]||genericPrompt,rule:"privacy_safe_clarification",fallback:false,modelUsed:false};
 }
 // A single unambiguous pizza line can be replaced without asking the model
  // to infer which item or size the customer means.
  const directReplacement=/^(?:na verdade[, ]+)?(?:troque|trocar|mude|mudar|substitua|substituir)(?:\s+(?:a pizza|o sabor))?\s+(?:por|para|pra)\s+(?:a |uma )?(?:pizza de )?(.+?)(?:[, ]+(?:mesmo|por favor))?$/i.exec(norm(text).replace(/[.!?]+$/,"").trim());
  const replacementCue=/^(?:ta bom[, ]+)?(?:deixa|fica com|vou ficar com|pode deixar)\s+(?:a |uma )?(?:pizza de )?(.+?)(?:\s+(?:mesmo|grande|media|m[eé]dia|pequena))?$/i.exec(norm(text).replace(/[.!?]+$/,"").trim());
  const replacementName=directReplacement?.[1]||replacementCue?.[1]||"";
  if(replacementName&&cart.phase!=="confirmed"&&!cart.correction){
   const pizzas=cart.items.filter(x=>x.flavors?.length===1&&x.qty===1);
   const replacements=state.products.filter(p=>available(p)&&p.category==="Pizza"&&mentioned(p,replacementName,state));
   if(pizzas.length===1&&replacements.length===1&&!pizzas[0].flavors.includes(replacements[0].id)){
    const target=pizzas[0],replacement=replacements[0],updated={...target,product:replacement.id,flavors:[replacement.id]};
    try{
     catalogItem(state,updated);
     const next={...cart,items:cart.items.map(x=>x===target?updated:x),phase:"collect",quote:null,awaiting:""};
     return {...finishSelection(state,next,"Troquei para "+replacement.name+", mantendo o tamanho e os demais itens."),rule:"deterministic_direct_flavor_replacement",fallback:false,provider:null,modelUsed:false};
    }catch{/* Keep the existing cart unchanged when the replacement is invalid. */}
   }
  }
  // Apply an unambiguous shorthand flavor correction locally before model planning.
 // This retains the existing line identity, size, quantity, extras and notes.
 const shorthandSwap=/^(?:(?:na verdade|isso|quero|pode|prefiro)[, ]+)?(?:trocar?|troque|mudar?|mude|substituir?|substitua)\s+(?:s[oó]|somente|apenas)\s+(?:(?:o|esse|este)\s+)?sabor\s+(?:por|para|pra)\s+(?:a\s+)?(.+)$/i.exec(norm(text).replace(/[.!?]+$/,"").trim());
 if(shorthandSwap&&cart.phase!=="confirmed"&&!cart.correction){
  const lines=cart.items.filter(x=>x.flavors?.length);
  const replacements=state.products.filter(p=>available(p)&&p.category==="Pizza"&&mentioned(p,shorthandSwap[1],state));
  if(lines.length===1&&lines[0].qty===1&&lines[0].flavors.length===1&&replacements.length===1){
   const target=lines[0],replacement=replacements[0];
   if(!target.flavors.includes(replacement.id)){
    const updated={...target,product:replacement.id,flavors:[replacement.id]};
    try{
     if(updated.size)catalogItem(state,updated);
     else if(!possibleSizes(state,updated).length)throw Error("Tamanho");
     return {...finishSelection(state,{...cart,items:cart.items.map(item=>item===target?updated:item),phase:"collect",quote:null,awaiting:""},"Troquei "+state.products.find(p=>p.id===target.flavors[0]).name+" por "+replacement.name+", mantendo o tamanho e os demais detalhes."),rule:"deterministic_shorthand_flavor_swap",fallback:false,provider:null,modelUsed:false};
    }catch{return {cart,reply:"Esse sabor não está disponível no tamanho escolhido. Qual outro sabor prefere?",repair:true};}
   }
  }
 }
 const confirmationWasPending=cart.phase==="review"&&!!cart.quote&&!missing(state,cart);
 const confirmationSnapshot=confirmationWasPending?JSON.parse(JSON.stringify(cart.quote)):null;
 const toolResults=[];
 const executedActions=new Set();
 const actionAttempts=new Map();
 const failedActionCounts=new Map();
 let totalToolActions=0;
 const mutationActions=[];
 const itemsBeforeMutation=JSON.parse(JSON.stringify(cart.items));
 const productId=value=>Number.isSafeInteger(value)?value:state.products.find(p=>norm(p.name)===norm(String(value||""))&&available(p))?.id??null;
 let lastDecision=null;
 for(let round=0;round<AI_AUTONOMY_LIMITS.maxModelRounds;round++){
  const turnSettings={...settings,toolResults:toolResults.slice(-12),reasoningEffort:selectReasoningEffort({cart,text,toolResults}),agentRuntime:{
   mode:"autonomous",modelRound:round+1,maxModelRounds:AI_AUTONOMY_LIMITS.maxModelRounds,
   toolActionsUsed:totalToolActions,maxToolActions:AI_AUTONOMY_LIMITS.maxToolActions
  }};
  const decision=await interpretTurn(state,cart,text,turnSettings,env,fetcher,entry=>{
   if(typeof settings.onDecision==="function")settings.onDecision(entry);
   console.log("PF_AI_ONLY_DECISION",JSON.stringify({provider:entry.provider||"nvidia",model:entry.model||null,accepted:entry.accepted===true,intent:entry.intent||null,actions:entry.actionCount||0,reason:entry.reason||null,attempt:entry.attempt||null,durationMs:entry.durationMs||null,round:round+1}));
  });
  if(!decision){
    console.warn("PF_AI_ONLY_UNAVAILABLE",JSON.stringify({round,tools:toolResults.length}));
    return {cart,reply:"Tive uma instabilidade momentânea. Seu pedido continua salvo. Não confirmei nem alterei nada. Pode tentar novamente em instantes.",silent:false,rule:"ai_provider_unavailable",fallback:true,provider:lastDecision?.provider||"nvidia",modelUsed:!!lastDecision};
  }
  lastDecision=decision;
  const actions=decision.actions||[];
  if(!actions.length){
   const reply=decision.reply||decision.clarification||"";
   // Correct a false stock refusal only when the live catalog independently proves
   // that the explicitly requested single-flavor pizza is active and sellable.
   const falseUnavailable=/\b(?:indispon[ií]vel|(?:não|nao)\s+(?:está|esta)\s+disponível|sem estoque|esgotad[oa]s?)\b/i.test(reply);
   if(falseUnavailable&&!cart.items.length&&cart.phase!=="confirmed"){
    const explicit=pizzaRequest(state,text);
    if(explicit?.item?.flavors?.length===1){
     try{
      catalogItem(state,explicit.item);
      const product=state.products.find(p=>p.id===explicit.item.product);
      const size=state.pizzaSizes.find(z=>z.code===explicit.item.size);
      const sizeName=size?.name?size.name.toLowerCase()+" ":"";
      return {cart,reply:"A pizza "+sizeName+"de "+(product?.name||"sabor solicitado")+" está disponível no cardápio, sim. Você quer seguir com ela ou prefere outra opção?",preserveQuestion:true,rule:"deterministic_catalog_availability_correction",fallback:false,provider:decision.provider,modelUsed:true};
     }catch{/* Never override a genuine catalog or stock validation failure. */}
    }
   }
   // If the model returns only a generic greeting to a clear, single-item
   // pizza purchase, recover from the live catalog rather than losing the order.
   if(!toolResults.length&&!cart.items.length&&cart.phase!=="confirmed"&&
      /\b(?:quero|queria|gostaria de|vou querer|pode ser|me ve|me manda)\b/i.test(text)&&
      /\bpizza\b/i.test(text)&&!/[?]/.test(text)&&
      !/\b(?:coca|guarana|agua|bebida|refrigerante|metade|meio a meio|troca|trocar|muda|alterar|sem|nao|não|quanto|preco|preço|valor)\b/i.test(text)&&
      (String(text).match(/\bpizza\b/gi)||[]).length===1&&
      /(?:estou por aqui|como posso (?:te )?ajudar|pode me falar o que deseja|o que deseja pedir)/i.test(reply)){
    const explicit=pizzaRequest(state,text);
    if(explicit?.item?.size&&explicit.item.flavors?.length===1){
     try{
      catalogItem(state,explicit.item);
      const next=finishSelection(state,{...cart,items:[explicit.item],phase:"collect",quote:null,offered:false,pendingPizza:false,selectedSize:""},"Anotei "+catalogItem(state,explicit.item).name+".");
      return {...next,preserveQuestion:true,rule:"deterministic_explicit_pizza_purchase",fallback:false,provider:decision.provider,modelUsed:true};
     }catch{/* Keep the model's clarification when catalog validation fails. */}
    }
   }
   // A natural-language review question is not allowed to leave checkout state in
   // collect. Rebuild the exact quote locally so the next "sim" is deterministic.
   if(cart.phase!=="confirmed"&&cart.items.length&&!cart.correction&&!cart.needsReview&&!missing(state,cart)&&(/(?:posso confirmar|quer confirmar|confirma(?:r)? (?:o )?pedido|est[aá] certo assim|tudo certo assim|pode confirmar)/i.test(reply)||(["pickup","dine_in"].includes(cart.mode)&&(/(?:como|qual)\s+(?:voce\s+)?prefere\s+(?:pagar|o pagamento)|qual\s+(?:a )?forma\s+de\s+pagamento/i.test(reply)||/\b(?:so falta|falta|preciso|informe|diga)\b.{0,40}\b(?:forma de pagamento|pagamento)\b/i.test(reply))))){
    try{cart.quote=quote(state,cart);cart.phase="review";cart.awaiting="review";cart.lastQuestion="";return {cart,reply:render(cart.quote,cart),preserveQuestion:true,rule:"deterministic_review_normalization",fallback:false,provider:decision.provider,modelUsed:true};}catch{}
   }
   // Fulfillment and customer name are separate slots; ask only for the first missing one.
   const asksModeAndName=cart.items.length&&!cart.mode&&/\b(?:entrega|retirada|consumo no local)\b/i.test(reply)&&/\b(?:qual|como)\b.{0,35}\b(?:nome|seu nome)\b/i.test(reply);
   if(asksModeAndName){
    const prompt=conciseMissingPrompt(state,cart)||missing(state,cart)||"Como prefere receber: entrega, retirada ou consumo no local?";
    const key=awaitingKeyFromPrompt(prompt);
    if(key){cart.awaiting=key;cart.lastQuestion=prompt;}
    return {cart,reply:prompt,preserveQuestion:true,rule:"deterministic_single_slot_prompt",fallback:false,provider:decision.provider,modelUsed:true};
   }
   // Persist the slot represented by an explicit question, even when the model
   // chooses to answer conversationally instead of emitting a tool action.
   const pendingKey=awaitingKeyFromPrompt(reply);
   if(pendingKey&&(cart.items.length||cart.pendingPizza||cart.pendingDrink)){cart.awaiting=pendingKey;cart.lastQuestion=reply.split(/\n/).map(x=>x.trim()).filter(Boolean).at(-1)||reply;}
   return {cart,reply,preserveQuestion:true,rule:"ai_only_response",fallback:false,provider:decision.provider,modelUsed:true};
  }
  const budget=canExecuteActions(totalToolActions,actions.length);
  if(!budget.allowed){
   return {cart,reply:"Ainda não consegui concluir com segurança. Pode me confirmar se deseja continuar com o pedido atual?",silent:false,rule:"ai_only_action_budget",fallback:false,provider:decision.provider,modelUsed:true};
  }
  const results=[];
  let changed=false;
  for(const action of actions){
   const a=action.arguments||{};
   const fingerprint=actionFingerprint(action);
   const attempts=actionAttempts.get(fingerprint)||0;
   if(executedActions.has(fingerprint)||attempts>=2){
    results.push({ok:false,action:action.name,error:"DUPLICATE_ACTION_SUPPRESSED",state:"Esta operação já foi concluída ou já falhou duas vezes nesta solicitação. Use os resultados anteriores, ajuste os argumentos ou peça esclarecimento."});
    continue;
   }
   actionAttempts.set(fingerprint,attempts+1);
   totalToolActions++;
   const toolStarted=Date.now();
   let result={ok:true,action:action.name};
   try{
   if(action.name==="orders.confirm"){
    if(settings.storeOpen===false){result={ok:false,action:action.name,error:"STORE_CLOSED",state:"A loja está fechada. Não confirme pedidos enquanto estiver fora do horário."};}
    else if(confirmationWasPending&&cart.phase==="review"&&cart.quote&&cart.awaiting==="review"&&reviewYes(text)&&!reviewedDescriptionConflict(state,cart,text)&&!missing(state,cart)&&sameReviewedQuote(quote(state,cart),confirmationSnapshot)){
     cart={...cart,phase:"confirmed",awaiting:"",misses:0};
     result.confirmed=true;changed=true;
    }else result={ok:false,action:action.name,error:"CONFIRMATION_NOT_AUTHORIZED",state:"A confirmação exige resumo válido e autorização explícita atual."};
   }else if(action.name==="media.send_menu"){
    if(settings.menu_media_available===false){result={ok:false,action:action.name,error:"MEDIA_NOT_AVAILABLE"};}
    else return {cart,reply:decision.reply||"",sendMenuImage:true,preserveQuestion:true,rule:"ai_only_menu",fallback:false,provider:decision.provider,modelUsed:true};
   }else if(action.name==="cart.add_items"||action.name==="cart.update_item"||action.name==="cart.remove_item"||action.name==="checkout.set_details"||action.name==="cart.defer_drink"){
    const ops=[];
    if(action.name==="cart.add_items"){
     const explicitAdditional=/\b(?:adiciona|adicionar|adicione|acrescenta|acrescentar|inclui|inclua|mais uma|mais um|outra pizza|outra bebida|tambem|também)\b/.test(norm(text));
     const signature=item=>JSON.stringify([item.product,item.size??null,[...(item.flavors||[])].sort((a,b)=>a-b),[...(item.extras||[])].sort((a,b)=>a-b),norm(item.note||""),Number(item.qty)||1]);
     const pendingAdds=[];
     for(const item of a.items||[]){
      const product=productId(item.product),record=state.products.find(p=>p.id===product);
      const flavors=(Array.isArray(item.flavors)?item.flavors:[]).map(productId);
      if(record?.category==="Pizza"&&!flavors.length)flavors.push(product);
      const normalized={product,qty:item.qty,size:item.size??null,flavors,extras:(item.extras||[]).map(productId),note:item.note||""};
      const key=signature(normalized);
      const alreadyInCart=cart.items.some(existing=>signature(existing)===key);
      const alreadyPending=pendingAdds.some(existing=>signature(existing.item)===key);
      // Re-stating an existing item while supplying checkout data is not a new purchase.
      if((alreadyInCart||alreadyPending)&&!explicitAdditional)continue;
      pendingAdds.push({item:normalized,evidence:item.evidence});
     }
     for(const entry of pendingAdds)ops.push({op:"add",item:entry.item,evidence:entry.evidence});
    }
    if(action.name==="cart.update_item"){const fields={...a.fields};if(fields.product!=null)fields.product=productId(fields.product);if(Array.isArray(fields.flavors))fields.flavors=fields.flavors.map(productId);if(Array.isArray(fields.extras))fields.extras=fields.extras.map(productId);ops.push({op:"edit",lineId:a.line_id,fields,evidence:a.evidence});}
    if(action.name==="cart.remove_item")ops.push({op:"remove",lineId:a.line_id,evidence:a.evidence});
    if(action.name==="checkout.set_details")ops.push({op:"set",fields:a.fields,evidence:a.evidence});
    if(action.name==="cart.defer_drink")ops.push({op:"defer_drink",evidence:a.evidence});
    const startsNewOrder=cart.phase==="confirmed";
    const applied=applyOperations(state,cart,text,{intent:"update",ops});
    cart={...cart,...applied,quote:null,phase:"collect",awaiting:"",lastQuestion:"",misses:0};
     cart.pixTiming=cart.method==="Pix"?({delivery:"delivery",pickup:"pickup",dine_in:"establishment"}[cart.mode]||""):"";
    if(startsNewOrder)delete cart.orderId;
    result={...result,applied:{items:cart.items.length,hasCustomer:!!cart.customer,hasAddress:!!cart.address,hasZone:!!cart.zone,mode:cart.mode||null,method:cart.method||null}};
    if(action.name==="cart.add_items"){
     const addedBeverage=(a.items||[]).some(item=>state.products.find(p=>p.id===productId(item.product))?.category==="Bebida");
     if(addedBeverage){cart.pendingDrink=false;delete cart.drinkList;cart.optionsContext=null;cart.offered=true;}
     mutationActions.push(action.name);
    }else if(action.name==="cart.update_item"||action.name==="cart.remove_item")mutationActions.push(action.name);
    changed=true;
   }else if(action.name==="cart.defer_pizza"){
    const startsNewOrder=cart.phase==="confirmed";
    cart={...cart,pendingPizza:true,selectedSize:a.size||cart.selectedSize||"",phase:"collect",quote:null,awaiting:""};
    if(startsNewOrder)delete cart.orderId;
    result.pendingPizza=true;result.clarification=a.clarification||null;changed=true;
   }else if(action.name==="cart.get_summary"){
    try{
     result.summary=cart.items.length?orderPreview(state,cart):"Carrinho vazio.";
     const outstanding=missing(state,cart);
     if(outstanding){
      const key=awaitingKeyFromPrompt(outstanding);
      if(key){cart.awaiting=key;cart.lastQuestion=outstanding.split(/\n/).map(x=>x.trim()).filter(Boolean).at(-1)||outstanding;}
      result.summary=outstanding;result.missing=outstanding;result.ready=false;
     }
    }catch{result.summary="Não foi possível calcular o resumo com os dados atuais.";}
   }else if(action.name==="checkout.request_confirmation"){
    try{
     const outstanding=missing(state,cart);
     if(cart.items.length&&!outstanding){
      cart.quote=quote(state,cart);cart.phase="review";cart.awaiting="review";
      result.summary=render(cart.quote,cart);result.ready=true;
     }else{
      if(outstanding){const key=awaitingKeyFromPrompt(outstanding);if(key){cart.awaiting=key;cart.lastQuestion=outstanding.split(/\n/).map(x=>x.trim()).filter(Boolean).at(-1)||outstanding;}}
      result.summary=cart.items.length?String(outstanding||"Complete as informações do pedido."):"Carrinho vazio.";
      result.ready=false;result.missing=outstanding||"items";
     }
    }catch{result.summary="Há dados pendentes para completar o pedido.";result.ready=false;}
   }else if(action.name==="catalog.search"){
    const q=norm(a.query);
    const found=state.products.filter(p=>available(p)&&(!a.category||norm(p.category)===norm(a.category))&&(norm(p.name).includes(q)||q.includes(norm(p.name))||q.split(" ").some(w=>w.length>2&&norm(p.name).includes(w))));
    result.items=found.slice(0,30).map(p=>({id:p.id,name:p.name,category:p.category,price:p.price,prices:p.prices||{}}));
    result.sizes=state.pizzaSizes.filter(z=>z.active).map(z=>({code:z.code,name:z.name,maxFlavors:z.maxFlavors,slices:z.slices,diameter_cm:z.diameter_cm,serves_min:z.serves_min,serves_max:z.serves_max}));
   }else if(action.name==="catalog.get_item"){
    const p=state.products.find(x=>x.id===productId(a.product_id)&&available(x));
    result.item=p?{id:p.id,name:p.name,category:p.category,price:p.price,prices:p.prices||{}}:null;
   }else if(action.name==="store.get_hours"){
    result.hours=settings.hours||{};
   }else if(action.name==="delivery.get_coverage"){
    const zones=state.zones.filter(z=>!a.neighborhood||norm(z.name).includes(norm(a.neighborhood)));
    result.areas=zones.map(z=>({name:z.name,fee:z.fee}));
   }else if(action.name==="faq.search"){
    const candidates=(decision.context?.faqCandidates||[]).filter(x=>norm(x.question).includes(norm(a.query))||norm(a.query).includes(norm(x.question)));
    result.knowledge=candidates.map(x=>({id:x.id,question:x.question,answer:groundedKnowledge(text,settings,x.id)||null}));
   }else{
    result={ok:false,action:action.name,error:"TOOL_NOT_IMPLEMENTED"};
   }
   }catch(error){result={ok:false,action:action.name,error:String(error?.message||"TOOL_EXECUTION_FAILED").slice(0,180)};}
   if(result.ok!==false)executedActions.add(fingerprint);
   if(typeof settings.onToolEvent==="function")settings.onToolEvent({action:action.name,arguments:a,result});
   result.durationMs=Date.now()-toolStarted;
   results.push(result);
  }
  toolResults.push(...results);
  // Checkout details are already validated and applied locally. Do not spend another
  // model round asking the model to request a summary that the server can safely build.
  const checkoutDetailsApplied=results.some(x=>x.action==="checkout.set_details"&&x.ok!==false);
  if(checkoutDetailsApplied){
   const outstanding=missing(state,cart);
   if(outstanding){
    const prompt=conciseMissingPrompt(state,cart)||outstanding;
    const key=awaitingKeyFromPrompt(outstanding);
    if(key){cart.awaiting=key;cart.lastQuestion=prompt;}
    return {cart,reply:prompt,preserveQuestion:true,rule:"ai_only_checkout_incomplete",fallback:false,provider:decision.provider,modelUsed:true};
   }
   try{
    cart.quote=quote(state,cart);cart.phase="review";cart.awaiting="review";cart.lastQuestion="";
    return {cart,reply:render(cart.quote,cart),preserveQuestion:true,rule:"ai_only_checkout_review",fallback:false,provider:decision.provider,modelUsed:true};
   }catch{
    return {cart,reply:"Preciso conferir um detalhe do pedido antes de apresentar a confirmação.",preserveQuestion:true,rule:"ai_only_checkout_incomplete",fallback:false,provider:decision.provider,modelUsed:true};
   }
  }
  // Once a validated cart mutation succeeds, answer from the committed server state.
  // Do not spend another model round merely to phrase the acknowledgement: a provider
  // failure after the mutation made customers retry and accidentally duplicate drinks.
  if(mutationActions.length&&!results.some(x=>x.ok===false)){
   // A refusal in response to the beverage offer stays recorded even when the same turn edits a pizza.
   if(stored?.awaiting==="upsell"&&/^(?:nao[, ]+obrigad[oa]|nao quero bebidas?|sem bebidas?|dispenso bebidas?)\b/i.test(norm(text))){cart.offered=true;cart.pendingDrink=false;delete cart.drinkList;cart.optionsContext=null;}
   const lastMutation=mutationActions.at(-1);
   const itemLabel=item=>{try{const line=catalogItem(state,item);return line.qty+"× "+line.name+" — "+br(line.qty*line.price);}catch{return null;}};
   const labels=cart.items.map(itemLabel).filter(Boolean);
   const changedLabels=labels.slice();
   for(const label of itemsBeforeMutation.map(itemLabel).filter(Boolean)){const index=changedLabels.indexOf(label);if(index>=0)changedLabels.splice(index,1);}
   const ack=lastMutation==="cart.add_items"?"Anotei seu pedido.":lastMutation==="cart.remove_item"?"Removi o item solicitado.":"Atualizei seu pedido.";
   const finished=finishSelection(state,cart,ack);
   if(finished.cart.awaiting==="upsell"&&labels.length){
    const detail=changedLabels.length?changedLabels:labels;
    finished.reply=(lastMutation==="cart.add_items"?"Anotei:":lastMutation==="cart.update_item"?"Ficou assim:":"Seu pedido ficou assim:")+"\n"+detail.map(x=>"• "+x).join("\n")+"\n\n"+finished.reply.slice(ack.length).trim();
   }
   return {...finished,preserveQuestion:true,rule:"ai_only_mutation_committed",fallback:false,provider:decision.provider,modelUsed:true};
  }
  const completedReview=results.find(x=>x.action==="checkout.request_confirmation"&&x.ready===true);
  if(completedReview)return {cart,reply:completedReview.summary||render(cart.quote,cart),preserveQuestion:true,rule:"ai_only_checkout_review",fallback:false,provider:decision.provider,modelUsed:true};
  const pendingCheckout=results.find(x=>x.action==="checkout.request_confirmation"&&x.ready===false);
  if(pendingCheckout)return {cart,reply:pendingCheckout.summary||"Para finalizar, preciso de mais uma informação.",preserveQuestion:true,rule:"ai_only_checkout_incomplete",fallback:false,provider:decision.provider,modelUsed:true};
  const pendingSummary=results.find(x=>x.action==="cart.get_summary"&&x.missing);
  if(pendingSummary)return {cart,reply:pendingSummary.summary||pendingSummary.missing,preserveQuestion:true,rule:"ai_only_summary_clarification",fallback:false,provider:decision.provider,modelUsed:true};
  if(actions.some(a=>a.name==="orders.confirm")&&cart.phase==="confirmed")return {cart,reply:decision.reply||"Pedido confirmado.",rule:"ai_only_confirmation",fallback:false,provider:decision.provider,modelUsed:true};
  const failures=results.filter(x=>x.ok===false);
  if(failures.length){
   const ambiguous=failures.find(x=>/Item ambíguo|Identifique um item por vez/.test(String(x.error||"")));
   if(ambiguous){
    const pizzaLines=cart.items.filter(item=>state.products.find(p=>p.id===item.product)?.category==="Pizza");
    const source=pizzaLines.length>1?pizzaLines:cart.items;
    let pizzaNumber=0;
    const options=source.map(item=>{
     const product=state.products.find(p=>p.id===item.product);
     if(!product)return null;
     if(product.category==="Pizza"){
      pizzaNumber++;
      const flavors=(item.flavors?.length?item.flavors:[item.product]).map(id=>state.products.find(p=>p.id===id)?.name).filter(Boolean);
      const size=state.pizzaSizes.find(z=>z.code===item.size)?.name;
      return "• "+(pizzaLines.length>1?(pizzaNumber===1?"Primeira pizza: ":"Outra pizza: "):"")+(flavors.join(" com ")||product.name)+(size?" ("+size.toLowerCase()+")":"");
     }
     return "• "+product.name;
    }).filter(Boolean);
    const reply=options.length>1?"Só preciso confirmar uma coisa para não alterar o item errado. Qual deles você quer modificar?\\n\\n"+options.join("\\n"):"Não consegui identificar com segurança qual item você quer alterar. Pode me dizer o nome dele?";
    console.warn("PF_AI_ONLY_AMBIGUOUS_TARGET",JSON.stringify({action:ambiguous.action,cartItems:cart.items.length,options:options.length}));
    return {cart,reply,preserveQuestion:true,silent:false,rule:"ai_only_ambiguous_target",fallback:false,provider:decision.provider,modelUsed:true};
   }
   const exhausted=failures.find(x=>{
    const count=(failedActionCounts.get(x.action)||0)+1;failedActionCounts.set(x.action,count);return count>=2;
   });
   console.warn("PF_AI_ONLY_TOOL_FAILURE",JSON.stringify({round:round+1,failures:failures.map(x=>({action:x.action,error:String(x.error||"TOOL_FAILED").slice(0,100),attempts:failedActionCounts.get(x.action)||1,durationMs:x.durationMs||null}))}));
   if(exhausted){
    const prefix=cart.items.length?"Mantive os itens que já estavam no carrinho. ":"";
    const reply=exhausted.action==="cart.add_items"
     ?prefix+"Não consegui validar a inclusão com segurança. Pode me confirmar o produto, o tamanho e a quantidade que deseja?"
     :prefix+"Não consegui concluir essa alteração com segurança. Pode me explicar novamente o que deseja mudar?";
    return {cart,reply,preserveQuestion:true,silent:false,rule:"ai_only_tool_recovery_exhausted",fallback:false,provider:lastDecision?.provider||"nvidia",modelUsed:true};
   }
  }
  // Every tool result is fed into the next NVIDIA decision. The model may
  // recover from validation errors, perform dependent operations, or finish.
 }
  console.warn("PF_AI_ONLY_ITERATION_LIMIT",JSON.stringify({rounds:AI_AUTONOMY_LIMITS.maxModelRounds,toolActions:totalToolActions}));
  return {cart,reply:"Ainda não consegui concluir seu pedido com segurança. Pode me dizer se deseja continuar com os itens atuais?",silent:false,rule:"ai_only_iteration_limit",fallback:false,provider:lastDecision?.provider||"nvidia",modelUsed:!!lastDecision};
}

export async function cartTurn(state,stored,text,settings,env,fetcher=fetch){
 const policy=aiPolicy(settings);
 if(!policy.memory){settings={...settings,customerMemory:null,syntheticMemory:false};if(stored?.awaiting==="savedAddress")stored={...stored,awaiting:"address",savedAddressDeclined:true};}
 if(!policy.recommendations&&stored?.dialogue?.lastAct==="recommend")stored={...stored,dialogue:null};
 const nav=norm(text).replace(/[.!?]+$/,"");
 if(stored?.catalogPage&&/^(?:mais|proxima|proxima pagina|voltar|anterior|pagina anterior)$/.test(nav)){
  const c=JSON.parse(JSON.stringify(stored)),p=c.catalogPage;
  if(p.signature!==await catalogSignature(state)){delete c.catalogPage;const refreshed=await cartTurn(state,c,"cardápio",settings,env,fetcher);return {...refreshed,reply:"O cardápio foi atualizado. Veja as opções atuais.\n\n"+refreshed.reply};}
  if(!Array.isArray(p.pages)||!p.pages.length||!Number.isInteger(p.index)||p.index<0||p.index>=p.pages.length){delete c.catalogPage;return {cart:c,reply:"O cardápio precisa ser consultado novamente.",catalogAnswer:true,preserveQuestion:true};}
  p.index=Math.max(0,Math.min(p.pages.length-1,p.index+(/^(?:mais|proxima)/.test(nav)?1:-1)));
  if(c.phase==="review"){c.awaiting="";c.lastQuestion="";c.optionsContext=null;}
  return {cart:c,reply:renderCatalogPage(p),catalogAnswer:true,preserveQuestion:true,rule:"catalog_page"};
 }
 const input=stored?.catalogPage?{...stored,catalogPage:undefined}:stored;
  // High-confidence compound checkout recovery for explicit payment FAQs and
  // fully specified delivery addresses. These facts are deterministic slots.
  if(input?.items?.length&&input.phase!=="confirmed"){
   const paymentFaq=/^\s*(?:voces?\s+)?(?:aceita(?:m)?|posso pagar|tem como pagar)\s+(?:no\s+)?(pix|dinheiro|cart[aã]o)\s*\?\s*(.+)$/i.exec(String(text||""));
   if(paymentFaq){
    const tail=paymentFaq[2],clauses=tail.split(/[.!?;,]+/).map(x=>x.trim()).filter(Boolean);
    const modes=[...new Set(clauses.map(fulfillmentChoice).filter(Boolean))],customer=extractCustomerName(tail);
    if(modes.length===1&&customer){
     const next=JSON.parse(JSON.stringify(input));next.mode=modes[0];next.customer=customer;next.offered=true;next.pendingDrink=false;next.awaiting="";next.phase="collect";next.quote=null;
     if(next.mode!=="delivery"){next.address="";next.zone="";next.changeFor=null;}
     try{
      const answer="Sim, aceitamos "+({pix:"Pix",dinheiro:"dinheiro",cartao:"cartão"})[norm(paymentFaq[1])]+". Na retirada, o pagamento é feito no estabelecimento.";
      const finished=finishSelection(state,next);return {...finished,reply:[answer,finished.reply].filter(Boolean).join("\n\n"),preserveQuestion:true,rule:"deterministic_payment_faq_checkout",fallback:false,provider:null,modelUsed:false};
     }catch{}
    }
   }
   const addressText=String(text||"");
   const addressMatch=/(?:\b(?:o\s+)?endere[cç]o(?:\s+de\s+entrega)?\s*(?:e|é|:)\s*|\bentrega\s+(?:na|em|para)\s*)((?:rua|r\.|avenida|av\.|travessa|alameda|estrada|rodovia|praca)\s+[^,.;!?]+)(?:,\s*([^,.;!?]+))?(?:,\s*(?:n[uú]mero|numero|n[º°.]|#)\s*(\d+[a-z]?))?/i.exec(addressText);
   const addressCustomer=extractCustomerName(addressText);
   const addressPayment=/\b(?:vou pagar|pagarei|pagamento|pagar)\s+(?:(?:no|na|com|via|por|em)\s+)?(pix|dinheiro|cart[aã]o)\b/i.exec(norm(addressText));
   if(addressMatch&&addressCustomer&&addressPayment&&!input.pendingDrink&&!input.drinkList&&addressPayment[1]!=="dinheiro"){
    const zone=state.zones.find(z=>norm(z.name)===norm(addressMatch[2]||"")||norm(addressText).includes(norm(z.name)));
    const street=addressMatch[1].trim();
    const address=addressMatch[3]?street+", "+addressMatch[3]:street;
    if(zone&&address){
     const next=JSON.parse(JSON.stringify(input));next.mode="delivery";next.address=address;next.zone=zone.name;next.customer=addressCustomer;next.method=({pix:"Pix",dinheiro:"Dinheiro",cartao:"Cartão"})[addressPayment[1]];next.pixTiming=next.method==="Pix"?"delivery":"";next.offered=true;next.pendingDrink=false;next.awaiting="";next.phase="collect";next.quote=null;
     try{return {...finishSelection(state,next),preserveQuestion:true,rule:"deterministic_address_checkout_recovery",fallback:false,provider:null,modelUsed:false};}catch{}
    }
   }
  }
 const explicitModes=String(text||"").split(/[.!;]+/).map(part=>fulfillmentChoice(part)).filter(Boolean);
 if(input?.items?.length&&new Set(explicitModes).size>1)return {cart:input,reply:"Vi duas modalidades diferentes na sua mensagem. Você prefere entrega, retirada ou consumo no local?",preserveQuestion:true,rule:"deterministic_conflicting_fulfillment",fallback:false,provider:null,modelUsed:false};
 // A combined payment FAQ and checkout must be resolved before idempotency.
 const paymentComposite=/^\s*(?:voces?\s+)?(?:aceita(?:m)?|posso pagar|tem como pagar)\s+(?:no\s+)?(pix|dinheiro|cart[aã]o)\s*\?\s*(.+)$/i.exec(String(text||""));
 if(input?.items?.length&&paymentComposite){
  const parsed=compoundCheckout(state,input,paymentComposite[2]);
  if(parsed){
   const label=({pix:"Pix",dinheiro:"dinheiro",cartao:"cartão"})[norm(paymentComposite[1])];
   return {...parsed,reply:"Sim, aceitamos "+label+". O pagamento é feito no estabelecimento, na retirada.\n\n"+parsed.reply,rule:"deterministic_payment_faq_checkout",fallback:false,provider:null,modelUsed:false};
  }
 }
 // Idempotency guard: repeating the same customer message must not append
 // the same purchase again if the previous reply failed to acknowledge it.
  const history=Array.isArray(settings.history)?settings.history:[];
 const priorUser=[...history].reverse().find(x=>x?.role==="user"||x?.role==="customer");
 const priorAssistant=[...history].reverse().find(x=>x?.role==="assistant");
 const priorAssistantText=norm(priorAssistant?.text||priorAssistant?.content||"");
 const assistantIsAwaitingChoice=/(?:qual|quais|escolha|prefere|opcoes foram atualizadas|diga|informe)/.test(priorAssistantText);
 const repeatedText=priorUser&&norm(priorUser.text||priorUser.content||"")===norm(text);
 const containsCheckoutUpdate=/\b(?:rua|avenida|travessa|endereco|número|numero|bairro|centro|retirada|retirar|entrega|entregar|pix|dinheiro|cart[aã]o|meu nome|me chamo|nome|troco|pizza grande|pizza media|pizza pequena|mudar para|trocar para)\b/i.test(norm(text));
  if(repeatedText&&!containsCheckoutUpdate&&!assistantIsAwaitingChoice&&input?.items?.length&&input.phase!=="confirmed"&&!(input.phase==="review"&&input.quote&&reviewYes(text))&&!input.correction&&!input.editPizza){
  const reply=orderPreview(state,input);
  return {cart:input,reply:(reply?reply+"\\n":"")+"Já anotei esses itens. Vamos continuar de onde paramos: "+(input.mode?"qual é o seu nome?":modeQuestion),preserveQuestion:true,rule:"idempotent_repeated_customer_message",fallback:false,modelUsed:false};
 }
 const result=await cartTurnInternal(state,input,text,settings,env,fetcher);
 if(!result.cart||result.silent)return result;
 // Última camada social: só atua quando o motor operacional não entendeu a intenção.
 // Não altera carrinho, slots, preços ou confirmação; preserva a pergunta pendente.
 if(result.cart.dialogue&&result.rule!=="dialogue_act"&&result.rule!=="dialogue_knowledge"){const d=result.cart.dialogue;d.turnsSinceAction=(Number(d.turnsSinceAction)||0)+1;if(d.turnsSinceAction>3||!Number.isFinite(d.at)||Date.now()-d.at>=900000||result.cart.phase==="confirmed")delete result.cart.dialogue;}
 if(result.rule!=="catalog_prices"&&result.rule!=="catalog_page"&&result.cart.priceFocus)delete result.cart.priceFocus;
 if(result.rule!=="catalog_prices"&&result.cart.priceChoices)delete result.cart.priceChoices;
 const p=catalogPageData(result.reply);
 if(p){
  result.cart.catalogPage={...p,signature:await catalogSignature(state)};
  result.reply=renderCatalogPage(p);
  result.catalogAnswer=true;result.rule="catalog_page";
 }
 return result;
}

export async function cartTurnLegacyForTests(state,stored,text,settings,env,fetcher=fetch){
 return cartTurn(state,stored,text,settings,env,fetcher);
}
function directFlavorReplacement(state,cart,text){
 if(!cart?.items?.length||cart.phase==="confirmed"||cart.correction||cart.editPizza||cart.needsReview||cart.infoPending)return null;
 const raw=normalizeBR(text);
 if(!/\b(?:vira|por(?!\s+favor)|no lugar de|em vez de|substitui|substituir)\b/.test(raw))return null;
 const candidates=state.products.filter(p=>p.category==="Pizza"&&available(p))
  .map(p=>({product:p,at:raw.indexOf(norm(p.name))}))
  .filter(x=>x.at>=0)
  .sort((a,b)=>a.at-b.at);
 if(candidates.length!==2||candidates[0].product.id===candidates[1].product.id)return null;
 const [from,to]=candidates;
 const bridge=raw.slice(from.at+norm(from.product.name).length,to.at);
 if(!/\b(?:vira|por(?!\s+favor)|no lugar de|em vez de|substitui|substituir)\b/.test(bridge))return null;
 const targets=cart.items.filter(item=>(item.flavors?.length?item.flavors:[item.product]).includes(from.product.id));
 if(targets.length!==1)return null;
 const target=targets[0],flavors=(target.flavors?.length?target.flavors:[target.product]).map(id=>id===from.product.id?to.product.id:id);
 if(new Set(flavors).size!==flavors.length)return {cart,reply:"Esse sabor já faz parte da pizza. Qual outro sabor prefere?",preserveQuestion:true,rule:"deterministic_flavor_replacement_ambiguous",fallback:false,provider:null,modelUsed:false};
 const updated={...target,product:flavors[0],flavors};
 try{
  catalogItem(state,updated);
  const next={...cart,items:cart.items.map(item=>item===target?updated:item),phase:"collect",quote:null,awaiting:"",lastQuestion:"",offered:true};
  return {...finishSelection(state,next,"Troquei "+from.product.name+" por "+to.product.name+". Os demais itens foram mantidos."),preserveQuestion:true,rule:"deterministic_direct_flavor_replacement",fallback:false,provider:null,modelUsed:false};
 }catch{
  return {cart,reply:"Esse sabor não está disponível no tamanho escolhido. Qual outro sabor prefere?",preserveQuestion:true,rule:"deterministic_flavor_replacement_unavailable",fallback:false,provider:null,modelUsed:false};
 }
}
function deterministicCartRemoval(state,cart,text){
 const raw=String(text||""),t=norm(raw);if(!cart?.items?.length||cart.phase==="confirmed")return null;
 const name=extractCustomerName(raw),parts=raw.split(/[.!?;,]+/).map(x=>x.trim().replace(/^(?:sim|ok|certo)[, ]+/i,"")).filter(Boolean),modes=[...new Set(parts.map(fulfillmentChoice).filter(Boolean))];
 let next=JSON.parse(JSON.stringify(cart)),removed=[];
 const keepOnly=/(?:fica|ficar|deixa|deixar|quero|vou ficar)\s+(?:s[oó]|somente|apenas)\s+(?:com\s+)?(.+?)(?:[.!?;,]|$)/i.exec(raw)||/quero\s+retirar\s+s[oó]\s+(.+?)(?:[.!?;,]|$)/i.exec(raw)||(/\b(?:tirar|tira|remover|remove|cancelar|cancela)\b/.test(t)?/\b(?:s[oó]|somente|apenas)\s+quero\s+(?:ficar\s+com\s+)?(.+?)(?:[.!?;,]|$)/i.exec(raw):null);
 if(keepOnly){const phrase=norm(keepOnly[1]).replace(/^(?:a|uma)\s+/,""),pReq=pizzaRequest(state,phrase.startsWith("pizza")?phrase:"pizza "+phrase),ids=new Set([...(pReq?.item?.flavors||state.products.filter(p=>p.category==="Pizza"&&mentioned(p,phrase,state)).map(p=>p.id)),...state.products.filter(p=>p.category==="Bebida"&&mentioned(p,phrase,state)).map(p=>p.id)]);
  if(ids.size)next.items=next.items.filter(item=>{const p=state.products.find(x=>x.id===item.product),lineIds=p?.category==="Pizza"?(item.flavors?.length?item.flavors:[item.product]):[item.product],keep=lineIds.some(id=>ids.has(id))&&(!pReq?.item?.size||item.size===pReq.item.size);if(!keep)removed.push(item);return keep;});
  else if(/^(?:pizza|pizzas)(?: mesmo)?$/.test(phrase)){next.items=next.items.filter(item=>{const keep=state.products.find(x=>x.id===item.product)?.category==="Pizza";if(!keep)removed.push(item);return keep;});}
 }
 if(!removed.length&&/(?:nao\s+(?:quero|vou querer)\s+(?:mais\s+)?(?:nenhuma?\s+)?(?:a\s+)?(?:coca(?:[- ]cola)?|bebida|refrigerante)|(?:sem|dispenso)\s+(?:mais\s+)?(?:a\s+)?(?:coca(?:[- ]cola)?|bebida|refrigerante))/i.test(t)){
  next.items=next.items.filter(item=>{const product=state.products.find(p=>p.id===item.product);const remove=product?.category==="Bebida"&&(!/\bcoca(?:[- ]cola)?\b/i.test(t)||/coca/i.test(product.name));if(remove)removed.push(item);return !remove;});
 }
 if(!removed.length&&/\b(?:retirar|retire|retira|tirar|tira|tire|remove|remover|remova|cancela|cancelar)\s+(?:a\s+|o\s+)?(?:coca(?:[- ]cola)?|bebida|refrigerante)\b/i.test(t)){
  const drinks=next.items.filter(item=>state.products.find(p=>p.id===item.product)?.category==="Bebida");
  const named=drinks.filter(item=>{const p=state.products.find(x=>x.id===item.product);return p&&mentioned(p,raw,state)});
  const targets=named.length===1?named:drinks.length===1?drinks:[];
  if(targets.length){const selected=new Set(targets);next.items=next.items.filter(x=>!selected.has(x));removed=targets;}
 }
 if(!removed.length){const cancel=/\b(?:cancelar|cancele|cancela|remover|remove|remova|tirar|tira|retirar|retire)\s+(?:a\s+)?pizza\s+(?:(?:pequena|media|m[eé]dia|grande)\s+)?(?:de\s+)?(.+?)(?=\s+(?:e\s+)?(?:ficar|fica|manter|mantendo|deixar|deixa)\b|[.!?;,]|$)/i.exec(raw);
  if(cancel){const clause=norm(cancel[0]),size=state.pizzaSizes.find(z=>clause.includes(norm(z.name))),flavors=state.products.filter(p=>p.category==="Pizza"&&mentioned(p,cancel[1],state)).map(p=>p.id),found=next.items.filter(item=>state.products.find(p=>p.id===item.product)?.category==="Pizza"&&(!size||item.size===size.code)&&(item.flavors||[item.product]).some(id=>flavors.includes(id)));
   if(found.length===1){removed=found;const selected=new Set(found);next.items=next.items.filter(x=>!selected.has(x));}
  }
 }
 if(!removed.length)return null;
 // A keep-only description that matches no line is ambiguous, not permission to empty the cart.
 if(keepOnly&&!next.items.length)return null;
 const missingPizza=/\b(?:faltou|ficou faltando|nao entrou|não entrou|nao colocou|não colocou|esqueceu)\b[^.!?]{0,100}\b(pizza\b[^.!?]*)/i.exec(raw);
 if(missingPizza){
  const requested=pizzaRequest(state,missingPizza[1].replace(/^(?:a|uma)\s+/i,""));
  if(requested?.item){
   const samePizza=next.items.some(item=>state.products.find(p=>p.id===item.product)?.category==="Pizza"&&item.size===requested.item.size&&(item.flavors?.length?item.flavors:[item.product]).length===requested.item.flavors.length&&(item.flavors?.length?item.flavors:[item.product]).every((id,index)=>id===requested.item.flavors[index]));
   if(!samePizza)next.items.push(requested.item);
  }
 }
 next.pendingDrink=false;next.offered=true;next.awaiting="";next.quote=null;next.phase="collect";next.lastQuestion="";next.optionsContext=null;delete next.drinkList;
 if(modes.length===1)applyMode(next,modes[0]);if(name)next.customer=name;
 if(!next.items.length)return {cart:next,reply:"Retirei o item solicitado. Seu carrinho está vazio. Quer pedir outra coisa?",preserveQuestion:true,rule:"deterministic_cart_item_removal",fallback:false,provider:null,modelUsed:false};
 try{const labels=removed.map(item=>catalogItem(state,item).name);const ack="Retirei "+labels.join(" e ")+" do pedido.";const result=finishSelection(state,next,ack);if(result.cart.phase==="review")result.reply=ack+"\n\n"+result.reply;return {...result,preserveQuestion:true,rule:"deterministic_cart_item_removal",fallback:false,provider:null,modelUsed:false};}catch{return null;}
}
const TURN_BUDGET=Symbol("pizza_flow_turn_budget");
const REVIEW_GUARD=Symbol("pizza_flow_review_guard");
export async function cartTurnAi(state,stored,text,settings,env,fetcher=fetch){
 if(settings.engine_v2===true&&!settings[REVIEW_GUARD]){
  const previous=stored?JSON.parse(JSON.stringify(stored)):null;
  const result=await cartTurnAi(state,stored,text,{...settings,[REVIEW_GUARD]:true},env,fetcher);
  if(!result?.cart)return result;
  let next=normalizeReviewCart(result.cart);
  if(next.phase==="confirmed"&&previous?.phase!=="confirmed"){
   let allowed=false;
   try{allowed=settings.storeOpen!==false&&await canCommitReviewedOrder(previous,next,text)&&sameReviewedQuote(quote(state,next),previous.quote)&&!missing(state,{...next});}catch{}
   if(!allowed){
    const retained=normalizeReviewCart(previous?{...previous}:next);
    try{
     const review=finishSelection(state,retained);
     if(reviewReady(review.cart))review.cart.reviewFingerprint=await reviewFingerprint(review.cart);
     else delete review.cart.reviewFingerprint;
     return {...result,...review,reply:review.cart.phase==="review"?"Confira o pedido antes de confirmar.\n\n"+review.reply:review.reply,rule:"engine_v2_review_required",fallback:false,modelUsed:result.modelUsed};
    }catch{return {...result,cart:previous||empty(),reply:"Preciso conferir os itens antes de registrar o pedido.",rule:"engine_v2_review_invalid",fallback:false};}
   }
  }
  if(reviewReady(next)){
   try{
    if(!sameReviewedQuote(quote(state,next),next.quote)||missing(state,{...next}))throw Error("Incomplete review");
    const hash=await reviewFingerprint(next),canonical=render(next.quote,next);
    const shown=typeof result.reply==="string"&&result.reply.includes(canonical);
    if(shown||previous?.reviewFingerprint===hash)next.reviewFingerprint=hash;
    else if(!result.fallback&&!result.silent){next.reviewFingerprint=hash;return {...result,cart:next,reply:canonical,rule:"engine_v2_canonical_review"};}
    else delete next.reviewFingerprint;
   }catch{delete next.reviewFingerprint;}
  }else if(next.phase!=="confirmed")delete next.reviewFingerprint;
  return {...result,cart:next};
 }
 if(settings.turn_budget&&!settings[TURN_BUDGET]){
  const budget=createTurnBudget(settings.turn_budget);
  const result=await cartTurnAi(state,stored,text,{...settings,[TURN_BUDGET]:true},env,budget.wrap(fetcher));
  return {...result,turnBudget:budget.snapshot()};
 }
 const policy=aiPolicy(settings);
 const currentCart=stored&&Array.isArray(stored.items)?{...empty(),...JSON.parse(JSON.stringify(stored))}:empty();
 const noDrink=explicitNoDrink(text);
 if(noDrink&&currentCart.phase!=="confirmed"&&!currentCart.support?.active){
  currentCart.drinkDeclined=true;
  if(!currentCart.items.some(i=>state.products.find(p=>p.id===i.product)?.category==="Bebida")){
   currentCart.offered=true;currentCart.pendingDrink=false;delete currentCart.drinkList;currentCart.optionsContext=null;
  }
 }
 if(currentCart.items.length&&currentCart.customer&&(currentCart.mode==="pickup"||(currentCart.mode==="delivery"&&hasNumber(currentCart.address)&&currentCart.zone))&&currentCart.phase!=="confirmed"&&!currentCart.correction&&!currentCart.editPizza&&declaredPix(text,currentCart.mode)&&currentCart.method!=="Pix"&&!/\b(?:trocar|mudar|alterar|remover|tirar|cancelar|adicionar|acrescentar)\b[^.!?]{0,40}\b(?:pizza|sabor|tamanho)\b/.test(norm(text))){
  currentCart.method="Pix";currentCart.pixTiming=currentCart.mode;currentCart.changeFor=null;
  try{return {...finishSelection(state,currentCart),preserveQuestion:true,rule:"deterministic_explicit_payment_recovery",fallback:false,provider:null,modelUsed:false};}catch{}
 }
 // An exact standalone purchase does not need model interpretation. Reject
 // ambiguous modifiers, quantities, questions and checkout clauses; those
 // continue through the existing semantic/compound paths.
 if(settings.engine_v2===true&&settings.storeOpen!==false&&!currentCart.items.length&&!currentCart.closed&&!currentCart.support?.active&&!currentCart.pendingPizza&&!currentCart.pendingDrink&&!currentCart.correction&&!currentCart.editPizza&&currentCart.phase!=="confirmed"){
  const phrase=String(text||"").trim().replace(/^\s*(?:oi|ol[aá]|opa|bom dia|boa tarde|boa noite)[!,. ]+/i,"");
  if(/^(?:(?:eu )?(?:quero|queria|gostaria de|vou querer|me ve|me manda) (?:uma |1 )?)pizza\b/.test(norm(phrase))&&!/[?;:]/.test(phrase)){
   const exact=pizzaRequest(state,phrase);
   if(exact?.item?.size&&!exact.invalidSize){
    try{
     const line=catalogItem(state,exact.item),next={...currentCart,items:[exact.item],pendingPizza:false,selectedSize:"",phase:"collect",quote:null};
     return {...finishSelection(state,next,"Anotei:\n• "+line.qty+"× "+line.name+" — "+br(line.price*line.qty)),preserveQuestion:true,rule:"deterministic_v2_exact_purchase",fallback:false,provider:null,modelUsed:false};
    }catch{}
   }
  }
 }
 const faqText=String(text||"");
 // Record a clearly stated fulfillment preference even before the first item.
 if(!currentCart.items.length&&!currentCart.closed&&!currentCart.support?.active&&currentCart.phase!=="confirmed"){
  const clauses=faqText.replace(/^\s*(?:oi|ol[aá]|opa)[,! ]+/i,"").split(/[.!?;,]+/).map(x=>x.trim()).filter(Boolean);
  const modes=clauses.map(fulfillmentChoice).filter(Boolean);
  const declines=clauses.filter(x=>/^(?:nao quero bebidas?|sem bebidas?|dispenso bebidas?|nao obrigad[oa])$/.test(norm(x)));
  if(clauses.length===2&&modes.length===1&&declines.length===1&&!faqText.includes("?")){
   applyMode(currentCart,modes[0]);currentCart.offered=true;currentCart.awaiting="items";
   return {cart:currentCart,reply:"Certo, "+(currentCart.mode==="pickup"?"retirada no balcão":currentCart.mode==="dine_in"?"consumo no local":"entrega")+", sem bebida. O que você gostaria de pedir?",preserveQuestion:true,rule:"deterministic_preorder_fulfillment",fallback:false,provider:null,modelUsed:false};
  }
 }
 // Preserve a fully specified purchase when followed by a factual hours question.
 const hoursSide=/[.!;]\s*((?:(?:antes de escolher a modalidade|antes disso)[, ]+)?(?:voc[eê] pode me dizer|qual (?:e|é)|quais (?:sao|são)|me informa|me diz)\s+(?:o |os )?hor[aá]rios?(?: de funcionamento)?\s*\?)\s*$/i.exec(faqText);
 if(hoursSide&&currentCart.phase!=="confirmed"&&!currentCart.closed){
  const prefix=faqText.slice(0,hoursSide.index).trim().replace(/[.!;,]+$/,"").trim();
  const stripped=prefix.replace(/^\s*(?:oi|ol[aá]|opa)(?:[,! ]+tudo bem)?[?!,. ]*/i,"");
  const parsed=pizzaRequest(state,stripped);
  const answer=groundedInformation(state,hoursSide[1],settings);
  if(!currentCart.items.length&&parsed?.item?.size&&answer&&/\b(?:quero|queria|gostaria|vou querer)\b/.test(norm(stripped))){
   const next={...currentCart,items:[parsed.item],phase:"collect",quote:null};
   try{const line=catalogItem(state,parsed.item);const result=finishSelection(state,next,"Anotei "+line.name+" — "+br(line.price)+".");return {...result,reply:answer+"\n\n"+result.reply,preserveQuestion:true,rule:"deterministic_hours_and_purchase",fallback:false,provider:null,modelUsed:false};}catch{}
  }
 }
 const paymentSide=/(?:^|[.!;,]\s*)(?:(?:antes|antes disso)[, ]+)?(?:voc[eê]s\s+)?aceitam?\s+(pix|dinheiro|cart[aã]o)\s*\?\s*$/i.exec(faqText);
 if(paymentSide&&currentCart.phase!=="confirmed"&&!currentCart.closed){
  const prefix=faqText.slice(0,paymentSide.index).trim().replace(/[.!;,]+$/,"").trim();
  const answer="Sim, aceitamos "+({pix:"Pix",dinheiro:"dinheiro",cartao:"cartão"})[norm(paymentSide[1])]+". O pagamento é feito na entrega ou no estabelecimento.";
  if(prefix&&((/\bpizza\b/i.test(prefix)&&/\b(?:quero|queria|gostaria|uma pizza)\b/i.test(prefix))||(currentCart.awaiting==="upsell"&&/^nao(?:[, ]+obrigad[oa])?$/i.test(norm(prefix))))){
   const result=await cartTurnAi(state,currentCart,prefix,settings,env,fetcher);
   return {...result,reply:answer+"\n\n"+result.reply};
  }
 }
 if(onsite(currentCart)&&currentCart.items.length&&currentCart.phase!=="confirmed"&&/^(?:nao[, ]+)?(?:quero pagar|vou pagar|pago) no estabelecimento[, ]+nao (?:vou pagar (?:com |no )?)?pix[.! ]*$/i.test(norm(text))){
  currentCart.method="";currentCart.pixTiming="";currentCart.changeFor=null;
  return {...finishSelection(state,currentCart,"Sem problema. Você pode pagar no estabelecimento."),preserveQuestion:true,rule:"deterministic_onsite_payment_preference",fallback:false,provider:null,modelUsed:false};
 }

 // Capture explicit payment FAQs combined with a pickup choice and name before
 // the model can reopen a fulfillment slot or ask for an unnecessary payment.
 if(currentCart.items.length&&currentCart.phase!=="confirmed"){
  const paymentFaq=/^\s*(?:voces?\s+)?(?:aceita(?:m)?|posso pagar|tem como pagar)\s+(?:no\s+)?(pix|dinheiro|cart[aã]o)\s*\?\s*(.+)$/i.exec(String(text||""));
  if(paymentFaq){
   const tail=paymentFaq[2],clauses=tail.split(/[.!?;,]+/).map(x=>x.trim()).filter(Boolean);
   const modes=[...new Set(clauses.map(fulfillmentChoice).filter(Boolean))],customer=extractCustomerName(tail);
   if(modes.length===1&&customer){
    const next=JSON.parse(JSON.stringify(currentCart));next.mode=modes[0];next.customer=customer;next.offered=true;next.pendingDrink=false;next.awaiting="";next.phase="collect";next.quote=null;
    if(next.mode!=="delivery"){next.address="";next.zone="";next.changeFor=null;}
    try{
     const answer="Sim, aceitamos "+({pix:"Pix",dinheiro:"dinheiro",cartao:"cartão"})[norm(paymentFaq[1])]+". Na retirada, o pagamento é feito no estabelecimento.";
     const finished=finishSelection(state,next);return {...finished,reply:[answer,finished.reply].filter(Boolean).join("\n\n"),preserveQuestion:true,rule:"deterministic_payment_faq_checkout",fallback:false,provider:null,modelUsed:false};
    }catch{}
   }
  }
  // Capture a fully specified delivery address even when the house number is
  // written after the neighborhood ("Rua X, Centro, número 25").
  const addressText=String(text||"");
  const addressMatch=/(?:\b(?:o\s+)?endere[cç]o(?:\s+de\s+entrega)?\s*(?:e|é|:)\s*|\bentrega\s+(?:na|em|para)\s*)((?:rua|r\.|avenida|av\.|travessa|alameda|estrada|rodovia|praca)\s+[^,.;!?]+)(?:,\s*([^,.;!?]+))?(?:,\s*(?:n[uú]mero|numero|n[º°.]|#)\s*(\d+[a-z]?))?/i.exec(addressText);
  const addressCustomer=extractCustomerName(addressText);
  const addressPayment=/\b(?:vou pagar|pagarei|pagamento|pagar)\s+(?:(?:no|na|com|via|por|em)\s+)?(pix|dinheiro|cart[aã]o)\b/i.exec(norm(addressText));
  if(addressMatch&&addressCustomer&&addressPayment&&!currentCart.pendingDrink&&!currentCart.drinkList&&addressPayment[1]!=="dinheiro"){
   const zone=state.zones.find(z=>norm(z.name)===norm(addressMatch[2]||"")||norm(addressText).includes(norm(z.name)));
   const street=addressMatch[1].trim(),address=addressMatch[3]?street+", "+addressMatch[3]:street;
   if(zone&&address){
    const next=JSON.parse(JSON.stringify(currentCart));next.mode="delivery";next.address=address;next.zone=zone.name;next.customer=addressCustomer;next.method=({pix:"Pix",dinheiro:"Dinheiro",cartao:"Cartão"})[addressPayment[1]];next.pixTiming=next.method==="Pix"?"delivery":"";next.offered=true;next.pendingDrink=false;next.awaiting="";next.phase="collect";next.quote=null;
    try{return {...finishSelection(state,next),preserveQuestion:true,rule:"deterministic_address_checkout_recovery",fallback:false,provider:null,modelUsed:false};}catch{}
   }
  }
 }
 if(currentCart.pendingPizza&&currentCart.items.some(item=>state.products.find(product=>product.id===item.product)?.category==="Pizza"&&item.size&&item.flavors?.length)){currentCart.pendingPizza=false;currentCart.selectedSize="";}
 const directReplacement=directFlavorReplacement(state,currentCart,text);if(directReplacement){const name=extractCustomerName(text);if(name)directReplacement.cart.customer=name;const tail=String(text).split(/[.!;]+/).slice(1).join(". ").trim();const checkout=tail&&compoundCheckout(state,directReplacement.cart,tail);return checkout?{...checkout,rule:directReplacement.rule,fallback:false,provider:null,modelUsed:false}:directReplacement;}
 // A customer may explicitly decline to choose a payment method for an onsite
 // order. Payment is optional there; retain the reviewed cart and honor a prior
 // explicit approval instead of routing this sentence to the information handler.
 const onsitePaymentDeclined=["pickup","dine_in"].includes(currentCart.mode)&&currentCart.items.length&&
  /\b(?:nao vou (?:informar|falar)|nao quero informar|nao desejo informar|nao vou escolher|nao quero escolher)\b/.test(norm(text))&&
  /\b(?:finalizar|confirmar|fechar|seguir|prosseguir)\b/.test(norm(text));
 if(onsitePaymentDeclined&&settings.storeOpen!==false){
  try{
   const verifiedQuote=quote(state,currentCart);
   const history=Array.isArray(settings.history)?settings.history:[];
   const normalizeReview=value=>norm(value).replace(/\*/g,"").replace(/\s+/g," ");
   const expected=normalizeReview(render(verifiedQuote,currentCart));
   const validReview=currentCart.phase==="review"&&currentCart.awaiting==="review"&&!!currentCart.quote&&!currentCart.method&&!missing(state,currentCart)&&sameReviewedQuote(verifiedQuote,currentCart.quote);
   const reviewIndex=validReview?history.findLastIndex(entry=>entry?.role==="assistant"&&normalizeReview(entry.text||entry.content||"").includes(expected)):-1;
   const subsequentCustomers=reviewIndex<0?[]:history.slice(reviewIndex+1).filter(entry=>entry?.role==="user"||entry?.role==="customer");
   // An old yes, a different summary or intervening customer corrections are
   // not authorization for this order. When in doubt issue a fresh review.
   const priorApproval=subsequentCustomers.length===1&&reviewYes(subsequentCustomers[0].text||subsequentCustomers[0].content||"")&&!reviewedDescriptionConflict(state,currentCart,subsequentCustomers[0].text||subsequentCustomers[0].content||"");
   currentCart.quote=verifiedQuote;currentCart.phase="review";currentCart.awaiting="review";currentCart.method="";currentCart.pixTiming="";
   if(priorApproval){
    currentCart.phase="confirmed";currentCart.awaiting="";currentCart.misses=0;
    return {cart:currentCart,reply:"Pedido confirmado! 🍕 Obrigado. O pagamento fica para o estabelecimento.",preserveQuestion:true,rule:"deterministic_onsite_payment_optional_confirmation",fallback:false,provider:null,modelUsed:false};
   }
   return {cart:currentCart,reply:render(verifiedQuote,currentCart),preserveQuestion:true,rule:"deterministic_onsite_payment_optional_review",fallback:false,provider:null,modelUsed:false};
  }catch{
   return {cart:currentCart,reply:"Sem problema, você pode pagar no estabelecimento. Vou manter seu pedido e conferir o resumo antes de confirmar.",preserveQuestion:true,rule:"deterministic_onsite_payment_optional_validation",fallback:false,provider:null,modelUsed:false};
  }
 }
 if(currentCart.phase==="review"&&currentCart.quote&&reviewedDescriptionConflict(state,currentCart,text)){
  try{currentCart.quote=quote(state,currentCart);}catch{return {cart:currentCart,reply:"Não confirmei o pedido. Precisamos revisar os itens antes de confirmar.",preserveQuestion:true,rule:"deterministic_review_description_conflict",fallback:false,provider:null,modelUsed:false};}
  return {cart:currentCart,reply:"Os itens que você acabou de informar não coincidem com o resumo atual. Não confirmei o pedido.\n\n"+render(currentCart.quote,currentCart)+"\nSe quiser alterar algum item, me diga o que deve mudar.",preserveQuestion:true,rule:"deterministic_review_description_conflict",fallback:false,provider:null,modelUsed:false};
 }
 if(settings.storeOpen!==false&&currentCart.phase==="review"&&currentCart.quote&&!missing(state,currentCart)&&(reviewYes(text)||(["pickup","dine_in"].includes(currentCart.mode)&&/^sim[, ]+(?:pago|vou pagar|pagarei) no estabelecimento[.! ]*$/.test(norm(text))))){
  try{
   const verifiedQuote=quote(state,currentCart);
   if(sameReviewedQuote(verifiedQuote,currentCart.quote)){
    currentCart.quote=verifiedQuote;currentCart.phase="confirmed";currentCart.awaiting="";currentCart.misses=0;
    return {cart:currentCart,reply:"Pedido confirmado! 🍕 Obrigado. Seu pedido ficou registrado no ambiente de teste.",preserveQuestion:true,rule:"deterministic_review_confirmation",fallback:false,provider:null,modelUsed:false};
   }
   currentCart.quote=verifiedQuote;
   return {cart:currentCart,reply:render(verifiedQuote,currentCart),preserveQuestion:true,rule:"deterministic_review_repriced",fallback:false,provider:null,modelUsed:false};
  }catch{
   return {cart:currentCart,reply:"Preciso conferir o total antes de confirmar. Vou manter seu pedido sem alterações.",preserveQuestion:true,rule:"deterministic_review_validation",fallback:false,provider:null,modelUsed:false};
  }
 }
 const closeIntent=/\b(?:pode encerrar(?: por aqui)?|pode fechar(?: por aqui)?|pode finalizar por aqui|era isso|so isso|obrigad[oa](?:,? era isso)?|valeu,? era isso)\b/i.test(norm(text));
 const newIntent=/\b(?:quanto|qual|quais|aceita(?:m)?|tem|horario|funcionamento|preco|valor|cardapio|entrega|retirada|retirar|pix|pedido|quero|queria|gostaria|vou pedir|adiciona|inclui)\b/i.test(norm(text));
 if(currentCart.closed){
   const history=Array.isArray(settings.history)?settings.history:[];
   const normalized=norm(text);
   const repeatedEarlierQuestion=history.some((entry,index)=>(entry?.role==="user"||entry?.role==="customer")&&norm(entry.text||entry.content||"")===normalized&&history.slice(index+1).some(x=>x?.role==="assistant"&&String(x.text||x.content||"").trim()));
   const explicitReopen=/\b(?:outra duvida|mais uma duvida|outra pergunta|quero fazer (?:um )?pedido|quero pedir|vamos voltar|retomar (?:o )?atendimento|pode me ajudar com outra coisa)\b/.test(normalized);
   if(!explicitReopen&&((currentCart.closedAfterQuestion&&normalized===norm(currentCart.closedAfterQuestion))||repeatedEarlierQuestion))
    return {cart:currentCart,reply:"",silent:true,preserveQuestion:true,rule:"deterministic_conversation_closed_repeat",fallback:false,provider:null,modelUsed:false};
   if(explicitReopen||newIntent||String(text||"").includes("?")){delete currentCart.closed;delete currentCart.closedAfterQuestion;stored=currentCart;}
   else return {cart:currentCart,reply:"",silent:true,preserveQuestion:true,rule:"deterministic_conversation_closed",fallback:false,provider:null,modelUsed:false};
 }
 if(!currentCart.items.length&&!currentCart.support?.active&&closeIntent&&!newIntent&&!String(text||"").includes("?")){
  const prior=[...(Array.isArray(settings.history)?settings.history:[])].reverse().find(x=>x?.role==="user"||x?.role==="customer");
  currentCart.closed=true;if(prior?.text||prior?.content)currentCart.closedAfterQuestion=String(prior.text||prior.content);
  return {cart:currentCart,reply:"Tudo bem! Se precisar, é só chamar.",preserveQuestion:true,rule:"deterministic_conversation_close",fallback:false,provider:null,modelUsed:false};
 }
 // An exact two-flavor purchase takes precedence over catalog browsing, including "dois sabores".
 const mixedPurchaseText=String(text||"").replace(/^\s*(?:oi|ol[aá]|opa|bom dia|boa tarde|boa noite)(?:[,! ]+tudo bem)?[?!,. ]*/i,"");
 if(!currentCart.items.length&&currentCart.phase!=="confirmed"&&!currentCart.correction&&!currentCart.editPizza&&!currentCart.support?.active&&!mixedPurchaseText.includes("?")&&/\b(?:quero|queria|gostaria|vou querer)\b/.test(norm(mixedPurchaseText))){
  const parsed=pizzaRequest(state,mixedPurchaseText);
  if(parsed?.item?.flavors?.length>=2&&!parsed.item.size){
   try{return {...finishSelection(state,{...currentCart,items:[parsed.item],pendingPizza:false,selectedSize:"",phase:"collect",quote:null}),preserveQuestion:true,rule:"deterministic_explicit_pizza_capture",fallback:false,provider:null,modelUsed:false};}catch{}
  }
 }
 const checkoutContinuation=currentCart.items.length&&/\b(?:retirar|retirada|entrega|nome|confirmar|confirma|cancelar|tira|remove|troco|pix|dinheiro|sem bebida|nao obrigado|obrigad[oa])\b/.test(norm(text));
 const browse=checkoutContinuation?null:catalogBrowse(state,text);
 if(browse!==null){
  const history=Array.isArray(settings.history)?settings.history:[];
  const repeatedIndex=history.map((entry,index)=>({entry,index})).filter(x=>(x.entry?.role==="user"||x.entry?.role==="customer")&&norm(x.entry.text||x.entry.content||"")===norm(text)).at(-1)?.index??-1;
  const alreadyAnswered=repeatedIndex>=0&&history.slice(repeatedIndex+1).some(entry=>entry?.role==="assistant");
  if(alreadyAnswered){
   const reply=/\bpizzas?\b/i.test(text)?"Já mostrei as opções de pizza acima. Qual sabor você gostaria de escolher?":"Já mostrei essas opções acima. Quer ajuda para escolher alguma delas?";
   return {cart:currentCart,reply,catalogAnswer:true,preserveQuestion:true,rule:"deterministic_catalog_repeat",fallback:false,provider:null,modelUsed:false};
  }
  const menuImage=/\bcard[aá]pio\b/.test(norm(text));return {cart:currentCart,reply:browse,catalogAnswer:true,sendMenuImage:menuImage,preserveQuestion:!!(currentCart.items.length||currentCart.pendingPizza||currentCart.pendingDrink||currentCart.phase==="review"||currentCart.phase==="confirmed"),rule:menuImage?"deterministic_menu_request":"catalog_browse",fallback:false,provider:null,modelUsed:false};
 }

 // Capture only fully specified, unambiguous first-turn catalog items locally.
 // This is order parsing, not a conversational fallback: social turns still require AI.
 const rawInitial=String(text||"");
 if(!currentCart.items.length&&currentCart.phase!=="confirmed"&&!rawInitial.includes("?")){
  const requestedMode=/\b(?:comer|consumir|consumo) (?:no local|aqui|na pizzaria|no estabelecimento)\b/i.test(norm(rawInitial))?"dine_in":/\b(?:retirada|retirar|retiro|buscar|pegar|balcao|balc[aã]o)\b/i.test(norm(rawInitial))?"pickup":/\b(?:entrega|entregar|delivery)\b/i.test(norm(rawInitial))?"delivery":currentCart.mode||null;
  const pizzaClause=rawInitial.replace(/^\s*(?:oi|ol[aá]|opa|bom dia|boa tarde|boa noite)(?:[,! ]+tudo bem)?[?!,. ]*/i,"").replace(/^\s*(?:sim|ok|certo|beleza)[,!. ]+/i,"").split(/\s+(?:e\s+)?(?:quero|para|vou)\s+(?:comer|consumir)\b|\s+e\s+(?:uma?|dois?|duas?)\s+(?:coca(?:[- ]cola)?|guarana|guaran[aá]|refrigerante|bebida)\b/i)[0].split(/[.!?]/)[0].trim();
  const parsedPizza=pizzaRequest(state,pizzaClause.split(/\s+(?:para|pra)\s+(?:entrega|entregar|retirada|retirar)\b/i)[0].replace(/,?\s+(?:s[oó]|apenas|somente)\s+uma\s*,?\s*$/i,"").trim());
  const t=norm(rawInitial);
  const drinkCue=/\b(?:quero|queria|gostaria|vou querer|me ve|me manda|adiciona|adicione|coloca|inclui|anota|anote)\b/.test(t);
  const coca=/\bcoca(?:[ -]?cola)?\b/.test(t);
  const volume=t.match(/\b(350)\s*ml\b|\b(2)\s*(?:l|litros?)\b|\bdois\s*litros?\b/);
  const deliveryAddressMatch=requestedMode==="delivery"?/(?:entrega|entregar)\s+(?:na|em|para)\s+((?:rua|r\.|avenida|av\.|travessa|alameda|estrada|rodovia|praca)\s+[^.!?]+)/i.exec(rawInitial):null;
  const deliveryStreet=deliveryAddressMatch?.[1]?.split(",")[0]?.trim()||"";
  const deliveryZone=deliveryAddressMatch?state.zones.find(zone=>norm(deliveryAddressMatch[1]).includes(norm(zone.name))):null;
  if(parsedPizza?.item?.size&&parsedPizza.item.flavors?.length===1&&(requestedMode==="dine_in"||requestedMode==="pickup"||(requestedMode==="delivery"&&deliveryStreet&&deliveryZone)||(drinkCue&&coca&&volume))){
   const items=[parsedPizza.item];
   if(drinkCue&&coca&&volume&&!noDrink){
    const ml=volume[1]?350:2000;
    const matches=state.products.filter(p=>available(p)&&p.category==="Bebida"&&/coca/i.test(p.name)&&((ml===350&&/\b350\s*ml\b/i.test(p.name))||(ml===2000&&/\b2\s*l\b/i.test(p.name))));
    if(matches.length===1)items.push({product:matches[0].id,qty:1,size:null,extras:[],note:""});
   }
   const next={...currentCart,items,mode:requestedMode||"",customer:extractCustomerName(rawInitial)||currentCart.customer,phase:"collect",quote:null,offered:items.length>1||!!requestedMode};
   if(requestedMode==="delivery"&&deliveryStreet&&deliveryZone){next.address=deliveryStreet;next.zone=deliveryZone.name;}
   if(declaredPix(rawInitial,next.mode)){next.method="Pix";next.pixTiming=next.mode;next.changeFor=null;}
   if(items.length>1||requestedMode){
    const compound=compoundCheckout(state,next,rawInitial);
    if(compound)return {...compound,rule:items.length>1?"deterministic_explicit_compound_order":"deterministic_explicit_pizza_capture",fallback:false,provider:null,modelUsed:false};
   }
   return {...finishSelection(state,next,"Anotei "+items.map(item=>catalogItem(state,item).name).join(" e ")+"."),
    rule:items.length>1?"deterministic_explicit_compound_order":"deterministic_explicit_pizza_capture",fallback:false,provider:null,modelUsed:false};
  }
  if(!currentCart.pendingDrink&&!currentCart.pendingPizza&&!currentCart.drinkList&&drinkCue&&coca&&volume&&!/\bpizza\b/i.test(rawInitial)){
   const ml=volume[1]?350:2000;
   const matches=state.products.filter(p=>available(p)&&p.category==="Bebida"&&/coca/i.test(p.name)&&((ml===350&&/\b350\s*ml\b/i.test(p.name))||(ml===2000&&/\b2\s*l\b/i.test(p.name))));
   if(matches.length===1){
    const nameMatch=/\bnome\s*(?:é|e|:)?\s*([\p{L}][\p{L}\x27-]*(?:\s+[\p{L}][\p{L}\x27-]*){0,4})$/iu.exec(rawInitial.trim());
    const next={...currentCart,items:[{product:matches[0].id,qty:1,size:null,extras:[]}],mode:requestedMode||"",customer:extractCustomerName(rawInitial)||nameMatch?.[1]?.trim()||"",phase:"collect",quote:null,offered:true};
    return {...finishSelection(state,next,"Adicionei "+matches[0].name+" — "+br(matches[0].price)+"."),rule:"deterministic_explicit_drink_capture",fallback:false,provider:null,modelUsed:false};
   }
  }
 }

 // Candidate slots are extracted first, but mutation waits until compound
 // messages and idempotency have been evaluated.
 const explicitName=extractCustomerName(text),modeParts=String(text||"").split(/[.!?;,]+/).map(x=>x.trim().replace(/^(?:sim|ok|certo)[, ]+/i,"")).filter(Boolean),explicitModes=[...new Set(modeParts.map(fulfillmentChoice).filter(Boolean))];
 const history=Array.isArray(settings.history)?settings.history:[];
 const priorUser=[...history].reverse().find(x=>x?.role==="user"||x?.role==="customer");
 const containsCheckoutUpdate=/\b(?:rua|avenida|travessa|endereco|endereço|numero|número|bairro|centro|retirada|retirar|entrega|entregar|pix|dinheiro|cart[aã]o|meu nome|me chamo|nome|troco|pizza grande|pizza media|pizza média|pizza pequena|mudar para|trocar para)\b/i.test(norm(text));
 if(containsCheckoutUpdate&&priorUser&&norm(priorUser.text||priorUser.content||"")===norm(text)&&currentCart.items.length&&currentCart.phase!=="confirmed"&&!currentCart.correction&&!currentCart.editPizza&&!(currentCart.phase==="review"&&currentCart.quote&&reviewYes(text))){
  const recovered=compoundCheckout(state,currentCart,text);if(recovered)return {...recovered,reply:"Já anotei esses itens.\n\n"+recovered.reply,rule:"idempotent_repeated_customer_message",fallback:false,provider:null,modelUsed:false};
 }
 if(!containsCheckoutUpdate&&priorUser&&norm(priorUser.text||priorUser.content||"")===norm(text)&&currentCart.items.length&&currentCart.phase!=="confirmed"&&!(currentCart.phase==="review"&&currentCart.quote&&reviewYes(text))&&!currentCart.correction&&!currentCart.editPizza){
  const pending=currentCart.lastQuestion||(currentCart.awaiting==="upsell"?"Gostaria de acrescentar alguma bebida?":currentCart.awaiting==="drink"?drinkMenu(state):currentCart.awaiting==="mode"?modeQuestion:currentCart.awaiting==="name"?"Qual é o seu nome?":modeQuestion);
  const preview=orderPreview(state,currentCart);
  return {cart:currentCart,reply:"Já anotei esses itens.\n\n"+(preview&&!pending.includes(preview.trim())?preview+"\n":"")+pending,preserveQuestion:true,rule:"idempotent_repeated_customer_message",fallback:false,modelUsed:false};
 }
 // Handle an explicit contrast between the old and new size before checkout slots.
 const sizeContrast=/^(?:oi[,! ]+)?(?:esquece|esque[cç]a|nao quero|nao e)\s+(?:a\s+)?(pequena|media|grande)[, ]+(?:e|pode ser|quero|prefiro)\s+(?:a\s+)?(pequena|media|grande)\b/.exec(norm(text));
 if(sizeContrast&&currentCart.phase!=="confirmed"&&currentCart.items.length===1&&!currentCart.correction&&!currentCart.editPizza){
  const existing=currentCart.items[0],oldSize=state.pizzaSizes.find(z=>norm(z.name)===sizeContrast[1]),target=state.pizzaSizes.find(z=>z.active&&norm(z.name)===sizeContrast[2]);
  const flavorConflict=state.products.some(p=>p.category==="Pizza"&&!(existing.flavors||[existing.product]).includes(p.id)&&tokens(norm(text)).includes(tokens(p.name)));
  if(oldSize&&target&&existing.size===oldSize.code&&existing.size!==target.code&&state.products.find(p=>p.id===existing.product)?.category==="Pizza"&&!flavorConflict){
   try{
    const updated={...existing,size:target.code};catalogItem(state,updated);
    const next={...currentCart,items:[updated],phase:"collect",quote:null,awaiting:"",lastQuestion:""};
    const tail=String(text).split(/[.!;]+/).slice(1).join(". ").replace(new RegExp("s[oó] a pizza "+target.name,"gi"),"só a pizza").trim();
    const result=tail?compoundCheckout(state,next,tail):finishSelection(state,next);
    if(result)return {...result,reply:"Atualizei o tamanho para "+target.name+".\n\n"+result.reply,preserveQuestion:true,rule:"deterministic_explicit_size_contrast",fallback:false,provider:null,modelUsed:false};
   }catch{}
  }
 }
 // Correct an existing pizza size while the order is under review.
  const reviewSize=/\b(?:quero|confirmar|ficar com|mudar(?: a pizza)? para|trocar(?: a pizza)? para|prefiro)\s+(?:a\s+)?(pequena|media|grande)\b/i.exec(norm(text));
  if(currentCart.phase==="review"&&currentCart.quote&&currentCart.items.length===1&&reviewSize&&/\b(?:nao|trocar|mudar|alterar|em vez de)\b/i.test(norm(text))){
   const targetSize=state.pizzaSizes.find(z=>z.active&&norm(z.name)===reviewSize[1]);
   const existing=currentCart.items[0],product=state.products.find(p=>p.id===existing.product);
   if(targetSize&&product?.category==="Pizza"&&existing.size!==targetSize.code&&!state.products.some(p=>p.category==="Pizza"&&!(existing.flavors||[existing.product]).includes(p.id)&&tokens(norm(text)).includes(tokens(p.name)))){
    try{
     const updated={...existing,size:targetSize.code};catalogItem(state,updated);
     const next={...currentCart,items:[updated],phase:"review",awaiting:"review"};
     next.quote=quote(state,next);
     return {cart:next,reply:"Atualizei o tamanho para "+targetSize.name+".\n\n"+render(next.quote,next),preserveQuestion:true,rule:"deterministic_review_size_correction",fallback:false,provider:null,modelUsed:false};
    }catch{}
   }
  }
  const removalResult=deterministicCartRemoval(state,currentCart,text);if(removalResult){const tail=String(text).split(/[.!;]+/).slice(1).join(". ").trim();const checkout=tail&&compoundCheckout(state,removalResult.cart,tail);return checkout?{...checkout,reply:removalResult.reply.split("\n\n")[0]+"\n\n"+checkout.reply,rule:removalResult.rule,fallback:false,provider:null,modelUsed:false}:removalResult;}
 const drinkCheckout=(currentCart.pendingDrink||currentCart.drinkList)&&/\b\d{1,5}\s*(?:ml|l|litros?|reais?)\b|r\$\s*\d/i.test(String(text))&&/\b(?:retirar|retirada|entrega|nome|me chamo)\b/i.test(String(text));
 const addressCheckout=currentCart.items.length>0&&/\b(?:rua|avenida|travessa)\b/i.test(String(text))&&/\b(?:nome|me chamo)\b/i.test(String(text))&&/\b(?:pix|dinheiro|cart[aã]o)\b/i.test(String(text));
 const compoundParts=String(text||"").split(/[.!;]|,(?!\d)/).map(x=>x.trim()).filter(Boolean);
 const compoundCue=/\b(?:sem bebidas?|nao quero bebidas?|nao[, ]+obrigad[oa]|retirada|retirar|buscar|entrega|entregar|consumo no local|comer no local|nome|me chamo|pix|dinheiro|cart[aã]o|rua|avenida|travessa|bairro|pagar no local)\b/i.test(norm(text));
 if(currentCart.phase!=="confirmed"&&(drinkCheckout||addressCheckout||(compoundParts.length>=2&&compoundCue))){
  const compound=compoundCheckout(state,currentCart,text);
  if(compound){
   const decline=/\b(?:nao[, ]+obrigad[oa]|sem bebidas?|dispenso bebidas?|nao quero bebidas?)\b/i.test(norm(text));
   const dineIn=explicitModes.includes("dine_in")||/\b(?:comer|consumir) no local\b/i.test(norm(text));
   const pickup=explicitModes.includes("pickup");
   if(decline&&dineIn){
    if(compound.cart?.customer){
     compound.rule="deterministic_checkout_slot_capture";
    }else{
     compound.rule="deterministic_fulfillment_clause_capture";
     if(!/consumo no local/i.test(compound.reply||""))compound.reply="Perfeito, anotei o consumo no local. "+(compound.reply||"Qual é o seu nome?");
    }
   }else if(decline&&pickup&&!explicitName&&!/\b(?:pix|dinheiro|cart[aã]o|rua|avenida|bairro)\b/i.test(norm(text))){
    compound.rule="deterministic_fulfillment_capture";
   }else compound.rule="deterministic_compound_checkout_capture";
   return {...compound,fallback:false,provider:null,modelUsed:false};
  }
 }
 // A bare payment answer must finish an otherwise complete delivery checkout.
 if(currentCart.items.length&&currentCart.phase!=="confirmed"&&currentCart.mode==="delivery"&&currentCart.customer&&currentCart.address&&currentCart.zone&&!currentCart.method&&/^(?:pix|dinheiro|cartao)$/i.test(norm(text).trim())){
  const next=JSON.parse(JSON.stringify(currentCart));next.method=({pix:"Pix",dinheiro:"Dinheiro",cartao:"Cartão"})[norm(text).trim()];next.pixTiming=next.method==="Pix"?"delivery":"";next.changeFor=null;
  try{return {...finishSelection(state,next),preserveQuestion:true,rule:"deterministic_checkout_data_capture",fallback:false,provider:null,modelUsed:false};}catch{}
 }
 if(noDrink&&currentCart.items.length&&currentCart.phase==="review"&&currentCart.quote&&!currentCart.items.some(i=>state.products.find(p=>p.id===i.product)?.category==="Bebida")&&!reviewYes(text)&&/\b(?:resumo|ajustar|inclui|incluir|falta|confirma|confirmar)\b/.test(norm(text))&&!/\b(?:mudar|trocar|alterar|adicionar|acrescentar)\b/.test(norm(text))){try{return {...finishSelection(state,currentCart),preserveQuestion:true,rule:"deterministic_declined_drink_review",fallback:false,provider:null,modelUsed:false};}catch{}}
 const standaloneDecline=/^(?:nao(?:[, ]+obrigad[oa])?|nao quero (?:mais )?(?:nenhuma )?bebida|sem bebidas?|nenhuma bebida|dispenso (?:a )?bebida|nao precisa de bebida)[.! ]*$/i.test(norm(text).replace(/[.!]+$/,"").trim());
 if(standaloneDecline&&(currentCart.pendingDrink||currentCart.drinkList||["upsell","drink","drinkChoice"].includes(currentCart.awaiting)||/acrescentar alguma bebida|acrescentar mais alguma coisa/i.test(currentCart.lastQuestion||""))){
  const next=JSON.parse(JSON.stringify(currentCart));next.pendingDrink=false;next.offered=true;next.awaiting="";next.optionsContext=null;delete next.drinkList;
  return {...finishSelection(state,next,"Tudo bem, sem bebida."),rule:"deterministic_beverage_declined",fallback:false,provider:null,modelUsed:false};
 }
 // Simple slot capture runs only after compound parsing and duplicate protection.
 if(currentCart.items.length&&currentCart.phase!=="confirmed"&&!currentCart.correction&&!currentCart.editPizza){
  const next=JSON.parse(JSON.stringify(currentCart));let changed=false;
  if(explicitName&&next.customer!==explicitName){next.customer=explicitName;changed=true;}
  if(explicitModes.length===1&&next.mode!==explicitModes[0]){applyMode(next,explicitModes[0]);changed=true;}
  const pay=/^(?:pix|dinheiro|cart[aã]o)(?:,?\s+por favor)?$/i.exec(norm(text).trim());
  if(pay){const method=({pix:"Pix",dinheiro:"Dinheiro",cartao:"Cartão"})[pay[1]];if(next.method!==method){next.method=method;next.pixTiming=method==="Pix"?(next.mode==="pickup"?"pickup":next.mode==="delivery"?"delivery":""):"";next.changeFor=null;changed=true;}}
  if(changed){
   next.offered=true;next.phase="collect";next.quote=null;next.lastQuestion="";
   try{
    const result=finishSelection(state,next);
    const decline=/\b(?:nao[, ]+obrigad[oa]|sem bebidas?|dispenso bebidas?)\b/i.test(norm(text));
    const fulfillmentOnly=explicitModes.length===1&&!explicitName&&!pay;
    const rule=decline&&explicitModes[0]==="dine_in"?"deterministic_fulfillment_clause_capture":fulfillmentOnly?"deterministic_fulfillment_capture":"deterministic_checkout_data_capture";
    if(rule==="deterministic_fulfillment_clause_capture"&&!/consumo no local/i.test(result.reply||""))result.reply="Perfeito, anotei o consumo no local. "+(result.reply||"Qual é o seu nome?");
    return {...result,preserveQuestion:true,rule,fallback:false,provider:null,modelUsed:false};
   }catch{}
  }
 }
 if(!policy.memory){settings={...settings,customerMemory:null,syntheticMemory:false};if(stored?.awaiting==="savedAddress")stored={...stored,awaiting:"address",savedAddressDeclined:true};}
 if(!policy.recommendations&&stored?.dialogue?.lastAct==="recommend")stored={...stored,dialogue:null};
 try{
  const result=await aiOnlyTurn(state,currentCart,text,{...settings,agent_ops:true},env,fetcher);
  if(!currentCart.items.length&&currentCart.phase!=="confirmed"&&result?.cart?.phase!=="confirmed"&&/\b(?:qual (?:sabor|tamanho)|quer borda|prefere (?:a )?borda)\b/.test(norm(result?.reply))){
   const simple=String(text||"").replace(/^\s*(?:oi|ol[aá]|opa|bom dia|boa tarde|boa noite)[!,. ]+/i,"");
   const exact=pizzaRequest(state,simple);
   if(exact?.item?.size&&exact.item.flavors.length===1&&/\b(?:quero|queria|gostaria|vou querer)\b/.test(norm(simple))&&!simple.includes("?")){
    try{const line=catalogItem(state,exact.item);const recovered={...currentCart,items:[exact.item],pendingPizza:false,selectedSize:"",phase:"collect",quote:null};return {...finishSelection(state,recovered,"Anotei:\n• "+line.qty+"× "+line.name+" — "+br(line.price*line.qty)),preserveQuestion:true,rule:"deterministic_explicit_pizza_repair",fallback:!!result.fallback,provider:result.provider,modelUsed:result.modelUsed};}catch{}
   }
  }
  if(explicitName&&result?.cart?.items?.length&&!result.cart.customer){result.cart.customer=explicitName;if(result.cart.mode&&result.cart.offered){try{const completed=finishSelection(state,result.cart);if(completed.cart.phase==="review")return {...completed,preserveQuestion:true,rule:"deterministic_initial_name_checkout_capture",fallback:false,provider:null,modelUsed:false};}catch{}}}
  if(result?.rule==="deterministic_fulfillment_capture"&&norm(text).includes("obrigado")&&norm(text).includes("local")){result.rule="deterministic_fulfillment_clause_capture";if(result.cart?.mode==="dine_in"&&!/consumo no local/i.test(result.reply||""))result.reply="Perfeito, anotei o consumo no local. "+(result.reply||"Qual é o seu nome?");}
  if(result?.reply&&result.cart?.phase!=="confirmed"&&/\b(?:ids? (?:exatos? |internos? )?(?:dos sabores|do catalogo|dos produtos)|identificadores? internos?)\b/.test(norm(result.reply))){
    result.reply=result.cart?.items?.length?(conciseMissingPrompt(state,result.cart)||"Vou conferir os itens antes de mostrar o resumo."):"Não consegui identificar os itens com segurança. Pode me dizer quais sabores deseja?";
   }
   if(result?.reply&&result.cart?.phase!=="confirmed"&&onsite(result.cart)&&result.cart.items?.length&&result.cart.customer&&/\b(?:como (?:voce )?prefere pagar|qual (?:a )?forma de pagamento)\b/.test(norm(result.reply))&&!missing(state,result.cart)){
    try{result.cart.quote=quote(state,result.cart);result.cart.phase="review";result.cart.awaiting="review";result.reply=render(result.cart.quote,result.cart);}catch{}
   }
   if(result?.reply&&result.cart?.phase!=="confirmed")result.reply=String(result.reply).replace(/(?:Posso|Vou) (?:te )?enviar a chave[^.!?]*[.!?]?/gi,"").trim().replace(/\b(?:seu )?pedido está pronto\b/gi,"seu pedido está anotado").replace(/\bpedido pronto\b/gi,"pedido anotado");
   return result?.provider&&result.provider!==settings.provider?{...result,fallback:true}:result;
 }catch(error){
  console.warn("PF_AI_ONLY_RUNTIME_FAILED",String(error?.message||"unknown").slice(0,180));
  return {cart:stored||empty(),reply:"Tive uma instabilidade momentânea ao processar sua mensagem. Seu pedido continua salvo. Pode me mandar novamente o que deseja?",silent:false,rule:"ai_provider_unavailable",fallback:true,provider:"nvidia",modelUsed:false};
 }
}
