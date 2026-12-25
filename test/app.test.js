import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
test("16 telas e perfis renderizam com DOM simulado",()=>{
 const core=readFileSync(new URL("../core.js",import.meta.url),"utf8").replace(/^export /gm,"");
 const app=readFileSync(new URL("../app.js",import.meta.url),"utf8").replace(/^import[^\n]*\n/gm,"");
 let source=core+"\n"+app;const marker=source.indexOf('modal.addEventListener?.("cancel"');assert.ok(marker>0);
 source=source.slice(0,marker)+"\nreturn {view,render,set:(r,p,m)=>{actor=s.users.find(x=>x.role===r);page=p;tableMode=m||\"map\";},pages,addDraft,getCart:()=>cart,setStock:(id,n)=>s.products.find(x=>x.id===id).stock=n};";
 const node={innerHTML:"",addEventListener(){},querySelector(){return null}},doc={querySelector(s){return s.startsWith("meta")?null:node},body:{classList:{toggle(){}}}};
 const fixture=new Function("document","localStorage","location","cloud","window","URLSearchParams",source)(doc,{getItem(){return null},setItem(){}},{search:"?demo=1"},{},{},URLSearchParams);
 let n=0;for(const [r,ps] of Object.entries(fixture.pages))for(const p of ps){fixture.set(r,p);assert.match(fixture.view(),/<h1>/);fixture.render();assert.match(node.innerHTML,/class="mobile-brand"/);if(ps.length===1)assert.ok(!node.innerHTML.includes('class="nav mobile-nav"'));else assert.ok(node.innerHTML.includes('class="nav mobile-nav"'));n++}assert.equal(n,16);
 fixture.set("waiter","tables","detail");assert.match(fixture.view(),/Adicionar novo pedido/);fixture.set("waiter","tables","order");fixture.addDraft({product:1,flavors:[1,2,3],size:"G",qty:1,extras:[11]});fixture.addDraft({product:6,qty:2});fixture.addDraft({product:6,qty:3},1);assert.equal(fixture.getCart().length,2);assert.equal(fixture.getCart()[1].qty,3);fixture.setStock(6,3);assert.throws(()=>fixture.addDraft({product:6,qty:1}),/Estoque insuficiente/);assert.match(fixture.view(),/mobile-cart-bar/);
});
