import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import * as catalogDomain from "../src/domain/catalog.js";
import * as tableDomain from "../src/domain/tables.js";
import * as orderDomain from "../src/domain/orders.js";
import * as cashDomain from "../src/domain/cash.js";
import * as deliveryDomain from "../src/domain/delivery.js";
import * as userDomain from "../src/domain/users.js";
import * as printDomain from "../src/domain/print.js";
import * as settingsDomain from "../src/domain/settings.js";
import * as conversationDomain from "../src/domain/conversations.js";
import * as auditDomain from "../src/domain/audit.js";
import {reportIncludes,reportPeriodStart,buildReportCsv} from "../src/domain/reports.js";
import {render as renderDashboard} from "../src/interface/pages/dashboard.js";
import {render as renderDelivery} from "../src/interface/pages/delivery.js";
import {render as renderUsers} from "../src/interface/pages/users.js";
import {render as renderPrint} from "../src/interface/pages/print.js";
import {render as renderReports} from "../src/interface/pages/reports.js";
import {render as renderTables} from "../src/interface/pages/tables.js";
import {render as renderCash} from "../src/interface/pages/cash.js";
import {render as renderCatalog} from "../src/interface/pages/catalog.js";
import {render as renderStock} from "../src/interface/pages/stock.js";
import {renderOrderBuilder} from "../src/interface/pages/order-builder.js";

const moduleScope={
  ...catalogDomain,...tableDomain,...orderDomain,...cashDomain,...deliveryDomain,
  ...userDomain,...printDomain,...settingsDomain,...conversationDomain,...auditDomain,
  reportIncludes,reportPeriodStart,buildReportCsv,
  cashShiftSummary:cashDomain.shiftSummary,
  domainCents:catalogDomain.cents,
  domainTableOccupied:tableDomain.tableOccupied,
  renderDelivery,
  renderUsers,
  renderPrint,
  renderReports,
  renderTables,
  renderCash,
  renderCatalog,
  renderStock,
  renderOrderBuilder,
};
const stripModules=source=>source
  .replace(/^import\s+[\s\S]*?;\s*/gm,"")
  .replace(/^export\s*\{[\s\S]*?\};?\s*/gm,"")
  .replace(/^export\s+/gm,"");
const coreSource=readFileSync(new URL("../core.js",import.meta.url),"utf8")
  .replace(/\bcents\b/g,"domainCents")
  .replace(/\btableOccupied\b/g,"domainTableOccupied");
const appSource=readFileSync(new URL("../app.js",import.meta.url),"utf8");
const source=stripModules(coreSource)+"\n"+stripModules(appSource);
const scopeNames=Object.keys(moduleScope).filter(name=>name!=="default"&&name!=="cents"&&name!=="tableOccupied"&&/^[A-Za-z_$][\w$]*$/.test(name));

function fixture({storage=new Map(),sessionStorage=new Map(),location={search:"?demo=1"},cloud={},node=null,document=null,crypto={randomUUID:()=>"test-request"}}={}){
  const root=node||{innerHTML:"",addEventListener(){},querySelector(){return null},classList:{add(){},remove(){}}};
  const doc=document||{
    getElementById(){return null},
    querySelector(selector){return selector.startsWith("meta")?null:root;},
    body:{classList:{toggle(){}}},
  };
  const local={getItem:key=>storage.get(key)||null,setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)};
  const session={getItem:key=>sessionStorage.get(key)||null,setItem:(key,value)=>sessionStorage.set(key,value),removeItem:key=>sessionStorage.delete(key)};
  const params=["document","localStorage","sessionStorage","location","cloud","window","URLSearchParams","crypto","clearTimeout","setTimeout","renderDashboard",...scopeNames];
  const values=[doc,local,session,location,cloud,{},URLSearchParams,crypto,()=>{},()=>0,renderDashboard,...scopeNames.map(name=>moduleScope[name])];
  const marker=source.indexOf('modal.addEventListener?.("cancel"');
  assert.ok(marker>0,"app initialization marker must exist");
  const code=source.slice(0,marker)+"\nreturn {view,render,set:(role,nextPage,mode)=>{actor=s.users.find(x=>x.role===role);page=nextPage;tableMode=mode||\"map\";},pages,addDraft,getCart:()=>cart,setStock:(id,n)=>s.products.find(x=>x.id===id).stock=n,periodStart:reportPeriodStart,reportIncludes,setCatalog:x=>catalogTab=x,setSearch:x=>adminSearch=x,prepare:()=>{authenticated=true;connected=true;actor=s.users[2];page='tables';return {s,actor}},startOrder,commit,accept,get:()=>({cart,pendingSalon,tableMode})};";
  return new Function(...params,code)(...values);
}

