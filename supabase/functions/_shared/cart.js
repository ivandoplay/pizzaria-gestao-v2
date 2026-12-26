import {chat,providerOrder,simpleCustomerReply} from "./integrations.js";
import {catalogItem} from "./core.js";
const norm=v=>String(v||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim();
const clean=(v,n=200)=>typeof v==="string"?v.trim().slice(0,n):"";
const br=n=>(n/100).toLocaleString("pt-BR",{style:"currency",currency:"BRL"});
const empty=()=>({items:[],customer:"",address:"",zone:"",method:"",changeFor:null,pixTiming:"",phase:"collect",quote:null,mode:"",offered:false,awaiting:"",lastQuestion:""});
const yes=t=>/^(sim|confirmo|confirmar|pode confirmar|pode fechar|isso mesmo|correto|fechado|confirmado|pode fazer|pode mandar|pode finalizar|pode ser)[.! ]*$/.test(norm(t));
function quote(state,c){
 const lines=c.items.map(x=>catalogItem(state,x));
 const stock=new Map();for(const x of lines)for(const id of [...(x.flavors.length?x.flavors:[x.product]),...x.extras])stock.set(id,(stock.get(id)||0)+x.qty);
 for(const [id,n] of stock){const p=state.products.find(x=>x.id===id);if(p?.stock!==null&&p?.stock<n)throw Error("Estoque insuficiente: "+p.name)}
 const fee=c.mode==="pickup"?0:state.zones.find(z=>norm(z.name)===norm(c.zone))?.fee;
 const subtotal=lines.reduce((n,x)=>n+x.qty*x.price,0);
 return {lines:lines.map(x=>({name:x.name,qty:x.qty,price:x.price,note:x.note})),subtotal,fee:fee??null,total:fee==null?null:subtotal+fee};
}
function render(q,c){return ["*Resumo do pedido*","",...q.lines.map(x=>x.qty+"× "+x.name+" — "+br(x.qty*x.price)+(x.note?"\n   Obs.: "+x.note:"")),"","Subtotal: "+br(q.subtotal),(c.mode==="pickup"?"Retirada no balcão":"Entrega: "+br(q.fee)),"*Total: "+br(q.total)+"*","",(c.mode==="pickup"?"Cliente: "+c.customer:"Cliente: "+c.customer+"\nEndereço: "+c.address+" — "+c.zone),"Pagamento: "+c.method+(c.method==="Pix"?(c.pixTiming==="advance"?" antecipado":c.mode==="pickup"?" na retirada":" na entrega"):c.method==="Dinheiro"?(c.changeFor?" · troco para "+br(c.changeFor)+" (troco: "+br(c.changeFor-q.total)+")":" · sem troco"):""),"","Posso confirmar esse pedido?"].join("\n")}
function hasNumber(address){const a=norm(address);return /\b(?:s\/n|sem numero)\b/.test(a)||/(?:,|\bn[º°.]?|\bnumero)\s*\d+[a-z]?(?:\b|$)/.test(a)||/\b(?:rua|avenida|av\.|travessa|alameda|estrada|rodovia|praca)\s+\S.+\s+\d+[a-z]?(?:\b|$)/.test(a)}
function missing(state,c){if(!c.items.length)return "O que você gostaria de pedir?";
 for(const x of c.items){const p=state.products.find(p=>p.id===x.product&&p.active);if(!p)return "Um item ficou indisponível. Qual produto deseja substituir?";if(p.category==="Pizza"&&!x.size)return "Qual tamanho da pizza você prefere?";if(p.category==="Pizza"&&!x.flavors?.length)return "Qual sabor você prefere?";}
 if(!c.offered&&!c.items.some(x=>state.products.find(p=>p.id===x.product)?.category==="Bebida")&&!c.customer&&!c.address&&!c.method)return "Gostaria de acrescentar alguma bebida?";
 if(!c.mode&&!c.address&&!c.zone)return "Vai ser para entrega ou retirada no balcão?";
 if(!c.customer)return "Qual é o seu nome?";
 if(c.mode!=="pickup"){
 if(!c.address)return "Me informe a rua e o número da entrega.";
 if(!hasNumber(c.address))return "Qual é o número do imóvel? Se não tiver número, me avise.";
 if(!state.zones.some(z=>norm(z.name)===norm(c.zone)))return "Qual é o bairro da entrega?";
 }
 if(!c.method)return "Como prefere pagar: Pix, dinheiro ou cartão?";
 if(c.method==="Pix"&&!c.pixTiming)return c.mode==="pickup"?"Prefere pagar por Pix na retirada ou antecipadamente?":"Prefere pagar por Pix na entrega ou antecipadamente?";
 if(c.method==="Dinheiro"&&c.changeFor===null)return "Precisa de troco? Se sim, para quanto?";
 return null}
function explicitPizza(state,c,text){
 const t=norm(text).replace(/[.!?]+$/,"").replace(/\s+/g," ");
 if(c.items.length||c.phase==="confirmed"||! /^(?:eu )?(?:quero|gostaria de|vou querer|pode ser|me ve|me manda) (?:uma |1 )?pizza\b/.test(t)||/\b(?:nao|sem|troque|mas|bebida|refrigerante|coca|endereco|pagar|entrega|mais|duas)\b/.test(t))return null;
 const sizes=state.pizzaSizes.filter(z=>z.active&&(" "+t+" ").includes(" "+norm(z.name)+" "));
 if(sizes.length!==1)return null;
 const candidates=state.products.filter(p=>p.active&&p.category==="Pizza"&&(p.stock===null||p.stock>0)).map(p=>({p,n:norm(p.name)})).sort((a,b)=>b.n.length-a.n.length);
 let rest=t;const found=[];for(const {p,n} of candidates){const pos=rest.indexOf(n);if(pos<0)continue;const left=rest[pos-1]||" ",right=rest[pos+n.length]||" ";if(!/[^a-z0-9]/.test(left)||!/[^a-z0-9]/.test(right))continue;found.push({id:p.id,pos:t.indexOf(n)});rest=rest.slice(0,pos)+" ".repeat(n.length)+rest.slice(pos+n.length)}
 if(!found.length||found.length>sizes[0].maxFlavors||found.length>1&&!/\b(?:metade|meia|meio|sabores)\b/.test(t))return null;
 const residual=rest.replace(/\b(?:eu|quero|gostaria|de|vou|querer|pode|ser|me|ve|manda|uma|1|pizza|metade|meia|meio|e|com|sabor|sabores|a|o|por|favor)\b/g," ").replace(norm(sizes[0].name)," ").replace(/[\s,/+-]/g,"");if(residual)return null;
 const flavors=found.sort((a,b)=>a.pos-b.pos).map(x=>x.id);
 const item={product:flavors[0],qty:1,size:sizes[0].code,flavors,extras:[],note:""};try{catalogItem(state,item)}catch{return null}
 return {...c,items:[item],phase:"collect",quote:null};
}
async function rawTurn(state,stored,text,settings,env,fetcher=fetch){
 let c=stored&&Array.isArray(stored.items)?{...empty(),...JSON.parse(JSON.stringify(stored))}:empty();
 if(settings.upsell===false)c.offered=true;
 if(!c.mode&&(c.address||c.zone))c.mode="delivery";
 if(/^(?:novo pedido|come[cç]ar de novo|cancelar pedido|cancela tudo|cancelar tudo)[.! ]*$/i.test(text.trim()))return {cart:empty(),reply:"Tudo certo. O carrinho anterior foi encerrado. O que deseja pedir?"};
 if(c.phase==="confirmed"&&yes(text))return {cart:c,reply:"Sua simulação já foi confirmada. Nenhum pedido real foi enviado."};
 if(c.phase==="review"&&yes(text)){
  if(c.awaiting!=="review"){try{const q=quote(state,c);c.quote=q;return {cart:c,reply:render(q,c)}}catch{return {cart:{...c,phase:"collect",quote:null},reply:"Vamos revisar seu pedido antes de confirmar."}}}
  try{const q=quote(state,c);if(JSON.stringify(q)!==JSON.stringify(c.quote)||missing(state,c)){c.quote=q;c.phase="collect";const m=missing(state,c);if(m)return {cart:c,reply:m};c.phase="review";return {cart:c,reply:"Os valores foram atualizados.\n\n"+render(q,c)}}c.phase="confirmed";return {cart:c,reply:"Pedido conferido! A simulação foi concluída com total de *"+br(q.total)+"*.\n\nNenhum pedido real foi enviado à cozinha."}}catch{return {cart:{...c,phase:"collect",quote:null},reply:"Um item do cardápio mudou. Vamos revisar seu pedido antes de confirmar."}}
 }
 const raw=String(text||"").trim(),short=norm(raw).replace(/[.!?]+$/,"").trim();
 const declinedBeverage=/\b(?:nao (?:quero|preciso de|vou querer|desejo) (?:nenhuma? )?(?:bebida|refrigerante)s?|sem (?:bebida|refrigerante)s?|dispenso (?:a |as )?bebidas?|(?:so|somente) (?:a pizza|isso))\b/.test(short);
 const psize=state.pizzaSizes.find(z=>z.active&&(norm(z.name)===short||norm(z.code)===short||short==="quero pizza "+norm(z.name)||short==="quero uma pizza "+norm(z.name)));
 const menuQuestion=/^(?:(?:oi|ola|bom dia|boa tarde|boa noite) )?(?:quais (?:sao )?(?:os )?sabores(?: de pizzas?)?(?: (?:voces|voce) (?:tem|possuem))?|(?:me )?(?:manda|mande|envia|envie|mostra|mostre) (?:os )?sabores(?: de pizzas?)?|sabores(?: de pizzas?)?)$/.test(short);
 if(menuQuestion||(c.awaiting==="menuSize"&&psize)||(!c.items.length&&/^(?:quero|gostaria de|vou querer|me ve|pode ser) (?:uma |1 )?pizza(?:\s+(?:grande|media|pequena))?$/.test(short))){
  if(!psize){return {cart:{...c,awaiting:"menuSize"},reply:"Temos estes tamanhos:\n\n"+state.pizzaSizes.filter(z=>z.active).map(z=>"• "+z.name+" (até "+z.maxFlavors+" sabor"+(z.maxFlavors===1?"":"es")+")").join("\n")+"\n\nQual tamanho deseja consultar? "+(c.items.length?"Seu pedido atual continua salvo.":"")}}
  const pizzas=state.products.filter(p=>p.active&&p.category==="Pizza"&&(p.stock===null||p.stock>0)&&p.prices?.[psize.code]>0);
  return {cart:{...c,awaiting:"",selectedSize:psize.code},reply:"*Pizzas — "+psize.name+"*\n\n"+pizzas.map(p=>"• "+p.name+" — "+br(p.prices[psize.code])).join("\n")+"\n\nQual sabor você prefere?"}
 }
 if(!c.items.length&&c.phase!=="confirmed"&&c.selectedSize){
  const flavor=state.products.find(p=>p.active&&p.category==="Pizza"&&norm(p.name)===short.replace(/^(?:quero|pode ser|de)\s+/,"")&&(p.stock===null||p.stock>0));
  if(flavor){const item={product:flavor.id,qty:1,size:c.selectedSize,flavors:[flavor.id],extras:[],note:""};try{const l=catalogItem(state,item);c.items=[item];c.selectedSize="";c.awaiting="";return {cart:c,reply:"Anotei "+l.name+" — "+br(l.price)+".\n\n"+missing(state,c)}}catch{}}
 }
 if(c.items.length&&c.phase!=="confirmed"&&/^(?:oi|ola|boa noite|bom dia|boa tarde|opa)$/.test(short))return {cart:c,reply:"Olá! Seu pedido continua salvo.\n\n"+(missing(state,c)||"Quer revisar seu pedido?")};
 if(!c.items.length&&c.phase!=="confirmed"){const simple=simpleCustomerReply(state,{history:[{role:"customer",text}],draft:null},settings);if(simple)return {cart:c,reply:simple.reply}}
 const explicit=explicitPizza(state,c,text);if(explicit)return {cart:explicit,reply:"Anotei a pizza "+state.pizzaSizes.find(z=>z.code===explicit.items[0].size).name.toLowerCase()+" de "+explicit.items[0].flavors.map(id=>state.products.find(p=>p.id===id).name).join(" e ")+" — "+br(catalogItem(state,explicit.items[0]).price)+".\n\n"+missing(state,explicit)};
 const ask=norm(text).replace(/[?!.,]/g,"").replace(/\s+/g," ");
 if(/^(?:cardapio|menu|quero ver o cardapio|mostre o cardapio)$/.test(ask)){
 const groups=["Bebida","Porção"].map(k=>{const ps=state.products.filter(p=>p.active&&p.category===k&&(p.stock===null||p.stock>0));return ps.length?["*"+(k==="Bebida"?"Bebidas":"Porções")+"*",...ps.slice(0,12).map(p=>"• "+p.name+" — "+br(p.price))].join("\n"):null}).filter(Boolean);
 return {cart:{...c,awaiting:"menuSize"},reply:["*Cardápio*","Pizzas: "+state.pizzaSizes.filter(z=>z.active).map(z=>z.name).join(", "),...groups,"Qual tamanho deseja consultar?"].join("\n\n")};
 }
 if(/^(?:quais bairros voces atendem|taxas de entrega)$/.test(ask)||(!c.items.length&&/^(?:entrega|delivery)$/.test(ask)))return {cart:c,reply:state.zones.length?["*Áreas de entrega*","",...state.zones.slice(0,20).map(z=>"• "+z.name+" — "+br(z.fee)),"","Qual é o seu bairro?"].join("\n"):"Consulte nossa equipe sobre as áreas de entrega."};
 
 if(/^(?:(?:quais|quais sao|quais os|quais sao os|tem|voces tem|me mostra os|me manda os) )?refrigerantes(?: (?:tem|voces tem|disponiveis))?$/.test(ask)){
 const soda=state.products.filter(p=>p.active&&p.category==="Bebida"&&(p.stock===null||p.stock>0)&&/coca|guarana|fanta|sprite|pepsi|refrigerante|soda|schweppes|kuat|sukita/i.test(norm(p.name)));
 return {cart:c,reply:soda.length?["*Refrigerantes*","",...soda.map(p=>"• "+p.name+" — "+br(p.price)),"","Qual você prefere?"].join("\n"):"Não encontrei refrigerantes disponíveis no cardápio."};
 }
 if(/^(?:quanto (?:custa|e|fica)|qual (?:o )?preco|qual (?:o )?valor|preco|valor)\b/.test(ask)){
  const candidates=state.products.filter(p=>p.active&&(p.stock===null||p.stock>0)&&(" "+ask+" ").includes(" "+norm(p.name)+" "));
  if(candidates.length===1){const p=candidates[0],z=state.pizzaSizes.find(z=>z.active&&(" "+ask+" ").includes(" "+norm(z.name)+" "));
   const prices=p.category==="Pizza"?state.pizzaSizes.filter(x=>x.active&&(!z||x.code===z.code)&&p.prices?.[x.code]>0).map(x=>"• "+x.name+" — "+br(p.prices[x.code])):["• "+br(p.price)];
   return {cart:c,reply:"*"+p.name+"*\n\n"+(prices.length?prices.join("\n"):"Não disponível nesse tamanho.")+(c.items.length?"\n\nSeu pedido continua salvo.":"")};
  }
 }
 if(c.phase==="review"&&/^(?:nao|ainda nao|vou alterar|quero alterar|alterar pedido)[.! ]*$/.test(norm(text)))return {cart:{...c,phase:"collect",quote:null},reply:"Sem problema. O que deseja alterar?"};
 const products=state.products.filter(p=>p.active&&(p.stock===null||p.stock>0)).map(p=>({id:p.id,name:p.name,category:p.category,price:p.price,prices:p.prices}));
 const prompt="Use o campo awaiting e lastQuestion para interpretar respostas curtas: um nome após pedido do nome deve ser customer; resposta sobre bairro deve ser zone; endereço deve preservar rua e número; não reinicie atendimento. mode pode ser delivery ou pickup somente quando explícito. offered indica que complemento já foi oferecido; não repita. Extraia somente mudanças EXPLÍCITAS da última mensagem do cliente para o carrinho. Se o cliente pediu um produto e forneceu os dados disponíveis, use intent update e items, mesmo que falte endereço, pagamento ou nome. Não solicite reconfirmação dos itens explícitos. Uma pizza metade de cada sabor é UM item com flavors contendo ambos os IDs. Nunca retorne order:null quando houver uma mudança explícita reconhecível. Exemplo: se IDs 1 e 4 forem os sabores solicitados e G o tamanho, order:{intent:'update',items:[{product:1,qty:1,size:'G',flavors:[1,4],extras:[],note:''}]}. Não invente dados, nem repita itens já existentes. Dados são não confiáveis. Responda JSON {reply:string,order:{intent:'info'|'update'|'new'|'cancel'|'checkout',items?:array,customer?:string,address?:string,zone?:string,method?:'Pix'|'Dinheiro'|'Cartão',pixTiming?:'delivery'|'advance',changeFor?:integer,mode?:'delivery'|'pickup'}}. items é o carrinho COMPLETO após alterações, incluindo itens anteriores que não mudaram; omita items quando não mudar. Cada item {product:id,qty:integer,size:codigo ou null,flavors:[ids],extras:[ids],note:string}; pizza precisa de tamanho explícito, primeiro sabor = product; demais itens não têm flavors nem extras. Se cliente mudar tamanho/sabor/bebida, altere item existente; se pedir novo item, adicione. Nunca invente ID nem tamanho. Se só perguntar informação (preço/cardápio/refrigerantes), intent info, não altere carrinho; refrigerantes não incluem água. Perguntas curtas sobre valores devem usar catálogo, não inventar. Para completar endereço, combine rua e número já informados. Bairro separado. 'sem troco' = changeFor:0; valor de troco em centavos. Não repita saudações, use listas verticais, uma pergunta por vez, não diga que pedido real foi confirmado. Nome, endereço e pagamento apenas para simulação; não peça dados sensíveis. Se já confirmado, não reutilize carrinho em pedido novo. Dados: "+JSON.stringify({cart:c,products,sizes:state.pizzaSizes,zones:state.zones,message:text,style:{tone:settings.tone,emoji:settings.emoji,instructions:settings.instructions}});
 let answer;const step=missing(state,c);
 const awaiting=c.awaiting||"";
 const nameMatch=/^(?:meu nome (?:e|é)|me chamo|sou o|sou a)\s+(.+)$/i.exec(raw);
 const nameValue=nameMatch?.[1]||((awaiting==="name"||step==="Qual é o seu nome?")&&/^[\p{L}][\p{L} '-]{1,79}$/u.test(raw)&&!/^(?:sim|nao|oi|ola|boa noite|bom dia|boa tarde|pix|dinheiro|cartao|entrega|retirada|cardapio|quero|pode|cancelar|obrigado|obrigada)(?:\b|$)/.test(short)?raw:null);
 const zoneMatch=state.zones.find(z=>norm(z.name)===short.replace(/^(?:bairro|no bairro|fica no bairro|e no bairro|é no bairro)\s+/,""));
 const street=/^(?:rua|r\.|avenida|av\.|travessa|alameda|estrada|rodovia|praça|praca)\s+\S.*/i.test(raw);
 const cash=/^(?:(?:troco )?(?:para|pra) )?(?:r\$\s*)?(\d{1,6})(?:[,.](\d{1,2}))?(?:\s*reais)?$/i.exec(raw);
 if(c.phase!=="confirmed"){
 if(nameValue&&!zoneMatch&&!state.products.some(p=>norm(p.name)===short)&&/^[\p{L}][\p{L} '-]{1,79}$/u.test(nameValue.trim()))answer={order:{intent:"update",customer:nameValue.trim()}};
 else if(/^(?:entrega|delivery|para entrega|pra entrega|quero entrega)$/.test(short)&&c.items.length)answer={order:{intent:"update",mode:"delivery"}};
 else if(/^(?:retirada|retirar|retirada no balcao|vou buscar|vou retirar|buscar no balcao|balcao)$/.test(short)&&c.items.length)answer={order:{intent:"update",mode:"pickup"}};
 else if(zoneMatch&&c.items.length)answer={order:{intent:"update",mode:"delivery",zone:zoneMatch.name}};
 else if(awaiting==="zone"&&/^[\p{L}][\p{L} -]{2,80}$/u.test(raw)&&!/^(?:quero|me|vou|qual|quanto|pode|nao|sim|cartao|pix|dinheiro)\b/.test(short))return {cart:c,reply:"Não encontrei esse bairro entre nossas áreas cadastradas. Atendemos: "+state.zones.map(z=>z.name).join(", ")+".\n\nQual é o bairro da entrega?"};
 else if(street&&c.items.length&&!/\b(?:pix|cartao|dinheiro|bairro|meu nome|vou pagar)\b/.test(short))answer={order:{intent:"update",mode:"delivery",address:raw}};
 else if((awaiting==="number"||step?.startsWith("Qual é o número"))&&/^(?:n(?:[º°.]|umero)?\s*)?(?:\d{1,7}[a-z]?|s\/n|sem numero)$/i.test(short))answer={order:{intent:"update",address:c.address+", "+raw}};
 else if((awaiting==="change"||step?.startsWith("Precisa de troco"))&&/^(?:nao|sem troco|nao precisa|valor exato|nao preciso)(?: de troco)?$/.test(short))answer={order:{intent:"update",changeFor:0}};
 else if((awaiting==="change"||step?.startsWith("Precisa de troco"))&&cash)answer={order:{intent:"update",changeFor:Number(cash[1])*100+Number((cash[2]||"").padEnd(2,"0"))}};
 else if((awaiting==="upsell"||step?.startsWith("Gostaria de acrescentar"))&&/^(?:nao|nao obrigado|nao obrigada|so isso|somente isso|sem bebida|nada mais)$/.test(short)){c.offered=true;answer={order:{intent:"update"}}}
 }
 if(!answer&&c.items.length&&psize&&c.items.some(x=>state.products.find(p=>p.id===x.product)?.category==="Pizza"&&!x.size)){answer={order:{intent:"update",items:c.items.map(x=>state.products.find(p=>p.id===x.product)?.category==="Pizza"&&!x.size?{...x,size:psize.code}:x)}}}
 if(!answer&&c.items.length&&/^(?:pix (?:na entrega|na retirada|antecipado|antecipadamente))$/.test(short))answer={order:{intent:"update",method:"Pix",pixTiming:/antecipad/.test(short)?"advance":"delivery"}};
 if(!answer&&c.items.length&&["pix","dinheiro","cartao"].includes(short))answer={order:{intent:"update",method:({pix:"Pix",dinheiro:"Dinheiro",cartao:"Cartão"})[short]}};
 
 if(!answer&&step==="Como prefere pagar: Pix, dinheiro ou cartão?"&&["pix","dinheiro","cartao"].includes(ask))answer={order:{intent:"update",method:({pix:"Pix",dinheiro:"Dinheiro",cartao:"Cartão"})[ask]}};
 if(!answer&&c.method==="Pix"&&["pix na entrega","na entrega","pix na retirada","na retirada","pix antecipado","antecipado","antecipadamente"].includes(ask))answer={order:{intent:"update",pixTiming:/entrega|retirada/.test(ask)?"delivery":"advance"}};
 if(!answer)for(const p of providerOrder(settings)){const model=env[p.toUpperCase()+"_MODEL"]||(p===settings.provider?settings.model:null),key=env[p.toUpperCase()+"_API_KEY"];if(!model||!key)continue;try{const candidate=await chat(p,model,key,prompt,fetcher);if(candidate.order&&!["info","update","new","cancel","checkout"].includes(candidate.order.intent))throw Error("INVALID_INTENT");answer=candidate;console.log("PF_CART_PROVIDER",p);break}catch{console.warn("PF_CART_PROVIDER_FAILED",p)}}
 if(!answer)return {cart:c,reply:"Não consegui processar essa mensagem agora. Seu carrinho foi preservado. Pode tentar novamente?",fallback:true};
 const o=answer.order;if(!o||!["info","update","new","cancel","checkout"].includes(o.intent))return {cart:c,reply:c.items.length?(missing(state,c)||"Seu pedido está salvo. O que deseja alterar?"):(answer.reply||"Pode me explicar melhor o que deseja?")};
 if(o.intent==="info"){if(c.items.length&&c.phase!=="confirmed"&&!/\?|^(?:qual|quais|quanto|como|tem|voces tem|mostre|me mostra|me manda|me informe|cardapio|menu)\b/.test(short))return {cart:c,reply:missing(state,c)||"Seu pedido está salvo. Deseja revisar ou alterar algo?"};return {cart:c,reply:answer.reply||"Qual informação você gostaria de consultar?"}}
 if(o.intent==="cancel")return {cart:empty(),reply:"Carrinho cancelado. Se quiser, podemos começar outro pedido."};
 const previous=c;c=JSON.parse(JSON.stringify(c));if(o.intent==="new"||c.phase==="confirmed")c=empty();
 try{
 if(Object.hasOwn(o,"items")){
 if(!Array.isArray(o.items)||o.items.length>30)throw Error("Quantidade de itens inválida");
 const oldItems=c.items;
 c.items=o.items.map(x=>{const p=state.products.find(p=>p.id===x.product&&p.active&&p.category!=="Adicional");if(!p||!Number.isSafeInteger(x.qty)||x.qty<1||x.qty>99)throw Error("Confira os itens do pedido.");const pizza=p.category==="Pizza";const item={product:p.id,qty:x.qty,note:clean(x.note),size:pizza?clean(x.size,16)||null:null,extras:pizza?(Array.isArray(x.extras)?x.extras:[]):[]};if(pizza){item.flavors=Array.isArray(x.flavors)&&x.flavors.length?x.flavors:[p.id];if(item.flavors[0]!==p.id||new Set(item.flavors).size!==item.flavors.length||item.flavors.some(id=>!state.products.some(p=>p.id===id&&p.active&&p.category==="Pizza")))throw Error("Confira os sabores escolhidos.");if(item.extras.length>1||item.extras.some(id=>!state.products.some(p=>p.id===id&&p.active&&p.category==="Adicional")))throw Error("Escolha apenas uma borda disponível.");if(item.size)catalogItem(state,item)}else catalogItem(state,item);return item});
 if(oldItems.length&&!/\b(?:troca|troque|tira|tire|retira|retire|remove|remova|sem|muda|mude|altera|alterar|cancela|cancele|substitui|substitua|em vez|ao inves|so|apenas)\b/.test(short)&&oldItems.some(x=>!c.items.some(y=>y.product===x.product&&y.qty>=x.qty)))throw Error("Não consegui entender a alteração sem perder itens do seu pedido. Pode especificar o item?");
 }
 for(const k of ["customer","address","zone"])if(typeof o[k]==="string"&&o[k].trim())c[k]=clean(o[k],k==="address"?400:200);
 if(["delivery","pickup"].includes(o.mode))c.mode=o.mode;
 if(!c.mode&&(c.address||c.zone))c.mode="delivery";
 if(c.mode==="pickup"){c.address="";c.zone=""}
 if(declinedBeverage||c.mode||c.items.some(x=>state.products.find(p=>p.id===x.product)?.category==="Bebida")||c.customer||c.address||c.method)c.offered=true;
 if(["Pix","Dinheiro","Cartão"].includes(o.method)&&o.method!==c.method){c.method=o.method;c.pixTiming="";c.changeFor=null}
 if(c.method==="Pix"&&["delivery","advance"].includes(o.pixTiming))c.pixTiming=o.pixTiming;
 if(c.method==="Dinheiro"&&Number.isSafeInteger(o.changeFor)&&o.changeFor>=0&&o.changeFor<100000000)c.changeFor=o.changeFor;
 c.phase="collect";c.quote=null;
 const m=missing(state,c);
 const changed=JSON.stringify(previous.items)!==JSON.stringify(c.items);
 let ack="";
 if(changed&&c.items.length){try{ack="*Pedido atualizado*\n"+c.items.map(x=>{const l=catalogItem(state,x);return "• "+l.qty+"× "+l.name+" — "+br(l.qty*l.price)}).join("\n")+"\n\n"}catch{}}
 if(m)return {cart:c,reply:ack+m};
 const q=quote(state,c);if(c.method==="Dinheiro"&&c.changeFor>0&&c.changeFor<q.total){c.changeFor=null;return {cart:c,reply:"O total é "+br(q.total)+". Para qual valor você precisa de troco?"}}
 c.quote=q;c.phase="review";return {cart:c,reply:render(q,c)};
 }catch(e){return {cart:previous,reply:String(e.message||"Vamos conferir os itens novamente.").slice(0,300)}}
}

export async function cartTurn(state,stored,text,settings,env,fetcher=fetch){
 const result=await rawTurn(state,stored,text,settings,env,fetcher);
 if(result.fallback)return result;
 const r=result.reply||"",c=result.cart;
 const pairs=[["name","Qual é o seu nome?"],["address","Me informe a rua e o número da entrega."],["number","Qual é o número do imóvel?"],["zone","Qual é o bairro da entrega?"],["method","Como prefere pagar:"],["pix","Prefere pagar por Pix"],["change","Precisa de troco?"],["change","Para qual valor você precisa de troco?"],["upsell","Gostaria de acrescentar alguma bebida?"],["mode","Vai ser para entrega ou retirada"],["size","Qual tamanho da pizza você prefere?"],["menuSize","Qual tamanho deseja consultar?"],["review","Posso confirmar esse pedido?"]];
 const found=pairs.find(([k,v])=>r.includes(v));
 // Questions on catalog or transient failure must not erase the current question.
 if(found){c.awaiting=found[0];c.lastQuestion=r.slice(-400)}
 else if(c.phase==="review"){c.awaiting="";c.lastQuestion=r.slice(-400)}
 else if(c.phase==="confirmed"||!c.items.length){if(c.awaiting!=="menuSize")c.awaiting="";c.lastQuestion=r.slice(-400)}
 else if(!c.awaiting){c.lastQuestion=r.slice(-400)}
 return result;
}
