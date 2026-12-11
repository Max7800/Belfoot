import { chromium } from "playwright";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
const browserPath = execFileSync("which", ["google-chrome"], {encoding:"utf8"}).trim();
const browser = await chromium.launch({executablePath:browserPath, headless:true, args:["--no-sandbox"]});
const fakeComp = {id:"comp-test",slug:"ligue-conference",name:"Conférence League",competition_scope:"europe",competition_type:"league",public_visible:true,provider:"apifootball",external_id:"848"};
const fakeSeason = {id:"season-test",competition_id:"comp-test",label:"2026-2027",public_active:true,import_status:"active"};
const fakeClubs = [
 {id:"bel",name:"La Gantoise",ext:{country:"Belgium"}},
 {id:"opp",name:"Adversaire",ext:{country:"France"}},
 {id:"other",name:"Autre club",ext:{country:"Germany"}}
];
const fakeMatches = [
 {id:"match-belge",competition_id:"comp-test",season_id:"season-test",home_club_id:"bel",away_club_id:"opp",status:"finished",home_score:1,away_score:1,round_number:4,phase:"League Stage",kickoff:"2026-12-03T20:00:00Z"},
 {id:"match-autre",competition_id:"comp-test",season_id:"season-test",home_club_id:"opp",away_club_id:"other",status:"finished",home_score:2,away_score:0,round_number:5,phase:"League Stage",kickoff:"2026-12-10T20:00:00Z"}
];
const user = {id:"00000000-0000-4000-8000-000000000001",aud:"authenticated",role:"authenticated",email:"test@example.invalid"};
const enc = (obj) => Buffer.from(JSON.stringify(obj)).toString("base64url");
const token = enc({alg:"none",typ:"JWT"})+"."+enc({sub:user.id,role:"authenticated",exp:Math.floor(Date.now()/1000)+3600})+".";
const session = {access_token:token,refresh_token:"fixture",token_type:"bearer",expires_at:Math.floor(Date.now()/1000)+3600,expires_in:3600,user};
async function setup(viewport) {
 const context = await browser.newContext({viewport});
 await context.addInitScript((data) => localStorage.setItem("sb-fake-auth-token",JSON.stringify(data)),session);
 await context.route("https://fake.supabase.co/**", async route => {
   const request=route.request(), url=new URL(request.url()), name=url.pathname.split("/").pop();
   console.log("MOCK:", name, url.searchParams.toString());
   let data = name==="competitions" ? [fakeComp] : name==="seasons" ? [fakeSeason] : name==="matches" ? fakeMatches : name==="clubs" ? fakeClubs : name==="profiles" ? [{role:"admin"}] : name==="site_settings" ? [{id:1,data:{}}] : [];
   if (url.pathname.includes("/auth/v1/user")) data = user;
   else if ((request.headers().accept||"").includes("application/vnd.pgrst.object+json")) data = data[0] || null;
   await route.fulfill({status:200,contentType:"application/json",headers:{"access-control-allow-origin":"*","content-range":"0-1/2"},body:JSON.stringify(data)});
 });
 return context;
}
async function waitServer() { for(let i=0;i<60;i++){ try { const r=await fetch("http://localhost:3000"); if(r.status<500)return; } catch {} await new Promise(r=>setTimeout(r,1000)); } throw Error("Serveur de test indisponible"); }
await waitServer();
try {
 for (const [label,viewport] of [["ordinateur",{width:1440,height:900}],["mobile",{width:390,height:844}]]) {
  const context = await setup(viewport), page = await context.newPage();
  await page.goto("http://localhost:3000/competitions/ligue-conference?tab=matchs",{waitUntil:"domcontentloaded"});
  if(label==="mobile") await page.getByRole("button",{name:"Liste",exact:true}).click({timeout:30000});
  const first = page.locator("details").filter({hasText:"Journée 4"}).first();
  await first.waitFor({state:"visible",timeout:30000}).catch(async (error) => { console.log("PAGE:", await page.locator("body").innerText()); await page.screenshot({path:"/tmp/belfoot-echec.png",fullPage:true}); throw error; });
  assert.equal(await first.getAttribute("open"),"");
  assert.equal(await first.getByText("Club belge",{exact:true}).count(),1);
  assert.equal(await page.getByText("Club belge",{exact:true}).count(),1);
  await first.locator("summary").click();
  assert.equal(await first.getAttribute("open"),null);
  await first.locator("summary").click();
  assert.equal(await first.getAttribute("open"),"");
  await page.screenshot({path:"/tmp/belfoot-"+label+"-matchs.png",fullPage:true});
  await page.goto("http://localhost:3000/admin/dashboard",{waitUntil:"domcontentloaded"});
  await page.getByRole("heading",{name:"Vue d'ensemble"}).waitFor({state:"visible",timeout:30000});
  if(label==="mobile") { await page.getByRole("button",{name:"Ouvrir le menu"}).last().click(); await page.waitForFunction(() => { const aside = document.querySelector("[data-force-dark] aside"); return aside && aside.getBoundingClientRect().left >= -1; }); }
  const search = page.getByPlaceholder("Trouver un réglage…").filter({visible:true}).first();
  await search.fill("fiabilite");
  await page.getByRole("link",{name:"Fiabilité des sources"}).filter({visible:true}).first().waitFor({state:"visible"});
  await page.screenshot({path:"/tmp/belfoot-"+label+"-admin.png",fullPage:true});
  console.log(label+": journées, clubs belges et recherche admin OK");
  await context.close();
 }
} finally { await browser.close(); }
