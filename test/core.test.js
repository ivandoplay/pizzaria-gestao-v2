import test from "node:test";import assert from "node:assert/strict";import {seed,quote,change,shiftSummary} from "../core.js";test("meio a meio",()=>{const s=seed();assert.equal(quote(s.products[0],s.products[1],"M"),4500)});test("estoque, cancelamento, envio, pagamento e turno",()=>{let s=seed();const a=s.users[1],w=s.users[2];const go=(u,k,p)=>s=change(s,u,k,p);go(a,"open",{initial:10000});go(w,"add",{table:1,product:6,qty:2});assert.equal(s.products[5].stock,30);go(w,"cancel",{table:1,item:s.tables[0].items[0].id});assert.equal(s.products[5].stock,32);go(w,"add",{table:1,product:1,second:2,size:"M",qty:1});go(w,"send",{table:1});assert.equal(s.jobs.length,1);assert.throws(()=>change(s,w,"send",{table:1}));assert.throws(()=>change(s,a,"pay",{table:1,payments:[{method:"Pix",value:1}]}));go(a,"pay",{table:1,payments:[{method:"Pix",value:2500},{method:"Dinheiro",value:2000}]});go(a,"move",{kind:"Sangria",value:1000,reason:"teste"});assert.equal(shiftSummary(s).expected,11000);go(a,"close",{counted:11000});assert.equal(s.shifts[0].difference,0);assert.throws(()=>change(s,w,"open",{initial:0}));});test("delivery, troco e acesso restrito",()=>{let s=seed();const c=s.users[1],d=s.users[3];s=change(s,c,"open",{initial:0});s=change(s,c,"delivery",{customer:"Cliente",address:"Rua A",zone:"Centro",product:7,qty:2});const id=s.deliveries[0].id;s=change(s,c,"dispatch",{id,driver:d.id});assert.throws(()=>change(s,c,"delivered",{id,method:"Pix"}));s=change(s,d,"delivered",{id,method:"Dinheiro",received:2000});assert.equal(s.deliveries[0].change,100);assert.equal(s.sales[0].amount,1900);});
test("entregador não pode ser desativado com entrega out ou failed atribuída", () => {
  for (const status of ["out", "failed"]) {
    let s = seed();
    const admin = s.users[0];
    const driver = s.users[3];
    s.deliveries.push({ id: 900 + s.deliveries.length, driver: driver.id, status });
    assert.throws(
      () => change(s, admin, "toggleUser", { id: driver.id }),
      /entrega\(s\) pendente\(s\)/
    );
    assert.equal(s.users.find((user) => user.id === driver.id).active, true);
  }
});

test("entregador pode ser desativado após entrega concluída", () => {
  let s = seed();
  const admin = s.users[0];
  const driver = s.users[3];
  s.deliveries.push({ id: 901, driver: driver.id, status: "delivered" });
  s = change(s, admin, "toggleUser", { id: driver.id });
  assert.equal(s.users.find((user) => user.id === driver.id).active, false);
});

test("perfil de entregador com entrega failed não pode ser alterado", () => {
  const s = seed();
  const admin = s.users[0];
  const driver = s.users[3];
  s.deliveries.push({ id: 902, driver: driver.id, status: "failed" });
  assert.throws(
    () => change(s, admin, "userEdit", {
      id: driver.id,
      name: driver.name,
      role: "cash",
      previousName: driver.name,
      previousRole: "driver",
    }),
    /Perfil protegido ou com entrega em andamento/
  );
});
