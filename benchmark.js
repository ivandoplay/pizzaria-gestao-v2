// Only synthetic sessions. Do not retain dialogue outside the open panel.
const labels={gemini:"Gemini",nvidia:"NVIDIA",groq:"Groq"};
const caseNames={checkout:"Pedido com retirada (sem perguntar pagamento)",dine_in:"Consumo no local (pagamento no estabelecimento)",delivery_context:"Entrega, pergunta contextual e bebida por preço",context:"Dois sabores e pergunta sobre Pix",drink:"Bebida por preço",info:"Preço, horário e Pix",handoff:"Transferência humana",correction:"Troca de sabor",pix:"Pix antecipado",fragmented:"Pizza e bebida em mensagens curtas",compound:"Bebida e pizza na mesma mensagem",interruption:"Adicionar pizza com bebida pendente"};
const probeNames={checkout:"Pizza, retirada e Pix",context:"Uma pizza com dois sabores",drink:"Dois tipos de bebida",fragmented:"Pizza e Coca-Cola de 2 L",correction:"Troca com bebida preservada"};
const reasons={items:"itens",plan:"interpretação",subtotal:"subtotal",fields:"dados de retirada ou pagamento",roles:"chamadas dos dois modelos",customer_message:"mensagem do cliente",invalid_response:"resposta inválida",confirmed:"confirmação",payment:"pagamento",exact_items:"itens",exact_total:"total",no_repeated_reply:"resposta repetida",no_fallback_loop:"repetição de falhas",no_unresolved_turn:"turno sem interpretação",delivery:"entrega",address:"endereço",drink_price_exercised:"escolha de bebida por preço",name:"nome",pickup:"retirada",dine_in:"consumo no local",payment_not_required:"sem perguntar forma de pagamento",no_delivery_fee:"sem taxa de entrega",no_address:"sem endereço",hours_answer:"horário",price_answer:"preço",payment_answer:"formas de pagamento",handoff:"transferência",side_question_exercised:"pergunta paralela",explicit_confirmation:"confirmação explícita",refusal_of_advance:"recusa de antecipação",allowed_pix_at_fulfillment:"Pix na entrega ou retirada"};
const roleNames=(a,b)=>labels[a]+" como cliente · "+labels[b]+" no Pizza Flow";
export async function compare({client,agent,cases,direct=false,step,notify,stopped,wait}){
 if(!Object.hasOwn(labels,client)||!Object.hasOwn(labels,agent)||client===agent)throw Error("Escolha dois provedores diferentes.");
 const rows=[];
 for(const scenarioId of cases){
  for(const [customerProvider,attendantProvider] of [[client,agent],[agent,client]]){
   if(stopped())return rows;
   const row={customerProvider,attendantProvider,scenarioId,turns:0,calls:{customer:0,attendant:0},elapsedMs:0,failed:[]};
   let session=null;
   try{
    for(let turn=1;turn<=14;turn++){
     if(stopped())return rows;
     notify("progress",{...row,turn});
     const before=session?.trace.length||0;
     const pair={scenarioId,customerProvider,attendantProvider};
     if(direct){
      const r=await step({operation:"probe",...pair});
      const trace=[];
      if(r.text)trace.push({role:"customer",text:r.text});
      const errors=r.grade.failed.filter(x=>/^(customer|attendant)_(transport|\d{3})$/.test(x));
      if(errors.length)row.error=errors.map(e=>e.replace("customer_","Cliente · ").replace("attendant_","Atendente · ").replace("transport","conexão ou tempo esgotado")).join(", ");
      const subtotal=Number.isSafeInteger(r.subtotal)?(r.subtotal/100).toLocaleString("pt-BR",{style:"currency",currency:"BRL"}):"sem subtotal";
      trace.push({role:"assistant",text:"Interpretação · "+subtotal+" · "+(r.ms.customer/1000).toFixed(1)+" s cliente · "+(r.ms.attendant/1000).toFixed(1)+" s atendente"});
      session={...r,done:true,trace};
     }else session=await step({operation:"step",...pair,session});
     if(stopped())return rows;
     row.calls.customer+=session.calls.customer;row.calls.attendant+=session.calls.attendant;
     row.elapsedMs+=session.elapsedMs;
     for(const m of session.trace.slice(before)){notify("message",m);if(m.role==="customer")row.turns++}
     if(session.done){
      row.passed=session.grade.passed;row.failed=session.grade.failed;row.modelCovered=direct?row.passed&&row.calls.customer>0&&row.calls.attendant>0:session.grade.modelCovered===true;
      row.fallbacks=session.grade.fallbacks;row.reason=session.reason;break;
     }
     if(turn<14)await wait(2600);
    }
    if(row.passed===undefined)throw Error("Limite de turnos atingido.");
   }catch(e){
    if(stopped())return rows;
    row.error=String(e.message||"Erro no teste").slice(0,160);
    if(e.status===401||e.status===403)throw e;
   }
   rows.push(row);notify("result",row);
   if(rows.length<cases.length*2&&!stopped())await wait(4500);
  }
 }
 return rows;
}
export function openBenchmark({form,modal,edge}){
 const body='<p class="hint">As IAs trocam de papéis automaticamente. Cada cenário usa um catálogo fictício, com até 14 turnos por sentido. O teste consome cota dos provedores e não envia mensagens ou pedidos reais.</p>'+
 '<div class="bench-fields"><label>Cliente inicial<select name="client" disabled></select></label><label>Atendente inicial<select name="agent" disabled></select></label></div>'+
 '<label>Tipo de teste<select name="kind" disabled><option value="chat">Conversa completa com regras do Pizza Flow</option><option value="direct">Interpretação direta entre as duas IAs</option></select></label>'+
 '<p class="hint" id="benchMode"></p>'+
 '<label>Cenário<select name="scenario" disabled></select></label>'+
 '<div class="row"><button type="button" class="primary" id="benchGo" disabled>Comparar nos dois sentidos</button><button type="button" id="benchStop" disabled>Parar</button></div>'+
 '<p id="benchStatus" role="status">Consultando provedores…</p><div id="benchScore"></div><div id="benchTrace" class="sim-log" role="log" aria-label="Histórico das simulações"></div>';
 return form("Comparar provedores",body,async()=>{},async f=>{
  const el=id=>f.querySelector("#bench"+id),start=el("Go"),stop=el("Stop"),status=el("Status"),score=el("Score"),log=el("Trace");
  const {client,agent,scenario,kind}=f.elements,controls=[client,agent,kind,scenario];
  const open=()=>modal.open&&f.isConnected;
  let cancelled=false,busy=false,scenarios=[],wake=()=>{};
  const wait=ms=>new Promise(resolve=>{const id=setTimeout(resolve,ms);wake=()=>{clearTimeout(id);resolve()}});
  modal.addEventListener("close",()=>{cancelled=true;wake()},{once:true});
  const add=(target,title,value)=>{
   const card=document.createElement("article"),head=document.createElement("strong"),text=document.createElement("div");
   card.className="sim-message sim-agent";head.textContent=title;text.textContent=value;
   card.append(head,text);target.append(card);target.scrollTop=target.scrollHeight;
  };
  try{
   const d=await edge("pizza-flow-eval",{operation:"list"});
   if(!open())return;
   const providers=d.providers.filter(p=>Object.hasOwn(labels,p));
   scenarios=d.scenarios.filter(s=>Object.hasOwn(caseNames,s.id)).map(s=>s.id);
   if(providers.length<2||!scenarios.length){status.textContent="Configure dois provedores de texto com modelo em Provedores.";return}
   for(const select of [client,agent])for(const p of providers)select.add(new Option(labels[p],p));
   client.value=providers.includes("gemini")?"gemini":providers[0];
   agent.value=providers.includes("nvidia")&&client.value!=="nvidia"?"nvidia":providers.find(p=>p!==client.value);
   const all=scenarios.slice(),probes=(d.probeIds||[]).filter(id=>Object.hasOwn(probeNames,id));
   if(!probes.length)kind.options[1].disabled=true;
   kind.onchange=()=>{
    const direct=kind.value==="direct";
    scenarios=direct?probes:all;
    scenario.replaceChildren();
    for(const id of scenarios)scenario.add(new Option((direct?probeNames:caseNames)[id],id));
    scenario.add(new Option("Todos · "+scenarios.length*2+" simulações","all"));
    el("Mode").textContent=direct?"Um modelo escreve o pedido e o outro interpreta. O sistema verifica itens, valores e dados.":"A conversa usa o motor real, que pode resolver turnos por regras. Sem resposta HTTP bem-sucedida do modelo do atendente, o resultado não comprova sua cobertura. Use também Interpretação direta para avaliar ambos os modelos.";
   };
   kind.onchange();
   controls.forEach(x=>x.disabled=false);start.disabled=false;
   status.textContent="Pronto. A comparação não muda o provedor da loja.";
  }catch(e){status.textContent=e.message;return}
  stop.onclick=()=>{cancelled=true;wake();stop.disabled=true;status.textContent="Parando após a chamada em curso…"};
  start.onclick=async()=>{
   if(busy||!open())return;
   if(client.value===agent.value){status.textContent="Escolha dois provedores diferentes.";return}
   busy=true;cancelled=false;start.disabled=true;stop.disabled=false;controls.forEach(x=>x.disabled=true);
   log.replaceChildren();score.replaceChildren();
   const cases=scenario.value==="all"?scenarios:[scenario.value],rows=[];
   const show=()=>{
    score.replaceChildren();
    for(const provider of [agent.value,client.value]){
     const group=rows.filter(r=>r.attendantProvider===provider),valid=group.filter(r=>!r.error);
     if(!group.length)continue;
     add(score,labels[provider]+" no Pizza Flow",valid.filter(r=>r.passed&&r.modelCovered).length+" aprovados com cobertura de IA · "+valid.filter(r=>r.passed&&!r.modelCovered).length+" aprovados apenas funcionalmente · "+valid.filter(r=>!r.passed).length+" para revisão · "+(group.length-valid.length)+" interrompidos · "+group.reduce((n,r)=>n+r.calls.attendant,0)+" chamadas do atendente");
    }
   };
   const notify=(event,r)=>{
    if(!open())return;
    if(event==="progress"){
     if(r.turn===1)add(log,(kind.value==="direct"?probeNames:caseNames)[r.scenarioId],roleNames(r.customerProvider,r.attendantProvider));
     status.textContent=(rows.length+1)+"/"+cases.length*2+" · "+roleNames(r.customerProvider,r.attendantProvider)+" · turno "+r.turn;
    }else if(event==="message")add(log,r.role==="customer"?"Cliente":"Pizza Flow",r.text||"(sem resposta)");
    else{
     rows.push(r);show();
     add(log,r.error?"Interrompido":r.passed?(r.modelCovered?"Aprovado com cobertura de IA":"Aprovado funcionalmente · IA do atendente não validada"):"Revisar",r.error||[r.failed.map(k=>reasons[k]||k).join(", "),r.turns+" turnos",(r.elapsedMs/1000).toFixed(1)+" s","Chamadas de IA · cliente "+r.calls.customer+" / atendente "+r.calls.attendant].filter(Boolean).join(" · "));
    }
   };
   try{
    await compare({client:client.value,agent:agent.value,cases,direct:kind.value==="direct",step:payload=>edge("pizza-flow-eval",payload),notify,stopped:()=>cancelled||!open(),wait});
    if(open())status.textContent=(cancelled?"Parado":"Concluído")+" · "+rows.length+" de "+cases.length*2+" conversas.";
   }catch(e){status.textContent=e.message}
   finally{busy=false;start.disabled=false;stop.disabled=true;controls.forEach(x=>x.disabled=false)}
  };
 },"Fechar");
}
