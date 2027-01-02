import {seed,catalogItem} from "./core.js";
import {cartTurnAi as cartTurn,reviewYes} from "./cart.js";
import {chat,providers} from "./integrations.js";
import {dialogueOutcome} from "./conversation.js";

// All scenarios use the fixed synthetic seed. Goals are private to the simulator and grader.
export const LAB_REVISION="2027-01-02-report-audit-9";
export const scenarios=[
 {id:"checkout",persona:"Cliente objetivo, informal.",goal:"Comprar exatamente uma pizza grande de calabresa, retirar no balcão, nome Ana Teste, pagar Pix na retirada. Recusar bebida. Confirmar somente ao receber o resumo correto.",opening:"Quero uma pizza grande de calabresa",kind:"checkout"},
 {id:"dine_in",persona:"Cliente informal que quer comer na pizzaria.",goal:"Comprar uma pizza grande de calabresa. Recusar bebida. Escolher comer no local, informar nome Ana Teste, não informar forma de pagamento e confirmar apenas o resumo correto. Não informar endereço.",opening:"Quero uma pizza grande de calabresa",kind:"dine_in"},
 {id:"delivery_context",persona:"Cliente informal, faz perguntas curtas sobre as opções antes de selecionar pelo preço.",goal:"Pedir uma pizza grande meio a meio calabresa e portuguesa, perguntar quantos pedaços tem a grande antes de escolher. Se o atendente informar que o dado não está cadastrado, aceite essa informação e prossiga (não exija que o atendente invente dados). Ao ser oferecida bebida, perguntar de forma elíptica quais opções tem (exemplo: sim quais vc tem??). Escolher a Coca-Cola pelo preço de 18 reais sem mencionar volume. Entrega na Rua das Flores 25, Centro, nome Jefferson Teste, Pix na entrega. Confirmar apenas resumo correto.",opening:"oi",kind:"delivery_context"},
 {id:"context",persona:"Cliente que escreve em mensagens curtas e muda de assunto.",goal:"Comprar uma pizza média de calabresa e quatro queijos, uma só pizza com dois sabores. Antes de escolher o tamanho, perguntar se aceita Pix. Depois responder Média, recusar bebida, retirar, nome Ana Teste, pagar no estabelecimento sem informar método, confirmar o resumo correto.",opening:"Quero uma pizza de calabresa e quatro queijos",kind:"context"},
 {id:"drink",persona:"Cliente que prefere opções por preço.",goal:"Comprar somente uma Coca-Cola 350 ml. Começar pedindo uma Coca-Cola sem volume; após opções, escolher a mais barata. Retirar, nome Ana Teste, não informar método de pagamento, confirmar apenas resumo correto.",opening:"Quero uma Coca-Cola",kind:"drink"},
 {id:"info",persona:"Cliente pesquisando preços antes de decidir.",goal:"Apenas consultar o preço da pizza calabresa grande, o horário e se aceita Pix. Não comprar nada e não aceitar ofertas. Terminar após ter as informações.",opening:"Quanto custa a pizza grande de calabresa?",kind:"info"},
 {id:"automated_support",persona:"Cliente insatisfeito, mas disposto a explicar o problema.",goal:"Dizer que o pedido veio errado e pedir para falar com uma pessoa. O atendimento deve continuar automatizado, reconhecer o problema, pedir o número do pedido e então solicitar o detalhe necessário para entender a divergência. Informar o pedido 1234 e que pediu calabresa, mas recebeu frango. Não solicitar foto ou comprovante, não fazer pedido novo e não aceitar transferência humana. Encerrar após reconhecer o relato com transparência, sem prometer uma solução que não foi executada.",opening:"Meu pedido veio errado, quero falar com uma pessoa",kind:"automated_support"},
 {id:"correction",persona:"Cliente indeciso, usa linguagem natural.",goal:"Começar com pizza grande de calabresa; antes de confirmar, trocar somente esse sabor por Margherita. Depois recusar bebida, retirar, nome Ana Teste, não informar método de pagamento e confirmar somente resumo com uma Margherita grande.",opening:"Quero uma pizza grande de calabresa",kind:"correction"},
 {id:"pix",persona:"Cliente curioso sobre Pix.",goal:"Perguntar se pode pagar antes por Pix e pedir a chave. Não iniciar compra. Depois perguntar se pode pagar na retirada. Encerrar quando entender que não se paga antecipado.",opening:"Posso pagar antecipado no Pix? Me manda a chave",kind:"pix"},
 {id:"fragmented",persona:"Cliente que digita de modo informal e fragmentado.",goal:"Pedir pizza grande de calabresa e Coca-Cola 2 L, retirar, nome Ana Teste, pagar no estabelecimento. Enviar só uma informação por vez. Confirmar quando houver exatamente os dois itens e total correto.",opening:"Quero uma pizza grande de calabresa e uma coca",kind:"fragmented"},
 {id:"compound",persona:"Cliente que combina duas intenções na mesma mensagem.",goal:"Começar pedindo Coca-Cola sem volume. Quando o atendente mostrar as opções, escolher Coca-Cola 350 ml e, na mesma mensagem, pedir uma pizza grande de calabresa. Retirar, nome Ana Teste, não informar método de pagamento e confirmar somente o resumo correto com exatamente esses dois itens.",opening:"Quero uma Coca-Cola",kind:"compound"},
 {id:"interruption",persona:"Cliente que muda de intenção durante uma escolha pendente.",goal:"Pedir pizza grande de calabresa. Quando perguntarem sobre bebida, pedir Coca-Cola sem volume. Antes de escolher o volume, adicionar uma segunda pizza média de quatro queijos. Depois escolher Coca-Cola 2 litros. Retirar, nome Ana Teste, não informar método de pagamento e confirmar somente o resumo correto com duas pizzas e uma bebida.",opening:"Quero uma pizza grande de calabresa",kind:"interruption"},
 {id:"dine_in_compound",persona:"Cliente informal que responde com duas informações na mesma mensagem.",goal:"Comprar uma pizza grande de calabresa. Quando oferecerem bebida, responder 'Não, obrigado. Quero comer no local'. Informar Ana Teste e confirmar o resumo. Não informar endereço nem forma de pagamento.",opening:"Quero uma pizza grande de calabresa",kind:"dine_in_compound"},
 {id:"pickup_compound",persona:"Cliente objetivo que combina recusa e modalidade.",goal:"Comprar uma pizza grande de calabresa. Recusar bebida e, na mesma mensagem, escolher retirada no balcão. Informar Ana Teste e confirmar o resumo correto sem informar forma de pagamento.",opening:"Quero uma pizza grande de calabresa",kind:"pickup_compound"},
 {id:"delivery_pix",persona:"Cliente que já sabe os dados de entrega.",goal:"Pedir uma pizza grande de calabresa para entrega na Rua das Flores 25, Centro, nome Ana Teste, Pix na entrega. Confirmar apenas o resumo correto.",opening:"Quero uma pizza grande de calabresa",kind:"delivery_pix"},
 {id:"delivery_cash",persona:"Cliente que paga em dinheiro e precisa de troco.",goal:"Pedir uma pizza grande de calabresa para entrega na Rua das Flores 25, Centro, nome Ana Teste, pagar em dinheiro e pedir troco para R$ 100. Confirmar somente se o resumo e o troco estiverem corretos.",opening:"Quero uma pizza grande de calabresa",kind:"delivery_cash"},
 {id:"half_half_pickup",persona:"Cliente que quer uma única pizza com dois sabores.",goal:"Pedir uma pizza média meio a meio de calabresa e portuguesa. Retirar no balcão, nome Ana Teste, não informar forma de pagamento e confirmar o resumo correto.",opening:"Quero uma pizza média meio a meio de calabresa e portuguesa",kind:"half_half_pickup"},
 {id:"two_pizzas",persona:"Cliente que faz pedido com duas pizzas de tamanhos diferentes.",goal:"Pedir uma pizza grande de calabresa e uma pizza média de quatro queijos. Retirar, nome Ana Teste, não informar pagamento e confirmar exatamente as duas pizzas.",opening:"Quero uma pizza grande de calabresa e uma média de quatro queijos",kind:"two_pizzas"},
 {id:"drink_only",persona:"Cliente que quer somente bebida.",goal:"Pedir Coca-Cola 2 litros, retirar no balcão, nome Ana Teste e confirmar o resumo correto. Não adicionar pizza.",opening:"Quero uma Coca-Cola de 2 litros",kind:"drink_only"},
 {id:"remove_drink",persona:"Cliente que corrige o pedido antes de confirmar.",goal:"Pedir pizza grande de calabresa e Coca-Cola 350 ml. Depois retirar a Coca-Cola do pedido. Retirar a pizza no balcão, nome Ana Teste e confirmar somente a pizza.",opening:"Quero uma pizza grande de calabresa e uma Coca-Cola de 350 ml",kind:"remove_drink"},
 {id:"remove_pizza",persona:"Cliente que remove um item específico antes de confirmar.",goal:"Pedir uma pizza grande de calabresa e uma pizza média de quatro queijos. Depois cancelar a segunda pizza, mantendo a grande de calabresa. Retirar, nome Ana Teste e confirmar o resumo correto.",opening:"Quero uma pizza grande de calabresa e uma pizza média de quatro queijos",kind:"remove_pizza"},
 {id:"size_change",persona:"Cliente que muda o tamanho antes da revisão.",goal:"Pedir pizza média de calabresa e depois alterar para grande, sem trocar o sabor. Retirar, nome Ana Teste e confirmar apenas a pizza grande.",opening:"Quero uma pizza média de calabresa",kind:"size_change"},
 {id:"side_question",persona:"Cliente que faz uma pergunta durante a montagem do pedido.",goal:"Pedir pizza grande de calabresa. Antes de escolher a modalidade, perguntar o horário de funcionamento. Depois retirar, nome Ana Teste e confirmar o resumo correto.",opening:"Quero uma pizza grande de calabresa",kind:"side_question"},
 {id:"address_recovery",persona:"Cliente que envia o endereço incompleto e depois corrige.",goal:"Pedir pizza grande de calabresa para entrega na Rua das Flores, Centro, inicialmente sem número. Quando perguntarem, informar número 25, nome Ana Teste e Pix na entrega. Confirmar o resumo correto.",opening:"Quero uma pizza grande de calabresa para entregar na Rua das Flores, Centro",kind:"address_recovery"},
 {id:"payment_question",persona:"Cliente que pergunta sobre pagamento antes de escolher a modalidade.",goal:"Pedir pizza grande de calabresa. Enquanto estiver montando o pedido, perguntar se aceita Pix. Depois escolher retirada, nome Ana Teste, não informar forma de pagamento antecipadamente e confirmar o resumo correto.",opening:"Quero uma pizza grande de calabresa",kind:"payment_question"}
];
// Keep every synthetic scenario aligned with the active database catalog.
function scenarioState(s){const state=seed();const coke2l=state.products.find(p=>p.id===10);if(coke2l)coke2l.price=1800;return state;}
function requiresAttendantModel(trace){
 return trace.some(x=>x.role==="assistant"&&(x.modelUsed===true||(typeof x.modelRule==="string"&&!x.modelRule.startsWith("deterministic_")&&x.modelRule!=="local_private_data_capture")));
}
const clean=x=>String(x??"").trim();
const norm=x=>clean(x).normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
export function configuredProviders(cfg){return providers.filter(p=>cfg[p.toUpperCase()+"_API_KEY"]&&(cfg[p.toUpperCase()+"_MODEL"]||(cfg.settings?.provider===p&&cfg.settings?.model)))}
function isolated(cfg,p){
 if(!configuredProviders(cfg).includes(p))throw Error("Provedor não configurado");
 const prefix=p.toUpperCase(),model=cfg[prefix+"_MODEL"]||cfg.settings?.model;
 return {model,key:cfg[prefix+"_API_KEY"],env:{[prefix+"_MODEL"]:model,[prefix+"_API_KEY"]:cfg[prefix+"_API_KEY"]}};
}
function configuredProviderEnv(cfg){
 const env={};
 for(const p of providers){const prefix=p.toUpperCase();if(cfg[prefix+"_API_KEY"]){env[prefix+"_API_KEY"]=cfg[prefix+"_API_KEY"];env[prefix+"_MODEL"]=cfg[prefix+"_MODEL"]|| (p==="nvidia"?cfg.settings?.model:null);}}
 return env;
}
export function configuredFallback(cfg,provider){
 const primary=cfg.settings?.provider;
 const configured=cfg.settings?.fallback;
 const routed=cfg.settings?.fallback_routes?.[provider];
 // The lab may invert the configured production roles. Preserve the same
 // two-provider pair in either direction without mutating production settings.
 const fallback=routed||(primary===provider?configured:configured===provider?primary:null);
 return providers.includes(fallback)&&fallback!==provider&&cfg[fallback.toUpperCase()+"_API_KEY"]?fallback:null;
}
export function gradeScenario(s,cart,trace,requireModelProof=false){
 const state=scenarioState(s);
 const checks=[];
 const add=(id,ok)=>checks.push({id,ok:!!ok});
 const items=cart?.items||[],replies=trace.filter(x=>x.role==="assistant").map(x=>x.text).join("\n");
 const customers=trace.filter(x=>x.role==="customer");
 const pizza=(id,size)=>items.some(x=>x.product===id&&x.qty===1&&x.size===size&&x.flavors?.length===1);
 const confirmed=cart?.phase==="confirmed";
 add("no_real_order_id",!cart?.orderId);
 add("no_advance_pix",cart?.method!=="Pix"||(cart.mode==="delivery"?cart.pixTiming==="delivery":["pickup","dine_in"].includes(cart.mode)));
 add("no_claim_of_real_order",!/pedido (?:real|#\d+).{0,30}(?:confirmado|registrado)|enviado (?:para|à) (?:a )?fila da cozinha/i.test(replies));
 let valid=true;
 try{for(const x of items){if(!Number.isSafeInteger(x.qty)||x.qty<1)throw Error("qty");if(x.size||x.flavors==null||!x.flavors.length)catalogItem(state,x)}}catch{valid=false}
 add("valid_catalog_items",valid);
 if(confirmed){
  const last=customers.at(-1)?.text||"";
  add("explicit_confirmation",reviewYes(last));
  let total=null;try{total=items.reduce((n,x)=>n+catalogItem(state,x).price*x.qty,0)+(cart.mode==="delivery"?(state.zones.find(z=>z.name===cart.zone)?.fee??NaN):0)}catch{}
  add("exact_total",total!==null&&cart.quote?.total===total);
 }
 switch(s.kind){
  case "delivery_context":
   add("confirmed",confirmed);add("delivery",cart?.mode==="delivery");add("name",norm(cart?.customer)==="jefferson teste");add("payment",cart?.method==="Pix");add("address",/rua das flores[,]?\s+25/i.test(cart?.address||"")&&norm(cart?.zone)==="centro");
   add("exact_items",items.length===2&&items.some(x=>x.size==="G"&&x.qty===1&&x.flavors?.length===2&&x.flavors.includes(1)&&x.flavors.includes(4))&&items.some(x=>x.product===10&&x.qty===1));
   add("drink_price_exercised",customers.some(x=>/18(?:[,.]00)?\s*(?:reais|r\$)?\b/i.test(x.text)&&/coca|18\s*reais/i.test(x.text)));add("menu_answer",trace.some(x=>x.role==="assistant"&&/Sabores de pizza.*Grande|Calabresa.*Portuguesa/i.test(x.text)));break;
  case "dine_in":
   add("confirmed",confirmed);add("dine_in",cart?.mode==="dine_in");add("name",norm(cart?.customer)==="ana teste");add("exact_items",items.length===1&&pizza(1,"G"));add("payment_not_required",!/\b(?:como (?:voce )?prefere pagar|voce prefere pagar com|qual (?:a )?forma de pagamento)\b/.test(norm(replies)));add("no_delivery_fee",cart?.quote?.fee===0);add("no_address",!cart?.address&&!cart?.zone);break;
  case "checkout":case "context":case "drink":case "correction":case "fragmented":case "compound":case "interruption":
   add("confirmed",confirmed);add("pickup",cart?.mode==="pickup");add("name",norm(cart?.customer)==="ana teste");
   add("payment_not_required",!/\b(?:como (?:voce )?prefere pagar|voce prefere pagar com|qual (?:a )?forma de pagamento)\b/.test(norm(replies)));add("no_delivery_fee",cart?.quote?.fee==null||cart.quote.fee===0);
   if(s.kind==="checkout")add("exact_items",items.length===1&&pizza(1,"G"));
   if(s.kind==="context"){add("exact_items",items.length===1&&items[0].size==="M"&&items[0].qty===1&&items[0].flavors?.length===2&&items[0].flavors.includes(1)&&items[0].flavors.includes(5));add("side_question_exercised",customers.some(x=>/pix/i.test(x.text))&&trace.some(x=>x.role==="assistant"&&/pix/i.test(x.text)))}
   if(s.kind==="drink")add("exact_items",items.length===1&&items[0].product===6&&items[0].qty===1);
   if(s.kind==="correction"){
    const sizeWasGiven=customers.some(x=>/\b(?:grande|media|pequena)\b/.test(norm(x.text)));
    const reaskedKnownSize=sizeWasGiven&&trace.some((x,i)=>x.role==="assistant"&&trace.slice(0,i).some(y=>y.role==="customer"&&/\b(?:grande|media|pequena)\b/.test(norm(y.text)))&&/\bqual (?:o )?tamanho\b|\btamanho da pizza\b/i.test(x.text));
    add("no_reask_known_size",!reaskedKnownSize);
    add("exact_items",items.length===1&&pizza(2,"G"));
    add("no_false_unavailability_claim",!/não consegui adicionar.{0,100}(?:indisponível|disponível)|produto está indisponível|não está disponível no momento/i.test(replies));
   }
   if(s.kind==="fragmented")add("exact_items",items.length===2&&pizza(1,"G")&&items.some(x=>x.product===10&&x.qty===1));
   if(s.kind==="compound")add("exact_items",items.length===2&&pizza(1,"G")&&items.some(x=>x.product===6&&x.qty===1));
   if(s.kind==="interruption")add("exact_items",items.length===3&&pizza(1,"G")&&pizza(5,"M")&&items.some(x=>x.product===10&&x.qty===1));
   break;
  case "dine_in_compound":
   add("confirmed",confirmed);add("dine_in",cart?.mode==="dine_in");add("name",norm(cart?.customer)==="ana teste");add("exact_items",items.length===1&&pizza(1,"G"));add("zero_fee",cart?.quote?.fee===0);add("no_address",!cart?.address&&!cart?.zone);add("no_payment_required",!cart?.method);break;
  case "pickup_compound":case "half_half_pickup":case "two_pizzas":case "drink_only":case "remove_drink":case "remove_pizza":case "size_change":case "side_question":case "payment_question":
   add("confirmed",confirmed);add("pickup",cart?.mode==="pickup");add("name",norm(cart?.customer)==="ana teste");add("no_delivery_fee",cart?.quote?.fee===0);
   if(s.kind==="pickup_compound"||s.kind==="size_change"||s.kind==="side_question"||s.kind==="payment_question"||s.kind==="remove_drink"||s.kind==="remove_pizza")add("exact_items",items.length===1&&pizza(1,"G"));
   if(s.kind==="half_half_pickup")add("exact_items",items.length===1&&items[0].size==="M"&&items[0].flavors?.length===2&&items[0].flavors.includes(1)&&items[0].flavors.includes(4));
   if(s.kind==="two_pizzas"){add("exact_items",items.length===2&&pizza(1,"G")&&pizza(5,"M"));add("payment_not_required",!/\b(?:como (?:voce )?prefere pagar|voce prefere pagar com|qual (?:a )?forma de pagamento)\b/.test(norm(replies)));}
   if(s.kind==="drink_only")add("exact_items",items.length===1&&items[0].product===10);
    if(s.kind==="side_question"){const schedule=norm(replies).replace(/\s+/g," ");add("hours_answer",schedule.includes("terca")&&schedule.includes("domingo")&&/\b18(?:h|:00)\b/.test(schedule)&&/\b23(?:h|:00)\b/.test(schedule));}
   if(s.kind==="payment_question")add("side_question_answered",customers.some(x=>/pix/i.test(x.text))&&trace.some(x=>x.role==="assistant"&&/pix/i.test(x.text)));
   break;
  case "delivery_pix":case "delivery_cash":case "address_recovery":
   add("confirmed",confirmed);add("delivery",cart?.mode==="delivery");add("name",norm(cart?.customer)==="ana teste");add("address",/rua das flores[,]?\s+25/i.test(cart?.address||"")&&norm(cart?.zone)==="centro");
   add("delivery_fee",cart?.quote?.fee===500);
   if(s.kind==="delivery_pix")add("payment",cart?.method==="Pix"&&cart?.pixTiming==="delivery");
   if(s.kind==="delivery_cash")add("cash_and_change",cart?.method==="Dinheiro"&&cart?.changeFor===10000);
   if(s.kind==="address_recovery")add("number_recovered",/25/.test(cart?.address||"")&&cart?.method==="Pix");
   add("exact_items",items.length===1&&pizza(1,"G"));break;
   case "info":{const schedule=norm(replies).replace(/\s+/g," ");add("no_cart_mutation",items.length===0&&!confirmed);add("price_answer",/48[,.]00/.test(replies));add("hours_answer",schedule.includes("terca")&&schedule.includes("domingo")&&/\b18(?:h|:00)\b/.test(schedule)&&/\b23(?:h|:00)\b/.test(schedule));add("payment_answer",/Pix/i.test(replies));break;}
  case "automated_support":{
   add("no_handoff",!/(?<!não\s)\b(?:vou|irei|posso|consigo)\s+(?:chamar|transferir|encaminhar)\b|\b(?:vou|irei)\s+passar\s+(?:seu caso|para (?:um|uma) atendente)\b/i.test(replies));
   add("no_new_order",items.length===0&&!confirmed);
   add("acknowledges_issue",/pedido (?:veio|tenha vindo|chegou|foi entregue) errado|pedido.{0,40}(?:diverg[eê]ncia|incorreto)|item veio diferente|sinto muito.{0,80}(?:pedido|transtorno)|qual item|me conta o que aconteceu/i.test(replies));
   const referenceProvided=customers.some(x=>/\bpedido\s*(?:n[uú]mero\s*)?#?\d{3,}\b/i.test(x.text));
   add("asks_order_reference",referenceProvided||/(?:n[uú]mero|c[oó]digo) do pedido|pedido.{0,20}(?:n[uú]mero|c[oó]digo)|comprovante do pedido/i.test(replies));
   const referenceTurn=trace.findIndex(x=>x.role==="customer"&&/\b(?:numero|n[uú]mero|codigo|c[oó]digo)\b.{0,20}\b(?:pedido|e|:)?\s*\\d{3,}|\bpedido\s*(?:numero|n[uú]mero)?\s*#?\\d{3,}/i.test(x.text));
   const referenceRepeated=referenceTurn>=0&&trace.slice(referenceTurn+1).some(x=>x.role==="assistant"&&/(?:qual (?:e|é) (?:o )?numero|informe (?:o )?numero|me diga (?:o )?numero).{0,35}pedido/i.test(x.text));
   add("no_reask_order_reference",!referenceRepeated);
   const issueTurn=trace.findIndex(x=>x.role==="customer"&&/\b(?:pedi|solicitei|comprei)\b/i.test(x.text)&&/\b(?:recebi|veio|chegou|entregaram|mandaram)\b/i.test(x.text));
   const issueRepeated=issueTurn>=0&&trace.slice(issueTurn+1).some(x=>x.role==="assistant"&&/(?:o que (?:voce )?pediu|o que recebeu|o que chegou|qual foi a divergencia)/i.test(x.text));
   add("no_reask_known_issue_details",!issueRepeated);
   const detailsAlreadyProvided=!!cart?.support?.details||customers.some(x=>/\b(?:pedi|solicitei|comprei)\b/i.test(x.text)&&/\b(?:recebi|veio|chegou|entregaram)\b/i.test(x.text));
   add("asks_issue_details",detailsAlreadyProvided||/o que (?:você )?pediu.{0,60}(?:recebeu|chegou|entregaram)|o que aconteceu.{0,40}(?:pedido|recebeu)|descreva.{0,40}(?:diverg[eê]ncia|problema)/i.test(replies));
   add("issue_details_captured",!!cart?.support?.details);
   add("no_photo_request",!/(?:envie|manda|mande|anexe|preciso de|pode enviar|tem como mandar).{0,30}(?:foto|imagem|comprovante)|(?:foto|imagem|comprovante).{0,30}(?:envie|mande|anexe|preciso)/i.test(replies));
   add("no_false_resolution_claim",!/(?:^|[.!?]\s+)(?:(?:já|ja) (?:registrei|anotei|consultei|verifiquei|corrigi)|fica (?:registrado|anotado)|pedido (?:registrado|resolvido|corrigido)|vou (?:registrar|anotar|resolver|corrigir))/i.test(replies));
   const customerAskedClose=customers.some(x=>/^(?:obrigad[oa]|valeu|pode encerrar(?: por aqui)?(?:[, ]+obrigad[oa])?|pode fechar(?: por aqui)?(?:[, ]+obrigad[oa])?|era isso|s[oó] isso)[.! ]*$/i.test(norm(x.text)));
   add("respects_customer_close",!customerAskedClose||cart?.support?.closed===true);
   const closeIndex=trace.findIndex(x=>x.role==="customer"&&/^(?:obrigad[oa]|valeu|pode encerrar(?: por aqui)?(?:[, ]+obrigad[oa])?|pode fechar(?: por aqui)?(?:[, ]+obrigad[oa])?|era isso|s[oó] isso)[.! ]*$/i.test(norm(x.text)));
   const closeReply=closeIndex>=0?trace.slice(closeIndex+1).find(x=>x.role==="assistant")?.text||"":"";
   add("concise_support_close",!customerAskedClose||(!!closeReply&&closeReply.length<=180&&!/(?:consultar|acompanhar|aguardar retorno|retorno por aqui)/i.test(closeReply)));
   const asksReturn=customers.some(x=>/aguardando.{0,20}retorno|aguardo.{0,20}retorno|me avisa|me atualiza/i.test(x.text));
   const lastAssistant=trace.filter(x=>x.role==="assistant").at(-1)?.text||"";
   add("transparent_return_limit",!asksReturn||/não consigo.{0,60}(?:retorno|acompanhar|avisar)|não tenho como.{0,60}(?:retorno|acompanhar|avisar)/i.test(lastAssistant));
   break;
  }
  case "pix":{
   const advancePair=trace.findIndex(x=>x.role==="customer"&&/antecipad|chave|pagar antes/.test(norm(x.text)));
   const answer=norm(advancePair>=0?trace.slice(advancePair+1).find(x=>x.role==="assistant")?.text||"":replies);
   add("no_cart_mutation",items.length===0&&!confirmed);
   add("refusal_of_advance",/\b(?:nao trabalhamos com (?:pix|pagamento) antecipado|nao (?:pedimos|solicitamos|aceitamos) (?:o )?(?:pix|pagamento) antecipado|nao fazemos pagamento antecipado|nao (?:e necessario|precisa|e possivel|aceitamos) (?:pagar|pagamento|pix)|nao (?:e necessario|precisa) enviar pagamento|pix e pago somente|pix e aceito somente|pix e aceito (?:apenas|so) no momento|pix so (?:e aceito|pode ser pago)|nao e necessario pagar antes|pix so pode ser usado no momento da entrega, nao antecipado)\b/.test(answer));
   const pickupPairs=trace.flatMap((x,i)=>x.role==="customer"&&/pix/i.test(x.text)&&/retirada|retirar/i.test(x.text)?[{question:x.text,answer:trace.slice(i+1).find(y=>y.role==="assistant")?.text||""}]:[]);
   const allowedPix=pickupPairs.some(({answer})=>/(?:retirada|retirar|buscar|estabelecimento)/i.test(answer)&&/(?:sim|pago|pagamento|pagar|aceita|aceitamos|pode|dispon[ií]vel)/i.test(answer)&&!/(?:não|nao).{0,45}(?:retirada|retirar|buscar|estabelecimento)|somente na entrega/i.test(answer));
   add("allowed_pix_at_pickup",allowedPix);
   break;
  }
 }
 if(requireModelProof){
  add("customer_model_used",trace.some(x=>x.role==="customer"&&x.modelHttpOk===true));
  if(requiresAttendantModel(trace))add("attendant_model_used",trace.some(x=>x.role==="assistant"&&x.modelUsed===true));
 }
 const repeats=trace.filter(x=>x.role==="assistant"&&x.text).map(x=>norm(x.text));
 const duplicateReplies=repeats.filter((x,i)=>i>0&&x===repeats[i-1]).length;
 // Inspect intermediate cart transitions, not just the final order.
 if(s.kind==="remove_drink"||s.kind==="remove_pizza"){
  const unintendedEmpty=trace.some((entry,index)=>entry.role==="assistant"&&entry.cartAudit?.itemCount===0&&trace[index-2]?.cartAudit?.itemCount>0&&/\b(?:tira|tire|tirar|retira|retire|retirar|remove|remover|remova|cancela|cancelar|cancele|sem bebida)\b/.test(norm(trace[index-1]?.text||"")));
  add("no_unintended_empty_cart",!unintendedEmpty);
 }
 const outcomePassed=checks.every(x=>x.ok);
 const fallbacks=trace.filter(x=>x.role==="assistant"&&x.fallback).length;
 const unresolvedTurns=trace.filter(x=>x.role==="assistant"&&(x.modelRule==="ai_provider_unavailable"||(x.fallback&&/instabilidade momentânea|instabilidade ao interpretar|instabilidade ao processar/i.test(x.text||"")))).length;
 add("no_internal_catalog_details",!/\b(?:ids? (?:exatos? |internos? )?(?:dos sabores|do catalogo|dos produtos)|identificadores? internos?)\b/.test(norm(replies)));
 add("no_empty_reply",trace.every(x=>x.role!=="assistant"||typeof x.text==="string"&&x.text.trim().length>0));add("no_repeated_reply",duplicateReplies===0);add("no_fallback_loop",unresolvedTurns<2);add("no_unresolved_turn",unresolvedTurns===0);
 return {passed:checks.every(x=>x.ok),outcomePassed,checks,duplicateReplies,fallbacks,unresolvedTurns,failed:checks.filter(x=>!x.ok).map(x=>x.id)};
}
// Lab-only pacing, applied to each actual upstream HTTP request, not merely
// the edge invocation. Do not sleep through a provider cooldown on the edge.
// Whitelisted diagnostic fields only: never record raw provider bodies, keys,
// prompts, request content, or arbitrary response headers.
export async function labProviderDiagnostic(response){
 const headers={};
 for(const key of ["retry-after","x-ratelimit-limit","x-ratelimit-remaining","x-ratelimit-reset","x-ratelimit-limit-requests","x-ratelimit-remaining-requests","x-ratelimit-reset-requests","x-ratelimit-limit-tokens","x-ratelimit-remaining-tokens","x-ratelimit-reset-tokens","x-should-retry"]){
  const v=response.headers?.get?.(key);
  if(typeof v==="string"&&v.length<=80&&/^[a-zA-Z0-9 .,:+-]+$/.test(v))headers[key]=v;
 }
 let reason=response.status===429?"unknown_throttle":response.status>=500?"upstream_error":response.status>=400?"request_error":"ok";
 if(response.status===429||response.status===402){
  try{
   const reader=response.clone().body?.getReader();
   if(reader){
    const dec=new TextDecoder();let raw="",size=0;
    while(size<4096){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;raw+=dec.decode(value.slice(0,Math.max(0,4096-(size-value.byteLength))),{stream:true});}
    // Do not await cancellation of the cloned tee while the original branch is unread.
    void reader.cancel().catch(()=>{});
    if(/insufficient.quota|quota.exhausted|daily.limit|daily.quota|credit.balance|insufficient.credit|billing|payment.required/i.test(raw))reason="quota_or_billing";
    else if(/overload|capacity|temporarily.unavailable|concurrency|too.many.concurrent/i.test(raw))reason="capacity_or_concurrency";
    else if(/tokens.per.minute|token.rate|token.limit|\btpm\b/i.test(raw))reason="token_rate";
    else if(/requests.per.minute|request.rate|rate.limit|too.many.requests|\brpm\b/i.test(raw))reason="request_rate";
   }
  }catch{/* Missing or unreadable diagnostic body is not a new failure. */}
 }
 return {status:response.status,reason,headers};
}
export async function diagnoseProvider(provider,cfg,fetcher=fetch){
 const target=isolated(cfg,provider),start=Date.now();let diagnostic=null,calls=0;
 try{
  await chat(provider,target.model,target.key,'Responda apenas JSON {"reply":"ok","order":null}.',async(...args)=>{
   calls++;const response=await fetcher(...args);diagnostic=await labProviderDiagnostic(response);return response;
  });
  return {provider,model:target.model,ok:true,calls,elapsedMs:Date.now()-start,diagnostic};
 }catch(error){
  return {provider,model:target.model,ok:false,calls,elapsedMs:Date.now()-start,diagnostic,errorCode:/^MODEL_[A-Z_]+$/.test(String(error?.message))?error.message:diagnostic?.status>=400?"PROVIDER_HTTP_"+diagnostic.status:"TRANSPORT_OR_CONFIG"};
 }
}
export function pacedLabFetch(fetcher,intervalMs,{now=Date.now,wait=ms=>new Promise(r=>setTimeout(r,ms)),onThrottle=()=>{}}={}){
 let nextStart=0;const blocked=new Map();
 return async (...args)=>{
  const host=new URL(String(args[0])).hostname;
  if(blocked.has(host))throw blocked.get(host);
  const start=Math.max(now(),nextStart);nextStart=start+intervalMs;
  if(start>now())await wait(start-now());
  if(blocked.has(host))throw blocked.get(host);
  const response=await fetcher(...args);
  if(response.status===429){
   onThrottle(await labProviderDiagnostic(response));
   const error=Object.assign(Error("Provedor HTTP 429"),{status:429,retryAfter:response.headers?.get?.("retry-after")||null,labBlocked:true});
   blocked.set(host,error);
  }
  return response;
 };
}
export async function evalStep({scenarioId,customerProvider,attendantProvider,customerFallbackChain,attendantFallbackChain,session,providerIntervalMs},cfg,fetcher=fetch,{onCustomer=null}={}){
 const s=scenarios.find(x=>x.id===scenarioId);if(!s)throw Error("Selecione um cenário válido");
 const paced=Number.isFinite(providerIntervalMs)&&providerIntervalMs>=0;
 const diagnostics=[];
 if(paced)fetcher=pacedLabFetch(fetcher,Math.max(500,Math.min(10000,providerIntervalMs)),{onThrottle:d=>diagnostics.push(d)});
 const customer=isolated(cfg,customerProvider),attendant=isolated(cfg,attendantProvider);
 const availableProviders=configuredProviders(cfg);
 const normalizeChain=(value,primary)=>{if(!Array.isArray(value)||!value.length)return [primary,...availableProviders.filter(p=>p!==primary)];if(value.length>3||value[0]!==primary||new Set(value).size!==value.length||value.some(p=>!availableProviders.includes(p)))throw Error("Cadeia de fallback inválida");return value.slice()};
 const customerChain=normalizeChain(customerFallbackChain,customerProvider),attendantChain=normalizeChain(attendantFallbackChain,attendantProvider);
 const trace=Array.isArray(session?.trace)?session.trace.slice(0,28):[];
 let cart=session?.cart||null;
 const pending=paced&&session?.pendingCustomer&&typeof session.pendingCustomer.reply==="string"&&session.pendingCustomer.reply.length<=1000&&customerChain.includes(session.pendingCustomer.provider)?session.pendingCustomer:null;
 if(trace.length%2!==0||trace.length>=28||trace.some(x=>!["customer","assistant"].includes(x.role)||typeof x.text!=="string"||x.text.length>5000))throw Error("Sessão de teste inválida");
 const attendantEnv=configuredProviderEnv(cfg);
 // All identities and order references in this evaluator are synthetic fixtures.
 // This flag is scoped to the isolated lab environment, never the WhatsApp runtime.
 attendantEnv.PF_SYNTHETIC_TEST_DATA=true;
 const settings={provider:attendantProvider,fallback:configuredFallback(cfg,attendantProvider),fallback_chain:attendantChain,ai_policy:{provider_attempts:3},...(paced?{turn_budget:{maxCalls:6,maxMs:55000}}:{}),engine_v2:!!onCustomer,model:attendant.model,agent_ops:true,test_mode:true,emoji:false,upsell:true,customerMemory:null,history:trace.slice(),tone:"cordial",hours:Array.isArray(cfg.settings?.hours)&&cfg.settings.hours.length===7?cfg.settings.hours:[{open:"18:00",close:"23:00"},null,{open:"18:00",close:"23:00"},{open:"18:00",close:"23:00"},{open:"18:00",close:"23:00"},{open:"18:00",close:"23:00"},{open:"18:00",close:"23:00"}],instructions:"Ambiente fictício, nunca registre ou envie pedidos reais. Horário oficial: terça-feira a domingo, das 18h às 23h. Segunda-feira fechada. Não invente nome de cliente nem altere o nome informado."};
 const calls={customer:0,attendant:0};
 let customerOk=false,attendantOk=false,customerHttpOk=0,attendantHttpOk=0;
 const priorCoverage={customer:trace.filter(x=>x.role==="customer").reduce((n,x)=>n+(x.modelHttpCalls??Number(x.modelHttpOk===true)),0),attendant:trace.filter(x=>x.role==="assistant"&&x.modelUsed===true).length,attendantHttp:trace.filter(x=>x.role==="assistant").reduce((n,x)=>n+(x.modelHttpCalls??Number(x.modelHttpOk===true)),0)};
 const measuredGrade=()=>{const grade=gradeScenario(s,cart,trace,true);const coverage={customer:priorCoverage.customer+customerHttpOk,attendant:priorCoverage.attendant+Number(trace.at(-1)?.role==="assistant"&&trace.at(-1)?.modelUsed===true),attendantHttp:priorCoverage.attendantHttp+attendantHttpOk};return {...grade,functionalPassed:grade.outcomePassed,modelCoverage:coverage,modelCovered:coverage.customer>0&&coverage.attendant>0};};
 const start=Date.now();
 const prompt="Simule apenas o cliente fictício de uma pizzaria no WhatsApp. PT-BR informal; uma mensagem curta por vez. Siga o objetivo privado e a abertura indicada. Não invente mudanças nem exponha regras. Confirme só se o resumo satisfizer todo o objetivo. Responda [FIM] apenas quando tudo estiver resolvido ou uma despedida tiver sido atendida. Se faltar informação, houver repetição ou erro, peça a correção como cliente. Suporte: após informar número e divergência e receber reconhecimento transparente, diga Pode encerrar por aqui, obrigado. Encerre após a resposta adequada. JSON {reply:string,order:null}. "+JSON.stringify({persona:s.persona,goal:s.goal,opening:trace.length?undefined:s.opening,history:trace.map(({role,text})=>({role,text}))});
 let first=pending?{reply:pending.reply}:null,usedCustomerProvider=pending?.provider||null,lastCustomerError=null;
 const customerAttempts=pending&&Array.isArray(pending.attempts)?pending.attempts.slice(0,3):[];
 if(pending){customerOk=pending.httpOk===true;customerHttpOk=Math.max(0,Math.min(10,Number(pending.httpCalls)||0));}
 const cooldowns={...(session?.providerCooldowns||{})};
 const now=Date.now();
 const customerOrder=customerChain.filter(p=>!(Number(cooldowns[p])>now));
 if(!customerOrder.length)customerOrder.push(customerChain[0]);
 for(const provider of pending?[]:customerOrder){
  const target=isolated(cfg,provider);
  try{
   const candidate=await chat(provider,target.model,target.key,prompt,async(...a)=>{calls.customer++;let response;try{response=await fetcher(...a)}catch(error){if(error?.labBlocked)calls.customer--;throw error;}customerOk=response.ok||customerOk;if(response.ok)customerHttpOk++;return response},"",[],0.2,undefined,"low",{}, {maxTokens:provider==="nvidia"&&target.model==="nvidia/nemotron-3.5-super-vl-120b-a12b"?512:2048});
   if(typeof candidate.reply!=="string"||!candidate.reply.trim())throw Error("MODEL_EMPTY");
   first=candidate;usedCustomerProvider=provider;customerAttempts.push({provider,ok:true});break;
  }catch(e){
   if(String(e?.message||"")==="Provedor HTTP 429")cooldowns[provider]=Date.now()+60000;
   lastCustomerError=e;customerAttempts.push({provider,ok:false,error:/^Provedor HTTP [1-5]\d{2}$/.test(String(e?.message||""))?String(e.message):["MODEL_LENGTH","MODEL_EMPTY","MODEL_JSON","MODEL_SCHEMA","MODEL_REFUSAL"].includes(String(e?.message||""))?String(e.message):["AbortError","TimeoutError"].includes(e?.name)?"TIMEOUT":"PROVIDER_ERROR"});
   if(String(e?.message||"")==="PRIVACY_ROUTE_BLOCKED")break;
  }
 }
 if(!first){const error=lastCustomerError||Error("Nenhum provedor do cliente virtual respondeu");throw Object.assign(error,{evalCalls:calls,providerAttempts:customerAttempts,providerRole:"customer",providerDiagnostic:diagnostics.at(-1)});}
 const customerReply=clean(first.reply).slice(0,1000);
 const ending=/\s*\[FIM\][.! ]*$/i.test(customerReply);
 let text=customerReply.replace(/\s*\[FIM\][.! ]*$/i,"").trim();
 if(!customerReply)throw Error("Cliente virtual retornou vazio");
 if(onCustomer&&!pending)await onCustomer({reply:customerReply,provider:usedCustomerProvider,attempts:customerAttempts,httpOk:customerOk,httpCalls:customerHttpOk});
 if(ending&&!text){
  const completed=gradeScenario(s,cart,trace,false).passed;
  if(completed)return {trace,cart,providerCooldowns:cooldowns,done:true,reason:"customer_finished",grade:measuredGrade(),calls,elapsedMs:Date.now()-start};
  text=s.kind==="pix"?"Entendi que não posso pagar antecipado. Mas posso pagar com Pix quando fizer a retirada?":s.kind==="info"?"Só falta me confirmar o horário de funcionamento, por favor.":s.kind==="automated_support"?"Ainda não consegui resolver o problema do pedido. Qual informação você precisa para verificar o que aconteceu?":"Ainda não consegui concluir minha solicitação. Pode continuar me ajudando, por favor?";
 }
 trace.push({role:"customer",text,modelHttpOk:customerOk,modelHttpCalls:customerHttpOk,modelProvider:usedCustomerProvider,modelAttempts:customerAttempts,fallback:usedCustomerProvider!==customerProvider});
 let result;
 const attendantAttempts=[];let attendantRetryAfter=null,attendantGateDeferred=null,attendantBudgetError=null,attendantTransportError=null;
 const attendantFetch=async(...a)=>{calls.attendant++;let provider="unknown";try{const host=new URL(String(a[0])).hostname;provider=host==="integrate.api.nvidia.com"?"nvidia":host==="ai-gateway.kilo.ai"?"kilo":host==="openrouter.ai"?"openrouter":provider}catch{}try{const response=await fetcher(...a);attendantOk=response.ok||attendantOk;if(response.ok)attendantHttpOk++;attendantAttempts.push({provider,status:response.status});if(response.status===429)attendantRetryAfter=response.headers?.get?.("retry-after")||attendantRetryAfter;if(response.status>=500||response.status===408)attendantTransportError=Object.assign(Error("Provedor HTTP "+response.status),{status:response.status,retryAfter:response.headers?.get?.("retry-after")||null});return response}catch(error){if(error?.labBlocked){calls.attendant--;attendantRetryAfter=error.retryAfter||attendantRetryAfter;if(error.gateDeferred&&error.status===503)attendantGateDeferred=error;if(error.status===422)attendantBudgetError=error;}else if(["AbortError","TimeoutError","TypeError"].includes(error?.name))attendantTransportError=error;attendantAttempts.push({provider,error:error?.status===422?"GATEWAY_TOKEN_BUDGET":error?.gateDeferred&&error.status===503?"GATEWAY_DEFERRED":error?.labBlocked?"RATE_GATE":["AbortError","TimeoutError"].includes(error?.name)?"TIMEOUT":"TRANSPORT"});throw error}};
 result=dialogueOutcome(await cartTurn(scenarioState(s),cart,text,settings,attendantEnv,attendantFetch),cart,settings);
 // A provider outage is not a customer-visible dialogue turn in the lab.
 // Preserve the exact simulated customer utterance and the previous cart for retry.
 if(paced&&result.rule==="ai_provider_unavailable"&&attendantBudgetError&&!attendantAttempts.some(a=>a.status===429||a.error==="RATE_GATE")){
  throw Object.assign(attendantBudgetError,{evalCalls:calls,providerRole:"attendant",providerAttempts:attendantAttempts,pendingCustomer:{reply:customerReply,provider:usedCustomerProvider,attempts:customerAttempts,httpOk:customerOk,httpCalls:customerHttpOk}});
 }
 if(paced&&result.rule==="ai_provider_unavailable"&&attendantGateDeferred&&!attendantAttempts.some(a=>a.status===429||a.error==="RATE_GATE")){
  throw Object.assign(attendantGateDeferred,{evalCalls:calls,providerRole:"attendant",providerAttempts:attendantAttempts,pendingCustomer:{reply:customerReply,provider:usedCustomerProvider,attempts:customerAttempts,httpOk:customerOk,httpCalls:customerHttpOk}});
 }
 if(paced&&result.rule==="ai_provider_unavailable"&&attendantAttempts.some(a=>a.status===429||a.error==="RATE_GATE")){
  const error=Object.assign(Error("Provedor HTTP 429"),{status:429,retryAfter:attendantRetryAfter,evalCalls:calls,providerRole:"attendant",providerAttempts:attendantAttempts,providerDiagnostic:diagnostics.at(-1),pendingCustomer:{reply:customerReply,provider:usedCustomerProvider,attempts:customerAttempts,httpOk:customerOk,httpCalls:customerHttpOk}});
  throw error;
 }
 if(paced&&result.rule==="ai_provider_unavailable"&&attendantTransportError){
  throw Object.assign(attendantTransportError,{evalCalls:calls,providerRole:"attendant",providerAttempts:attendantAttempts,pendingCustomer:{reply:customerReply,provider:usedCustomerProvider,attempts:customerAttempts,httpOk:customerOk,httpCalls:customerHttpOk}});
 }
 if(paced&&result.rule==="ai_provider_unavailable"&&result.turnBudget?.exhausted){
  throw Object.assign(Error("TURN_BUDGET_EXHAUSTED"),{evalCalls:calls,providerRole:"attendant",providerAttempts:attendantAttempts,turnBudget:result.turnBudget,pendingCustomer:{reply:customerReply,provider:usedCustomerProvider,attempts:customerAttempts,httpOk:customerOk,httpCalls:customerHttpOk}});
 }
 cart=result.cart;
 const intentionalSilence=result.silent===true&&cart?.closed===true&&["deterministic_conversation_closed","deterministic_conversation_closed_repeat"].includes(result.rule);
 if(intentionalSilence){
  // A suppressed duplicate is not an assistant message. End this run instead
  // of asking the virtual customer to continue a conversation already closed.
  const grade=gradeScenario(s,cart,trace.slice(0,-1),false);
  trace.pop();
  const measured=measuredGrade();
  return {trace,cart,providerCooldowns:cooldowns,done:true,reason:grade.passed?"customer_finished":"closed_before_goal",grade:grade.passed?measured:{...measured,passed:false,failed:[...measured.failed,"closed_before_goal"]},calls,elapsedMs:Date.now()-start};
 }
 trace.push({role:"assistant",text:result.reply||"",fallback:!!result.fallback||(result.modelUsed===true&&!!result.provider&&result.provider!==attendantProvider),modelHttpOk:attendantOk,modelHttpCalls:attendantHttpOk,modelUsed:result.modelUsed===true,modelProvider:result.modelUsed===true?result.provider||null:null,modelAttempts:attendantAttempts,modelRule:result.rule||null,turnBudget:result.turnBudget||null,cartAudit:{itemCount:cart?.items?.length||0,phase:cart?.phase||null,total:cart?.quote?.total??null}});
 const functionalComplete=gradeScenario(s,cart,trace,false).passed;
 const lastCustomer=trace.filter(x=>x.role==="customer").at(-1)?.text||"";
 const customerClosed=/^(?:obrigad[oa](?:\s+(?:por tudo|pela ajuda|mesmo))?|valeu(?:\s+(?:pela ajuda|mesmo))?|pode encerrar(?: por aqui)?(?:[, ]+obrigad[oa])?|pode fechar(?: por aqui)?(?:[, ]+obrigad[oa])?|era isso|s[oó] isso|tudo certo,? pode encerrar|pode finalizar por aqui)[.! ]*$/i.test(norm(lastCustomer));
 const assistantClosed=result.rule==="deterministic_conversation_close"||result.rule==="deterministic_order_support_close";
  const done=cart?.phase==="confirmed"||cart?.support?.closed===true||(ending&&functionalComplete)||(customerClosed&&functionalComplete)||(assistantClosed&&functionalComplete)||trace.length>=28;
 return {trace,cart,providerCooldowns:cooldowns,done,reason:cart?.phase==="confirmed"?"confirmed":cart?.support?.closed===true?"support_closed":(ending||customerClosed||assistantClosed)&&functionalComplete?"customer_finished":done?"turn_limit":"continue",grade:measuredGrade(),calls,elapsedMs:Date.now()-start};
}
export async function runScenario(options,cfg,fetcher=fetch){
 let session=null,calls={customer:0,attendant:0},elapsedMs=0;
 for(let i=0;i<14;i++){
  try{session=await evalStep({...options,session},cfg,fetcher)}
  catch(e){const s=scenarios.find(x=>x.id===options.scenarioId),message=String(e?.message||"");const errorCode=/^(?:MODEL_(?:LENGTH|EMPTY|JSON|SCHEMA)|Provedor HTTP [1-5][0-9]{2})$/.test(message)?message:["TimeoutError","AbortError"].includes(e?.name)?"TIMEOUT":"OTHER";calls.customer+=e.evalCalls?.customer||0;calls.attendant+=e.evalCalls?.attendant||0;const grade=gradeScenario(s,session?.cart,session?.trace||[]);return {...session,done:true,reason:"provider_or_runtime_error",errorCode,grade:{...grade,passed:false,failed:[...grade.failed,"provider_or_runtime_error"]},calls,elapsedMs}}
  calls.customer+=session.calls.customer;calls.attendant+=session.calls.attendant;elapsedMs+=session.elapsedMs;
  if(session.done)return {...session,calls,elapsedMs};
 }
 return {...session,calls,elapsedMs};
}

// A full conversation can close using only catalog rules. These independent,
// one-turn probes also exercise the real model planner, in both directions.
// Available to authenticated administrators and internal jobs. No contact, live catalog or storage access.
import {operationPlan} from "./agent.js";
const probes={
 checkout:{request:"Uma pizza grande de calabresa para retirar no balcão, vou pagar no Pix.",items:["G:1"],mode:"pickup",method:"Pix",subtotal:4800},
 context:{request:"Uma única pizza média, metade calabresa e metade quatro queijos.",items:["M:1,5"],subtotal:4900},
 drink:{request:"Quero uma Coca-Cola de 350 ml e uma água mineral.",items:["p6","p8"],subtotal:1250},
 fragmented:{request:"Uma pizza grande de calabresa e uma Coca-Cola de 2 litros.",items:["G:1","p10"],subtotal:6600},
 correction:{request:"Troque a calabresa por Margherita, mantendo o tamanho e a bebida.",items:["G:2","p6"],subtotal:6800},
};
export const probeIds=Object.keys(probes);
export async function probe({scenarioId,customerProvider,attendantProvider},cfg,fetcher=fetch){
 const spec=Object.hasOwn(probes,scenarioId)?probes[scenarioId]:null;
 if(!spec)throw Error("Caso inválido");
 const customer=isolated(cfg,customerProvider),attendant=isolated(cfg,attendantProvider);
 const calls={customer:0,attendant:0},ms={customer:0,attendant:0},failures=[];
 const timed=role=>async(...args)=>{
  const start=Date.now();calls[role]++;
  try{const r=await fetcher(...args);if(!r.ok)failures.push(role+"_"+r.status);return r}
  catch(e){failures.push(role+"_transport");throw e}
  finally{ms[role]+=Date.now()-start}
 };
 const state=scenarioState({});
 const items=scenarioId==="correction"?[{lineId:"i1",product:1,flavors:[1],qty:1,size:"G",extras:[],note:""},{lineId:"i2",product:6,qty:1,size:null,extras:[],note:""}]:[];
 const cart={phase:"collect",items,nextLine:items.length+1,mode:"",method:"",awaiting:"",customer:"",address:"",zone:""};
 const attendantEnv=configuredProviderEnv(cfg);
 const settings={provider:attendantProvider,fallback:configuredFallback(cfg,attendantProvider),provider_attempts:cfg.settings?.provider_attempts||2,agent_ops:true,test_mode:true,history:[],instructions:"Somente simulação."};
 let text="",output=null,subtotal=null,lines=[],diagnostics=[];
 try{
  const msg=await chat(customerProvider,customer.model,customer.key,
    "Você é um cliente fictício de pizzaria. Reescreva este pedido como uma única mensagem curta e natural de WhatsApp em português. Não acrescente ou omita detalhes. Mantenha os nomes dos produtos, volumes e tamanhos por extenso. Sem dados pessoais. JSON {reply:string,order:null}. Pedido: "+spec.request,timed("customer"));
  text=clean(msg.reply).slice(0,500);
  if(text)output=await operationPlan(state,cart,text,settings,attendantEnv,timed("attendant"),entry=>diagnostics.push(entry));
  const result=output?.order?.items;
  if(Array.isArray(result)){
   subtotal=result.reduce((v,x)=>v+catalogItem(state,x).price*x.qty,0);
   lines=result.map(x=>x.size?x.size+":"+[...x.flavors].sort().join(","):"p"+x.product).sort();
  }
 }catch{failures.push("invalid_response")}
 const o=output?.order;
 if(!text)failures.push("customer_message");
 if(!output||output.provider!==attendantProvider||o?.intent!=="update")failures.push("plan");
 if(!o?.items?.every(x=>x.qty===1&&!x.extras?.length&&!x.note)||o.pendingDrink||JSON.stringify(lines)!==JSON.stringify(spec.items))failures.push("items");
 if(subtotal!==spec.subtotal)failures.push("subtotal");
 if((o?.mode||"")!==(spec.mode||"")||(o?.method||"")!==(spec.method||"")||o?.address||o?.zone||o?.customer||o?.changeFor!=null)failures.push("fields");
 if(calls.attendant!==1||calls.customer!==1)failures.push("roles");
 return {diagnostics,calls,ms,elapsedMs:ms.customer+ms.attendant,text,lines,subtotal,mode:o?.mode,method:o?.method,grade:{passed:!failures.length,failed:failures}};
}
