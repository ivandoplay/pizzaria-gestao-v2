import {evolution} from "./integrations.js";
const options={
 menu:[["menu","Cardápio","Quero ver o cardápio"],["soda","Refrigerantes","Quais refrigerantes vocês têm?"],["delivery","Entrega","Quais bairros vocês atendem?"]],
 mode:[["delivery","Entrega","Entrega"],["pickup","Retirada","Retirada"],["dinein","Comer no local","Comer no local"]],
 payment:[["pix","Pix","Pix"],["cash","Dinheiro","Dinheiro"],["card","Cartão","Cartão"]],
 pix:[["delivery","Na entrega","Pix na entrega"],["advance","Antecipado","Pix antecipado"]],
 review:[["confirm","Confirmar","Pode confirmar"],["edit","Alterar pedido","Quero alterar"],["cancel","Cancelar","Cancelar pedido"]]
};
export function makeChoices(reply,cart,token){
 if(!cart||! /^[a-f0-9-]{36}$/.test(token))return null;
 const t=String(reply||"").trim();
 // Criativo: detecta intenção, não frase exata — define algumas palavras-chave mas entende variações
 const norm=t.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
 const isReview = cart.phase==="review" && (norm.includes("posso confirmar") || norm.includes("confirmar esse pedido") || cart.awaiting==="review");
 const isMode = cart.phase==="collect" && cart.awaiting==="mode" && !cart.mode;
 const isPayment = norm.includes("como prefere pagar") && cart.mode!=="pickup" && cart.mode!=="dine_in";
 const isPix = norm.includes("prefere pagar por pix");
 const isMenu = !cart.items.length && cart.phase==="collect" && (norm.includes("como posso te ajudar") || norm.includes("sabe o que") || norm.includes("ver nosso cardapio") || norm.includes("deseja ver") || norm.includes("quer ver o cardapio") || norm.includes("ja sabe o que pedir"));
 const kind=isReview?"review":isMode?"mode":isPayment?"payment":isPix?"pix":isMenu?"menu":null;
 if(!kind)return null;
 return {token,kind};
}
export function resolveChoice(text,cart){
 const raw=String(text||"").trim();
 // Fallback numérico bonito: "1", "2", "3" quando há escolha ativa
 if(cart?.choice && /^[1-3]$/.test(raw)){
  const idx=Number(raw)-1, kind=cart.choice.kind, opt=options[kind]?.[idx];
  if(opt) return {text:opt[2], valid:true};
 }
 const match=/^pf:choice:([a-f0-9-]{36}):([a-z]+)$/.exec(raw);
 if(!raw.startsWith("pf:choice:"))return {text,valid:true};
 if(!match||!cart?.choice||cart.choice.token!==match[1])return {valid:false};
 const kind=cart.choice.kind,opt=options[kind]?.find(x=>x[0]===match[2]);
 if(!opt||kind==="review"&&cart.phase!=="review"||kind==="mode"&&(cart.awaiting!=="mode"||cart.phase!=="collect")||kind==="payment"&&(cart.method||cart.mode==="pickup"||cart.mode==="dine_in")||kind==="pix"&&(cart.method!=="Pix"||cart.pixTiming))return {valid:false};
 return {text:opt[2],valid:true};
}
export function fallbackChoices(choice){
 if(!choice)return "";
 // Fallback visual bonito — funciona em qualquer WhatsApp, sem depender de Baileys
 if(choice.kind==="menu") return "\n\nVocê pode escrever: Cardápio, Refrigerantes ou Entrega.";
 if(choice.kind==="mode") return "\n\n*1️⃣ Entrega*  •  *2️⃣ Retirada*  •  *3️⃣ Comer no local*\nDigite *1*, *2* ou *3* 👇";
 if(choice.kind==="payment") return "\n\n*1️⃣ Pix*  •  *2️⃣ Dinheiro*  •  *3️⃣ Cartão*\nDigite *1*, *2* ou *3* 👇";
 if(choice.kind==="pix") return "\n\n*1️⃣ Pix na entrega*  •  *2️⃣ Pix antecipado*\nDigite *1* ou *2* 👇";
 if(choice.kind==="review") return "\n\n*1️⃣ Confirmar*  ✅  •  *2️⃣ Alterar*  ✏️  •  *3️⃣ Cancelar*  ❌\nDigite *1*, *2* ou *3* 👇";
 return "";
}
export async function sendChoices(env,number,choice,fetcher=fetch){
 if(!choice||!options[choice.kind]||!/^\\d{8,16}$/.test(number))return false;
 const buttons=options[choice.kind].map(([key,label])=>({type:"reply",displayText:label,id:"pf:choice:"+choice.token+":"+key}));
 const title=choice.kind==="review"?"Seu pedido":choice.kind==="mode"?"Como você prefere receber o pedido?":choice.kind==="payment"?"Forma de pagamento":choice.kind==="pix"?"Quando pagar?":"Como posso ajudar?";
 // Optional interactive enhancement: the main message already contains a text fallback.
 try{
  await evolution(env,"message/sendButtons",{number,title,description:"Toque em uma opção ou responda em texto.",buttons},(url,opts)=>fetcher(url,{...opts,signal:AbortSignal.timeout(5000)}));
  return true;
 }catch{return false;}
}
