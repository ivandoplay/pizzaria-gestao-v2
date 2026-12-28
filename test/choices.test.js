import test from "node:test";
import assert from "node:assert/strict";
import {makeChoices,resolveChoice,fallbackChoices} from "../supabase/functions/_shared/choices.js";

test("checkout stays conversational: no numbered menus, quick replies or fallback options",()=>{
 const cart={items:[{}],phase:"review",awaiting:"review",choice:null};
 for(const reply of ["Como você prefere receber seu pedido?","Qual forma de pagamento você prefere? Pix, dinheiro ou cartão.","Posso confirmar esse pedido?"]){
  assert.equal(makeChoices(reply,cart,"12345678-1234-1234-1234-123456789abc"),null);
  assert.equal(fallbackChoices({kind:"review"}),"");
 }
 assert.deepEqual(resolveChoice("1",cart),{text:"1",valid:true});
 assert.deepEqual(resolveChoice("3",cart),{text:"3",valid:true});
 assert.deepEqual(resolveChoice("Confirmo",cart),{text:"Confirmo",valid:true});
 assert.deepEqual(resolveChoice("Quero alterar",cart),{text:"Quero alterar",valid:true});
 assert.deepEqual(resolveChoice("Cancelar pedido",cart),{text:"Cancelar pedido",valid:true});
 assert.deepEqual(resolveChoice("pf:choice:12345678-1234-1234-1234-123456789abc:confirm",cart),{valid:false});
});
