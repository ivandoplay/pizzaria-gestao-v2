import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";

test("structured brain migration replaces the training branch using stable case boundaries",async()=>{
 const sql=await readFile(new URL("../supabase/migrations/20261231223440_structured_ai_brain.sql",import.meta.url),"utf8");
 assert.ok(sql.includes("training_marker text:='when ''training'' then'"));
 assert.ok(sql.includes("settings_marker text:='when ''settings'' then'"));
 assert.ok(sql.includes("position(lower(training_marker) in lower(definition))"));
 assert.ok(sql.includes("next_marker text:='when ''aiPolicy'' then'"));
 assert.ok(sql.includes("position(lower(next_marker) in lower(substring(definition"));
 assert.ok(sql.includes("substring(definition from next_start)"));
 assert.ok(sql.includes("Training action not found; migration aborted"));
 assert.ok(sql.includes("Next action boundary not found; migration aborted"));
 assert.ok(sql.includes("octet_length((p_payload->'value')::text)>48000"));
 assert.ok(sql.includes("('operationalSkills',40)"));
 assert.ok(sql.includes("('referenceResponses',80)"));
 assert.ok(sql.includes("training is not distinct from p_payload->'expected'"));
 const guard=await readFile(new URL("../supabase/migrations/20261231223920_brain_training_optimistic_guard.sql",import.meta.url),"utf8");
 assert.ok(guard.includes("Training concurrency guard drift"));
 assert.ok(guard.includes("training is not distinct from p_payload->'expected'"));
});
