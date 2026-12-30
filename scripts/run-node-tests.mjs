import {readdirSync} from "node:fs";
import {join,relative,sep} from "node:path";
import {spawnSync} from "node:child_process";

const excluded = new Set(["audit-webhook.test.js"]);

function collect(directory) {
  const files = [];
  for (const entry of readdirSync(directory, {withFileTypes:true})) {
    const full = join(directory, entry.name);
    if (entry.isDirectory()) files.push(...collect(full));
    else if (entry.isFile() && entry.name.endsWith(".test.js") && !excluded.has(entry.name)) {
      files.push(relative(process.cwd(), full).split(sep).join("/"));
    }
  }
  return files;
}

const files = [...collect("test"), ...collect("tests/unit")].sort();
if (!files.length) {
  console.error("Nenhum teste Node encontrado.");
  process.exit(1);
}

const result = spawnSync(process.execPath, ["--import", "./test/setup.js", "--test", ...files], {stdio:"inherit"});
if (result.error) throw result.error;
process.exit(result.status ?? 1);
