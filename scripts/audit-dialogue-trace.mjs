import {pathToFileURL} from "node:url";
import {resolve} from "node:path";
import {writeFileSync,mkdirSync} from "node:fs";
const [base,candidate,out="audit-evidence"]=process.argv.slice(2);
if(!base||!candidate)throw Error("Usage: node scripts/audit-dialogue-trace.mjs BASE CANDIDATE OUT");
const scenarios=[
 ["original-menu",["o","quais as pizzas que tem??","quais os tamanhos de pizza"]],
 ["original-prices",["boa noite","quero pedir uma pizza","qual os valores??","qual valor das pizzas??","Grande","Calabresa"]],
 ["focused-size",["Quero uma pizza de calabresa","quanto fica a grande?","e da média?"]],
 ["hypothetical",["Quero uma pizza grande de calabresa","quanto custa a Coca 2 L?","quanto fica?"]],
 ["drink-repair",["Quero uma pizza grande de calabresa","quanto custa a Coca 2 L?","coloca uma também","troca a Coca por uma de 350","tira a bebida"]],
 ["unavailable",["Quanto fica a pizza de camarão?","Quanto custa a Coca 600ml?"]],
 ["category",["Qual valor da porção?","Qual valor da borda?"]],
 ["fee-suspension",["Quero uma pizza","qual o valor da entrega?","Centro"]],
 ["quantity-note",["Quero uma pizza grande de calabresa","na verdade duas","sem cebola"]],
 ["targeted-note",["Quero uma pizza grande de calabresa","Adiciona uma pizza média de portuguesa","a segunda sem cebola"]],
 ["reference",["Quero uma pizza","a segunda","Calabresa"]],
 ["clarification",["Me esclareça aquele negócio"]]
];
const stateView=c=>c?{items:(c.items||[]).map(({lineId,product,qty,size,flavors,note,extras})=>({lineId,product,qty,size,flavors,note,extras})),phase:c.phase,awaiting:c.awaiting,pendingPizza:c.pendingPizza,pendingDrink:c.pendingDrink,selectedSize:c.selectedSize,mode:c.mode,quote:c.quote?{subtotal:c.quote.subtotal,total:c.quote.total,fee:c.quote.fee}:null}:null;
async function run(root,provider){
 const {seed}=await import(pathToFileURL(resolve(root,"supabase/functions/_shared/core.js")).href);
 const {cartTurn}=await import(pathToFileURL(resolve(root,"supabase/functions/_shared/cart.js")).href);
 const settings={provider,agent_ops:true,test_mode:true,emoji:false,upsell:true,hours:{1:{open:"18:00",close:"23:00"}},model:"mock"};
 const env={GEMINI_MODEL:"mock",GEMINI_API_KEY:"synthetic",NVIDIA_MODEL:"mock",NVIDIA_API_KEY:"synthetic"};
 const transcripts=[];
 for(const [id,messages] of scenarios){
  let c=null,history=[],turns=[],calls=0;
  for(const text of messages){
   const before=stateView(c),oldCalls=calls;
   const fetcher=async url=>{calls++;const body=JSON.stringify({reply:"",order:{intent:"info",topic:"other",ops:[]}});
    return {ok:true,json:async()=>String(url).includes("generativelanguage")?{candidates:[{content:{parts:[{text:body}]}}]}:{choices:[{message:{content:body}}]}};
   };
   try{
    const result=await cartTurn(seed(),c,text,{...settings,history},env,fetcher);c=result.cart;
    turns.push({text,reply:result.reply,before,after:stateView(c),rule:result.rule||null,fallback:!!result.fallback,handoff:!!result.handoff,modelCalls:calls-oldCalls});
    history.push({role:"customer",text},{role:"assistant",text:result.reply||""});
   }catch(e){turns.push({text,error:String(e.message),before,after:stateView(c),modelCalls:calls-oldCalls});}
  }
  transcripts.push({id,turns,calls});
 }
 const turns=transcripts.flatMap(t=>t.turns);
 return {provider,mode:"mock info/other; no real provider calls",scenarios:transcripts,metrics:{turns:turns.length,modelCalls:turns.reduce((n,t)=>n+t.modelCalls,0),fallbacks:turns.filter(t=>t.fallback).length,genericReplies:turns.filter(t=>/Posso ajudar com o cardápio, preços, entrega ou montagem do pedido|Posso ajudar a montar seu pedido/.test(t.reply||"")).length,errors:turns.filter(t=>t.error).length,handoffs:turns.filter(t=>t.handoff).length}};
}
mkdirSync(out,{recursive:true});
const results=[];
for(const provider of ["gemini","nvidia"]){results.push({provider,baseline:await run(base,provider),candidate:await run(candidate,provider)});}
writeFileSync(resolve(out,"dialogue-before-after.json"),JSON.stringify(results,null,2)+"\n");
const summary=results.map(x=>({provider:x.provider,baseline:x.baseline.metrics,candidate:x.candidate.metrics}));
writeFileSync(resolve(out,"metrics.json"),JSON.stringify(summary,null,2)+"\n");console.log("PF_SYNTHETIC_AUDIT",JSON.stringify(summary));