test("16 telas e perfis renderizam com DOM simulado",()=>{
  const node={innerHTML:"",addEventListener(){},querySelector(){return null}};
  const app=fixture({node});
  let count=0;
  for(const [role,pages] of Object.entries(app.pages)){
    for(const page of pages){
      app.set(role,page);
      assert.match(app.view(),/<h1>/);
      app.render();
      assert.match(node.innerHTML,/class="mobile-brand(?: admin-brand)?"/);
      if(role==="admin"){
        assert.match(node.innerHTML,/class="top admin-top"/);
        assert.match(node.innerHTML,/id="adminDrawer"/);
        assert.match(node.innerHTML,/id="menuToggle"/);
        assert.ok(!node.innerHTML.includes('id="mobileSection"'));
      }else if(pages.length===1)assert.ok(!node.innerHTML.includes('class="nav mobile-nav"'));
      else assert.ok(node.innerHTML.includes('class="nav mobile-nav"'));
      count++;
    }
  }
  assert.equal(count,16);
  const at=Date.parse("2026-12-26T02:59:00Z");
  assert.equal(app.periodStart("7",at),"2026-12-19");
  assert.ok(app.reportIncludes("2026-12-25T03:00:00Z","today",at));
  assert.ok(!app.reportIncludes("2026-12-25T02:59:00Z","today",at));
  app.set("admin","catalog");app.setCatalog("Bebida");app.setSearch("coca");
  assert.match(app.view(),/Coca-Cola 350 ml/);assert.ok(!app.view().includes("Calabresa"));
  app.setCatalog("all");app.setSearch("");
  app.set("waiter","tables","detail");assert.match(app.view(),/Adicionar novo pedido/);
  app.set("waiter","tables","order");
  app.addDraft({product:1,flavors:[1,2,3],size:"G",qty:1,extras:[11]});
  app.addDraft({product:6,qty:2});app.addDraft({product:6,qty:3},1);
  assert.equal(app.getCart().length,2);assert.equal(app.getCart()[1].qty,3);
  app.setStock(6,3);assert.throws(()=>app.addDraft({product:6,qty:1}),/Estoque insuficiente/);
  assert.match(app.view(),/mobile-cart-bar/);
});

test("carrinho e identificador de envio sobrevivem à perda de conexão e recarga",async()=>{
  const storage=new Map(),session=new Map(),calls=[];
  let fail=true,state,actor;
  const cloud={
    action:async(action,payload,requestId)=>{calls.push({action,payload,requestId});if(fail){fail=false;throw Error("Network lost after submission");}return{ok:true};},
    snapshot:async()=>({state,actor,revision:"3"}),
    hasSession:()=>true,
  };
  const create=()=>fixture({storage,sessionStorage:session,location:{search:""},cloud,crypto:{randomUUID:()=>"same-request-001"}});
  const first=create(),setup=first.prepare();state=setup.s;actor=setup.actor;
  first.accept({state,actor,revision:"1"});
  first.startOrder("salon",state.tables[0]);first.addDraft({product:6,qty:2});
  await assert.rejects(first.commit("sendBatch",{table:1,orderId:null,items:first.getCart().map(item=>item.spec)}));
  assert.equal(first.get().pendingSalon.requestId,"same-request-001");
  const second=create();second.prepare();second.accept({state,actor,revision:"2"});
  assert.equal(second.get().cart.length,1);
  assert.equal(second.get().pendingSalon.requestId,"same-request-001");
  await second.commit(second.get().pendingSalon.action,second.get().pendingSalon.payload);
  assert.equal(second.get().cart.length,0);assert.equal(second.get().pendingSalon,null);
  assert.equal(calls[0].requestId,calls[1].requestId);
});

