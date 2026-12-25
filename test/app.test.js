import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
test("16 telas e perfis renderizam com DOM simulado",()=>{
 const core=readFileSync(new URL("../core.js",import.meta.url),"utf8").replace(/^export /gm,"");
 const app=readFileSync(new URL("../app.js",import.meta.url),"utf8").replace(/^import[^\n]*\n/gm,"");
 let source=core+"\n"+app;const marker=source.indexOf('root.innerHTML="<main class=main><p>Carregando Pizza Flow');assert.ok(marker>0);
 source=source.slice(0,marker)+"\nreturn {view,render,set:(r,p)=>{actor=s.users.find(x=>x.role===r);page=p;},pages};";
 const node={innerHTML:"",addEventListener(){},querySelector(){return null}},doc={querySelector(s){return s.startsWith("meta")?null:node},body:{classList:{toggle(){}}}};
 const fixture=new Function("document","localStorage","location","cloud","window","URLSearchParams",source)(doc,{getItem(){return null},setItem(){}},{search:"?demo=1"},{},{},URLSearchParams);
 let n=0;for(const [r,ps] of Object.entries(fixture.pages))for(const p of ps){fixture.set(r,p);assert.match(fixture.view(),/<h1>/);fixture.render();assert.match(node.innerHTML,/class="mobile-brand"/);if(ps.length===1)assert.ok(!node.innerHTML.includes('class="nav mobile-nav"'));else assert.ok(node.innerHTML.includes('class="nav mobile-nav"'));n++}assert.equal(n,16);
});
