const esbuild=require('esbuild'),{chromium}=require('playwright'),assert=require('node:assert/strict')
;(async()=>{
const bundle=await esbuild.build({stdin:{contents:`
import {createRoot} from "react-dom/client"
import {Records} from "./src/components/prolx-os/records"
createRoot(document.getElementById("test")).render(<Records title="Recent work" headers={["Project","Status","Next step","Files"]} path="/dashboard?tab=projects" query="Review" page={1} hasMore={true} rows={[{id:"local",cells:["A very long project name for a delivery team reviewing end-of-month exceptions","In review","Check delivery proof",<button>Download file</button>]}]}/>)
`,resolveDir:process.cwd(),loader:"tsx"},bundle:true,jsx:"automatic",write:false,define:{"process.env.NODE_ENV":'"production"'}})
const b=await chromium.launch({channel:"chrome"});try{
const p=await b.newPage({viewport:{width:360,height:800},hasTouch:true});p.setDefaultTimeout(12000);p.on('pageerror',e=>console.log(e.message))
await p.route("**/*",r=>r.request().url().startsWith("http://127.0.0.1:3231")?r.continue():r.abort())
await p.goto("http://127.0.0.1:3231/sign-in")
const css=await p.evaluate(()=>[...document.querySelectorAll('link[rel=stylesheet]')].map(x=>x.href))
await p.goto("about:blank");await p.setContent('<meta name="viewport" content="width=device-width"><div style="padding:18px" id="test"></div>')
for(const url of css)await p.addStyleTag({content:await (await p.request.get(url)).text()})
await p.evaluate(()=>{window.process={env:{}}});await p.addScriptTag({content:bundle.outputFiles[0].text})
await p.locator("summary").tap();assert(await p.getByText("Check delivery proof",{exact:true}).first().isVisible())
await p.screenshot({path:"outputs/v3/records360.png"})
await p.setViewportSize({width:320,height:370});await p.getByLabel("Search records").fill("long search");assert(await p.evaluate(()=>innerWidth===document.documentElement.scrollWidth))
await p.setViewportSize({width:1024,height:720});assert(await p.locator("table").isVisible());console.log("PASS component mobile disclosure / long names / 320px keyboard-sized viewport / filter typing / desktop table")
}finally{await b.close()}
})()