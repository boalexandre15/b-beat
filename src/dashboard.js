const ICON = "data:image/svg+xml," + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#1a7f4b"/>' +
  '<path d="M8 34h12l6-16 10 30 7-14h13" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></svg>');

export function dashboard(cfg) {
  const t = cfg.t.dashboard;
  const nonce = crypto.randomUUID();
  const html = `<!doctype html><html lang="${cfg.lang === "pt" ? "pt-BR" : "en"}"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>${t.title}</title><link rel="icon" href="${ICON}"><style nonce="${nonce}">
:root{color-scheme:light dark;--bg:#f4f1ea;--fg:#1b1b1b;--mut:#6b675e;--card:#fff;--ok:#1a7f4b;--ob:#c2410c;--bad:#b91c1c;--line:#2563eb;--bd:#e3ded2}
@media(prefers-color-scheme:dark){:root{--bg:#111110;--fg:#f1efe8;--mut:#9a958a;--card:#1b1b19;--ok:#4ade80;--ob:#fb923c;--bad:#f87171;--line:#60a5fa;--bd:#2c2b27}}
*{box-sizing:border-box}body{margin:0 auto;background:var(--bg);color:var(--fg);font:16px/1.4 system-ui,sans-serif;padding:20px 16px 40px;max-width:760px}
h1{font-size:18px;margin:0}h2{font-size:13px;font-weight:400;color:var(--mut);margin:0}#updated{margin:2px 0 14px;color:var(--mut);font-size:13px;min-height:18px}
.box{background:var(--card);border:1px solid var(--bd);border-radius:12px;padding:12px;margin-bottom:10px}
#state{font-size:28px;font-weight:700}#detail{color:var(--mut);font-size:14px}
.grid{display:grid;grid-template-columns:repeat(2,1fr);gap:0 10px}@media(min-width:560px){.grid{grid-template-columns:repeat(4,1fr)}}
.grid strong{font-size:24px;font-variant-numeric:tabular-nums}svg{width:100%;height:110px;display:block}
.ok{color:var(--ok)}.ob{color:var(--ob)}.bad{color:var(--bad)}
input,button{font:inherit;padding:8px 12px;border-radius:8px}input{width:100%;margin-top:6px;border:1px solid var(--bd);background:var(--card);color:var(--fg)}
button{margin-top:8px;border:0;background:#2563eb;color:#fff;cursor:pointer}[hidden]{display:none!important}
</style></head><body><h1>${t.title}</h1><div id="updated"></div>
<form id="login" hidden><label for="token">${t.askToken}</label><input id="token" type="password" autocomplete="off" required><button>${t.signIn}</button></form>
<main id="app" hidden><div class="box" role="status"><div id="state"></div><div id="detail"></div></div>
<div class="grid"><div class="box"><h2>${t.battery}</h2><strong id="b"></strong></div><div class="box"><h2>${t.batteryVoltage}</h2><strong id="v"></strong></div>
<div class="box"><h2>${t.load}</h2><strong id="l"></strong></div><div class="box"><h2>${t.input}</h2><strong id="i"></strong></div></div>
<div class="box"><h2>${t.chartBattery}</h2><svg id="c1" viewBox="0 0 600 110" preserveAspectRatio="none" aria-hidden="true"></svg></div>
<div class="box"><h2>${t.chartVoltage}</h2><svg id="c2" viewBox="0 0 600 110" preserveAspectRatio="none" aria-hidden="true"></svg></div></main>
<script nonce="${nonce}">
const T=${JSON.stringify(t).replace(/</g, "\\u003c")};
const $=id=>document.getElementById(id),onBattery=s=>s.split(" ").includes("OB");
const keep=v=>{try{v?localStorage.setItem("token",v):localStorage.removeItem("token")}catch{}};
let token="";try{token=localStorage.getItem("token")||""}catch{}
function show(app){$("app").hidden=!app;$("login").hidden=app}
$("login").onsubmit=e=>{e.preventDefault();token=$("token").value.trim();keep(token);load()};
function chart(id,points,field,min,max){
  const p=points.filter(x=>x[field]!=null);if(p.length<2){$(id).innerHTML="";return}
  const v=p.map(x=>x[field]),lo=min??Math.min(...v)-.1,hi=max??Math.max(...v)+.1,t0=p[0].t,dt=Math.max(1,p.at(-1).t-t0);
  const xy=x=>[((x.t-t0)/dt*600).toFixed(1),(105-(x[field]-lo)/(hi-lo)*100).toFixed(1)];
  $(id).innerHTML='<path d="M'+p.map(x=>xy(x).join(" ")).join("L")+'" fill="none" stroke="var(--line)" stroke-width="2" vector-effect="non-scaling-stroke"/>'
    +p.filter(x=>onBattery(x.status)).map(x=>{const[a,b]=xy(x);return'<circle cx="'+a+'" cy="'+b+'" r="2" fill="var(--ob)"/>'}).join("")}
async function load(){
  if(!token)return show(false);
  try{
    const r=await fetch("/ups.json",{headers:{Authorization:"Bearer "+token},cache:"no-store"});
    if(r.status===401){token="";keep("");return show(false)}
    if(!r.ok)throw 0;
    const{now,last:u,history}=await r.json();show(true);
    if(!u){$("state").textContent=T.empty;return}
    const min=Math.round((now-u.t)/60000),ob=onBattery(u.status);
    const state=(text,cls,detail)=>{$("state").textContent=text;$("state").className=cls;$("detail").textContent=detail};
    if(min>=12)state(T.stale.replace("{min}",min),"bad",T.last+" "+(ob?T.onBattery:T.onMains).toLowerCase());
    else if(ob)state(T.onBattery,"ob",T.outage.replace("{min}",Math.round((now-u.on_battery_since)/60000)));
    else state(T.onMains,"ok",T.normal);
    const f=(v,unit,digits)=>v==null?"?":v.toFixed(digits)+unit;
    $("b").textContent=f(u.battery,"%",0);$("v").textContent=f(u.battery_voltage," V",2);
    $("l").textContent=f(u.load,"%",1);$("i").textContent=f(u.input_voltage," V",0);
    chart("c1",history,"battery",0,100);chart("c2",history,"battery_voltage");
    $("updated").textContent=T.updated+" "+new Date().toLocaleTimeString(document.documentElement.lang);
  }catch{$("updated").textContent=T.failed;if($("app").hidden)show(false)}}
load();setInterval(load,30000);
</script></body></html>`;
  return new Response(html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "Content-Security-Policy": `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; img-src data:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
    },
  });
}
