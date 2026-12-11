import { chromium } from "playwright";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
const browserPath=execFileSync("which",["google-chrome"],{encoding:"utf8"}).trim();
const browser=await chromium.launch({executablePath:browserPath,headless:true,args:["--no-sandbox"]});
const comps=[
 {id:"league",slug:"pro-league",name:"Pro League",competition_type:"league",competition_scope:"national",provider:"apifootball",external_id:"144",public_visible:true},
 {id:"europe",slug:"ligue-conference",name:"Ligue Conférence",competition_type:"league",competition_scope:"europe",provider:"apifootball",external_id:"848",public_visible:true},
 {id:"cup",slug:"croky-cup",name:"Croky Cup",competition_type:"cup",competition_scope:"national",provider:"apifootball",external_id:"147",public_visible:true},
 {id:"u21",slug:"international-38",name:"Euro U21",competition_type:"hybrid",competition_scope:"international",provider:"apifootball",external_id:"38",public_visible:true}
];
const seasons=comps.map(c=>({id:"season-"+c.id,competition_id:c.id,label:c.id==="u21"?"2027-2028":"2026-2027",public_active:true,import_status:"active"}));
const clubs=[{id:"bel",name:"Saint-Trond",team_type:"club",ext:{country:"Belgium"}},{id:"ajax",name:"Ajax",ext:{country:"Netherlands"}},{id:"charleroi",name:"Sporting Charleroi",ext:{country:"Belgium"}},{id:"genk",name:"Genk",ext:{country:"Belgium"}}];
const matches=[
 {id:"europe-result",competition_id:"europe",season_id:"season-europe",home_club_id:"bel",away_club_id:"ajax",status:"finished",home_score:2,away_score:0,round_number:5,phase:"League Stage",kickoff:"2026-12-10T20:00:00Z"},
 {id:"cup-result",competition_id:"cup",season_id:"season-cup",home_club_id:"charleroi",away_club_id:"bel",status:"finished",home_score:2,away_score:1,round_number:4,phase:"Quarter-finals",kickoff:"2026-12-05T16:30:00Z"},
 {id:"league-result",competition_id:"league",season_id:"season-league",home_club_id:"bel",away_club_id:"genk",status:"finished",home_score:3,away_score:3,round_number:17,phase:"Regular Season",kickoff:"2026-11-29T12:30:00Z"},
 {id:"u21-fixture",competition_id:"u21",season_id:"season-u21",home_club_id:"bel",away_club_id:"genk",status:"scheduled",home_score:null,away_score:null,round_number:1,phase:"Group Stage",kickoff:"2027-06-17T18:00:00Z"}
];
const names=[["ENG","Angleterre"],["FRA","France"],["POL","Pologne"],["SRB","Serbie"],["ALB","Albanie"],["ESP","Espagne"],["FIN","Finlande"],["ITA","Italie"],["CRO","Croatie"],["CZE","Tchéquie"],["GRE","Grèce"],["POR","Portugal"],["BEL","Belgique"],["GER","Allemagne"],["NED","Pays-Bas"],["NOR","Norvège"]];
const groups=Array.from({length:4},(_,i)=>({id:"g"+i,label:"Groupe "+String.fromCharCode(65+i),teams:names.slice(i*4,i*4+4).map(([code,name])=>({id:code,code,name}))}));
const settings={football_uefa_draw_snapshots:{"euro-u21-2027-finals":{observedAt:"2026-12-10T16:00:00Z",groups}}};
async function setup(viewport) {
 const context=await browser.newContext({viewport});
 await context.route("https://fake.supabase.co/**",async route=>{
  const request=route.request(), url=new URL(request.url()), name=url.pathname.split("/").pop(), q=url.searchParams;
  let rows=name==="competitions"?comps:name==="seasons"?seasons:name==="clubs"?clubs:name==="matches"?matches:name==="site_settings"?[{id:1,data:settings}]:[];
  if(q.has("id")&&q.get("id").startsWith("eq.")) rows=rows.filter(x=>String(x.id)===q.get("id").slice(3));
  if(q.has("competition_id")&&q.get("competition_id").startsWith("eq.")) rows=rows.filter(x=>String(x.competition_id)===q.get("competition_id").slice(3));
  if(q.has("season_id")&&q.get("season_id").startsWith("eq.")) rows=rows.filter(x=>String(x.season_id)===q.get("season_id").slice(3));
  if(name==="matches" && q.has("or")) rows=rows.filter(x=>x.home_club_id==="bel"||x.away_club_id==="bel").filter(x=>x.competition_id!=="u21");
  if(name==="matches" && q.get("status")==="eq.live") rows=[];
  let data=rows;
  if((request.headers().accept||"").includes("application/vnd.pgrst.object+json")) data=rows[0]||null;
  await route.fulfill({status:200,contentType:"application/json",headers:{"access-control-allow-origin":"*","content-range":"0-1/2"},body:JSON.stringify(data)});
 });
 return context;
}
async function waitServer() { for(let i=0;i<60;i++){try{const r=await fetch("http://localhost:3000");if(r.status<500)return;}catch{}await new Promise(r=>setTimeout(r,1000));}throw Error("Serveur indisponible");}
await waitServer();
try {
 for(const [label,viewport] of [["ordinateur",{width:1440,height:900}],["mobile",{width:390,height:844}]]) {
  const context=await setup(viewport),page=await context.newPage();
  page.on("pageerror",(error)=>console.log("BROWSER_ERROR:",error.message));
  await page.goto("http://localhost:3000/clubs/bel",{waitUntil:"domcontentloaded"});
  const section=page.locator("section").filter({has:page.getByRole("heading",{name:"Derniers matchs"})}).first();
  await section.waitFor({state:"visible",timeout:30000});
  const links=await section.locator('a[href^="/matchs/"]').evaluateAll(nodes=>nodes.map(n=>n.getAttribute("href")));
  assert.deepEqual(links.slice(0,3),["/matchs/europe-result","/matchs/cup-result","/matchs/league-result"]);
  await page.screenshot({path:"/tmp/belfoot-"+label+"-club.png",fullPage:true});
  await page.goto("http://localhost:3000/competitions/international-38?tab=classement",{waitUntil:"domcontentloaded"});
  await page.getByRole("heading",{name:"EURO U21 2027 · tirage officiel"}).waitFor({state:"visible",timeout:30000});
  const groupA=page.locator("section").filter({has:page.getByRole("heading",{name:"Groupe A",exact:true})}).first();
  const groupD=page.locator("section").filter({has:page.getByRole("heading",{name:"Groupe D",exact:true})}).first();
  assert.equal(await groupA.locator("li").count(),4);
  assert.equal(await groupD.locator("li").count(),4);
  assert.equal(await groupD.getByText("Belgique",{exact:true}).count(),1);
  assert.equal(await groupD.locator('img[src*="/be.png"]').count(),1);
  await page.screenshot({path:"/tmp/belfoot-"+label+"-groupes.png",fullPage:true});
  console.log(label+": club toutes compétitions et groupes UEFA OK");
  await context.close();
 }
} finally { await browser.close(); }
