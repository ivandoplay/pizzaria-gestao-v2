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
 const kind=t.endsWith("Posso confirmar esse pedido?")&&cart.phase==="review"?"review":t.endsWith("Vai ser para entrega, retirada no balcão ou consumo no local?")&&cart.awaiting==="mode"?"mode":t.endsWith("Como prefere pagar: Pix, dinheiro ou cartão?")&&cart.mode!=="pickup"&&cart.mode!=="dine_in"?"payment":t.endsWith("Prefere pagar por Pix na entrega ou antecipadamente?")?"pix":!cart.items.length&&cart.phase==="collect"&&t.endsWith("Como posso te ajudar?")?"menu":null;
 if(!kind)return null;
 return {token,kind};
}
export function resolveChoice(text,cart){
 const match=/^pf:choice:([a-f0-9-]{36}):([a-z]+)$/.exec(String(text||""));
 if(!String(text||"").startsWith("pf:choice:"))return {text,valid:true};
 if(!match||!cart?.choice||cart.choice.token!==match[1])return {valid:false};
 const kind=cart.choice.kind,opt=options[kind]?.find(x=>x[0]===match[2]);
 if(!opt||kind==="review"&&cart.phase!=="review"||kind==="mode"&&(cart.awaiting!=="mode"||cart.phase!=="collect")||kind==="payment"&&(cart.method||cart.mode==="pickup"||cart.mode==="dine_in")||kind==="pix"&&(cart.method!=="Pix"||cart.pixTiming))return {valid:false};
 return {text:opt[2],valid:true};
}
export function fallbackChoices(choice){
 if(!choice)return "";
 if(choice.kind==="menu")return "\n\nVocê pode escrever: Cardápio, Refrigerantes ou Entrega.";
 if(choice.kind==="review")return "\n\nResponda: confirmar, alterar pedido ou cancelar pedido.";
 return ""; // The original payment questions already contain every option.
}
export async function sendChoices(env,number,choice,fetcher=fetch){
 if(!choice||!options[choice.kind]||! /^\d{8,16}$/.test(number))return false;
 const buttons=options[choice.kind].map(([key,label])=>({type:"reply",displayText:label,id:"pf:choice:"+choice.token+":"+key}));
 // Optional extra: never retry or mark the main text as failed.
 try{await evolution(env,"message/sendButtons",{number,title:choice.kind==="review"?"Seu pedido":choice.kind==="mode"?"Como você prefere receber o pedido?":choice.kind==="payment"?"Forma de pagamento":choice.kind==="pix"?"Quando pagar?":"Como posso ajudar?",description:"Toque em uma opção ou responda em texto.",buttons},(url,opts)=>fetcher(url,{...opts,signal:AbortSignal.timeout(5000)}));return true}catch{return false}
}
