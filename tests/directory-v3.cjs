const {PGlite}=require("@electric-sql/pglite"),fs=require("node:fs"),assert=require("node:assert/strict"),esbuild=require("esbuild")
;(async()=>{
const db=new PGlite()
try{
const schema=fs.readFileSync("supabase/migrations/20260325_002_full_schema.sql","utf8").match(/CREATE TABLE IF NOT EXISTS public.blog_posts[\s\S]*?\);/)[0]
await db.exec("create role anon;create role authenticated;create table profiles(id uuid primary key);"+schema+"alter table blog_posts enable row level security;grant select on blog_posts to anon;create policy published on blog_posts for select to anon using(status='Published' and (published_at is null or published_at<=now()));")
await db.exec(fs.readFileSync("supabase/migrations/202612180002_editorial.sql","utf8"))
const visible=async()=>{await db.exec("set role anon");try{return (await db.query("select slug from blog_posts order by slug")).rows.map(r=>r.slug)}finally{await db.exec("reset role")}}
await db.exec("insert into blog_posts(title,slug,status,published_at) values('Draft','first','Draft',null),('Future','future','Published',now()+interval '1 day')")
assert.deepEqual(await visible(),[])
await db.exec("update blog_posts set status='Published',review_status='approved',published_at=now() where slug='first'")
assert.deepEqual(await visible(),["first"])
await db.exec("update blog_posts set slug='second' where slug='first'")
assert.deepEqual(await visible(),["second"])
const alias=async()=> (await db.query("select replaced_article('first') as slug")).rows[0].slug
assert.equal(await alias(),"second")
for(const slug of ["first","second"])await assert.rejects(db.query("insert into blog_posts(title,slug) values('Collision',$1)",[slug]),e=>e.code==="23505")
await db.exec("update blog_posts set status='Draft' where slug='second'")
assert.deepEqual(await visible(),[]);assert.equal(await alias(),null)
console.log("PASS isolated Postgres draft / publish / edit / slug alias / duplicate rejection / unpublish / future exclusion")
}finally{await db.close()}
process.env.NEXT_PUBLIC_SUPABASE_URL="http://127.0.0.1:45439";process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY="local";delete process.env.PROLX_LOCAL_PREVIEW
const out=await esbuild.build({entryPoints:["src/lib/public-directory.ts"],bundle:true,platform:"node",write:false,external:["react","@supabase/supabase-js","server-only"]})
const m={exports:{}};new Function("module","require",out.outputFiles[0].text)(m,id=>id==="server-only"?{}:require(id))
let mode="empty"
global.fetch=async url=>{
const u=new URL(url);assert.equal(u.hostname,"127.0.0.1");const team=u.pathname.endsWith("team_members")
if(mode==="failure")return Response.json({code:"42501",message:"denied"},{status:403})
const fields=u.searchParams.get("select").split(",");assert(!fields.some(x=>["*","linked_user_id","author_id","id","email"].includes(x)))
if(team){assert.equal(u.searchParams.get("publication_status"),"eq.published");assert.equal(u.searchParams.get("is_visible"),"eq.true");assert.equal(u.searchParams.get("is_active"),"eq.true")}
else{assert.equal(u.searchParams.get("status"),"eq.Published");assert(u.searchParams.get("or").includes("published_at.lte."))}
return Response.json(mode==="empty"?[]:team?[{full_name:"Visible",show_photo:false,photo_url:"private",show_designation:false,role:"private",show_bio:false,bio:"private",id:"private"}]:[{title:"Example",slug:"example",content:"Body",featured_image_url:"https://example.com/private"}])
}
const {people,articles,article}=m.exports
for(const loader of [people,articles]){
mode="empty";assert.deepEqual((await loader()).data,[])
mode="failure";assert.equal((await loader()).error,true);assert.equal((await loader()).data,null)
mode="ok";const rows=(await loader()).data;assert.equal(rows.length,1);assert(!JSON.stringify(rows).includes("private"))
}
assert.equal((await article("example")).data.title,"Example")
mode="empty";assert.equal((await article("example")).data,undefined)
console.log("PASS public Supabase projection requests, empty, outage, publication filters, visibility controls, media rejection, fresh lookup")
})()