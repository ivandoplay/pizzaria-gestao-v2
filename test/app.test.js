import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
test("16 telas e perfis renderizam com DOM simulado",()=>{
 const core=readFileSync(new URL("../core.js",import.meta.url),"utf8").replace(/^export /gm,"");
 const app=readFileSync(new URL("../app.js",import.meta.url),"utf8").replace(/^import[^\n]*\n/gm,"");
 let source=core+"\n"+app;const marker=source.indexOf('modal.addEventListener?.("cancel"');assert.ok(marker>0);
 source=source.slice(0,marker)+"\nreturn {view,render,set:(r,p,m)=>{actor=s.users.find(x=>x.role===r);page=p;tableMode=m||\"map\";},pages,addDraft,getCart:()=>cart,setStock:(id,n)=>s.products.find(x=>x.id===id).stock=n,periodStart,reportIncludes,setCatalog:x=>catalogTab=x,setSearch:x=>adminSearch=x};";
 const node={innerHTML:"",addEventListener(){},querySelector(){return null}},doc={getElementById(){return null},querySelector(s){return s.startsWith("meta")?null:node},body:{classList:{toggle(){}}}};
 const fixture=new Function("document","localStorage","location","cloud","window","URLSearchParams",source)(doc,{getItem(){return null},setItem(){}},{search:"?demo=1"},{},{},URLSearchParams);
 let n=0;for(const [r,ps] of Object.entries(fixture.pages))for(const p of ps){fixture.set(r,p);assert.match(fixture.view(),/<h1>/);fixture.render();assert.match(node.innerHTML,/class="mobile-brand(?: admin-brand)?"/);if(r==="admin")assert.match(node.innerHTML,/class="top admin-top"/);if(r==="admin"){assert.match(node.innerHTML,/id="adminDrawer"/);assert.match(node.innerHTML,/id="menuToggle"/);assert.ok(!node.innerHTML.includes('id="mobileSection"'));}else if(ps.length===1)assert.ok(!node.innerHTML.includes('class="nav mobile-nav"'));else assert.ok(node.innerHTML.includes('class="nav mobile-nav"'));n++}assert.equal(n,16);assert.match(readFileSync(new URL("../app.js",import.meta.url),"utf8"),/Kilo AI/);assert.match(readFileSync(new URL("../app.js",import.meta.url),"utf8"),/OpenRouter/);
 const at=Date.parse('2026-12-26T02:59:00Z');assert.equal(fixture.periodStart('7',at),'2026-12-19');assert.ok(fixture.reportIncludes('2026-12-25T03:00:00Z','today',at));assert.ok(!fixture.reportIncludes('2026-12-25T02:59:00Z','today',at));fixture.set('admin','catalog');fixture.setCatalog('Bebida');fixture.setSearch('coca');assert.match(fixture.view(),/Coca-Cola 350 ml/);assert.ok(!fixture.view().includes('Calabresa'));fixture.setCatalog('all');fixture.setSearch('');
 fixture.set("waiter","tables","detail");assert.match(fixture.view(),/Adicionar novo pedido/);fixture.set("waiter","tables","order");fixture.addDraft({product:1,flavors:[1,2,3],size:"G",qty:1,extras:[11]});fixture.addDraft({product:6,qty:2});fixture.addDraft({product:6,qty:3},1);assert.equal(fixture.getCart().length,2);assert.equal(fixture.getCart()[1].qty,3);fixture.setStock(6,3);assert.throws(()=>fixture.addDraft({product:6,qty:1}),/Estoque insuficiente/);assert.match(fixture.view(),/mobile-cart-bar/);
});

test("carrinho e identificador de envio sobrevivem à perda de conexão e recarga",async()=>{
 const core=readFileSync(new URL("../core.js",import.meta.url),"utf8").replace(/^export /gm,"");
 const app=readFileSync(new URL("../app.js",import.meta.url),"utf8").replace(/^import[^\n]*\n/gm,"");
 const source=core+"\n"+app;const marker=source.indexOf('modal.addEventListener?.("cancel"');
 const storage=new Map(),ss={getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)};
 const node={innerHTML:"",addEventListener(){},querySelector(){return null},classList:{add(){},remove(){}}},doc={getElementById(){return null},querySelector(x){return x.startsWith("meta")?null:node},body:{classList:{toggle(){}}}};
 const calls=[];let fail=true,state,actor;
 const cloud={action:async(k,p,id)=>{calls.push({k,p,id});if(fail){fail=false;throw Error("Network lost after submission")}return{ok:true}},snapshot:async()=>({state,actor,revision:"3"}),hasSession:()=>true};
 const create=()=>new Function("document","localStorage","sessionStorage","location","cloud","window","URLSearchParams","crypto","clearTimeout","setTimeout",source.slice(0,marker)+"\nreturn {prepare:()=>{authenticated=true;connected=true;actor=s.users[2];page='tables';return {s,actor}},startOrder,addDraft,commit,accept,get:()=>({cart,pendingSalon,tableMode})};")(doc,{getItem(){return null},setItem(){}},ss,{search:""},cloud,{},URLSearchParams,{randomUUID:()=>"same-request-001"},()=>{},()=>0);
 const fx=create(),setup=fx.prepare();state=setup.s;actor=setup.actor;fx.accept({state,actor,revision:"1"});fx.startOrder("salon",state.tables[0]);fx.addDraft({product:6,qty:2});
 await assert.rejects(fx.commit("sendBatch",{table:1,orderId:null,items:fx.get().cart.map(x=>x.spec)}));
 assert.equal(fx.get().pendingSalon.requestId,"same-request-001");
 const fx2=create();fx2.prepare();fx2.accept({state,actor,revision:"2"});assert.equal(fx2.get().cart.length,1);assert.equal(fx2.get().pendingSalon.requestId,"same-request-001");
 await fx2.commit(fx2.get().pendingSalon.action,fx2.get().pendingSalon.payload);assert.equal(fx2.get().cart.length,0);assert.equal(fx2.get().pendingSalon,null);assert.equal(calls[0].id,calls[1].id);
});
