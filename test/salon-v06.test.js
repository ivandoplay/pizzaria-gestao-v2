import test from "node:test";
import assert from "node:assert/strict";
import {seed,change,catalogItem} from "../core.js";
import {prepareOrder,isOpen,closedReply} from "../supabase/functions/_shared/integrations.js";
test("três sabores, borda única e preço explícito",()=>{
 const s=seed();[3000,6000,4500].forEach((p,i)=>s.products[i].prices.G=p);
 const spec={product:1,flavors:[1,2,3],size:"G",qty:1,extras:[11]};
 assert.equal(catalogItem(s,spec).price,5400);
 assert.throws(()=>catalogItem(s,{...spec,size:"P"}));
 assert.throws(()=>catalogItem(s,{...spec,extras:[11,12]}));
 assert.throws(()=>catalogItem(s,{...spec,flavors:[1,1]}));
 assert.throws(()=>catalogItem(s,{...spec,expectedPrice:1}));
});
test("lote independente, estoque e recebimento pelo garçom",()=>{
 let s=seed();const w=s.users[2],a=s.users[0];
 s=change(s,a,"open",{initial:0});
 const item={product:6,qty:1,expectedPrice:800};
 assert.throws(()=>change(s,w,"sendBatch",{table:1,items:[item,{...item,qty:99}]}));
 assert.equal(s.products[5].stock,32);
 s=change(s,w,"sendBatch",{table:1,items:[item]});
 s=change(s,w,"sendBatch",{table:1,items:[item]});
 assert.equal(s.jobs.length,2);
 assert.equal(s.jobs[1].lines.length,2);
 assert.equal(s.jobs[1].lines[0],"CONSUMO NO LOCAL");
 assert.equal(s.tables[0].items.length,2);
 s=change(s,w,"pay",{table:1,print:false,payments:[{method:"Pix",value:1600}]});
 assert.equal(s.jobs.length,2);
 assert.equal(s.sales[0].payments[0].actor,w.id);
 assert.equal(s.tables[0].items.length,0);
});
test("delivery e IA utilizam a mesma matriz de preços",()=>{
 const s=seed();const p={product:1,flavors:[1,2,3],size:"G",qty:1};
 const result=prepareOrder(s,{customer:"C",address:"Rua A",zone:"Centro",method:"Pix",items:[p]});
 assert.equal(result.amount,catalogItem(s,p).price+500);
});
test("horário local e fechamento após meia-noite",()=>{
 const h={"5":{open:"18:00",close:"02:00"}};
 assert.equal(isOpen(h,new Date("2026-12-25T21:00:00Z")),true);
 assert.equal(isOpen(h,new Date("2026-12-26T04:00:00Z")),true);
 assert.equal(isOpen(h,new Date("2026-12-26T05:00:00Z")),false);
 assert.equal(isOpen({},new Date()),false);
 assert.match(closedReply(h),/18:00–02:00/);
});