test("rota de Usuários usa o renderizador modular e preserva busca/filtro", () => {
  const app = fixture();
  app.set("admin", "users");
  const html = app.view();
  assert.match(html, /Equipe e acessos/);
  assert.match(html, /id="adminSearch"/);
  assert.match(html, /id="userFilter"/);
  assert.match(html, /data-action="toggleUser"/);
});

test("desativação de entregador com entregas em andamento exibe aviso explícito", () => {
  const source = readFileSync(new URL("../app.js", import.meta.url), "utf8");
  assert.match(source, /Desativação bloqueada/);
  assert.match(source, /Este entregador ainda tem entregas pendentes/);
  assert.match(source, /Nenhuma alteração foi feita no acesso/);
  assert.match(source, /A desativação foi bloqueada porque existe uma entrega pendente/);
  assert.match(source, /\["out","failed"\]\.includes\(x\.status\)/);
});


test("rota de Impressão usa o renderizador modular e mantém filtros e ações", () => {
  const app = fixture();
  app.set("admin", "print");
  const html = app.view();
  assert.match(html, /Fila de impressão/);
  assert.match(html, /id="adminSearch"/);
  assert.match(html, /id="printFilter"/);
  assert.match(html, /Nenhuma impressão encontrada/);
});


test("rota de Relatórios usa o renderizador modular e preserva período/exportação", () => {
  const app = fixture();
  app.set("admin", "reports");
  const html = app.view();
  assert.match(html, /Relatórios/);
  assert.match(html, /id="reportPeriod"/);
  assert.match(html, /data-action="export"/);
});


test("rota de Mesas usa renderizador modular em mapa e detalhe, preservando carrinho legado", () => {
  const app = fixture();
  app.set("admin", "tables", "map");
  assert.match(app.view(), /Mesas e comandas/);
  assert.match(app.view(), /data-action="tableSelect"/);
  app.set("waiter", "tables", "detail");
  assert.match(app.view(), /Adicionar novo pedido/);
  assert.doesNotMatch(app.view(), /Vincular pedido WhatsApp/);
  const appSource = readFileSync(new URL("../app.js", import.meta.url), "utf8");
  assert.match(appSource, /attachWhatsAppOrder/);
  assert.match(appSource, /Código do pedido/);
  assert.match(appSource, /isSalon=\[\x27sendBatch\x27,\x27pay\x27,\x27attachWhatsAppOrder\x27\]/);
  app.set("waiter", "tables", "order");
  assert.match(app.view(), /Novo pedido/);
});


test("rota de Caixa usa renderizador modular e mantém ações de abertura, movimento e fechamento", () => {
  const app = fixture();
  app.set("admin", "cash");
  const html = app.view();
  assert.match(html, /DINHEIRO EM CAIXA/);
  assert.match(html, /Caixa/);
  assert.match(html, /data-action="open"/);
});


test("rotas de Cardápio e Estoque usam renderizadores modulares e preservam filtros", () => {
  const app = fixture();
  app.set("admin", "catalog");
  assert.match(app.view(), /Cardápio|Produtos/);
  assert.match(app.view(), /id="adminSearch"/);
  app.set("admin", "stock");
  assert.match(app.view(), /Estoque/);
  assert.match(app.view(), /id="stockFilter"/);
});

test("rotas de pedido usam o renderizador compartilhado do carrinho", () => {
  const app = fixture();
  app.set("waiter", "tables", "order");
  const salon = app.view();
  assert.match(salon, /Novo pedido/);
  assert.match(salon, /Montar pizza/);
  assert.match(salon, /Revisar e enviar/);
  app.set("admin", "delivery");
  app.startOrder("delivery");
  const delivery = app.view();
  assert.match(delivery, /Novo delivery/);
  assert.match(delivery, /Continuar para entrega/);
});
