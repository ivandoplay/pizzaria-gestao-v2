import http from "node:http";
import {existsSync,readFileSync,statSync} from "node:fs";
import {extname,resolve,sep} from "node:path";
import {fileURLToPath} from "node:url";

const root=resolve(fileURLToPath(new URL("../",import.meta.url)));
const sourceRoot=resolve(root,"src");
const assets=new Set(["index.html","app.js","benchmark.js","core.js","cloud.js","style.css","icon.svg","manifest.webmanifest"]);
const mime={html:"text/html; charset=utf-8",js:"text/javascript; charset=utf-8",css:"text/css; charset=utf-8",svg:"image/svg+xml",webmanifest:"application/manifest+json"};

http.createServer((req,res)=>{
  let pathname;
  try{pathname=decodeURIComponent(new URL(req.url,"http://localhost").pathname);}
  catch{res.writeHead(400);return res.end();}
  if(req.method!=="GET"){res.writeHead(405);return res.end();}
  if(pathname==="/"&&!new URL(req.url,"http://localhost").search){
    res.writeHead(302,{Location:"/?demo=1"});return res.end();
  }

  let file;
  if(pathname.startsWith("/src/")){
    const relative=pathname.slice("/src/".length);
    if(!relative||relative.includes("\\")||relative.split("/").some(part=>!part||part==="."||part==="..")||extname(relative)!==".js"){
      res.writeHead(404);return res.end();
    }
    file=resolve(sourceRoot,relative);
    if(!file.startsWith(sourceRoot+sep)){res.writeHead(404);return res.end();}
  }else{
    const name=pathname==="/"?"index.html":pathname.slice(1);
    if(!assets.has(name)||name.includes("/")||name.includes("\\")){res.writeHead(404);return res.end();}
    file=resolve(root,name);
  }

  if(!existsSync(file)||!statSync(file).isFile()){
    res.writeHead(404);return res.end();
  }
  const extension=extname(file).slice(1);
  res.writeHead(200,{"Content-Type":mime[extension]||"application/octet-stream","Cache-Control":"no-store","X-Content-Type-Options":"nosniff"});
  res.end(readFileSync(file));
}).listen(Number(process.env.PORT||3000),"127.0.0.1",()=>console.log("Demo em http://127.0.0.1:3000/?demo=1"));
