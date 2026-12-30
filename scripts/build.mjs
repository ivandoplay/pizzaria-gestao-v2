import {mkdirSync,copyFileSync,cpSync,rmSync,readFileSync,writeFileSync} from "node:fs";
rmSync("dist",{recursive:true,force:true});
mkdirSync("dist");
for(const f of ["index.html","app.js","benchmark.js","core.js","cloud.js","style.css","icon.svg","manifest.webmanifest","_headers"])copyFileSync(f,"dist/"+f);
cpSync("src","dist/src",{recursive:true});

// Cloudflare Pages previews must never authenticate against the production Supabase project.
// CF_PAGES_BRANCH is injected by Pages; unknown/non-main branches fail closed into demo mode.
const isPagesBuild=process.env.CF_PAGES==="1";
const branch=process.env.CF_PAGES_BRANCH||"";
const isPreviewBuild=isPagesBuild&&branch!=="main";
if(isPreviewBuild){
  const path="dist/index.html";
  const html=readFileSync(path,"utf8");
  const marker='<meta name="pf-preview" content="true">';
  if(!html.includes(marker)){
    if(!html.includes("</head>"))throw new Error("Cannot mark Cloudflare preview as demo-only: </head> missing.");
    writeFileSync(path,html.replace("</head>",`  ${marker}\n</head>`));
  }
}
console.log("Pizza Flow: static cloud bundle ready"+(isPreviewBuild?" (preview: demo-only)":""));
