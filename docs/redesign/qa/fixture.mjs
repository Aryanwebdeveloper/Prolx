// Loopback-only PostgREST stand-in for the public page tests. No credentials or external connections.
import http from "node:http";
const common={created_at:"2026-01-02T12:00:00Z"};
const tables={
 services:[{id:"service-qa",name:"QA Web Development",category:"Engineering",description:"Test service for route verification.",benefits:"Accessible interfaces\nData integration",tech_stack:"React,TypeScript",is_active:true}],
 portfolio_projects:[{id:"project-qa",slug:"linkflux",name:"QA project",category:"QA software",summary:"Fixture for a project without a case study.",is_featured:true,tech_stack:"TypeScript",featured_image_url:null}],
 case_studies:[],team_members:[{id:"team-qa",full_name:"QA profile",role:"Designer",is_active:true,department:"Design",skills:"Product design"}],
 blog_posts:[{...common,id:"article-qa",title:"Published QA article",slug:"published-qa",status:"Published",content:"## Design notes\n\nA published article for local testing.",category:"Design",author_name:"QA editor",excerpt:"Testing the publication workflow."},{...common,id:"draft",slug:"draft-qa",title:"Draft QA article",status:"Draft"}],
 career_jobs:[{...common,id:"job-qa",title:"QA role",status:"Open",department:"Engineering",location:"Abbottabad",type:"Full time",requirements:"Software delivery",description:"Fixture vacancy for local testing."}],
 testimonials:[{id:"r1",client_name:"QA individual",company:"QA company",rating:4.5,quote:"Local test quotation only.",is_visible:true}],
 pricing_plans:[{id:"plan-a",name:"QA package A",price_usd:"25",price_pkr:"50",features:"One feature",is_active:true},{id:"plan-b",name:"QA package B",price_usd:"50",price_pkr:"100",features:"One feature\nTwo features",is_active:true}],
 certificates:["active","inactive","expired"].map(status=>({id:"PROLX-QA-"+status.toUpperCase(),status:status==="expired"?"active":status,title:"QA credential",recipient_name:"QA recipient",issued_by:"PROLX",issue_date:"2020-01-01",expiry_date:status==="expired"?"2020-12-31":null,category:"Training"})),
 site_settings:[],contacts:[],consultations:[]
};
let populated=false,fail=false;
const server=http.createServer(async(req,res)=>{
 const url=new URL(req.url,"http://127.0.0.1");const name=url.pathname.split("/").at(-1);
 const send=(code,data)=>{res.writeHead(code,{"Content-Type":"application/json","Cache-Control":"no-store"});res.end(data===null?"":JSON.stringify(data));};
 if(url.pathname==="/fixture/state"&&req.method==="POST"){populated=url.searchParams.get("populated")==="1";fail=url.searchParams.get("fail")==="1";return send(200,{populated,fail});}
 if(url.pathname==="/fixture/writes")return send(200,{contacts:tables.contacts,consultations:tables.consultations});
 if(!url.pathname.startsWith("/rest/v1/")||!(name in tables))return send(404,{message:"No fixture for route"});
 if(fail)return send(503,{message:"Fixture unavailable"});
 if(req.method==="POST"&&["contacts","consultations"].includes(name)){let body="";for await(const chunk of req)body+=chunk;tables[name].push(JSON.parse(body));return send(201,null);}
 if(req.method!=="GET")return send(405,{message:"Unsupported fixture operation"});
 let rows=populated?tables[name]:[];for(const [key,value] of url.searchParams){if(value.startsWith("eq."))rows=rows.filter(r=>String(r[key])===value.slice(3));}
 return send(200,rows);
});
server.listen(45679,"127.0.0.1",()=>console.log("Local public-content fixture on 45679"));

