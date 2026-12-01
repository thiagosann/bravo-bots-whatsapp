process.env.WHATSAPP_TOKEN="x"; process.env.WHATSAPP_PHONE_ID="123"; process.env.VERIFY_TOKEN="verif"; process.env.DISTRIBUIDORA_WA="5588999990000"; process.env.PAINEL_SENHA="s3nha";
const B=process.argv[2] || new URL(".", import.meta.url).pathname.replace(/\/$/, "");
const enviados=[]; const realFetch=globalThis.fetch;
globalThis.fetch=async(url,opt)=>{ if(String(url).includes("graph.facebook.com")){ enviados.push(JSON.parse(opt.body)); return new Response(JSON.stringify({messages:[{id:"x"}]}),{status:200}); } return realFetch(url,opt); };
const wh=await import(B+"/api/webhook.js"); const pn=await import(B+"/api/painel.js");
let k=0; const CLI="5588911112222";
const msg=(m)=>({entry:[{changes:[{value:{contacts:[{profile:{name:"Maria Teste"}}],messages:[{from:CLI,id:"m"+(++k),...m}]}}]}]});
const post=async(m)=>{ const before=enviados.length; const r=await wh.POST(new Request("https://x/api/webhook",{method:"POST",body:JSON.stringify(msg(m))})); const novos=enviados.slice(before); for(const e of novos){ const b=e.text?.body||e.interactive?.body?.text; const opts=(e.interactive?.action?.buttons||[]).map(x=>x.reply.title).concat((e.interactive?.action?.sections?.[0]?.rows||[]).map(x=>x.title)); console.log(`→ ${e.to===CLI?"CLIENTE":"DISTRIB"}: ${b.replace(/\n/g," | ")}${opts.length?"  ["+opts.join(" / ")+"]":""}`);} return r.status; };
const T=(t)=>({type:"text",text:{body:t}}); const BT=(id)=>({type:"interactive",interactive:{type:"button_reply",button_reply:{id}}}); const L=(id)=>({type:"interactive",interactive:{type:"list_reply",list_reply:{id}}});
// verify
console.log("GET verify:", (await wh.GET(new Request("https://x/api/webhook?hub.mode=subscribe&hub.verify_token=verif&hub.challenge=42"))).status, "/ errado:", (await wh.GET(new Request("https://x/api/webhook?hub.mode=subscribe&hub.verify_token=no&hub.challenge=42"))).status);
console.log("\n== Pedido completo =="); 
for (const m of [T("oi"),L("prod:gas13"),BT("q:2"),BT("mais:sim"),L("prod:agua20"),T("3"),BT("mais:nao"),T("abc"),T("Rua das Flores, 123, Centro"),T("casa azul"),BT("pag:dinheiro"),T("300"),BT("nome:ok"),BT("ok")]) { console.log("← "+JSON.stringify(m.text?.body||m.interactive?.button_reply?.id||m.interactive?.list_reply?.id)); await post(m); }
console.log("\n== Repetida (mesmo id) =="); k--; console.log(await post(T("oi")), "(nenhuma resposta acima = ok)"); k++;
console.log("\n== Localização + Pix + nome digitado ==");
for (const m of [T("oi"),L("prod:agua10"),BT("q:1"),BT("mais:nao"),{type:"location",location:{latitude:-3.68,longitude:-40.34,name:"Casa"}},BT("ref:pular"),BT("pag:pix"),T("João"),BT("ok")]) await post(m);
console.log("\n== Atendente e silêncio =="); await post(T("oi")); await post(L("atend")); await post(T("alô?")); await post(T("menu"));
console.log("\n== Distribuidora escrevendo para o bot (deve ignorar) =="); const S=enviados.length; await wh.POST(new Request("https://x/",{method:"POST",body:JSON.stringify({entry:[{changes:[{value:{messages:[{from:"5588999990000",id:"zz",type:"text",text:{body:"oi"}}]}}]}]})})); console.log("respostas:",enviados.length-S);
// painel
const auth={authorization:"Basic "+Buffer.from("x:s3nha").toString("base64")};
let r=await pn.GET(new Request("https://x/painel",{headers:auth})); let h=await r.text(); console.log("\npainel status",r.status,"pedidos:",(h.match(/<article/g)||[]).length, h.includes("Rua das Flores")?"(endereço ok)":"");
r=await pn.POST(new Request("https://x/painel",{method:"POST",headers:{...auth,"content-type":"application/x-www-form-urlencoded"},body:"n=1&status=saiu"})); console.log("mudar status:",r.status);
h=await (await pn.GET(new Request("https://x/painel",{headers:auth}))).text(); console.log("pedido 1 saiu?", /class="p saiu"/.test(h));
console.log("painel sem senha:", (await pn.GET(new Request("https://x/painel"))).status);
