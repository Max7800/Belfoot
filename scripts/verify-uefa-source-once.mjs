import { readFile } from "node:fs/promises";
import { performance } from "node:perf_hooks";
const asModule = (s) => "data:text/javascript;base64," + Buffer.from(s).toString("base64");
const lib = await import(asModule(await readFile("lib/uefaProvisionalDraw.js", "utf8")));
globalThis.__draw = lib;
const raw = await readFile("modules/football/uefaProvisionalSync.js", "utf8");
const mod = await import(asModule("const { parseEuro2028Groups, UEFA_EURO_2028_DRAW_URL, UEFA_EURO_2028_PROVISIONAL_KEY, validateProvisionalGroups } = globalThis.__draw;\n" + raw.replace(/^import .*;\s*$/gm, "")));
const cpuStart = process.cpuUsage(), start = performance.now();
const response = await fetch(lib.UEFA_EURO_2028_DRAW_URL, { cache: "no-store", redirect: "error", signal: AbortSignal.timeout(12000) });
if (!response.ok || !response.body || Number(response.headers.get("content-length")) > 2_000_000) throw Error("Source indisponible ou trop volumineuse: " + response.status);
const reader = response.body.getReader(), chunks = []; let size = 0;
for (;;) { const { value, done } = await reader.read(); if (done) break; size += value.byteLength; if (size > 2_000_000) { await reader.cancel(); throw Error("Réponse trop volumineuse"); } chunks.push(value); }
reader.releaseLock();
const groups = mod.parseEuro2028Article(Buffer.concat(chunks).toString("utf8"));
const cpu = process.cpuUsage(cpuStart), wall = performance.now() - start;
console.log(JSON.stringify({http:response.status, bytes:size, groups:groups.length, valid:lib.validateProvisionalGroups(groups), belgium:lib.groupsForCountry(groups,"Belgium").map(g=>g.label), wallMs:Math.round(wall), cpuMs:Math.round((cpu.user+cpu.system)/1000)}));
if(groups.length!==12 || !lib.validateProvisionalGroups(groups) || lib.groupsForCountry(groups,"Belgium").map(g=>g.label).join(",")!=="Groupe F,Groupe I") process.exit(1);
