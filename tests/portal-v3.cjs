const esbuild=require('esbuild'),{chromium}=require('playwright'),assert=require('node:assert/strict')
;(async()=>{
const bundle=await esbuild.build({stdin:{contents:`
import {createRoot} from "react-dom/client"
import {StaffOverview} from "./src/components/prolx-os/staff-overview"
import {renderWorkspaceOverview} from "./src/components/prolx-os/workspace-overviews"
const root=createRoot(document.getElementById("test"))
const grant={workspace:"client",organization_id:"00000000-0000-4000-8000-000000000001"}
window.render=async mode=>{
if(mode==="staff")root.render(<StaffOverview grant={{...grant,workspace:"staff"}} userName="Preview employee with a long name" overview={{today:null,openBreak:null,weeklyHours:[],monthlyStats:{presentDays:1,lateDays:0,totalMinutes:60},leaveBalances:[],upcomingHolidays:[],tasks:[],unreadNotifications:0,schedule:null}} offices={[]} unresolvedSessions={[]}/>)
else root.render(await renderWorkspaceOverview({grant,workspace:"client",path:"/test",supabase:{rpc:async key=>({error:mode==="failure"&&key==="prolx_invoices"?{code:"offline"}:null,data:mode==="failure"&&key==="prolx_invoices"?null:({prolx_projects:[{name:"Long project for a mobile delivery team reviewing the weekly dispatch schedule",status:"active",completed_tasks:3,task_count:8,id:"one"}],prolx_invoices:[{status:"sent"}],prolx_tickets:[]})[key]})}}))}
`,resolveDir:process.cwd(),loader:"tsx"},bundle:true,jsx:"automatic",write:false,define:{"process.env.NODE_ENV":'"production"'},plugins:[{name:"offline",setup(api){
api.onResolve({filter:/^(next\/navigation|@\/app\/dashboard\/workspaces\/(office-)?actions)$/},()=>({path:"stub",namespace:"fixture"}))
api.onLoad({filter:/.*/,namespace:"fixture"},()=>({contents:"export const submitOfficeLocationReviewRequestAction=()=>{};export function useRouter(){return {refresh(){}}} export async function mutateWorkspace(){throw new Error('Disabled in component test')}"}))
}}]})
const b=await chromium.launch({channel:"chrome"});try{
const p=await b.newPage({viewport:{width:360,height:800},hasTouch:true});p.setDefaultTimeout(12000);p.on('pageerror',e=>console.log(e.message))
await p.route("**/*",r=>r.request().url().startsWith("http://127.0.0.1:3231")?r.continue():r.abort())
await p.goto("http://127.0.0.1:3231/sign-in")
const css=await p.evaluate(()=>[...document.querySelectorAll('link[rel=stylesheet]')].map(x=>x.href))
await p.route("http://127.0.0.1:3231/test",r=>r.fulfill({contentType:"text/html",body:"<body></body>"}));await p.goto("http://127.0.0.1:3231/test");await p.route("**/api/**",r=>r.fulfill({status:503,body:"{}"}));await p.setContent('<meta name="viewport" content="width=device-width"><div style="padding:18px" id="test"></div>')
for(const url of css)await p.addStyleTag({content:await (await p.request.get(url)).text()})
await p.evaluate(()=>{window.process={env:{}}});await p.addScriptTag({content:bundle.outputFiles[0].text})
for(const mode of ["client","failure","staff"]){
await p.evaluate(name=>window.render(name),mode)
await p.getByText(mode==="client"?"Review unpaid invoices":mode==="failure"?"Some portal information could not load":"Employee Workspace",{exact:true}).first().waitFor()
await p.waitForTimeout(400);await p.screenshot({path:"outputs/v3/"+mode+"360.png",fullPage:true})
assert(await p.evaluate(()=>innerWidth===document.documentElement.scrollWidth))
console.log("PASS",mode)}
}finally{await b.close()}
})()