
const $=s=>document.querySelector(s);
function notify(m){const t=$("#toast");t.textContent=m;try{t.hidePopover()}catch(e){}try{t.showPopover()}catch(e){}clearTimeout(notify.t);notify.t=setTimeout(()=>{try{t.hidePopover()}catch(e){}},6000)}
function hideToast(){const t=$("#toast");clearTimeout(notify.t);try{t.hidePopover()}catch(e){}}
function inform(m){return new Promise(res=>{const d=$("#ask"),n=$("#askN"),y=$("#askY");d.querySelector("p").textContent=m;n.style.display="none";y.textContent="OK";const done=()=>{d.onclose=null;d.close();res()};y.onclick=done;d.onclose=()=>{if(!d.open)done()};d.showModal()})}
function ask(m,yes){return new Promise(res=>{const d=$("#ask");d.querySelector("p").textContent=m;$("#askN").style.display="";$("#askY").textContent=yes||"Yes, continue";const done=v=>{d.onclose=null;d.close();res(v)};$("#askY").onclick=()=>done(true);$("#askN").onclick=()=>done(false);d.onclose=()=>{if(!d.open)res(false)};d.showModal()})}
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const r2=n=>Math.round((+n||0)*100)/100,P=n=>(n<0?"-":"")+"£"+Math.abs(+n||0).toLocaleString("en-GB",{minimumFractionDigits:2,maximumFractionDigits:2});
const today=()=>new Date().toLocaleDateString("en-CA"),thisM=()=>today().slice(0,7);
const dim=m=>{const[a,b]=m.split("-").map(Number);return new Date(a,b,0).getDate()};
const addD=(d,n)=>{const t=new Date(d+"T12:00:00");t.setDate(t.getDate()+n);return t.toISOString().slice(0,10)};
const fd=d=>d?new Date(d+"T12:00:00").toLocaleDateString("en-GB",{day:"numeric",month:"short",year:"numeric"}):"—";
const mn=m=>new Date(m+"-15T12:00:00").toLocaleDateString("en-GB",{month:"long",year:"numeric"});
const TAB=Math.random().toString(36).slice(2)+Date.now().toString(36);let ME={name:"Someone"},ADM=false,SA=false,LK=null,lkUnsub=null,lkId=null,lkTimer=null;
let db=null,S={councils:[],placements:[],invoices:[],settings:{}},view="dash",F={q:"",st:""},ready={},canW=true;
async function saveSettings(o){await db.doc("settings/main").set(o);S.settings=o}
const sum=a=>r2((a||[]).reduce((t,x)=>t+(+x.amount||0),0));
// Money model: tot = stored flat amount (sum of lines, set on create/edit).
// adj() sums adjustments; credit notes are stored as POSITIVE values and subtracted in bal().
// paid() sums bank payments. rem() sums remittances (not the same as paid).
// bal = tot - paid - adj, floored at 0. A negative credit note would increase the balance — don't allow it.
const tot=i=>r2(i.amount),paid=i=>sum(i.payments),rem=i=>sum(i.remittances),adj=i=>sum(i.adjustments);
const bal=i=>Math.max(0,r2(tot(i)-paid(i)-adj(i))),awaiting=i=>Math.max(0,r2(rem(i)-paid(i)));
const days=i=>Math.floor((new Date(today())-new Date(i.dueDate))/864e5);
const st=i=>{if(i.status==="Cancelled")return i.status;if(tot(i)<=.005)return"Invalid";if(["Draft","Approved","Disputed"].includes(i.status))return i.status;if(bal(i)<=.005)return"Paid";
 if(days(i)>0)return"Overdue";if(paid(i)>0)return"Part-paid";if(rem(i)>0)return"Remitted";return"Sent"};
const open=i=>!["Draft","Approved","Cancelled","Paid","Invalid"].includes(st(i));
// Dashboard totals. Each tile and the matching choice in the Invoices "Status" list use the same rule, so they always agree.
// [name in the list, which invoices, how much of each counts, wording after the amount]
const owedIn=i=>Math.min(awaiting(i),bal(i)),bankedIn=i=>sum((i.payments||[]).filter(p=>p.date?.slice(0,7)===thisM()));
const GR={open:["All open (still to collect)",open,bal,"still to collect"],rnb:["Remitted, not in bank",i=>open(i)&&owedIn(i)>.005,owedIn,"remitted, not in bank"],mon:["Banked this month",i=>(i.payments||[]).some(p=>p.date?.slice(0,7)===thisM()),bankedIn,"banked this month"],uns:["Not yet sent",i=>["Draft","Approved"].includes(st(i)),tot,"not yet sent"]};
const grL=k=>S.invoices.filter(GR[k][1]),grT=(k,L)=>r2(L.reduce((t,i)=>t+GR[k][2](i),0));
// Extra filters used when a chart on the Dashboard is clicked: [which invoices, wording shown above the list].
const needsAtt=i=>["Overdue","Disputed","Invalid"].includes(st(i))||(rem(i)>0&&rem(i)<tot(i)-adj(i)-.005&&open(i));
function XF(k){const[t,a,b]=String(k||"").split("|");
 if(t==="wk")return[i=>open(i)&&st(i)!=="Disputed"&&i.dueDate>=a&&(!b||i.dueDate<=b),"unpaid and due "+(b?fd(a)+" to "+fd(b):"from "+fd(a)+" onwards")];
 if(t==="age")return[i=>open(i)&&(a===""||days(i)>=+a)&&(b===""||days(i)<=+b),a===""?"unpaid and not yet due":"unpaid and "+(b===""?"more than "+(a-1):a+"–"+b)+" days past the due date"];
 if(t==="att")return[needsAtt,"needing attention"];
 return null}
const cn=id=>S.councils.find(c=>c.id===id)?.name||"Unknown council";
const nextNo=(ini,taken=[])=>{let m=0,w=3;const iniU=ini.toUpperCase();[...S.invoices.map(i=>i.number),...taken].forEach(n=>{const x=String(n).toUpperCase().trim().match(/^#?([A-Z]+)(\d+)$/);if(x&&x[1]===iniU){m=Math.max(m,+x[2]);w=Math.max(w,String(x[2]).length)}});return iniU+String(m+1).padStart(w,"0")};
// A record as text, whatever order its fields come back from the database in.
const sigOf=x=>JSON.stringify(x,(k,v)=>v&&typeof v==="object"&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(n=>[n,v[n]])):v);
const SIG={};// last data seen per collection: timed reloads that bring nothing new don't redraw the page
function dataIn(name,val){const sig=JSON.stringify(val);if(SIG[name]===sig)return false;SIG[name]=sig;S[name]=val;return true}
function dataChanged(){render(1);if(view==="activity")actSoon()}
function sub(name){db.collection(name).onSnapshot(s=>{const v=s.docs.map(d=>({id:d.id,...d.data()})),first=!ready[name];ready[name]=1;if(dataIn(name,v)||first)dataChanged()},e=>{$("#main").innerHTML=`<p class="warn">Could not load ${name}: ${esc(e.message)}</p>`})}
async function init(){
 try{const c=await claude.use("db");db=c;}catch(e){}
 if(!db){$("#main").innerHTML='<p class="warn">Could not connect to the database.</p>';return}
 const u=await claude.use("user");canW=u?(await u.can("data.write"))!==false:true;ADM=u?!!(await u.canEdit()):true;SA=u&&u.isAdmin?!!(await u.isAdmin()):false;try{const m=await u.me();ME={name:(m.name||"").trim()||"Someone",email:m.email||null}}catch(e){}setInterval(()=>{paintLk()},5000);
 view=viewFromHash();if(view==="activity"){ACT.rows=[];ACT.done=false;actLoad()}
 ["councils","placements","invoices"].forEach(sub);subXero();if(ADM)db.doc("settings/xero-status").onSnapshot(x=>{const d=x.exists?x.data():{};if(dataIn("xpay",{n:(d.payProblems||[]).length,e:!!d.payError}))dataChanged()},()=>{});db.doc("settings/main").onSnapshot(x=>{if(dataIn("settings",x.exists?x.data():{}))dataChanged()});
 setTimeout(()=>{if(!ready.invoices)render()},10000);
}
const save=async i=>{const exp=i.rev||0,{id,...d}=i;d.history=[...(d.history||[])];
 // doc_set enforces the rev check server-side inside a FOR UPDATE lock — no client-side pre-check needed.
 let g;try{g=await db.doc("locks/s-"+id).acquire({holder:TAB,ttlMs:4000})}catch(e){g={acquired:true}}
 if(!g.acquired)throw new Error("Someone else is saving this invoice at this moment. Please try again in a few seconds.");
 d.rev=exp+1;await db.collection("invoices").doc(id).set(d,{expectedRev:exp});i.rev=d.rev};
const log=(i,t)=>{i.history=[...(i.history||[]),{d:today(),t}]};
// Small line icons for the side menu and the Dashboard boxes.
const ICO={dash:'<path d="M3 11 12 4l9 7v9h-6v-6H9v6H3z"/>',inv:'<path d="M6 3h9l4 4v14H6zM9 12h7M9 16h7"/>',batch:'<path d="M12 5v14M5 12h14"/>',reports:'<path d="M4 4v16h16M8 16v-4M12 16V8M16 16v-6"/>',councils:'<path d="M4 21V9l8-5 8 5v12M9 21v-7h6v7"/>',placements:'<circle cx="9" cy="8" r="3.5"/><path d="M3 20c0-4 3-6 6-6s6 2 6 6M16 5a3.5 3.5 0 0 1 0 7M18 14c2 1 3 3 3 6"/>',settings:'<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>',auto:'<path d="M13 3 5 14h6l-1 7 8-11h-6z"/>',activity:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',help:'<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 .8-1 1.7M12 17v.2"/>',mail:'<path d="M3 6h18v12H3zM3 7l9 6 9-6"/>',bank:'<path d="M3 9l9-5 9 5zM5 9v8M10 9v8M14 9v8M19 9v8M3 20h18"/>',send:'<path d="M4 12 20 4l-6 16-3-7z"/>'};
const ico=(k,s=18)=>`<svg aria-hidden="true" width="${s}" height="${s}" viewBox="0 0 24 24">${ICO[k]}</svg>`;
const MENU=[["Overview",[["dash","Dashboard"],["inv","Invoices"],["batch","Raise invoices"],["reports","Reports"]]],["Records",[["councils","Councils"],["placements","Placements"]]],["Manage",[["auto","Automation"],["activity","Activity log"],["settings","Settings"],["help","How to use"]]]];
function paintNav(){const od=S.invoices.filter(i=>st(i)==="Overdue").length;
 $("#nav").innerHTML=MENU.map(([g,L])=>`<span class="ng">${g}</span>`+L.filter(([k])=>k!=="activity"||ADM).map(([k,l])=>`<button class="${view===k?"on":""}" ${view===k?'aria-current="page"':""} data-v="${k}" title="${l}">${ico(k)}<span class="nl">${l}</span>${k==="inv"&&od?`<span class="nb" title="${od} overdue" aria-label="${od} overdue">${od}</span>`:""}</button>`).join("")).join("")}
// On a narrow screen the menu opens from the button at the top, and closes once a page is chosen.
function menuOpen(on){const h=$("header");h.classList.toggle("open",on);$("#menu").setAttribute("aria-expanded",String(on))}
document.addEventListener("click",e=>{if(e.target.closest("#menu"))return menuOpen(!$("header").classList.contains("open"));if($("header").classList.contains("open")&&(e.target.closest("#nav [data-v],.brand")||!e.target.closest("header")))menuOpen(false)});
document.addEventListener("keydown",e=>{if(e.key==="Escape"&&$("header").classList.contains("open")){menuOpen(false);$("#menu").focus()}});
// On a wide screen the menu can fold to a strip of icons. It starts open; each browser remembers the choice.
function menuFold(on){document.body.classList.toggle("fold",on);const b=$("#fold"),l=on?"Expand menu":"Collapse menu";b.setAttribute("aria-expanded",String(!on));b.title=l;b.querySelector("span").textContent=l}
let foldSaved=false;try{foldSaved=localStorage.getItem("tpp-menu")==="fold"}catch(e){}
menuFold(foldSaved);
$("#fold").addEventListener("click",()=>{const on=!document.body.classList.contains("fold");menuFold(on);try{localStorage.setItem("tpp-menu",on?"fold":"open")}catch(e){}});
// Page titles. The Dashboard has its own greeting.
const PT={inv:["Invoices","Search, filter and record what councils have paid"],batch:["Raise invoices","One invoice, or a whole month at once"],reports:["Reports","How the year is going"],councils:["Councils","Who you invoice, and how each one likes to be billed"],placements:["Placements","Customers, weekly rates and dates"],settings:["Settings","Access, company details and imports"],auto:["Automation","What runs by itself, and what comes next"],activity:["Activity log","Who changed what, and when"],help:["How to use","A guide to every part of the portal"]};
const pageTitle=()=>PT[view]?`<div class="pt"><h1>${PT[view][0]}</h1><p>${PT[view][1]}</p></div>`:"";
function render(bg){if(bg&&(editC||editP))return;if(bg&&typingIn())return deferRender();if(!bg)deferRender.on=0;const snap=bg?uiSnap($("#main")):null;/* a council/placement form is open: never wipe what is typed (incl. after a refused Save) */
 if(bg&&view==="batch"&&RM==="single"&&$("#main").contains(document.activeElement)&&["INPUT","SELECT","TEXTAREA"].includes(document.activeElement.tagName))return;
 if(bg&&view==="settings"&&render.shown==="settings")return;/* drawn once, then leave Settings alone while it is being edited */
 paintNav();
 // Moving to another page adds a step to the browser's history, so Back returns to the page before it.
 const moved=!bg&&render.shown&&render.shown!==view;render.shown=view;if(location.hash!=="#"+view)history[moved?"pushState":"replaceState"](null,"",location.pathname+location.search+"#"+view);
 const m=$("#main");m.classList.toggle("anim",!bg);/* charts draw themselves in when you open a page, not each time data refreshes */
 m.innerHTML=pageTitle()+(!ADM&&["councils","placements","settings"].includes(view)?'<p class="warn">Only editors can change this page. Ask the owner to give you Editor access.</p>':"")+(canW?"":'<p class="warn">You have read-only access.</p>')+({dash,inv,batch,reports,councils:vCouncils,placements:vPlacements,settings:vSettings,auto,help,activity}[view])();
 if(view==="settings"){paintTeam();paintWeekly();paintXero()}
 const o=$("#dlg");if(view==="batch"&&RM==="single")calcR();if(pendingOpen){const pi=S.invoices.find(x=>x.id===pendingOpen);if(pi){pendingOpen=null;detail(pi)}}if(o.open&&o.dataset.id&&!E){const i=S.invoices.find(x=>x.id===o.dataset.id);if(i&&!o.dataset.busy&&sigOf(i)!==o.dataset.sig){if(dlgBusy())dlgNote();else{const sc=o.scrollTop;detail(i,true);o.scrollTop=sc}}}
 paintWho();if(snap)uiRestore($("#main"),snap)
}
function dash(){return welcomeCard()+dashBody()}
function dashBody(){
 if(!S.invoices.length&&!S.councils.length)return`<div class="c"><h2>Welcome</h2><p>Nothing here yet. Add your councils and placements on the <b>Councils</b> and <b>Placements</b> tabs, then raise your first month.</p></div>`;
 const O=grL("open"),od=O.filter(i=>st(i)==="Overdue"),RB=grL("rnb"),BK=grL("mon"),NS=grL("uns");
 const money=grT("open",O),aw=grT("rnb",RB);
 const att=S.invoices.filter(needsAtt).sort((a,b)=>a.dueDate.localeCompare(b.dueDate));
 const nDr=NS.filter(i=>st(i)==="Draft").length,nAp=NS.length-nDr,nI=n=>n+" invoice"+(n===1?"":"s");
 const missing=inService(thisM()).filter(p=>!S.invoices.some(i=>i.placementId===p.id&&i.period===thisM()&&i.status!=="Cancelled"));
 const AL=S.invoices.filter(i=>i.status!=="Cancelled"),orph=AL.filter(i=>!S.councils.some(c=>c.id===i.councilId)).length,ownd=AL.filter(open).reduce((t,i)=>t+bal(i),0),odue=AL.filter(i=>st(i)==="Overdue").reduce((t,i)=>t+bal(i),0),rsum=S.councils.reduce((t,c)=>t+AL.filter(i=>i.councilId===c.id&&open(i)).reduce((a,i)=>a+bal(i),0),0),CW='style="min-width:105px;text-align:right"';const TI={open:["inv","blu"],Overdue:["activity","red"],rnb:["mail","amb"],mon:["bank","grn"],uns:["send","pur"]};const K=(go,l,v,s,c="")=>`<button class="c tile fill t-${TI[go][1]}" data-go="${go}"><span class="tl"><span class="ico">${ico(TI[go][0],16)}</span>${l}</span><span class="big ${c}">${v}</span><small>${s}</small></button>`;
 const rows=l=>l.length?l.map(i=>`<div class="row" data-i="${i.id}"><div class="x"><button class="lk"><b>${esc(i.customer)}</b></button> <small>· ${esc(cn(i.councilId))}<br>${esc(i.number)} · due ${fd(i.dueDate)}</small></div><div class="mono">${P(bal(i)||tot(i))}</div><span class="tag ${st(i)}">${st(i)}</span></div>`).join(""):'<p class="m">Nothing here.</p>';
 return`${ADM&&S.xpay&&(S.xpay.n||S.xpay.e)?`<p class="warn">${S.xpay.n?S.xpay.n+" payment"+(S.xpay.n===1?"":"s")+" from Xero need"+(S.xpay.n===1?"s":"")+" checking":"Payments could not be read from Xero"} — <button class="lk" data-v="settings" style="text-decoration:underline;font-weight:400">see Settings → Xero connection</button></p>`:""}${missing.length?`<div class="warn">${missing.length} active placement${missing.length>1?"s":""} not yet invoiced for ${mn(thisM())} — <a href="#" data-v="batch">raise this month</a></div>`:""}
 <div class="g k" style="margin-bottom:12px">${K("open","Still to collect",P(money),`${O.length} open invoices`)}${K("Overdue","Overdue",P(sum(od.map(i=>({amount:bal(i)})))),`${od.length} past due`,od.length?"r":"")}${K("rnb","Remitted, not in bank",P(aw),nI(RB.length)+", any status")}${K("mon","Banked this month",P(grT("mon",BK)),"Payments on "+nI(BK.length))}${K("uns","Not yet sent",nDr+nAp,`${nDr} to approve · ${nAp} to send`)}</div>
 ${followUps()}
 ${progressCard()}
 ${expectCard()}
 <div class="two"><div class="c"><div class="ch"><h2>Needs attention</h2>${att.length>5?`<button class="lk" data-go="" data-gx="att">View all ${att.length}</button>`:""}</div>${rows(att.slice(0,5))}</div>${ageCard()}</div>
 ${byCouncil()}
 ${dataCheckCard()}`;
}
const MN=["January","February","March","April","May","June","July","August","September","October","November","December"];
// Placements with any service in a month: active, started by its end and not ended before it began.
const inService=m=>S.placements.filter(p=>p.active&&!(p.start&&p.start>m+"-"+dim(m))&&!(p.end&&p.end<m+"-01"));
/* ---------- Dashboard: this month's progress ----------
   "Invoiced" counts placements; the other steps count the month's invoices (not cancelled, not £0). */
function progressCard(){const m=thisM(),[y,mo]=m.split("-"),PL=inService(m),done=PL.filter(p=>S.invoices.some(i=>i.placementId===p.id&&i.period===m&&i.status!=="Cancelled")).length;
 const L=S.invoices.filter(i=>i.period===m&&!["Cancelled","Invalid"].includes(st(i))),n=L.length,dr=L.filter(i=>st(i)==="Draft").length,ap=L.filter(i=>st(i)==="Approved").length,op=L.filter(open).length;
 const step=(l,k,of,left,t,ok,go)=>`<button class="ps" ${go}><span class="pl"><span>${l}</span><b>${k} of ${of}</b></span><span class="pb"><i style="width:${of?Math.round(k/of*100):0}%"></i></span><small>${left?left+" "+t:of?ok:"None yet"}</small></button>`;
 const to=(s,left)=>`data-go="${left?s:""}" data-gy="${y}" data-gm="${mo}"`;
 return`<div class="c prog"><div><h2>${MN[mo-1]} progress</h2><p class="m">${PL.length} placement${PL.length===1?"":"s"} in service · ${n} invoice${n===1?"":"s"}</p></div><div class="psg">${step("Invoiced",done,PL.length,PL.length-done,"to raise","All raised","data-raise")}${step("Approved",n-dr,n,dr,"to approve","All approved",to("Draft",dr))}${step("Sent",n-dr-ap,n,ap,"to send",dr?"None waiting to send":"All sent",to("Approved",ap))}${step("Paid",n-dr-ap-op,n,op,"awaiting payment",dr+ap?"None awaiting payment":"All paid",to("open",op))}</div></div>`}
/* ---------- Dashboard: money expected in ----------
   Unpaid balances by the week they fall due (Monday to Sunday). Disputed invoices are left out and mentioned underneath. */
function expectCard(){const t=today(),sun=addD(t,6-(new Date(t+"T12:00:00").getDay()+6)%7),bs=L=>r2(L.reduce((x,i)=>x+bal(i),0)),pick=k=>bs(S.invoices.filter(XF(k)[0]));
 const od=bs(S.invoices.filter(i=>st(i)==="Overdue")),W=[["This week",`wk|${t}|${sun}`]];
 for(let k=0;k<5;k++){const a=addD(sun,1+7*k);W.push(["From "+new Date(a+"T12:00:00").toLocaleDateString("en-GB",{day:"numeric",month:"short"}),`wk|${a}|${addD(a,6)}`])}
 const B=W.map(([l,k])=>({l,k,v:pick(k)})),six=r2(B.reduce((x,b)=>x+b.v,0)),lk=`wk|${addD(sun,36)}|`,later=pick(lk),dis=bs(S.invoices.filter(i=>st(i)==="Disputed"));if(later>.005)B.push({l:"Later",k:lk,v:later});
 const mx=Math.max(od,...B.map(b=>b.v))||1,bar=(l,v,at,c)=>`<button class="xb ${c}" ${at} style="--v:${(v/mx*100).toFixed(1)}"><b>${P(v)}</b><i></i><span>${l}</span></button>`;
 return`<div class="c"><div class="ch"><div><h2>Money expected in</h2><p class="m">Unpaid balances by the week they are due. A due date is not a promise to pay.</p></div><div class="ct"><b>${P(six)}</b><small>due in the next 6 weeks</small></div></div>
 <div class="xbs">${bar("Overdue now",od,'data-go="Overdue"',"od")}${B.map(b=>bar(b.l,b.v,`data-go="" data-gx="${b.k}"`,b.v>.005?"":"z")).join("")}</div>${dis>.005?`<p class="m" style="margin:12px 0 0"><small>${P(dis)} in dispute is not included.</small></p>`:""}</div>`}
/* ---------- Dashboard: ageing ring ---------- */
function ageCard(){const B=[["Not yet due","age||0","var(--blu)"],["1–30 days","age|1|30","#c46a00"],["31–60 days","age|31|60","var(--red)"],["Over 60 days","age|61|","#5f1220"]].map(([l,k,c])=>({l,k,c,v:r2(S.invoices.filter(XF(k)[0]).reduce((t,i)=>t+bal(i),0))})),T=r2(B.reduce((t,b)=>t+b.v,0)),R=2*Math.PI*52,on=B.filter(b=>b.v>.005).length,gap=on>1?3:0;let o=0;
 const seg=B.map(b=>{if(!(b.v>.005))return"";const f=b.v/T*R,d=Math.max(f-gap,1),s=`<circle cx="70" cy="70" r="52" stroke="${b.c}" stroke-dasharray="${d.toFixed(2)} ${(R-d).toFixed(2)}" stroke-dashoffset="${(-o).toFixed(2)}"/>`;o+=f;return s}).join("");
 return`<div class="c"><h2>Ageing of what's owed</h2><div class="age"><div class="ring"><svg aria-hidden="true" viewBox="0 0 140 140">${seg||'<circle cx="70" cy="70" r="52" stroke="var(--line)"/>'}</svg><div><small>Owed</small><b>${P(T)}</b></div></div><div class="al">${B.map(b=>`<button data-go="" data-gx="${b.k}"><i style="background:${b.c}"></i><span>${b.l}</span><b>${P(b.v)}</b></button>`).join("")}</div></div></div>`}
/* ---------- Reports ----------
   Raised goes by service month, like "Totals by council"; banked goes by the date the money arrived. */
let RY="";
const repYears=()=>[...new Set([thisM().slice(0,4),...S.invoices.flatMap(i=>[String(i.period||"").slice(0,4),...(i.payments||[]).map(p=>String(p.date||"").slice(0,4))])])].filter(y=>/^\d{4}$/.test(y)).sort().reverse();
// One row per month: a single year's twelve, or (y = "all") every month from the first with figures to the last.
function repData(y){const all=y==="all",L=S.invoices.filter(i=>i.status!=="Cancelled"&&(all||String(i.period).slice(0,4)===y)),rs={},bk={},ok=m=>/^\d{4}-(0[1-9]|1[0-2])$/.test(m),now=thisM();
 L.forEach(i=>{const m=String(i.period).slice(0,7);if(ok(m))rs[m]=(rs[m]||0)+tot(i)});
 S.invoices.forEach(i=>(i.payments||[]).forEach(p=>{const m=String(p.date||"").slice(0,7);if(ok(m)&&(all||m.slice(0,4)===y))bk[m]=(bk[m]||0)+(+p.amount||0)}));
 const has=[...new Set([...Object.keys(rs),...Object.keys(bk)])].sort(),next=m=>{const[a,b]=m.split("-").map(Number);return b===12?(a+1)+"-01":a+"-"+String(b+1).padStart(2,"0")},ms=[];
 if(all){const to=has.length&&has[has.length-1]>now?has[has.length-1]:now;for(let m=has[0]||now;m<=to&&ms.length<600;m=next(m))ms.push(m)}else for(let k=1;k<13;k++)ms.push(y+"-"+String(k).padStart(2,"0"));
 const rows=ms.map(m=>({m,r:r2(rs[m]),b:r2(bk[m])}));let n=rows.length;if(y===now.slice(0,4)){n=+now.slice(5);for(let k=12;k>n;k--)if(rows[k-1].r||rows[k-1].b){n=k;break}}
 return{L,rows,n,tr:r2(L.reduce((t,i)=>t+tot(i),0)),tb:r2(Object.values(bk).reduce((t,x)=>t+x,0))}}
// A smooth line through the points (st apart) that never goes above or below the two it joins.
function linePath(v,st,H,mx){const p=v.map((y,k)=>[k*st,H-y/mx*H]),n=x=>x.toFixed(1),cl=(y,a,b)=>Math.min(Math.max(y,Math.min(a,b)),Math.max(a,b));let d="M"+n(p[0][0])+" "+n(p[0][1]);
 for(let k=0;k<p.length-1;k++){const a=p[k-1]||p[k],b=p[k],c=p[k+1],e=p[k+2]||c;d+=` C${n(b[0]+(c[0]-a[0])/6)} ${n(cl(b[1]+(c[1]-a[1])/6,b[1],c[1]))} ${n(c[0]-(e[0]-b[0])/6)} ${n(cl(c[1]-(e[1]-b[1])/6,b[1],c[1]))} ${n(c[0])} ${n(c[1])}`}return d}
function reports(){const Y=repYears(),ty=thisM().slice(0,4);if(RY!=="all"&&!Y.includes(RY))RY=ty;
 const D=repData(RY),{rows,n}=D,all=RY==="all",W=1100,H=250,top=Math.max(...rows.map(x=>Math.max(x.r,x.b))),pw=10**Math.floor(Math.log10(top/4||1)),stp=[1,2,2.5,5,10].map(x=>x*pw).find(x=>x*4>=top)||1,mx=stp*4,gap=rows.length-1||1,sx=W/gap,x=(n-1)*sx;
 const ax=v=>v>=1000?"£"+(v/1000).toLocaleString("en-GB",{maximumFractionDigits:2})+"k":"£"+v.toLocaleString("en-GB",{maximumFractionDigits:2}),ln=(k,c)=>{const v=rows.slice(0,n).map(o=>o[k]),d=linePath(v,sx,H,mx);return n>1?`<path d="${d} L${x.toFixed(1)} ${H} L0 ${H} Z" fill="${c}" opacity=".1"/><path d="${d}" fill="none" stroke="${c}" stroke-width="2.5" vector-effect="non-scaling-stroke"/>`:`<path d="M0 ${(H-v[0]/mx*H).toFixed(1)}h14" stroke="${c}" stroke-width="4" vector-effect="non-scaling-stroke"/>`};
 const un=D.L.filter(open),ub=r2(un.reduce((t,i)=>t+bal(i),0)),nI=n=>n+" invoice"+(n===1?"":"s"),kp=(l,v,s)=>`<span class="tl">${l}</span><span class="big">${v}</span><small>${s}</small>`,when=all?"all years":RY;
 const grp=(f,nm)=>{const o=new Map;rows.forEach(z=>{const g=o.get(f(z.m))||[0,0];o.set(f(z.m),[g[0]+z.r,g[1]+z.b])});return[...o].map(([k,g])=>[nm(k),r2(g[0]),r2(g[1])])};
 const G=all?grp(m=>m.slice(0,4),k=>k):grp(m=>Math.floor((+m.slice(5)-1)/3),k=>MN[k*3]+" to "+MN[k*3+2]),mr=rows.slice(0,n).map(z=>[all?mn(z.m):MN[z.m.slice(5)-1],z.r,z.b]);if(all){mr.reverse();G.reverse()}
 const tb=(t,h,R,ft)=>`<div class="c"><h2>${t}</h2><table class="rt"><thead><tr><th scope="col">${h}</th><th scope="col">Raised</th><th scope="col">Banked</th></tr></thead><tbody>${R.map(r=>`<tr><th scope="row">${r[0]}</th><td>${P(r[1])}</td><td>${P(r[2])}</td></tr>`).join("")}</tbody>${ft?`<tfoot><tr><th scope="row">${ft}</th><td>${P(D.tr)}</td><td>${P(D.tb)}</td></tr></tfoot>`:""}</table></div>`;
 const every=all?Math.ceil(rows.length/12):1,lab=z=>all?MN[z.m.slice(5)-1].slice(0,3)+" "+z.m.slice(2,4):MN[z.m.slice(5)-1].slice(0,3);
 return`<div class="c rbar"><div><label for="rp-y">Year</label><select id="rp-y"><option value="all" ${all?"selected":""}>All</option>${Y.map(y=>`<option ${y===RY?"selected":""}>${y}</option>`).join("")}</select></div><button data-a="repcsv">Export CSV</button></div>
 <div class="g f" style="margin-bottom:14px"><div class="c" style="margin:0">${kp("Raised for "+when,P(D.tr),nI(D.L.length))}</div><div class="c" style="margin:0">${kp("Banked in "+when,P(D.tb),all?"All payments received":"All payments received that year")}</div><button class="c tile" data-go="open" data-gy="${all?"":RY}">${kp("Still to collect for "+when,P(ub),nI(un.length)+" unpaid")}</button></div>
 <div class="c"><div class="ch"><div><h2>Raised and banked</h2><p class="m">Raised by service month, banked by the date the money arrived. The two lines are not the same invoices: councils pay later.</p></div><div class="key"><span><i style="background:var(--blu)"></i>Raised</span><span><i style="background:var(--grn)"></i>Banked</span></div></div>
 <div class="lc"><div class="ly">${[4,3,2,1,0].map(k=>`<span>${ax(stp*k)}</span>`).join("")}</div><div class="lp"><svg role="img" aria-label="Raised and banked each month, ${when}. The figures are in the tables below." viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">${[0,1,2,3,4].map(k=>`<path d="M0 ${H*k/4}H${W}" stroke="var(--line)" vector-effect="non-scaling-stroke"/>`).join("")}${top?ln("r","var(--blu)")+ln("b","var(--grn)"):""}</svg><div class="lx">${rows.map((z,k)=>k%every||(all&&k>gap-every*.6&&k<gap)?"":`<span style="left:${(k/gap*100).toFixed(2)}%" title="${mn(z.m)}: raised ${P(z.r)}, banked ${P(z.b)}">${lab(z)}</span>`).join("")}</div></div></div></div>
 <div class="two">${all?tb("Year by year","Year",G,"All years")+tb("Month by month","Month",mr):tb("Month by month","Month",mr)+tb("Quarter by quarter","Quarter",G,"Whole year")}</div>`}
async function repCsv(){const D=repData(RY),all=RY==="all",csv=[["Month","Raised","Banked"],...D.rows.map(z=>[mn(z.m),z.r,z.b]),[all?"All years":"Whole year",D.tr,D.tb]].map(r=>r.map(x=>'"'+x+'"').join(",")).join("\n"),d=await claude.use("downloads");if(d)return d.save({filename:"report-"+(all?"all-years":RY)+".csv",data:csv});notify("Download isn't available in this view.")}
document.addEventListener("change",e=>{if(e.target.id!=="rp-y")return;RY=e.target.value;render();$("#rp-y").focus({preventScroll:true})});
const perLabel=(y,m)=>y&&m?MN[+m-1]+" "+y:y?String(y):m?MN[+m-1]+" (all years)":"All periods";
function byCouncil(){
 const inP=i=>(!BP.y||String(i.period).slice(0,4)===BP.y)&&(!BP.m||String(i.period).slice(5,7)===BP.m);
 const AL=S.invoices.filter(i=>i.status!=="Cancelled"&&inP(i)&&(!BP.c||i.councilId===BP.c)),CS=BP.c?S.councils.filter(c=>c.id===BP.c):S.councils;
 const yrs=[...new Set([...S.invoices.map(i=>String(i.period).slice(0,4)),thisM().slice(0,4)])].filter(Boolean).sort().reverse();
 const stat=L=>{const O=L.filter(open),OD=L.filter(i=>st(i)==="Overdue"),AW=O.filter(i=>Math.min(awaiting(i),bal(i))>.005);
  return{n:L.length,raised:r2(L.reduce((t,i)=>t+tot(i),0)),paid:r2(L.reduce((t,i)=>t+paid(i),0)),paidN:L.filter(i=>st(i)==="Paid").length,unp:r2(O.reduce((t,i)=>t+bal(i),0)),unpN:O.length,od:r2(OD.reduce((t,i)=>t+bal(i),0)),odN:OD.length,aw:r2(AW.reduce((t,i)=>t+Math.min(awaiting(i),bal(i)),0)),awN:AW.length}};
 const pl=(n,w)=>n+" "+w+(w==="invoice"&&n!==1?"s":"");
 const cells=(x,b)=>`<div data-l="Raised"><div class="mono">${b?"<b>"+P(x.raised)+"</b>":P(x.raised)}</div><small>${pl(x.n,"invoice")}</small></div><div data-l="Paid in bank"><div class="mono gn">${P(x.paid)}</div><small>${x.paidN} paid</small></div><div data-l="Unpaid"><div class="mono">${P(x.unp)}</div><small>${x.unpN} not paid</small></div><div data-l="Overdue"><div class="mono ${x.od>0?"r":""}">${P(x.od)}</div><small>${x.odN} overdue</small></div><div data-l="Remitted, awaiting bank"><div class="mono" style="${x.aw>0?"color:var(--amb)":""}">${P(x.aw)}</div><small>${x.awN} awaiting bank</small></div>`;
 const T=stat(AL),orph=BP.c?0:AL.filter(i=>!S.councils.some(c=>c.id===i.councilId)).length,rsum=r2(CS.reduce((t,c)=>t+stat(AL.filter(i=>i.councilId===c.id)).unp,0));
 return`<div class="c"><h2>Totals by council <small style="font-weight:400">Tap a council to see its customers — who has been raised, paid and not paid.</small></h2>
 <div class="fg" style="grid-template-columns:repeat(auto-fit,minmax(150px,1fr));align-items:end;margin-bottom:12px"><div><label>Period — year</label><select data-bp="y"><option value="">All years</option>${yrs.map(y=>`<option ${BP.y===y?"selected":""}>${y}</option>`).join("")}</select></div><div><label>Period — month</label><select data-bp="m"><option value="">All months</option>${MN.map((n,x)=>{const v=String(x+1).padStart(2,"0");return`<option value="${v}" ${BP.m===v?"selected":""}>${n}</option>`}).join("")}</select></div><div><label>Council</label><select data-bp="c"><option value="">All councils</option>${S.councils.map(c=>`<option value="${c.id}" ${BP.c===c.id?"selected":""}>${esc(c.name)}</option>`).join("")}</select></div><div><button data-a="bpreset" ${BP.y||BP.m||BP.c?"":"disabled"}>Reset</button></div></div>
 <p class="m" style="margin:0 0 10px">Showing invoices for <b>${perLabel(BP.y,BP.m)}</b> (by service month) · <b>${BP.c?esc(cn(BP.c)):"all councils"}</b></p><div class="bcs"><div class="bcw">
 <div class="bcr bch"><div>Council</div><div>Raised</div><div>Paid in bank</div><div>Unpaid / outstanding</div><div>Overdue</div><div>Remitted, awaiting bank</div><div></div></div>
 ${CS.map(c=>`<div class="bcr" data-c="${c.id}"><div><button class="lk"><b>${esc(c.name)}</b></button><br><small>View customers &amp; invoices</small></div>${cells(stat(AL.filter(i=>i.councilId===c.id)))}<div class="m">›</div></div>`).join("")||'<p class="m">No councils.</p>'}
 <div class="bcr bct"><div><b>${BP.c||BP.y||BP.m?"Total (selection)":"All councils"}</b></div>${cells(T,1)}<div></div></div></div></div>
 ${orph||Math.abs(rsum-T.unp)>.005?`<div class="warn" style="margin-top:10px">${orph?orph+" invoice(s) belong to a council that no longer exists, so they are in the total but not in any row. ":""}${Math.abs(rsum-T.unp)>.005?"Council rows do not add up to the total owed.":""}</div>`:""}</div>`}
function checks(){
 const out=[],add=(g,msg,go)=>out.push({g,msg,go}),AL=S.invoices.filter(i=>i.status!=="Cancelled"),t=S.settings||{};
 S.councils.forEach(c=>{const m=[],sub=c.submit||"Both";if(!c.address)m.push("address");if(sub!=="Portal"&&!c.email)m.push("invoice email");if(sub!=="Email"&&!c.portalLink)m.push("portal link");if(!c.finName&&!c.finEmail)m.push("finance contact");if(!c.escalation)m.push("escalation contact");if(m.length)add("Councils",c.name+" — missing "+m.join(", "),"c:"+c.id)});
 if(t.company&&!t.regNo)add("Settings","Company number not saved — limited companies must show it on invoices","s");
 S.placements.filter(p=>p.active).forEach(p=>{const m=[];if(!S.councils.some(c=>c.id===p.councilId))m.push("a valid council");if(!(p.weekly>0))m.push("weekly rate");if(!p.start)m.push("start date");if(!p.initials||p.initials==="XX")m.push("initials");if(m.length)add("Placements",p.ref+" — missing "+m.join(", "),"p:"+p.id)});
 const nums={};AL.forEach(i=>{const k=String(i.number).toLowerCase();(nums[k]=nums[k]||[]).push(i)});
 AL.forEach(i=>{const x="i:"+i.id,lb=i.number+" · "+i.customer;
  if(st(i)==="Invalid")add("Invoices",lb+" — total is £0 or less",x);
  if(!S.councils.some(c=>c.id===i.councilId))add("Invoices",lb+" — council no longer exists",x);
  if(i.status==="Draft"&&i.period<thisM())add("Invoices",lb+" — still a draft from "+mn(i.period),x);
  if(st(i)==="Overdue"&&!(i.chases||[]).length)add("Invoices",lb+" — "+days(i)+(days(i)===1?" day":" days")+" overdue and no chase logged",x);
  if(open(i)&&rem(i)>0&&rem(i)<tot(i)-adj(i)-.005)add("Invoices",lb+" — remitted "+P(rem(i))+" against "+P(tot(i)-adj(i)),x);
  if(nums[String(i.number).toLowerCase()].length>1)add("Invoices",lb+" — invoice number used more than once",x)});
 if(!(t.sort&&t.acct))add("Settings","Bank details (sort code and account number) not saved — clients can't see where to pay","s");
 if(!(t.address||t.company))add("Settings","Company name and address not saved — the printed invoice uses a default","s");
 return out}
function dataCheckCard(){
 const L=checks();if(!L.length)return`<div class="c" style="border-left:4px solid var(--grn)"><h2>Data check</h2><p class="gn" style="margin:0">✔ Nothing to fix — councils, placements, invoices and settings are complete.</p></div>`;
 return`<div class="c"><h2>Data check <span class="tag Overdue">${L.length} to fix</span></h2>${["Councils","Placements","Invoices","Settings"].map(g=>{const x=L.filter(i=>i.g===g);return x.length?`<details ${x.length<=6?"open":""}><summary>${g} (${x.length})</summary>${x.map(i=>`<div class="row" data-fix="${esc(i.go)}"><div class="x">${esc(i.msg)}</div><span class="tag">Fix →</span></div>`).join("")}</details>`:""}).join("")}</div>`}
// Invoices table: heading, what it sorts by, and the wording for "smallest first" / "largest first".
const IC=[["Number",i=>i.number,"A to Z","Z to A"],["Customer",i=>i.customer,"A to Z","Z to A"],["Council",i=>cn(i.councilId),"A to Z","Z to A"],["Service month",i=>i.period,"oldest first","newest first"],["Due date",i=>i.dueDate,"earliest first","latest first"],["Total",i=>tot(i),"lowest first","highest first"],["Balance",i=>bal(i),"lowest first","highest first"],["Status",i=>st(i),"A to Z","Z to A"]];
let IS={k:3,d:-1};/* newest service month first */
const iCmp=(a,b)=>typeof a==="number"?a-b:String(a||"").localeCompare(String(b||""),"en-GB",{numeric:true});
const invSort=L=>{const v=IC[IS.k][1];return L.map(i=>[v(i),i]).sort((a,b)=>IS.d*iCmp(a[0],b[0])||iCmp(b[1].period,a[1].period)||iCmp(b[1].number,a[1].number)).map(x=>x[1])};
function invTable(L,G){const s=i=>st(i);
 return`<label class="ils" for="isel">Sort by<select id="isel">${IC.map((c,k)=>[1,-1].map(d=>`<option value="${k},${d}" ${IS.k===k&&IS.d===d?"selected":""}>${c[0]}, ${d>0?c[2]:c[3]}</option>`).join("")).join("")}</select></label>
 <div class="ilw"><table class="il"><thead><tr>${IC.map((c,k)=>`<th scope="col" class="${k===5||k===6?"n":""}" ${IS.k===k?`aria-sort="${IS.d>0?"ascending":"descending"}"`:""}><button id="is-${k}" data-isort="${k}">${c[0]}${IS.k===k?(IS.d>0?" ▲":" ▼"):""}</button></th>`).join("")}</tr></thead><tbody>${L.map(i=>`<tr class="row" data-i="${esc(i.id)}"><td><b class="mono">${esc(i.number)}</b></td><td>${esc(i.customer)}${i.example?" <small>· example</small>":""}</td><td>${esc(cn(i.councilId))}</td><td class="nw">${mn(i.period)}</td><td class="nw ${s(i)==="Overdue"?"late":""}" data-l="Due">${fd(i.dueDate)}</td><td class="n mono" data-l="Total">${P(tot(i))}</td><td class="n mono" data-l="Balance"><b>${P(bal(i))}</b></td><td><span class="tag ${s(i)}">${s(i)}</span>${G?`<br><small>${P(G[2](i))} ${G===GR.rnb?"remitted":"banked"}</small>`:""}</td></tr>`).join("")}</tbody></table></div>`}
document.addEventListener("click",e=>{if(!e.target.closest("[data-raise]"))return;window.bm=thisM();RM="batch";view="batch";render();scrollTo(0,0)});
document.addEventListener("click",e=>{const b=e.target.closest("[data-go]");if(!b)return;const D=b.dataset;F={q:"",st:D.go,x:D.gx||"",y:D.gy||"",m:D.gm||""};view="inv";render();scrollTo(0,0);$("#fs").focus({preventScroll:true})});
document.addEventListener("change",e=>{if(e.target.id!=="fp")return;const[y,m]=e.target.value.split("-");F.y=y||"";F.m=m||"";render();$("#fp").focus({preventScroll:true})});
document.addEventListener("click",e=>{const b=e.target.closest("[data-isort]");if(!b)return;const k=+b.dataset.isort;IS=IS.k===k?{k,d:-IS.d}:{k,d:1};render();const n=$("#is-"+k);if(n)n.focus({preventScroll:true})});
document.addEventListener("change",e=>{if(e.target.id!=="isel")return;const[k,d]=e.target.value.split(",").map(Number);IS={k,d};render()});
// Service month list: every month that has an invoice, newest first, by year. Value: "2026-12" (month), "2026-" (whole year), "-12" (that month, all years).
function perOpts(){
 const cur=(F.y||"")+(F.y||F.m?"-":"")+(F.m||""),ms=new Set(S.invoices.map(i=>String(i.period||"").slice(0,7)).filter(p=>/^\d{4}-\d{2}$/.test(p)));if(F.y&&F.m)ms.add(F.y+"-"+F.m);
 const ys=[...new Set([...ms].map(p=>p.slice(0,4)).concat(F.y||[]))].sort().reverse(),o=(v,l)=>`<option value="${esc(v)}" ${cur===v?"selected":""}>${esc(l)}</option>`;
 return o("","All")+(F.m&&!F.y?o(cur,perLabel("",F.m)):"")+ys.map(y=>`<optgroup label="${esc(y)}">${o(y+"-","All of "+y)}${[...ms].filter(p=>p.slice(0,4)===y).sort().reverse().map(p=>o(p,mn(p))).join("")}</optgroup>`).join("")}
function inv(){
 const G=GR[F.st],X=XF(F.x),q=F.q.toLowerCase(),L=invSort(S.invoices.filter(i=>(!X||X[0](i))&&(!q||(i.number+i.customer+cn(i.councilId)+(i.po||"")).toLowerCase().includes(q))&&(!F.st||(G?G[1](i):st(i)===F.st))&&(!F.c||i.councilId===F.c)&&(!F.y||String(i.period).slice(0,4)===F.y)&&(!F.m||String(i.period).slice(5,7)===F.m)));
 return`${X?`<div class="warn info">Showing invoices ${X[1]} · <button class="lk" data-a="xclr">Show all</button></div>`:""}<div class="c"><div class="g f"><div><label for="q">Search</label><input id="q" value="${esc(F.q)}" placeholder="Number, customer, PO…"></div><div><label for="fs">Status</label><select id="fs"><option value="">All</option>${["Draft","Approved","Sent","Part-paid","Overdue","Paid","Disputed","Invalid","Cancelled"].map(s=>`<option ${F.st===s?"selected":""}>${s}</option>`).join("")}<optgroup label="Dashboard totals">${Object.keys(GR).map(k=>`<option value="${k}" ${F.st===k?"selected":""}>${GR[k][0]}</option>`).join("")}</optgroup></select></div><div><label for="fp">Service month</label><select id="fp">${perOpts()}</select></div><div><label for="fc">Council</label><select id="fc"><option value="">All</option>${S.councils.map(c=>`<option value="${c.id}" ${F.c===c.id?"selected":""}>${esc(c.name)}</option>`).join("")}</select></div></div><div class="facts"><button class="p" data-a="alopen" ${canW?"":"disabled"}>Record remittance / payment</button><button data-a="csv">Export CSV</button>${F.c?`<button data-a="stmt" data-id="${F.c}">Statement</button>`:""}</div></div>
 <div class="c"><small>${L.length} invoice${L.length===1?"":"s"}${G&&F.st!=="open"?` · <b>${P(grT(F.st,L))} ${G[3]}</b>`:""} · balance ${P(L.reduce((t,i)=>t+(i.status==="Cancelled"?0:bal(i)),0))}</small>${L.length?invTable(L,["rnb","mon"].includes(F.st)?G:null):'<p class="m">No invoices match.</p>'}</div>`;
}
function batchView(){
 const p=S.placements.filter(x=>x.active),per=window.bm||thisM();
 const calc=x=>{const a=per+"-01",b=per+"-"+dim(per),f=x.start&&x.start>a?x.start:a,t=x.end&&x.end<b?x.end:b,d=t<f?0:Math.round((new Date(t)-new Date(f))/864e5)+1,sg=d?rateSegs(x,f,t):[];return{d,f,t,sg,amt:segsAmt(sg)}};
 const done=x=>S.invoices.some(i=>i.placementId===x.id&&i.period===per&&i.status!=="Cancelled");
 return`<div class="c"><h2>Raise a month</h2><p class="m">Creates one Draft per ticked placement: weekly rate ÷ 7 × days in service. Placements already invoiced for the month are locked, so you can't double-bill. Deduction/credit lines can be added on each invoice before approval.</p><div style="max-width:220px"><label>Service month</label><input type="month" id="bm" value="${per}"></div>${per>thisM()?`<label style="display:flex;gap:8px;align-items:center;margin-top:8px;font-weight:400"><input type="checkbox" id="badv" style="width:auto"> ${mn(per)} is in the future — tick to <b>bill in advance</b></label>`:""}
 <div style="margin-top:12px;overflow-x:auto">${p.map(x=>{const c=calc(x),d=done(x)||!(x.weekly>0);return`<label class="row" style="${d||!c.d?"opacity:.5":""}"><input type="checkbox" style="width:auto" data-p="${x.id}" ${d||!c.d?"disabled":"checked"}><div class="x"><b>${esc(x.ref)}</b> <small>· ${esc(cn(x.councilId))}<br>${c.sg.length>1?c.sg.map(s=>P(s.weekly)+"/wk × "+s.d+" days").join(" + ")+" ÷ 7 (rate change)":P(rateOn(x,c.f||per+"-01"))+"/wk × "+c.d+" days ÷ 7"}${done(x)?" · already invoiced":!(x.weekly>0)?" · weekly rate to confirm (Placements tab)":!c.d?" · not active this month":""}</small></div><b class="mono">${P(c.amt)}</b></label>`}).join("")||'<p class="m">Add active placements under Placements first.</p>'}</div>
 <button class="p" data-a="mk" style="margin-top:12px" ${canW?"":"disabled"}>Create drafts</button> <span id="bmsg" class="m"></span></div>`;
}
const dueRuleOf=c=>c&&c.dueRule==="month-end"?"month-end":"days";
const dueFor=(c,x,per,A)=>{if(x&&x.terms!=null&&x.terms!=="")return addD(A,+x.terms);if(c&&c.dueRule==="month-end"){const me=per+"-"+dim(per);if(me>=A)return me}return addD(A,c&&c.terms!=null?+c.terms:15)};
const fld=(pre,id,l,v,ph="",ty="text",extra="",hint="",cls="")=>`<div class="${cls}"><label for="${pre}-${id}">${l}</label><input id="${pre}-${id}" type="${ty}" value="${esc(v??"")}" placeholder="${esc(ph)}" ${extra}>${hint?`<small class="hint">${hint}</small>`:""}</div>`;
const sel=(pre,id,l,v,opts,hint="",cls="")=>`<div class="${cls}"><label for="${pre}-${id}">${l}</label><select id="${pre}-${id}">${opts.map(([k,t])=>`<option value="${k}" ${String(v)===k?"selected":""}>${t}</option>`).join("")}</select>${hint?`<small class="hint">${hint}</small>`:""}</div>`;
const sec=(t,body)=>`<fieldset class="sec"><legend>${t}</legend><div class="fg">${body}</div></fieldset>`;
function focusForm(){requestAnimationFrame(()=>{const f=$("#frm");if(!f)return;f.scrollIntoView({block:"start",behavior:"smooth"});const i=f.querySelector("input");if(i)i.focus({preventScroll:true})})}
function councilForm(){
 const c=editC==="new"?{submit:"Both",dueRule:"days",terms:15}:S.councils.find(x=>x.id===editC);if(!c){editC=null;return""}
 return`<div class="c" id="frm"><div class="frm-h"><h2>${editC==="new"?"New council":"Edit council"}</h2>${editC!=="new"?`<span class="m">${esc(c.name)}</span>`:""}</div>
 ${sec("Council",fld("cf","name","Council name",c.name,"e.g. Slough Children First")+fld("cf","address","Council address (shown on invoice)",c.address,"e.g. 25 Windsor Road, Slough SL1 2EL","text","","","s2"))}
 ${sec("Invoicing",sel("cf","submit","How invoices are submitted",c.submit||"Both",[["Both","Both"],["Email","Email"],["Portal","Portal"]])+fld("cf","email","Invoice email",c.email,"invoices@council.gov.uk","email","","","s2")+sel("cf","rule","When payment is due",dueRuleOf(c),[["days","Days after invoice date"],["month-end","Due end of service month"]])+fld("cf","terms","Days",c.terms??15,"15","number",'min="0"',"Used for “days after invoice date”"))}
 ${sec("Contacts",fld("cf","finName","Finance contact name",c.finName)+fld("cf","finEmail","Finance contact email",c.finEmail,"","email")+fld("cf","escalation","Escalation contact (name / email)",c.escalation))}
 ${sec("Portal",fld("cf","portalName","Portal name",c.portalName,"e.g. Oracle / Proactis")+fld("cf","portalLink","Portal link",c.portalLink,"https://…","url","","","s2"))}
 <div class="frm-act"><button class="p" data-a="csave">Save council</button><button data-a="ccancel">Cancel</button>${editC!=="new"?`<button data-c="${editC}">View customers &amp; invoices →</button><button data-a="delc" data-id="${editC}" style="margin-left:auto;color:var(--red)">Delete</button>`:""}</div></div>`}
function vCouncils(){
 return`<div style="margin-bottom:12px"><button class="p" data-a="cnew">+ Add council</button></div>${editC==="new"?councilForm():""}
 <div class="c"><h2>Councils (${S.councils.length})</h2>${S.councils.map(c=>c.id===editC?councilForm():`<div class="row" data-a="cedit" data-id="${c.id}"><div class="x"><b>${esc(c.name)}</b><br><small>${esc(c.email||"no invoice email")} · ${esc(c.address||"no address")}</small></div><small>${dueRuleOf(c)==="month-end"?"Due end of month":"Due "+(c.terms??15)+" days"} · ${esc(c.submit||"Both")}</small><button data-a="ccust" data-id="${c.id}">${CX.has(c.id)?"Hide customers":"Customers ("+S.placements.filter(p=>p.councilId===c.id).length+")"}</button><button data-a="stmt" data-id="${c.id}">Statement</button><span class="tag">Edit</span></div>${CX.has(c.id)?councilCustomers(c):""}`).join("")||'<p class="m">None yet.</p>'}</div>`;
}
function placementForm(){
 const x=editP==="new"?{service:"Accommodation and Support",active:true,start:today(),councilId:""}:S.placements.find(p=>p.id===editP);if(!x){editP=null;return""}
 return`<div class="c" id="frm"><div class="frm-h"><h2>${editP==="new"?"New placement":"Edit placement"}</h2>${editP!=="new"?`<span class="m">${esc(x.ref)}</span>`:""}</div>
 ${sec("Customer",fld("pf","ref","Customer reference / name",x.ref)+fld("pf","initials","Customer initials",x.initials,"e.g. MM","text",'maxlength="4"',"Used in invoice numbers")+fld("pf","dob","Date of birth (optional)",x.dob,"","date","","Kept on the placement only — not printed on invoices")+`<div><label for="pf-council">Council</label><select id="pf-council">${x.councilId?"":'<option value="" selected disabled>Choose a council…</option>'}${S.councils.map(c=>`<option value="${c.id}" ${c.id===x.councilId?"selected":""}>${esc(c.name)}</option>`).join("")}</select></div>`)}
 ${sec("Service & rate",fld("pf","service","Service",x.service)+fld("pf","weekly","Weekly rate from the start date (£ per week)",x.weekly||"","Optional — add later","number",'step="0.01" min="0"',"No Housing Benefit field — add deductions as typed credit lines on the invoice")+fld("pf","po","PO number (optional)",x.po,"Leave blank if none"))}
 ${rateEditor(x)}
 ${editP!=="new"&&ADM?attList("pl",x,true):""}
 ${sec("Dates & status",fld("pf","start","Start date (can be added later)",x.start,"","date")+fld("pf","end","End date (if known)",x.end,"","date")+sel("pf","active","Active?",x.active===false?"0":"1",[["1","Active"],["0","Ended"]]))}
 ${sec("Payment terms",fld("pf","terms","Override, days (optional)",x.terms??"",termsHint(x.councilId),"number",'min="0"',"Leave blank to use the council’s payment terms"))}
 <div class="frm-act"><button class="p" data-a="psave">Save placement</button><button data-a="pcancel">Cancel</button>${editP!=="new"?`<button data-a="delp" data-id="${editP}" style="margin-left:auto;color:var(--red)">Delete</button>`:""}</div></div>`}
function vPlacements(){
 return`<div style="margin-bottom:12px"><button class="p" data-a="pnew" ${S.councils.length?"":"disabled"}>+ Add placement</button>${S.councils.length?"":' <small class="r">Add a council first.</small>'}</div>${editP==="new"?placementForm():""}
 <div class="c"><h2>Placements</h2><p id="pl-t" style="margin:0 0 10px">${plTotals()}</p>${plFilters()}<div id="pl-list">${plList()}</div></div>`;
}
const plRow=p=>p.id===editP?placementForm():`<div class="row" data-a="pedit" data-id="${p.id}"><div class="x"><b>${esc(p.ref)}</b> (${esc(p.initials)}) <small>· ${esc(cn(p.councilId))}<br>${esc(p.service||"Accommodation and Support")} · ${p.weekly>0?P(rateOn(p,today()))+"/wk"+(rateList(p).length?` <small>(${rateList(p).length} rate change${rateList(p).length>1?"s":""})</small>`:""):'<span class="r">no weekly rate</span>'} · ${p.start?"from "+fd(p.start):'<span class="r">no start date</span>'}${p.end?" to "+fd(p.end):""}</small></div><span class="tag ${p.active?"Paid":""}">${p.active?"Active":"Ended"}</span></div>`;
function accessCard(){const role=SA?"Super Admin":ADM?"Editor":canW?"Contributor":"Viewer (read-only)";
 return`<div class="c"><h2>Who has access</h2><p>Signed in as <b>${esc(ME.name)}</b>${ME.email?" ("+esc(ME.email)+")":""} · role: <b>${role}</b></p>${ADM?`<div id="team"><p class="m">Loading team…</p></div>`:`<p class="m" style="margin:0">Ask an Editor to change who can use the portal.</p>`}<p class="m" style="margin:10px 0 0">Sign-in is with your company Google account (with its 2-step verification). Only people listed here can get in.<br>• <b>Viewer</b> — can look, can't change anything.<br>• <b>Contributor</b> — can raise, edit and record payments on invoices.<br>• <b>Editor</b> — also manages councils, placements, bank details and this list. Can delete Drafts only.<br>• <b>Super Admin</b> — everything an Editor can do, and can delete anything (sent and paid invoices, and councils or placements together with their invoices). Only a Super Admin can make someone a Super Admin. Every deletion stays in the Activity log.<br>Whoever is editing an invoice is shown to everyone else, and two people can't overwrite each other.</p></div>`}
const teamRoles=["viewer","contributor","editor"],ROLE_L={viewer:"Viewer",contributor:"Contributor",editor:"Editor",admin:"Super Admin"},roleOpts=()=>SA?[...teamRoles,"admin"]:teamRoles;
async function paintTeam(){const el=$("#team");if(!el||!ADM)return;let t;try{t=await claude.use("team")}catch(e){return}
 let rows;try{rows=await t.list()}catch(e){el.innerHTML='<p class="warn">Could not load the team: '+esc(e.message)+'</p>';return}
 el.innerHTML=`<table><tr><th>Name</th><th>Email</th><th>Role</th><th></th></tr>${rows.map(m=>`<tr><td>${esc(m.name||"")}</td><td>${esc(m.email)}</td>${m.role==="admin"&&!SA?`<td><b>Super Admin</b></td><td></td>`:`<td><select data-tr="${esc(m.email)}">${roleOpts().map(r=>`<option value="${r}" ${r===m.role?"selected":""}>${ROLE_L[r]}</option>`).join("")}</select></td><td><button data-trm="${esc(m.email)}">Remove</button></td>`}</tr>`).join("")}</table><div class="g f" style="margin-top:10px"><label>Work email<input id="tm-email" type="email" placeholder="name@${esc(window.APP_CONFIG.ALLOWED_DOMAIN)}"></label><label>Name<input id="tm-name"></label><label>Role<select id="tm-role">${roleOpts().map(r=>`<option value="${r}">${ROLE_L[r]}</option>`).join("")}</select></label></div><button class="p" id="tm-add" style="margin-top:8px">Add person</button>`}
document.addEventListener("click",async e=>{const t=e.target;if(!(t instanceof Element))return;try{
 if(t.id==="tm-add"){const em=$("#tm-email").value.trim().toLowerCase();if(!em)return notify("Enter their work email.");await (await claude.use("team")).add(em,$("#tm-name").value.trim(),$("#tm-role").value);notify("Added "+em+".");paintTeam()}
 if(t.dataset&&t.dataset.trm){if(await ask("Are you sure you want to remove "+t.dataset.trm+" from the portal? They won't be able to sign in any more.","Yes, remove")){await (await claude.use("team")).remove(t.dataset.trm);notify("Removed.");paintTeam()}}
}catch(err){notify(err.message)}});
document.addEventListener("change",async e=>{const t=e.target;if(t&&t.dataset&&t.dataset.tr){try{await (await claude.use("team")).setRole(t.dataset.tr,t.value);notify("Role updated.")}catch(err){notify(err.message);paintTeam()}}});
// paintTeam is called explicitly by render() when the settings view is active.
function vSettings(){
 return`${accessCard()}${companyCard()}${ADM?weeklyCard()+xeroCard()+backupCard()+importCard()+ciCard()+plImportCard()+xoCard():""}`;
}
function detail(i,keep){if(!keep)endEdit();
 const o=$("#dlg"),s=st(i),c=S.councils.find(x=>x.id===i.councilId);
 const act=(a,l)=>`<button data-a="${a}" ${canW?"":"disabled"}>${l}</button>`;
 // days() returns negative when before due date, positive when overdue
 const chase=open(i)?(days(i)<=-3?`Due ${fd(i.dueDate)} — no chase needed yet.`:days(i)<0?"Due very soon — a friendly \"is this in the payment run?\" chase is sensible.":days(i)<14?`${days(i)} days overdue — chase ${esc(c?.email||"the council")} now.`:`${days(i)} days overdue — escalate.`):"";;
 o.dataset.id=i.id;o.dataset.sig=sigOf(i);
 o.innerHTML=`<div class="dh"><div style="flex:1"><small class="mono">${esc(i.number)}${i.example?" · EXAMPLE":""}</small><h2 style="margin:0">${esc(i.customer)} · ${esc(cn(i.councilId))}</h2><small>${mn(i.period)} · invoice ${fd(i.invoiceDate)} · due ${fd(i.dueDate)}</small></div><span class="tag ${s}">${s}</span><button data-a="x">✕</button></div>
 <div id="lkb"></div><div class="g k" style="margin:12px 0">${[["Total",tot(i)],["Remitted",rem(i)],["In bank",paid(i)],["Balance",bal(i)]].map(([l,v])=>`<div class="c" style="margin:0;padding:10px"><small>${l}</small><div class="mono"><b>${P(v)}</b></div></div>`).join("")}</div>
 ${awaiting(i)>0&&open(i)?`<div class="warn">${P(awaiting(i))} remitted but not yet in the bank.</div>`:""}${chase?`<div class="warn">${chase}</div>`:""}${detailExtras(i)}
 ${s==="Invalid"?'<div class="warn">This invoice is invalid: its total is £0 or less. Use Edit invoice to fix the lines, or cancel it.</div>':""}${xdoc(i)}<div id="xst">${xLine(i)}</div>
 <div class="iact">${i.status==="Draft"?act("appr","Approve"):""}${["Draft","Approved"].includes(i.status)?act("sent","Mark sent"):""}${open(i)||s==="Overdue"?act("remit","Record remittance")+act("pay","Record bank payment")+act("cred","Credit note"):""}${s!=="Cancelled"?act("edit","Edit invoice"):""}<button data-a="dlpdf">Download PDF</button>${act("prt","Printable invoice")}${act("chs","Log chase")}${act("fup","Note / follow-up")}${!["Disputed","Cancelled","Paid"].includes(s)?act("disp","Dispute"):i.status==="Disputed"?act("undisp","Resolve dispute"):""}${s!=="Cancelled"&&paid(i)===0?act("canc","Cancel invoice"):""}${(i.status==="Draft"&&ADM)||SA?act("deldraft",i.status==="Draft"?"Delete draft":"Delete invoice"):""}</div>
 <div id="form"></div><h2 style="margin-top:14px">History</h2>${[...(i.history||[]),...(i.chases||[]).map(c=>({d:c.date,t:"Chased: "+c.note}))].sort((a,b)=>b.d.localeCompare(a.d)).map(h=>`<div><small>${fd(h.d)}</small> ${esc(h.t)}</div>`).join("")}`;
 if(!o.open)o.showModal();watchLock(i.id);paintLk();
}
const form=(kind,lbl)=>{$("#form").innerHTML=`<div class="g f c"><div><label>${lbl}</label><input id="fa" type="number" step="0.01" min="0" ${kind==="chs"?"disabled":""}></div><div><label>Date</label><input id="fdt" type="date" value="${today()}"></div><div><label>Reference / note</label><input id="fn"></div><div style="align-self:end"><button class="p" data-a="go" data-k="${kind}">Save</button></div>${kind==="pay"?xPayHint():""}</div>`};
let E=null,editC=null,editP=null,RM="single",R=null,pendingOpen=null,BP={y:"",m:"",c:""};
const lockRef=id=>db.doc("locks/"+id);
async function takeLock(id){const r=await lockRef(id).acquire({holder:TAB,ttlMs:30000,data:{name:ME.name,holder:TAB,until:Date.now()+30000}});return r.acquired}
function endEdit(){if(lkTimer){clearInterval(lkTimer);lkTimer=null}if(E){const id=E.id;try{lockRef(id).acquire({holder:TAB,ttlMs:1000,data:{until:0}}).catch(()=>{})}catch(e){}}E=null}
function paintLk(){const b=$("#lkb");if(!b)return;const busy=!!(LK&&LK.holder!==TAB&&LK.until>Date.now());b.innerHTML=busy?`<div class="warn">✏️ <b>${esc(LK.name||"Someone")}</b> is editing this invoice right now. You can view it, but editing is paused until they finish.</div>`:"";const e=document.querySelector('#dlg [data-a="edit"]');if(e)e.disabled=!canW||busy}
function watchLock(id){if(lkId===id)return;if(lkUnsub){lkUnsub();lkUnsub=null}lkId=id;LK=null;lkUnsub=lockRef(id).onSnapshot(sn=>{const prev=LK,d=sn.exists?sn.data():null,live=x=>x&&x.holder!==TAB&&x.until>Date.now();LK=d;if(live(d)&&!live(prev))notify((d.name||"Someone")+" has started editing this invoice.");paintLk()},()=>{})}
function unwatchLock(){if(lkUnsub){lkUnsub();lkUnsub=null}lkId=null;LK=null}

const lineAmt=l=>l.mode==="wk"?r2((+l.weekly||0)/7*(+l.days||0)):l.mode==="qty"?r2((+l.qty||0)*(+l.unit||0)):r2(+l.amount||0);
const eTotal=()=>r2(E.lines.reduce((t,l)=>t+lineAmt(l),0));
async function startEdit(i){if(!i)return;let got=true;try{got=await takeLock(i.id)}catch(e){got=true}
 if(!got){let n="Someone else";try{const g=await lockRef(i.id).get();if(g.exists&&g.data().name)n=g.data().name}catch(e){}return inform(n+" is editing invoice "+i.number+" right now. Please wait until they have saved or closed it, then try again.")}
 if(lkTimer)clearInterval(lkTimer);lkTimer=setInterval(()=>{takeLock(i.id).catch(()=>{})},12000);
 E={rev:i.rev||0,id:i.id,number:i.number,customer:i.customer,councilId:i.councilId,period:i.period,invoiceDate:i.invoiceDate,dueDate:i.dueDate,po:i.po||"",ref:i.ref||"",notes:i.notes||"",locked:["Sent","Overdue","Remitted","Part-paid","Paid","Disputed"].includes(st(i)),
 lines:(i.lines||[]).map(l=>({mode:l.mode||"fixed",d:l.d,amount:l.amount,weekly:l.weekly??"",days:l.days??"",qty:l.qty??1,unit:l.unit??l.amount}))};paintEdit()}
function lineHtml(l,x,pre="e"){
 const n=(k,lb,v,st_="0.01")=>`<div><label>${lb}</label><input type="number" step="${st_}" data-l="${x}" data-k="${k}" value="${v===""||v==null?"":v}"></div>`;
 return`<div class="c" style="background:var(--bg)"><div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center"><b>Line ${x+1}</b><select data-l="${x}" data-k="mode" style="width:auto"><option value="wk" ${l.mode==="wk"?"selected":""}>Weekly rate × days ÷ 7</option><option value="qty" ${l.mode==="qty"?"selected":""}>Quantity × unit price</option><option value="fixed" ${l.mode==="fixed"?"selected":""}>Fixed amount (can be negative)</option></select><span style="margin-left:auto"><button data-a="${pre}lup" data-l="${x}">↑</button> <button data-a="${pre}ldown" data-l="${x}">↓</button> <button data-a="${pre}ldel" data-l="${x}">Remove</button></span></div>
 <label>Description</label><input data-l="${x}" data-k="d" value="${esc(l.d)}"><div class="g f" style="margin-top:6px">${l.mode==="wk"?n("weekly","Weekly rate £",l.weekly)+n("days","Days",l.days,"1"):l.mode==="qty"?n("qty","Quantity",l.qty)+n("unit","Unit price £",l.unit):n("amount","Amount £",l.amount)}</div><p class="m" style="margin:6px 0 0">Line amount: <b class="mono" id="la-${x}"></b></p></div>`}
function paintEdit(){
 const f=(lb,k,v,ty="text")=>`<div><label>${lb}</label><input data-f="${k}" type="${ty}" value="${esc(v)}"></div>`;
 $("#form").innerHTML=`<div class="c" style="border:2px solid var(--blu)"><h2>Edit invoice</h2>${E.locked?'<div class="warn">This invoice has already been sent. Changing it means it no longer matches what the council holds. The change is recorded in the history.</div>':""}
 <div class="g f">${f("Invoice number","number",E.number)}${f("Customer","customer",E.customer)}<div><label>Council</label><select data-f="councilId">${S.councils.map(c=>`<option value="${c.id}" ${c.id===E.councilId?"selected":""}>${esc(c.name)}</option>`).join("")}</select></div>${f("Service month","period",E.period,"month")}${f("Invoice date","invoiceDate",E.invoiceDate,"date")}${f("Due date","dueDate",E.dueDate,"date")}${f("PO number","po",E.po)}${f("Reference","ref",E.ref)}</div>
 <h3 style="margin:14px 0 6px">Lines</h3>${E.lines.map((l,x)=>lineHtml(l,x,"e")).join("")}<button data-a="eladd">+ Add line</button>
 <div style="margin-top:10px"><label>Internal notes</label><input data-f="notes" value="${esc(E.notes)}"></div>
 <p style="margin:12px 0">New total <b class="mono" id="etot"></b> <span id="eguard" class="r"></span></p><button class="p" data-a="esave">Save changes</button> <button data-a="ecancel">Cancel</button></div>`;
 calc();$("#form").scrollIntoView({block:"nearest"})}
function calc(){if(!E)return;E.lines.forEach((l,x)=>{const e=$("#la-"+x);if(e)e.textContent=P(lineAmt(l))});const t=eTotal(),i=S.invoices.find(x=>x.id===E.id);$("#etot").textContent=P(t);
 $("#eguard").textContent=t<=.005?"Total must be above £0 — a zero or negative invoice is invalid.":(i&&t<paid(i)+adj(i)-.005?"Total is below what has already been paid or credited.":"")}
async function saveEdit(){
 if(!E)return;
 const i=S.invoices.find(x=>x.id===E.id);if(!i)return;const err=m=>notify(m);
 const no=E.number.trim(),L=E.lines.map(l=>({d:String(l.d||"").trim(),amount:lineAmt(l),mode:l.mode,weekly:l.mode==="wk"?+l.weekly||0:undefined,days:l.mode==="wk"?+l.days||0:undefined,qty:l.mode==="qty"?+l.qty||0:undefined,unit:l.mode==="qty"?+l.unit||0:undefined})),total=r2(L.reduce((t,l)=>t+l.amount,0));
 if(!no)return err("Enter an invoice number.");
 if(S.invoices.some(x=>x.id!==i.id&&String(x.number).toLowerCase()===no.toLowerCase()))return err("Invoice number "+no+" is already used by another invoice.");
 if(!E.customer.trim())return err("Enter the customer.");if(!E.councilId)return err("Choose a council.");if(!E.period)return err("Choose the service month.");
 if(!E.invoiceDate||!E.dueDate)return err("Enter both the invoice date and the due date.");if(E.dueDate<E.invoiceDate)return err("The due date is before the invoice date.");
 if(!L.length)return err("Keep at least one line.");if(L.some(l=>!l.d))return err("Every line needs a description.");
 if(L.some(l=>l.mode==="wk"&&(!(l.weekly>0)||!(l.days>0))))return err("Weekly lines need a weekly rate and days above zero.");
 if(total<=.005)return err("Total must be above £0 — a zero or negative invoice is invalid.");
 if(total<paid(i)+adj(i)-.005)return err("The new total ("+P(total)+") is below what has already been paid or credited ("+P(paid(i)+adj(i))+"). Add a credit note instead.");
 if(E.locked&&!await ask("This invoice has been sent. Save the change anyway?"))return;
 const d=[];if(tot(i)!==total)d.push("Total "+P(tot(i))+" → "+P(total));if(i.number!==no)d.push("Number "+i.number+" → "+no);if(i.customer!==E.customer.trim())d.push("Customer "+i.customer+" → "+E.customer.trim());if(i.councilId!==E.councilId)d.push("Council "+cn(i.councilId)+" → "+cn(E.councilId));if(i.period!==E.period)d.push("Service month "+mn(i.period)+" → "+mn(E.period));if(i.invoiceDate!==E.invoiceDate)d.push("Invoice date → "+fd(E.invoiceDate));if(i.dueDate!==E.dueDate)d.push("Due date "+fd(i.dueDate)+" → "+fd(E.dueDate));if((i.po||"")!==E.po.trim())d.push("PO changed");
 const E2=E;const ok=await upd(n=>{n.number=no;n.customer=E2.customer.trim();n.councilId=E2.councilId;n.period=E2.period;n.invoiceDate=E2.invoiceDate;n.dueDate=E2.dueDate;n.po=E2.po.trim();n.ref=E2.ref.trim();n.notes=E2.notes;n.lines=JSON.parse(JSON.stringify(L));n.amount=total;n.rev=E2.rev},(E2.locked?"Edited after sending":"Edited")+(d.length?" — "+d.join("; "):" (no figures changed)"));
 if(ok){endEdit();render();notify("Invoice updated.")}}
document.addEventListener("input",e=>{if(!E)return;const t=e.target;if(t.dataset.f)E[t.dataset.f]=t.value;else if(t.dataset.l!==undefined&&t.dataset.k!=="mode"){E.lines[+t.dataset.l][t.dataset.k]=t.type==="number"?(t.value===""?"":+t.value):t.value}else return;calc()});
document.addEventListener("change",e=>{const t=e.target;if(E&&t.dataset&&t.dataset.k==="mode"){const l=E.lines[+t.dataset.l],a=lineAmt(l);l.mode=t.value;if(l.mode==="fixed")l.amount=a;paintEdit()}});
const newR=()=>({councilId:"",placementId:"",customer:"",initials:"",number:"",period:thisM(),from:"",to:"",fromTouched:false,toTouched:false,invoiceDate:today(),dueDate:"",advance:false,po:"",ref:"",notes:"",auto:false,numTouched:false,dueTouched:false,poTouched:false,idTouched:false,calc:{weekly:"",days:""},lines:[{mode:"qty",d:"",qty:1,unit:""}]});
const rTotal=()=>r2(R.lines.reduce((t,l)=>t+lineAmt(l),0));
function rAuto(){
 const c=S.councils.find(x=>x.id===R.councilId),p=S.placements.find(x=>x.id===R.placementId);
 if(!R.idTouched)R.invoiceDate=today();
 const per=R.period,A=per+"-01",Bd=per+"-"+dim(per);
 const off=p&&((p.start&&p.start>Bd)||(p.end&&p.end<A));R.off=off?(p.start&&p.start>Bd?"This placement starts on "+fd(p.start):"This placement ended on "+fd(p.end))+" — it isn't active in "+mn(per)+". Change the service month.":"";
 if(!R.fromTouched)R.from=off?"":p&&p.start&&p.start>A?p.start:A;
 if(!R.toTouched)R.to=off?"":p&&p.end&&p.end<Bd?p.end:Bd;
 if(!R.calcTouched){const nd=R.from&&R.to&&R.to>=R.from?Math.round((new Date(R.to)-new Date(R.from))/864e5)+1:"";R.calc={weekly:p&&p.weekly?rateOn(p,R.from||A):"",days:nd}}
 if(p){R.customer=p.ref;R.initials=p.initials||R.initials;if(!R.poTouched)R.po=p.po||"";
  R.svc=p.service||"Accommodation and Support"}
 if(!R.dueTouched)R.dueDate=dueFor(c,p,R.period,R.invoiceDate);
 if(!R.numTouched)R.number=R.initials?nextNo(R.initials.toUpperCase().replace(/[^A-Z]/g,"")):""}
const rDays=()=>R&&R.from&&R.to&&R.to>=R.from?Math.round((new Date(R.to)-new Date(R.from))/864e5)+1:0;
function singleView(){
 if(!R){R=newR();rAuto()}
 if(!S.councils.length)return'<div class="c"><h2>Raise a single invoice</h2><p class="m">Add a council first on the Councils tab.</p></div>';
 const c=S.councils.find(x=>x.id===R.councilId)||{},pls=S.placements.filter(p=>p.councilId===R.councilId&&p.active);
 const f=(k,l,ty,extra="")=>`<div><label>${l}</label><input data-f="${k}" type="${ty}" value="${esc(R[k]??"")}" ${extra}></div>`;
 const mi=(k,l,ty,w)=>`<div style="width:${w}px;flex:none"><div class="xl">${l}</div><input class="xin" data-f="${k}" type="${ty}" value="${esc(R[k]??"")}" placeholder="${ty==="text"?l:""}"></div>`;
 return`<div class="c"><h2>Raise a single invoice</h2><p class="m" style="margin-top:0">Fill in the invoice below — it is laid out exactly like the invoice your councils receive. It is saved as a <b>Draft</b> you can check, approve and send.</p>
 <div class="fg"><div><label>Council (contact)</label><select data-f="councilId"><option value="" ${R.councilId?"":"selected"}>— Choose a council —</option>${S.councils.map(x=>`<option value="${x.id}" ${x.id===R.councilId?"selected":""}>${esc(x.name)}</option>`).join("")}</select></div>
 <div><label>Placement</label><select data-f="placementId"><option value="">One-off (no placement)</option>${pls.map(x=>`<option value="${x.id}" ${x.id===R.placementId?"selected":""}>${esc(x.ref)}</option>`).join("")}</select></div>
 ${f("customer","Customer reference / name","text")}${f("initials","Customer initials (for the number)","text",'maxlength="4"')}${f("period","Service month","month")}${f("from","Service from","date",`min="${R.period}-01" max="${R.period}-${dim(R.period)}"`)}${f("to","Service to","date",`min="${R.period}-01" max="${R.period}-${dim(R.period)}"`)}<div><label>Days in period</label><div style="padding:9px 0"><b id="rdays">${rDays()}</b> <small class="m">(whole month unless you narrow the dates)</small></div></div>${R.off?`<div class="s3"><div class="warn" style="margin:0">${esc(R.off)}</div></div>`:""}${R.period>thisM()?`<div class="s3"><label style="display:flex;gap:8px;align-items:center;font-weight:400"><input type="checkbox" id="radv" style="width:auto" ${R.advance?"checked":""}> ${mn(R.period)} is in the future — tick to <b>bill in advance</b> (recorded in the invoice history)</label></div>`:""}${f("po","PO number (optional)","text")}</div></div>
 <div class="c" id="rf"><div class="xmeta" style="margin-top:0">${R.councilId?contactBlock(c,""):`<div style="flex:1.6;min-width:190px"><div class="xl">Contact</div><div class="m">Choose a council above</div></div>`}${mi("invoiceDate","Issue date","date",150)}${mi("dueDate","Due date","date",150)}${mi("number","Invoice number","text",120)}${mi("ref","Reference","text",140)}<div style="width:60px;flex:none"><div class="xl">Tax</div><div style="padding:6px 0">No VAT</div></div></div>
 <div class="c" style="background:var(--bg);margin:14px 0 12px"><label>Weekly rate calculator</label><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:4px"><span>£</span><input data-w="weekly" type="number" step="0.01" min="0" value="${R.calc.weekly}" placeholder="Weekly rate" style="width:120px"><span>× days</span><input data-w="days" type="number" min="0" value="${R.calc.days}" placeholder="${rDays()||""}" title="Leave blank to use the days in the service period" style="width:80px"><span>÷ 7 =</span><b class="mono" id="rcalc"></b><button data-a="rcalc">Add as line</button></div><small class="hint">${rSegs()?`The rate changes during this period — <b>Add as line</b> adds one line per rate: ${rSegs().map(x=>P(x.weekly)+"/wk × "+x.d+" days").join(" + ")}.`:`Filled in from the placement's weekly rate and the service period (${rDays()} days) — change either to override.`}</small></div>
 <div style="overflow-x:auto"><table class="xi xed" style="min-width:760px"><colgroup><col><col style="width:90px"><col style="width:130px"><col style="width:90px"><col style="width:100px"><col style="width:150px"></colgroup><thead><tr><th>Description</th><th class="n">Qty.</th><th class="n">Price</th><th class="n">Tax rate</th><th class="n">Tax amount</th><th class="n">Amount GBP</th></tr></thead><tbody>${R.lines.map((l,x)=>`<tr><td><textarea class="xin" rows="2" data-l="${x}" data-k="d" placeholder="Description">${esc(l.d)}</textarea></td><td class="n"><input class="xin n" type="number" step="0.01" data-l="${x}" data-k="qty" value="${l.qty??""}"></td><td class="n"><input class="xin n" type="number" step="0.01" data-l="${x}" data-k="unit" value="${l.unit??""}"></td><td class="n">No VAT</td><td class="n">0.00</td><td class="n"><span class="xamt"><b id="la-${x}"></b><button data-a="rldel" data-l="${x}" title="Remove line">✕</button></span></td></tr>`).join("")}</tbody></table></div>
 <div style="display:flex;gap:16px;flex-wrap:wrap;justify-content:space-between;margin-top:14px"><div style="min-width:260px;flex:1"><button data-a="rladd">+ Add line</button>
</div>
  <div class="xtot" style="margin:0">${xtr("Subtotal",'<span id="rsub"></span>')}${xtr("Total",'<span id="rtot"></span>',"b")}${xtr("Amount due",'<span id="rdue"></span>',"due")}<p class="r" id="rguard" style="margin:6px 0 0"></p></div></div>
 <div class="frm-act"><button class="p" data-a="rcreate" ${canW?"":"disabled"}>Create draft invoice</button><button data-a="rclear">Clear form</button><small class="m">Internal notes (not printed):</small><input data-f="notes" value="${esc(R.notes)}" style="flex:1;min-width:200px"></div></div>`}
function calcR(){if(!R)return;R.lines.forEach((l,x)=>{const e=$("#la-"+x);if(e)e.textContent=xm(lineAmt(l))});const t=rTotal();["rsub","rtot","rdue"].forEach(k=>{const e=$("#"+k);if(e)e.textContent=xm(t)});const g=$("#rguard");if(g)g.textContent=t<=.005?"Total must be above £0.":"";const w=$("#rcalc");if(w){const sg=rSegs();w.textContent=sg?P(segsAmt(sg)):P((+R.calc.weekly||0)/7*(R.calc.days===""?rDays():+R.calc.days||0))}}
const rSegs=()=>{if(!R||R.calcTouched||!R.placementId)return null;const p=S.placements.find(x=>x.id===R.placementId),sg=p?rateSegs(p,R.from,R.to):[];return sg.length>1?sg:null};
function syncR(){["number","dueDate","invoiceDate","customer","initials","po"].forEach(k=>{const e=document.querySelector('#rf [data-f="'+k+'"]');if(e&&e!==document.activeElement&&e.value!==(R[k]??""))e.value=R[k]??""})}
function batch(){return`<div style="display:flex;gap:6px;margin-bottom:12px"><button class="${RM==="single"?"p":""}" data-a="rm" data-m="single">Single invoice</button><button class="${RM==="batch"?"p":""}" data-a="rm" data-m="batch">Monthly batch</button></div>`+(RM==="single"?singleView():batchView())}
async function createSingle(){
 const err=m=>notify(m),no=R.number.trim(),L=R.lines.map(l=>({d:String(l.d||"").trim(),amount:lineAmt(l),mode:l.mode,weekly:l.mode==="wk"?+l.weekly||0:undefined,days:l.mode==="wk"?+l.days||0:undefined,qty:l.mode==="qty"?+l.qty||0:undefined,unit:l.mode==="qty"?+l.unit||0:undefined})),total=r2(L.reduce((t,l)=>t+l.amount,0));
 if(!R.councilId)return err("Choose a council.");if(!R.customer.trim())return err("Enter the customer.");if(!no)return err("Enter an invoice number (or fill in the customer initials).");
 if(S.invoices.some(x=>String(x.number).toLowerCase()===no.toLowerCase()))return err("Invoice number "+no+" is already used.");
 if(!R.period)return err("Choose the service month.");if(R.period>thisM()&&!R.advance)return err(mn(R.period)+" is in the future. Tick “bill in advance” if the council has agreed to be invoiced ahead.");if(!R.from||!R.to)return err("Enter the service period (from and to dates).");if(R.to<R.from)return err("The service 'to' date is before the 'from' date.");if(R.from.slice(0,7)!==R.period||R.to.slice(0,7)!==R.period)return err("The service period must be inside the service month ("+mn(R.period)+").");if(!R.invoiceDate||!R.dueDate)return err("Enter the invoice date and the due date.");if(R.dueDate<R.invoiceDate)return err("The due date is before the invoice date.");
 if(!L.length||L.some(l=>!l.d))return err("Every line needs a description.");if(L.some(l=>l.mode==="wk"&&(!(l.weekly>0)||!(l.days>0))))return err("Weekly lines need a weekly rate and days above zero.");
 if(total<=.005)return err("Total must be above £0 — a zero or negative invoice is invalid.");
 const dup=R.placementId&&S.invoices.find(i=>i.placementId===R.placementId&&i.period===R.period&&i.status!=="Cancelled");
 if(dup&&!await ask("An invoice for this placement and month already exists ("+dup.number+"). Raise another one anyway?"))return;
 const inv={number:no,councilId:R.councilId,placementId:R.placementId||"",customer:R.customer.trim(),po:R.po.trim(),ref:R.ref.trim(),notes:R.notes,period:R.period,from:R.from,to:R.to,amount:total,invoiceDate:R.invoiceDate,dueDate:R.dueDate,status:"Draft",lines:L,remittances:[],payments:[],adjustments:[],chases:[],history:[{d:today(),t:"Created manually by "+ME.name}].concat(R.period>thisM()?[{d:today(),t:"Billed in advance for "+mn(R.period)}]:[]),rev:0};
 const ref=await db.collection("invoices").add(inv);R=null;F={q:"",st:"Draft"};view="inv";pendingOpen=ref&&ref.id;render();notify("Draft "+no+" created — check it, then approve and send.")}
document.addEventListener("input",e=>{const t=e.target;if(!R||view!=="batch"||RM!=="single"||!t.closest||!t.closest("#main"))return;
 if(t.dataset.f){const k=t.dataset.f;if(["councilId","placementId","period","from","to"].includes(k))return;R[k]=t.value;if(k==="number")R.numTouched=true;if(k==="dueDate")R.dueTouched=true;if(k==="po")R.poTouched=true;if(k==="invoiceDate")R.idTouched=true;if(k!=="number"&&k!=="dueDate"){rAuto();syncR()}}
 else if(t.dataset.w){R.calcTouched=true;R.calc[t.dataset.w]=t.value===""?"":+t.value}
 else if(t.dataset.l!==undefined&&t.dataset.k!=="mode"){R.auto=false;R.lines[+t.dataset.l][t.dataset.k]=t.type==="number"?(t.value===""?"":+t.value):t.value}else return;calcR()});
document.addEventListener("change",e=>{const t=e.target;if(!R||view!=="batch"||RM!=="single"||!t.closest||!t.closest("#main"))return;
 if(t.dataset.k==="mode"){const l=R.lines[+t.dataset.l],a=lineAmt(l);l.mode=t.value;if(l.mode==="fixed")l.amount=a;R.auto=false;return render()}
 const k=t.dataset.f;if(!["councilId","placementId","period","from","to"].includes(k))return;R[k]=t.value;hideToast();
 if(k==="from")R.fromTouched=true;if(k==="to")R.toTouched=true;
 if(k==="councilId"){R.placementId="";R.dueTouched=false}
 if(k==="placementId"){R.auto=false;R.numTouched=false;R.dueTouched=false;if(!t.value){R.customer="";R.initials=""}}
 if(k==="period"||k==="placementId"){R.fromTouched=false;R.toTouched=false}R.calcTouched=false;if(k==="period"){R.dueTouched=false;R.numTouched=false;R.advance=false}
 rAuto();render()});
async function upd(fn,msg){const o=$("#dlg"),i=S.invoices.find(x=>x.id===o.dataset.id);if(!i)return;const n=structuredClone(i);fn(n);log(n,msg);try{await save(n);endEdit();const f=$("#form");if(f)f.innerHTML="";
 // Use the saved copy straight away: the reload from the database takes a second or two, and an edit started before it would be refused as out of date.
 S.invoices=S.invoices.map(x=>x.id===n.id?n:x);o.dataset.sig="";render(1);xNudge();return true}catch(e){notify("Could not save: "+e.message);return false}}

const xm=x=>(x<0?"-":"")+Math.abs(+x||0).toLocaleString("en-GB",{minimumFractionDigits:2,maximumFractionDigits:2});
function addrLines(c){const ap=String(c&&c.address||"").split(/,\s*/).filter(Boolean);return ap.length>=3?[...ap.slice(0,-3),ap.slice(-3,-1).join(", ")+" "+ap[ap.length-1]]:ap}
const xmeta=(l,v,w)=>`<div style="min-width:${w||90}px"><div class="xl">${l}</div><div>${v}</div></div>`;
const xtr=(l,v,cls="")=>`<div class="xt ${cls}"><span>${l}</span><span>${v}</span></div>`;
function contactBlock(c,customer){const a=addrLines(c);return`<div style="flex:1.6;min-width:190px"><div class="xl">Contact</div><div class="xlnk">${esc(c&&c.name||"")}</div><div style="margin-top:8px;line-height:1.55">${a.map(esc).join("<br>")}${a.length?"<br>GBR":""}</div>${customer?`<div class="xl" style="margin-top:10px">Customer</div><div>${esc(customer)}</div>`:""}</div>`}
function xdoc(i){
 const c=S.councils.find(x=>x.id===i.councilId)||{},ref=i.ref||i.po||"";
 const L=(i.lines||[]).map(l=>({d:l.d,q:l.mode==="qty"?(+l.qty||0):1,pr:l.mode==="qty"?(+l.unit||0):r2(l.amount),a:r2(l.amount)}));
 return`<div class="xmeta">${contactBlock(c,i.customer)}${xmeta("Issue date",fd(i.invoiceDate))}${xmeta("Due date",fd(i.dueDate))}${xmeta("Invoice number",esc(i.number),110)}${xmeta("Reference",esc(ref)||"—",100)}${xmeta("Tax","No VAT",60)}</div>
 <div style="overflow-x:auto"><table class="xi"><thead><tr><th style="width:42%">Description</th><th class="n">Qty.</th><th class="n">Price</th><th class="n">Tax rate</th><th class="n">Tax amount</th><th class="n">Amount GBP</th></tr></thead><tbody>${L.map(l=>`<tr><td style="white-space:pre-line">${esc(l.d)}</td><td class="n">${l.q}</td><td class="n">${xm(l.pr)}</td><td class="n">No VAT</td><td class="n">0.00</td><td class="n">${xm(l.a)}</td></tr>`).join("")}</tbody></table></div>
 <div class="xtot">${xtr("Subtotal",xm(tot(i)))}${xtr("Total",xm(tot(i)),"b")}${(i.adjustments||[]).map(a=>xtr("Less: "+(a.cn?"credit note "+esc(a.cn):"credit")+(a.note?" — "+esc(a.note):"")+" ("+fd(a.date)+")",xm(a.amount))).join("")}${(i.payments||[]).map(a=>xtr("Less: Payment ("+fd(a.date)+")",xm(a.amount))).join("")}${xtr("Amount due",xm(bal(i)),"due")}</div>`}
function sheet(i){
 const t=S.settings||{},bank=t.bank||t.accName||t.acct||t.sort,done=tot(i)>0&&bal(i)<=.005;
 $("#sheet").innerHTML=`<div class="np"><button data-a="back">← Back</button> <button class="p" data-a="dlpdf" data-id="${i.id}">Download PDF</button> <button data-a="print">Print</button></div>
 ${sheetHead(t,"INVOICE",done)}
 ${!t.company||!t.address?'<div class="np warn">Company name or address not set — add them under Settings so they appear on printed invoices.</div>':""}
 ${xdoc(i)}
 <p style="margin:22px 0 10px">${bal(i)>.005?`Please pay by <b>${fd(i.dueDate)}</b>. ${esc(t.wording||"Payment can be made by BACS to the account details below.")}`:"Thank you — this invoice has been paid in full."}</p>
 ${bank&&bal(i)>.005?`<div style="border:1px solid #bbb;padding:10px 14px;border-radius:8px;display:inline-block"><b>Pay by BACS to</b><br>${t.bank?"Bank: "+esc(t.bank)+"<br>":""}${t.accName?"Account name: "+esc(t.accName)+"<br>":""}${t.sort?"Sort code: <b>"+esc(t.sort)+"</b><br>":""}${t.acct?"Account number: <b>"+esc(t.acct)+"</b><br>":""}Reference: <b>${esc(i.number)}</b></div>`:(!bank&&bal(i)>.005?`<div class="np warn">Bank details not set — add them under Settings so clients know where to pay.</div>`:"")}${sheetFoot(t)}`;
 $("#sheet").hidden=false;$("#dlg").close();document.body.classList.add("pr");scrollTo(0,0)}
function auto(){
 const pl=S.placements,ok=(a,b)=>b?Math.round(a/b*100):100,t=S.settings||{};
 const R=[["Bank details saved",t.acct&&t.sort?1:0,1,"settings"],["Councils with an invoice email",S.councils.filter(c=>c.email).length,S.councils.length,"councils"],["Placements with a weekly rate",pl.filter(p=>p.weekly>0).length,pl.length,"placements"],["Placements with credit days",pl.filter(p=>(p.terms??S.councils.find(c=>c.id===p.councilId)?.terms??15)>=0).length,pl.length,"placements"]];
 const ph=[["1","Finish the data (now)","Add every council (address, invoice email, finance contact) and every placement (weekly rate, start date, credit days) on the Councils and Placements tabs. Automation can only be as good as these fields.","Live"],
 ["2","Xero sync","Approved and sent invoices dated from the Xero start date go to Xero automatically, and payments matched in Xero come back to the portal every hour. Both run on the server and are switched on under Settings → Xero connection.","Live"],
 ["3","Email sending and chasing","A scheduled workflow emails approved invoices to each council's invoices address, then chases on your tracker's rhythm: 3 days before due, then 1, 7 and 14 days overdue (escalate at 14). Portal-only councils stay manual.","Planned"],
 ["4","Remittance reading","Read remittance emails and match them to invoice numbers; flag short payments (the tracker's Diff. Amount). Bank payment stays a separate confirmation — a remittance never means paid.","Planned"]];
 return`<div class="c"><h2>How your tracker maps to this portal</h2><p class="m">Due date = invoice date + the customer's <i>Credit Side</i> days (15 for most). Diff = invoice − remittance + adjustment. Status = Due / Overdue / Clear. The portal does the same, per placement, and adds ageing and a history.</p></div>
 <div class="c"><h2>Data readiness</h2>${R.map(([l,a,b,v])=>`<div class="row" data-v="${v}"><div class="x">${l}</div><b class="mono">${a} / ${b}</b><div class="bar" style="width:120px"><div style="width:${ok(a,b)}%;background:${a>=b?"var(--grn)":"var(--amb)"}"></div></div></div>`).join("")}</div>
 ${ph.map(x=>`<div class="c"><small>PHASE ${x[0]}</small> <span class="tag ${x[3]==="Live"?"Paid":""}">${x[3]}</span><h2 style="margin-top:4px">${x[1]}</h2><p style="margin:0">${x[2]}</p></div>`).join("")}
 <div class="c"><h2>How an invoice maps to Xero</h2><p class="m" style="margin-top:0">The printed invoice follows your Xero layout, so each field has a direct Xero equivalent:</p><table><tr><th>Portal</th><th style="text-align:left">Xero invoice field</th></tr><tr><td>Council name</td><td style="text-align:left">Contact — must match the Xero contact name exactly</td></tr><tr><td>Invoice date / Due date</td><td style="text-align:left">Date / Due date</td></tr><tr><td>Invoice number</td><td style="text-align:left">Invoice number</td></tr><tr><td>Reference (else PO number)</td><td style="text-align:left">Reference</td></tr><tr><td>Lines: description, qty, price</td><td style="text-align:left">Line items — tax rate “No VAT”, plus the sales account code you use</td></tr><tr><td>Bank payments</td><td style="text-align:left">Payments against the invoice, from your bank account</td></tr></table><p class="m" style="margin-bottom:0">Still to confirm with your Xero setup: the sales account code for these invoices, the exact contact names, and the “Standard” branding theme.</p></div>
 <div class="c"><h2>Do this next</h2><ol><li>Save your company and bank details under <b>Settings</b>.</li><li>Add each council on the <b>Councils</b> tab (address, invoice email, how they want invoices) and each placement on the <b>Placements</b> tab (weekly rate, start date, credit days). Your Excel tracker is not imported automatically, so enter these by hand.</li><li>Fix anything listed under <b>Dashboard → Data check</b>.</li><li>Raise next month here and run it side by side with Excel for one month to confirm the totals match.</li><li>When they agree, the Xero and email workflow can be built next — that is a separate tool, not part of this page.</li></ol></div>`}
document.addEventListener("click",async e=>{
 const t=e.target.closest("[data-v],[data-i],[data-c],[data-a],[data-fix]");if(!t)return;
 if(t.dataset.v){e.preventDefault();view=t.dataset.v;$("#dlg").close();if(view==="activity"){ACT.rows=[];ACT.done=false;actLoad()}return render()}
 if(t.dataset.fix){const[k,id]=t.dataset.fix.split(":");if(k==="c"){view="councils";editC=id;editP=null;render();return focusForm()}if(k==="p"){view="placements";editP=id;editC=null;plShow(id);render();return focusForm()}if(k==="s"){view="settings";return render()}if(k==="i"){const i=S.invoices.find(x=>x.id===id);return i&&detail(i)}return}
 if(t.dataset.c){F={q:"",st:"",c:t.dataset.c,y:BP.y,m:BP.m};view="inv";return render()}
 if(t.dataset.i){const i=S.invoices.find(x=>x.id===t.dataset.i);return i&&detail(i)}
 const a=t.dataset.a,o=$("#dlg");
 try{
 if(a==="bpreset"){BP={y:"",m:"",c:""};return render()}
 if(a==="x")return o.close();
 if(a==="edit")return startEdit(S.invoices.find(x=>x.id===o.dataset.id));
 if(a==="ecancel"){endEdit();const f=$("#form");if(f)f.innerHTML="";return render()}
 if(a==="eladd"&&E){E.lines.push({mode:"fixed",d:"",amount:"",weekly:"",days:"",qty:1,unit:""});return paintEdit()}
 if(a==="eldel"&&E){E.lines.splice(+t.dataset.l,1);return paintEdit()}
 if((a==="elup"||a==="eldown")&&E){const x=+t.dataset.l,y=x+(a==="elup"?-1:1);if(y>=0&&y<E.lines.length){[E.lines[x],E.lines[y]]=[E.lines[y],E.lines[x]];paintEdit()}return}
 if(a==="esave")return saveEdit();

 if(a==="cnew"){editC="new";editP=null;render();return focusForm()}
 if(a==="cedit"){editC=t.dataset.id;editP=null;render();return focusForm()}
 if(a==="ccancel"){editC=null;return render()}
 if(a==="pnew"){editP="new";editC=null;render();return focusForm()}
 if(a==="pedit"){editP=t.dataset.id;editC=null;render();return focusForm()}
 if(a==="pcancel"){editP=null;return render()}
 if(a==="csave"){const g=i=>$("#cf-"+i).value.trim(),name=g("name");if(!name)return notify("Council name is needed.");
  const bad=x=>x&&!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x);if(bad(g("email")))return notify("The invoice email doesn't look right.");if(bad(g("finEmail")))return notify("The finance email doesn't look right.");
  const tm=g("terms");if(g("rule")==="days"&&(tm===""||+tm<0))return notify("Enter the number of days (0 or more).");
  if(g("portalLink")&&!/^https:\/\//i.test(g("portalLink")))return notify("The portal link must start with https://");
  if(S.councils.some(c=>c.id!==editC&&c.name.toLowerCase()===name.toLowerCase()))return notify("A council with that name already exists.");
  const d={name,address:g("address"),submit:g("submit"),email:g("email"),dueRule:g("rule"),terms:tm===""?15:Math.max(0,+tm),finName:g("finName"),finEmail:g("finEmail"),escalation:g("escalation"),portalName:g("portalName"),portalLink:g("portalLink")};
  if(editC==="new")await db.collection("councils").add(d);else await db.collection("councils").doc(editC).update(d);editC=null;notify("Council saved.");return render()}
 if(a==="psave"){const g=i=>$("#pf-"+i).value.trim(),ref=g("ref"),w=g("weekly")===""?0:+g("weekly");if(!ref)return notify("Customer reference / name is needed.");if(!g("council"))return notify("Choose a council.");if(isNaN(w)||w<0)return notify("The weekly rate can't be negative — leave it blank if not known yet.");if(g("end")&&g("start")&&g("end")<g("start"))return notify("The end date is before the start date.");
  const ini=(g("initials")||ref.split(/\s+/).map(x=>x[0]).join("")).toUpperCase().replace(/[^A-Z]/g,"").slice(0,4);if(!ini)return notify("Initials are needed (letters only).");
  let rates;try{rates=readRates(g("start"))}catch(err){return notify(err.message)}
  if(g("dob")&&g("dob")>today())return notify("The date of birth is in the future.");
  const d={ref,initials:ini,dob:g("dob"),councilId:g("council"),service:g("service")||"Accommodation and Support",weekly:r2(w),rates,po:g("po"),start:g("start"),end:g("end"),active:g("active")==="1",terms:g("terms")===""?null:Math.max(0,+g("terms"))};
  if(editP==="new")await db.collection("placements").add(d);else await db.collection("placements").doc(editP).update(d);editP=null;const miss=[w>0?"":"weekly rate",d.start?"":"start date"].filter(Boolean);notify(miss.length?"Placement saved — still missing: "+miss.join(" and ")+". Add before invoicing.":"Placement saved.");return render()}
 if(a==="repcsv")return repCsv();
 if(a==="xclr"){F.x="";return render()}
 if(a==="rm"){RM=t.dataset.m;return render()}
 if(a==="rladd"&&R){R.lines.push({mode:"qty",d:"",qty:1,unit:""});R.auto=false;return render()}
 if(a==="rcalc"&&R&&rSegs()){const sg=rSegs(),pre=R.lines.length===1&&!R.lines[0].d&&!R.lines[0].unit,L=sg.map(x=>({mode:"qty",d:`${R.customer||"Customer"} — ${R.svc||"Accommodation and Support"}, ${fd(x.f)} to ${fd(x.t)} (${P(x.weekly)}/wk × ${x.d} days ÷ 7)`,qty:1,unit:x.amt}));R.lines=pre?L:R.lines.concat(L);R.auto=false;return render()}
 if(a==="rcalc"&&R){const w=+R.calc.weekly,d=R.calc.days===""?rDays():+R.calc.days;if(!(w>0)||!(d>0))return notify("Enter a weekly rate and days above zero.");const pre=R.lines.length===1&&!R.lines[0].d&&!R.lines[0].unit;const ln={mode:"qty",d:`${R.customer||"Customer"} — ${R.svc||"Accommodation and Support"}${R.from&&R.to?`, ${fd(R.from)} to ${fd(R.to)}`:""} (${P(w)}/wk × ${d} days ÷ 7)`,qty:1,unit:r2(w/7*d)};if(pre)R.lines=[ln];else R.lines.push(ln);R.auto=false;return render()}
 if(a==="rldel"&&R){if(R.lines.length===1)R.lines=[{mode:"qty",d:"",qty:1,unit:""}];else R.lines.splice(+t.dataset.l,1);R.auto=false;return render()}
 if((a==="rlup"||a==="rldown")&&R){const x=+t.dataset.l,y=x+(a==="rlup"?-1:1);if(y>=0&&y<R.lines.length){[R.lines[x],R.lines[y]]=[R.lines[y],R.lines[x]];R.auto=false;render()}return}
 if(a==="rclear"){R=null;return render()}
 if(a==="rcreate")return createSingle();
 if(a==="dlpdf"){const i=S.invoices.find(x=>x.id===(t.dataset.id||o.dataset.id));if(!i)return;t.disabled=true;try{const n=await pdfInvoice(i);notify("Downloaded "+n)}catch(err){notify(err.message)}finally{t.disabled=false}return}
 if(a==="print")return window.print();
 if(a==="prt")return sheet(S.invoices.find(x=>x.id===o.dataset.id));
 if(a==="back"){const id=o.dataset.id;$("#sheet").hidden=true;document.body.classList.remove("pr");return detail(S.invoices.find(x=>x.id===id))}
 if(a==="sets"){const g=i=>$("#s-"+i).value.trim();await saveSettings({...S.settings,company:g("co"),address:g("ca"),regNo:g("rn"),regCountry:g("rc"),regOffice:g("ro"),email:g("em"),phone:g("ph"),bank:g("bn"),accName:g("an"),sort:g("sc"),acct:g("ac"),wording:g("pw")});notify("Saved.");return render()}
 if(a==="appr")return upd(i=>i.status="Approved","Approved");
 if(a==="sent")return upd(i=>{i.status="Sent";i.sentDate=today()},"Marked sent");
 if(a==="disp")return disputeForm();
 if(a==="undisp")return resolveForm();
 if(a==="alopen")return allocOpen(t.dataset.id||F.c||"");
 if(a==="alfill"&&AL)return allocFill();
 if(a==="alsave"&&AL)return allocSave();
 if(a==="rcadd"){$("#rcs").insertAdjacentHTML("beforeend",rateRow({},Date.now()));return}
 if(a==="rcdel"){t.closest(".rc").remove();return}
 if(a==="dlcn"){const i=S.invoices.find(x=>x.id===o.dataset.id),ad=i&&(i.adjustments||[]).find(x=>x.cn===t.dataset.cn);if(!ad)return;t.disabled=true;try{notify("Downloaded "+await pdfCredit(i,ad))}catch(err){notify(err.message)}finally{t.disabled=false}return}
 if(a==="attget"){t.disabled=true;try{await attGet(t.dataset.k,t.dataset.id,t.dataset.p)}catch(err){notify("Could not download: "+err.message)}finally{t.disabled=false}return}
 if(a==="attdel")return attDel(t.dataset.k,t.dataset.id,t.dataset.p);
 if(a==="wksave"){await wkSave();return}
 if(a==="wktest"){t.disabled=true;try{await wkTest()}finally{t.disabled=false}return}
 if(a==="stmt")return statement(t.dataset.id);
 if(a==="dlstmt"){t.disabled=true;try{notify("Downloaded "+await pdfStatement(t.dataset.id))}catch(err){notify(err.message)}finally{t.disabled=false}return}
 if(a==="sback"){$("#sheet").hidden=true;document.body.classList.remove("pr");return render()}
 if(a==="actref"){ACT.rows=[];ACT.done=false;return actLoad()}
 if(a==="actmore")return actLoad(true);
 if(a==="logodel"){if(!await askDel("the logo","It will no longer appear on invoices, credit notes or statements."))return;const n={...S.settings};delete n.logo;delete n.logoW;delete n.logoH;await saveSettings(n);notify("Logo removed.");return render()}
 if(a==="backup"){await backup();return render()}
 if(a==="retsave"){const y=Math.round(+$("#s-ret").value);if(!(y>=1&&y<=20))return notify("Enter between 1 and 20 years.");await saveSettings({...S.settings,retentionYears:y});notify("Saved.");return render()}
 if(a==="anon"){await anonymise(t.dataset.id);return render()}
 if(a==="impgo"&&IMP)return impGo(t);
 if(a==="impx"){IMP=null;return render()}
 if(a==="fclose"){$("#form").innerHTML="";return}
 if(a==="fup")return noteForm();
 if(a==="dpsave"){const r=$("#dp-r").value,nt=$("#dp-n").value.trim(),f=$("#dp-f").value;return upd(i=>{i.status="Disputed";i.dispute={reason:r,note:nt,date:today(),by:ME.name};if(f)i.followUp={date:f,note:"Dispute: "+r,by:ME.name}},"Disputed: "+r+(nt?" — "+nt:""))}
 if(a==="rssave"){const oc=$("#rs-o").value,nt=$("#rs-n").value.trim();if(!nt)return notify("Say how the dispute was resolved.");return upd(i=>{i.status="Sent";i.disputeLog=[...(i.disputeLog||[]),{...(i.dispute||{}),resolvedOn:today(),outcome:oc,resolution:nt,resolvedBy:ME.name}];delete i.dispute;if(i.followUp&&/^Dispute/.test(i.followUp.note||""))delete i.followUp},"Dispute resolved: "+oc+" — "+nt)}
 if(a==="ntsave"){const nt=$("#nt-n").value.trim(),f=$("#nt-f").value;if(!nt)return notify("Write the note first.");if(f&&f<today()&&!await ask("The follow-up date is in the past. Save anyway?"))return;return upd(i=>{if(f)i.followUp={date:f,note:nt,by:ME.name}},"Note ("+ME.name+"): "+nt+(f?" — follow up "+fd(f):""))}
 if(a==="fupdone")return upd(i=>{delete i.followUp},"Follow-up done");
 if(a==="deldraft"){const i=S.invoices.find(x=>x.id===o.dataset.id);if(!i)return;const dr=i.status==="Draft";if(!(SA||(dr&&ADM)))return notify("Only Drafts can be deleted, by an Editor. Cancel it instead.");
  const money=paid(i)>0||rem(i)>0||(i.adjustments||[]).length>0;
  if(!await askDel((dr?"draft ":"invoice ")+i.number,dr?"It has not been sent, so it will be removed completely. This can't be undone.":"It is "+st(i)+(money?", with payments, remittances or credits recorded on it":"")+". It will be removed completely, including its attachments. This can't be undone. The deletion stays in the Activity log."))return;
  try{await delInvoice(i);o.close();notify((dr?"Draft ":"Invoice ")+i.number+" deleted.")}catch(e){notify("Could not delete: "+e.message)}return}
 if(a==="canc"&&await ask("Cancel this invoice? Its number is kept for audit."))return upd(i=>i.status="Cancelled","Cancelled");
 if(a==="remit")return form("remit","Remitted amount £");
 if(a==="pay")return form("pay","Bank payment £");
 if(a==="cred"){form("cred","Credit note amount £ (reduces what the council owes)");const fn=$("#fn");fn.placeholder="Reason (required) — e.g. 3 days away, agreed with council";fn.previousElementSibling.textContent="Reason";return}
 if(a==="chs")return form("chs","Amount (not needed)");
 if(a==="go"){const v=+$("#fa").value,d=$("#fdt").value,n=$("#fn").value,k=t.dataset.k;
  if(k!=="chs"&&!(v>0))return notify("Enter an amount above zero.");
  if(k==="cred"){const i=S.invoices.find(x=>x.id===o.dataset.id);if(!n.trim())return notify("Enter the reason for the credit note.");if(v>bal(i)+.005&&!await ask("This credit is more than the balance ("+P(bal(i))+"). Raise it anyway?"))return;const cnN=nextCN();return upd(i=>{i.adjustments=[...(i.adjustments||[]),{date:d,amount:v,note:n.trim(),cn:cnN}]},"Credit note "+cnN+" £"+v+" — "+n.trim())}
  if(k==="pay"){const i=S.invoices.find(x=>x.id===o.dataset.id);if(v>bal(i)+.005&&!await ask("This is more than the balance — record anyway as an overpayment?"))return}
  return upd(i=>{if(k==="remit")i.remittances=[...(i.remittances||[]),{date:d,amount:v,ref:n}];if(k==="pay")i.payments=[...(i.payments||[]),{date:d,amount:v,ref:n}];if(k==="cred")i.adjustments=[...(i.adjustments||[]),{date:d,amount:v,note:n}];if(k==="chs")i.chases=[...(i.chases||[]),{date:d,note:n||"Chased"}]},{remit:"Remittance £"+v,pay:"Bank payment £"+v,cred:"Credit £"+v+" "+n,chs:"Chase logged"}[k])}
 if(a==="csv"){const L=S.invoices,h=["Number","Council","Customer","Period","Total","Remitted","Paid","Adjustments","Balance","Invoice date","Due","Status"];
  const q=x=>'"'+String(x??"").replace(/"/g,'""').replace(/^([=+\-@])/,"'$1")+'"';
  const csv=[h,...L.map(i=>[i.number,cn(i.councilId),i.customer,i.period,tot(i),rem(i),paid(i),adj(i),bal(i),i.invoiceDate,i.dueDate,st(i)])].map(r=>r.map(q).join(",")).join("\n");
  const d=await claude.use("downloads");if(d)return d.save({filename:"invoices.csv",data:csv});return notify("Download isn't available in this view.")}
 if(a==="delc"){const c=S.councils.find(x=>x.id===t.dataset.id);if(!c)return;const I=S.invoices.filter(i=>i.councilId===c.id),Pl=SA?S.placements.filter(p=>p.councilId===c.id):[];
  if(I.length&&!SA)return notify(I.length+" invoices belong to this council, so it can't be deleted.");
  const more=I.length||Pl.length?"This will ALSO permanently delete its "+I.length+" invoice"+(I.length===1?"":"s")+" and "+Pl.length+" placement"+(Pl.length===1?"":"s")+". This can't be undone.":"This can't be undone.";
  if(!await askDel("the council “"+c.name+"”",more))return;
  if((I.length||Pl.length)&&!await ask("Final check: permanently delete "+c.name+" together with "+I.length+" invoice(s) and "+Pl.length+" placement(s)?","Yes, delete everything"))return;
  try{for(const i of I)await delInvoice(i);for(const p of Pl)await delPlacement(p);await db.collection("councils").doc(c.id).delete();editC=null;notify("Council “"+c.name+"” deleted"+(I.length||Pl.length?", with "+I.length+" invoice(s) and "+Pl.length+" placement(s)":"")+".")}catch(e){notify("Could not delete: "+e.message)}return render()}
 if(a==="delp"){const p=S.placements.find(x=>x.id===t.dataset.id);if(!p)return;const I=S.invoices.filter(i=>i.placementId===p.id);
  if(I.length&&!SA)return notify("This placement has invoices — end it instead of deleting.");
  if(!await askDel("the placement “"+p.ref+"”",I.length?"This will ALSO permanently delete its "+I.length+" invoice"+(I.length===1?"":"s")+". This can't be undone.":"This can't be undone."))return;
  if(I.length&&!await ask("Final check: permanently delete "+p.ref+" and "+I.length+" invoice(s)?","Yes, delete everything"))return;
  try{for(const i of I)await delInvoice(i);await delPlacement(p);editP=null;notify("Placement “"+p.ref+"” deleted"+(I.length?", with "+I.length+" invoice(s)":"")+".")}catch(e){notify("Could not delete: "+e.message)}return render()}
 if(a==="mk"){const per=$("#bm").value,ids=[...document.querySelectorAll("[data-p]:checked")].map(x=>x.dataset.p);if(!ids.length)return;if(per>thisM()&&!($("#badv")&&$("#badv").checked))return notify(mn(per)+" is in the future. Tick “bill in advance” to raise it now.");t.disabled=true;const taken=[];let n=0;
  for(const id of ids){const x=S.placements.find(p=>p.id===id);
   if(!x.start){notify("Skipped "+x.ref+" — no start date set. Add one on the Placements tab.");continue}
   const c=S.councils.find(c=>c.id===x.councilId),A=today(),M1=per+"-01",Bd=per+"-"+dim(per),f=x.start>M1?x.start:M1,to=x.end&&x.end<Bd?x.end:Bd,d=Math.round((new Date(to)-new Date(f))/864e5)+1,sg=rateSegs(x,f,to),amt=segsAmt(sg),no=nextNo(x.initials,taken);taken.push(no);
   const inv={number:no,councilId:x.councilId,placementId:x.id,customer:x.ref,po:x.po||"",period:per,amount:amt,invoiceDate:A,dueDate:dueFor(c,x,per,A),status:"Draft",lines:sg.map(s=>segLine(x.ref,x.service||"Accommodation and Support",s)),remittances:[],payments:[],adjustments:[],chases:[],history:[{d:today(),t:"Created in monthly batch"}].concat(per>thisM()?[{d:today(),t:"Billed in advance for "+mn(per)}]:[])};
   let did="b-"+per+"-"+x.id;if(S.invoices.some(i=>i.id===did))did+="-"+Date.now().toString(36);await db.collection("invoices").doc(did).set(inv);n++}
  view="inv";F={q:"",st:"Draft"};return render()}
 
 }catch(err){notify("Something went wrong: "+err.message)}
});
document.addEventListener("input",e=>{if(e.target.id==="q"){F.q=e.target.value;const p=e.target.selectionStart;render();const q=$("#q");q.focus();q.setSelectionRange(p,p)}});
document.addEventListener("change",e=>{if(e.target.id==="radv"&&R){R.advance=e.target.checked;return}if(e.target.id==="bm")hideToast();if(e.target.id==="fs"){F.st=e.target.value;render()}if(e.target.id==="fc"){F.c=e.target.value;render()}if(e.target.id==="bm"){window.bm=e.target.value;render()}if(e.target.dataset&&e.target.dataset.bp){BP[e.target.dataset.bp]=e.target.value;render()}});
$("#dlg").addEventListener("close",()=>{AL=null;delete $("#dlg").dataset.mode;endEdit();unwatchLock();if($("#sheet").hidden)delete $("#dlg").dataset.id});
(window.__authReady||Promise.resolve()).then(init);

/* ---------- Download invoice as PDF (jsPDF loaded on first use from vendor/) ---------- */
function loadPdf(){return window.jspdf?Promise.resolve():new Promise((res,rej)=>{const s=document.createElement("script");s.src="vendor/jspdf.umd.min.js";s.onload=res;s.onerror=()=>rej(new Error("Could not load the PDF tool. Check your connection and try again."));document.head.appendChild(s)})}
async function pdfInvoice(i){
 await loadPdf();const c=S.councils.find(x=>x.id===i.councilId)||{},done=tot(i)>0&&bal(i)<=.005,g=pdfStart("INVOICE",done);const{doc,M,R,font,ink}=g;
 const meta=[["Issue date",fd(i.invoiceDate)],["Due date",fd(i.dueDate)],["Invoice number",i.number],["Reference",i.ref||i.po||"—"],["Tax","No VAT"]];if(i.from&&i.to)meta.push(["Service period",fd(i.from)+" – "+fd(i.to)]);
 pdfContact(g,c,i.customer,meta);let y=g.y;
 const cols=[["Description",M+2,"left"],["Qty.",108,"right"],["Price",132,"right"],["Tax rate",150,"right"],["Tax amount",170,"right"],["Amount GBP",R-2,"right"]];
 const head=()=>{doc.setFillColor(244,246,248);doc.setDrawColor(207,213,220);doc.setLineWidth(.2);doc.rect(M,y,R-M,8,"FD");font("normal",8.5);g.mut();cols.forEach(([l,x,a])=>doc.text(l,x,y+5.3,{align:a}));ink();y+=8};head();
 (i.lines||[]).forEach(l=>{const q=l.mode==="qty"?(+l.qty||0):1,pr=l.mode==="qty"?(+l.unit||0):r2(l.amount),a=r2(l.amount);font("normal",9.5);const d=doc.splitTextToSize(String(l.d||""),80),h=Math.max(9,d.length*4.4+4.6);
  if(y+h>262){doc.addPage();y=20;head()}ink();doc.text(d,M+2,y+5.6);[[String(q),108],[xm(pr),132],["No VAT",150],["0.00",170],[xm(a),R-2]].forEach(([v,x])=>doc.text(v,x,y+5.6,{align:"right"}));doc.setDrawColor(207,213,220);doc.line(M,y+h,R,y+h);y+=h});
 y+=8;if(y>225){doc.addPage();y=20}
 const tl=(l,v,b)=>{font(b?"bold":"normal",b?11:9.5);ink();const L=doc.splitTextToSize(l,48);doc.text(L,122,y);doc.text(v,R,y,{align:"right"});y+=(L.length-1)*4.2;doc.setDrawColor(207,213,220);doc.setLineWidth(.2);doc.line(122,y+2.5,R,y+2.5);y+=8};
 tl("Subtotal",xm(tot(i)));tl("Total",xm(tot(i)),1);
 (i.adjustments||[]).forEach(a=>tl("Less: "+(a.cn?"credit note "+a.cn:"credit")+(a.note?" — "+a.note:"")+" ("+fd(a.date)+")",xm(a.amount)));
 (i.payments||[]).forEach(a=>tl("Less: payment ("+fd(a.date)+")",xm(a.amount)));
 doc.setDrawColor(17,17,17);doc.setLineWidth(.6);doc.line(122,y-4.5,R,y-4.5);font("bold",14);doc.text("Amount due",122,y+2);doc.text("GBP "+xm(bal(i)),R,y+2,{align:"right"});doc.line(122,y+5,R,y+5);g.y=y+16;
 const t=g.t;if(bal(i)>.005)pdfBank(g,["Reference: "+i.number],"Please pay by "+fd(i.dueDate)+". "+(t.wording||"Payment can be made by BACS to the account details below."));else{font("normal",9.5);doc.text("Thank you — this invoice has been paid in full.",M,g.y)}
 pdfFoot(g);doc.setProperties({title:"Invoice "+i.number,subject:"Invoice "+i.number+" for "+(c.name||""),creator:t.company||"Invoice Portal"});
 const name=pdfName("Invoice "+i.number+" - "+(i.customer||""));doc.save(name);return name}

/* ---------- How to use ---------- */
function help(){
 const S_=(id,title,body)=>`<details class="c hlp" id="h-${id}"><summary>${title}</summary><div class="hb">${body}</div></details>`;
 const T=[
 ["start","1. Getting started — who can do what",`<p>Sign in with your <b>@theprosperingplace.com</b> Google account. What you can do depends on your role (shown under your name in the menu):</p>
 <table class="ht"><tr><th>Role</th><th>Can do</th></tr><tr><td><b>Viewer</b></td><td>Look at everything and download invoices. Can't change anything.</td></tr><tr><td><b>Contributor</b></td><td>Raise, approve, send and record payments on invoices.</td></tr><tr><td><b>Editor</b></td><td>Everything a Contributor can, plus councils, placements, settings, team access and deleting drafts.</td></tr><tr><td><b>Super Admin</b></td><td>Everything an Editor can, and can delete anything: sent or paid invoices, and councils or placements together with their invoices. Only a Super Admin can make someone a Super Admin. Every deletion is still recorded in the Activity log.</td></tr></table>
 <p>You are signed out automatically after a period of no activity.</p>`],
 ["setup","2. One-time setup (Editors)",`<ol><li><b>Settings</b> → enter your company name, address and bank details. They are printed on every invoice.</li>
 <li><b>Councils</b> → add each council with its address, invoice email, how they want invoices (Email, Portal or Both) and when payment is due (<i>days after invoice date</i>, or <i>end of service month</i>).</li>
 <li><b>Settings → Company details</b> → also add your <b>company number</b>, registered office and <b>logo</b>. They appear on every invoice, credit note and statement.</li>
 <li><b>Placements</b> → add each young person / customer: reference or name, initials (used in invoice numbers, e.g. <b>JS001</b>), council, weekly rate, start date and, if known, end date. If you don't have the weekly rate or start date yet, leave them blank and save — the placement shows <b>no weekly rate</b> / <b>no start date</b> until you add them, and it can't be invoiced until then. If the rate changes later, add a <b>Rate change</b> (new rate from a date) instead of overwriting the rate — earlier months keep billing at the old rate.</li>
 <li>Moving from Excel? <b>Settings → Import from Excel tracker</b> brings in your existing invoices (see section 13).</li><li>Many placements to add? <b>Settings → Upload placements from Excel → Download template</b>, fill in one row per customer (S/N, customer name, date of birth, council name, council address, invoice email, date of arrival, type of service, weekly rate) and choose the file. You see a preview first: new councils are created, and where a council's address or invoice email in the file differs from the portal you tick which to update. Customers already in the portal are updated, not duplicated. If the weekly rate differs from the portal's, the portal's is kept — add a rate change instead.</li>
 <li><b>Dashboard → Data check</b> lists anything missing. Fix those before you raise invoices.</li></ol>`],
 ["month","3. Your monthly routine",`<ol><li><b>Raise invoices → Monthly batch</b>, pick the service month, tick the placements, click <b>Create drafts</b>.</li>
 <li>Open each Draft on the <b>Invoices</b> tab, check it, add any extra lines (e.g. a deduction), then <b>Approve</b>.</li>
 <li><b>Download PDF</b> and send it to the council (email, or upload to their portal).</li>
 <li>Click <b>Mark sent</b> the same day — the due date clock and overdue tracking only start once an invoice is marked sent.</li>
 <li>When a remittance arrives, <b>Record remittance</b>. When the money is in the bank, <b>Record bank payment</b>.</li>
 <li>Check <b>Dashboard → Needs attention</b> each week and chase anything overdue.</li></ol>`],
 ["single","4. Raising a single invoice",`<ol><li><b>Raise invoices → Single invoice</b>.</li>
 <li>Choose the <b>Council</b> (it starts blank on purpose) and, if it is for a placement, the <b>Placement</b>. Customer, initials, invoice number, PO and dates fill in for you.</li>
 <li>Check the <b>Service month</b> and <b>Service from / to</b> dates (see section 5).</li>
 <li>The <b>Weekly rate calculator</b> is filled in from the placement's rate and the days in the service period. Change either if needed, then click <b>Add as line</b>.</li>
 <li>Or type lines yourself in the table: description, quantity and price. Use <b>+ Add line</b> for more.</li>
 <li>Click <b>Create draft invoice</b>. It opens so you can check, approve and send it.</li></ol>
 <p class="m">If the placement already has an invoice for that month, you'll be warned before a second one is created.</p>`],
 ["period","5. Service month and part-months",`<p>The <b>service month</b> is the month the care was provided. It decides which month the invoice belongs to in reports, and protects against billing the same placement twice for one month.</p>
 <ul><li><b>Whole month:</b> leave Service from / to as they are.</li>
 <li><b>Some days only:</b> change Service from and/or Service to. The days count and calculator update. Example: 21–31 Dec = 11 days → £470/wk × 11 ÷ 7 = £738.57.</li>
 <li><b>Placement starts or ends mid-month:</b> the dates are set from the placement automatically.</li>
 <li><b>A stay crossing two months</b> (e.g. 25 Dec – 5 Jan): raise <b>two</b> invoices — December (25–31 Dec) and January (1–5 Jan).</li>
 <li>If you pick a month the placement wasn't active in, a yellow warning tells you; change the month.</li></ul>`],
 ["dates","6. Issue date, due date and billing in advance",`<ul><li><b>Issue date</b> is today by default — the day you raise it — even when billing an earlier month.</li>
 <li><b>Due date</b> is worked out from the council's rule: issue date + their payment days (15 by default), or the end of the service month. If that month end has already passed, their payment days are used instead. You can change it by hand.</li>
 <li><b>Future months</b> are blocked unless you tick <b>bill in advance</b> (only if the council has agreed). This is recorded in the invoice history.</li></ul>`],
 ["send","7. Approving, downloading and sending",`<ol><li>Open the invoice and click <b>Approve</b> once you've checked it.</li>
 <li>Click <b>Download PDF</b> to save the invoice as a PDF file (or <b>Printable invoice</b> to print it).</li>
 <li>Email the PDF to the council's invoices address, or upload it to their portal (the council's details are on the Councils tab).</li>
 <li>Click <b>Mark sent</b>. The portal does not send emails itself yet.</li></ol>`],
 ["money","8. Recording money: remittance vs bank payment",`<ul><li>A <b>remittance advice</b> is the council telling you what it is about to pay. Record it — it does <b>not</b> reduce the balance, because money isn't counted until it's in the bank.</li>
 <li>A <b>bank payment</b> is the money arriving in your account. Record it when you see it on the bank statement. Part payments are fine; the balance updates.</li></ul>
 <p><b>One remittance or payment covering several invoices</b> (the usual case):</p><ol><li><b>Invoices → Record remittance / payment</b>.</li><li>Choose <i>Remittance advice</i> or <i>Bank payment</i>, the council, the date, the reference and the <b>total</b>.</li><li>Tick each invoice listed on the remittance. The amount fills in; change it if the council paid a different amount. <b>Fill oldest first</b> shares the total across the oldest invoices for you.</li><li>Check the summary: <b>✔ Matches</b>, <b>£x short</b> (the council paid less — the rest stays owing; raise a credit note if you agree the deduction) or <b>£x not shared out</b> (more than the invoices ticked — check for an overpayment).</li><li><b>Save</b>. Each invoice gets its share, and the history shows it was part of one remittance.</li></ol>
 <p>For a single invoice you can still use <b>Record remittance</b> / <b>Record bank payment</b> inside the invoice.</p>`],
 ["status","9. What the statuses mean",`<table class="ht"><tr><th>Status</th><th>Meaning</th></tr>
 <tr><td><span class="tag">Draft</span></td><td>Created, not checked yet. Not counted as owed.</td></tr>
 <tr><td><span class="tag">Approved</span></td><td>Checked, but not sent. Not counted as owed — mark it sent once it goes out.</td></tr>
 <tr><td><span class="tag Sent">Sent</span></td><td>With the council, nothing received yet. <b>Outstanding</b>.</td></tr>
 <tr><td><span class="tag Remitted">Remitted</span></td><td>Council says it's paying; money not in the bank yet. Still outstanding. If it goes past its due date or is part-paid, it shows as Overdue or Part-paid instead; to see them all, choose <b>Remitted, not in bank</b> in the Status list.</td></tr>
 <tr><td><span class="tag Part-paid">Part-paid</span></td><td>Some money received, balance still owing.</td></tr>
 <tr><td><span class="tag Overdue">Overdue</span></td><td>Sent, still owing, and today is after the due date.</td></tr>
 <tr><td><span class="tag Paid">Paid</span></td><td>Bank payments and credits cover the full amount.</td></tr>
 <tr><td><span class="tag Disputed">Disputed</span></td><td>You've marked a dispute. Not counted as overdue until resolved.</td></tr>
 <tr><td><span class="tag">Cancelled</span></td><td>Cancelled; kept for the record but left out of all totals.</td></tr></table>`],
 ["chase","10. Overdue invoices, chasing, notes and disputes",`<ul><li>Overdue invoices show a red tag, a <b>●</b> on the Invoices tab, and appear under <b>Dashboard → Needs attention</b>.</li>
 <li>Open the invoice: it tells you how overdue it is and who to chase. After you've chased, click <b>Log chase</b> so everyone can see it was done.</li>
 <li><b>Note / follow-up</b>: write what happened (e.g. "finance promised payment in the next run") and, if you like, a date to follow up. Follow-ups due show at the top of the <b>Dashboard</b>; click <b>Done</b> on the invoice when dealt with.</li>
 <li><b>Dispute</b>: choose the reason, write what the council said and optionally a follow-up date. A disputed invoice doesn't count as overdue. When it's settled, <b>Resolve dispute</b> and record the outcome — it's kept in the history.</li>
 <li><b>Statement</b> (Councils tab, or Invoices filtered by a council): one page listing everything a council owes, with ageing and your bank details. Download it as a PDF and send it with your chaser.</li>
 <li>Suggested rhythm: a friendly check a few days before the due date, then chase at 1, 7 and 14 days overdue, escalating at 14.</li></ul>`],
 ["fix","11. Fixing mistakes",`<ul><li><b>Wrong Draft?</b> Editors can <b>Delete draft</b>. It has never been sent, so it is removed completely.</li><li><b>Need to remove a sent or paid invoice?</b> Only a <b>Super Admin</b> can, with <b>Delete invoice</b>. Prefer <b>Cancel</b> or a <b>credit note</b> where you can: deleting removes it from your records (the Activity log still shows it was deleted, by whom and when).</li><li>Every delete asks <i>“Are you sure you want to delete…?”</i> first. Deleting a council or placement that has invoices (Super Admin only) asks twice and tells you how many invoices go with it.</li>
 <li><b>Wrong details on an invoice?</b> <b>Edit invoice</b>. If it has already been sent you'll be warned, and the change is recorded in the history.</li>
 <li><b>Sent in error?</b> <b>Cancel invoice</b>. The number is kept for the audit trail. Invoices with money received can't be cancelled — use a credit note instead.</li>
 <li><b>Agreed reduction?</b> Use <b>Credit note</b>: enter the amount and the reason. It gets its own number (CN001, CN002…) and a <b>Download PDF</b> button, so you can send the council a proper credit note.</li></ul>`],
 ["reports","12. Dashboard, reports and exports",`<ul><li><b>Dashboard</b> shows what's still to collect, what's overdue, money remitted but not banked, this month's progress, money expected in week by week, ageing, totals by council and a data check. Click a box, a step, a bar, an ageing line or a council to see the invoices behind it.</li>
 <li><b>Reports</b> shows what was raised and banked for one year or <b>All</b> years, with monthly, quarterly and yearly figures. Raised goes by service month and matches <b>Totals by council</b>; banked goes by the date the money arrived. <b>Export CSV</b> saves the monthly figures for Excel.</li>
 <li><b>Starting Xero</b>: Settings → <b>Xero opening balance</b> lists every invoice dated before the Xero start date that was still unpaid at the close of the day before, for the amount then owed. <b>Download Xero file</b> and import it in Xero (Business → Invoices → Import). The total shown should match Xero's opening Accounts Receivable.</li>
 <li><b>Sending invoices to Xero</b>: Settings → <b>Xero connection</b>. When it's On, each invoice dated from the start date goes to Xero by itself once it's <b>Approved</b> or Sent (within a few seconds, and the server checks again every hour). The invoice shows <b>✓ in Xero</b>. Editing it here updates Xero; cancelling it voids it in Xero. If Xero refuses one (for example because it already has a payment in Xero), the invoice shows why, with <b>Try again</b>. </li>
 <li><b>Payments from Xero</b>: once <b>Bring payments back</b> is On in the same place, match each bank payment to its invoice in Xero and it appears on the invoice here within the hour, so you don't type it in twice. One already recorded here for the same amount is linked, not added again. A payment that would take an invoice over its total is not added: it is listed under Settings → Xero connection for you to check. If you undo a match in Xero, the payment is taken off here too. Credit notes and remittance advices are still recorded here by hand.</li>
 <li><b>Invoices raised outside the portal</b>: Settings → <b>Import invoices from a CSV file</b>. Choose the file, check the council and placement for each invoice in the preview (a ✓ marks the portal's suggestion; “name differs — check” means it was matched by initials), then click Import. Numbers already in the portal are skipped; if a number appears twice in the file, the later row is used. A council that isn't in the portal yet must be added on the Councils tab first.</li>
 <li><b>Invoices</b> tab: search by number, customer or PO, and filter by status, service month or council. The <b>Dashboard totals</b> in the Status list show the invoices behind each Dashboard figure. Click a column heading to sort by it, and again to reverse (on a phone, use <b>Sort by</b>). <b>Export CSV</b> downloads the list for Excel.</li>
 <li><b>Activity log</b> (Editors): every change saved in the portal, who made it and when.</li></ul>`],
 ["import","13. Importing your Excel tracker (Editors)",`<ol><li>Open your tracker in Excel and make sure it is saved as <b>.xlsx</b>.</li><li><b>Settings → Import from Excel tracker → Choose Excel file</b>.</li><li>The preview lists each council sheet. Check the <b>council</b> each sheet goes to — pick an existing council, create a new one, or skip the sheet.</li><li>Leave <b>Also create a placement for each customer</b> ticked to set up placements too (you add their weekly rates afterwards).</li><li>Read any notes (e.g. a "May/June" month) and rows that can't be imported, then click <b>Import</b>.</li></ol><p class="m">Invoice numbers already in the portal are skipped, so running it twice is safe. Imported invoices are marked <i>Sent</i>, with their remittance, payment and adjustment.</p>`],
 ["backup","14. Backups and data retention (Editors)",`<ul><li><b>Settings → Backup → Download full backup</b> saves everything as one file. Do it at least monthly and keep the file in a restricted folder.</li><li><b>Data retention</b>: set how many years to keep personal details after a placement ends (6 is usual for financial records). Placements past that date with nothing owed are listed; <b>Anonymise</b> replaces the name but keeps the amounts and dates for your accounts.</li></ul>`],
 ["files","15. Attachments and the weekly overdue email",`<p><b>Attachments</b> keep the paperwork with the invoice, so nobody has to search email for it.</p>
 <ul><li>Open an invoice → <b>Attachments → + Attach a file</b>. Good things to attach: the council's <b>remittance advice</b>, their emails about a dispute, a purchase order.</li>
 <li>Editors can also attach files to a <b>placement</b> (Placements → click it): referral, placement agreement, signed forms.</li>
 <li>PDF, pictures, Word, Excel, CSV, text and saved emails (.eml / .msg), up to <b>10 MB</b> each. Files are stored privately — only people signed in to the portal can open them.</li>
 <li>Contributors can delete files they attached themselves; Editors can delete any. Deleting can't be undone.</li></ul>
 <p><b>Weekly overdue email</b> (set up by an Editor in <b>Settings → Weekly overdue email</b>):</p>
 <ol><li>Switch it <b>On</b>, choose the <b>day</b> and <b>time</b> (UK time), and list who should get it — one company email address per line. Addresses outside the company are refused.</li>
 <li>Tick whether to include drafts not yet sent and follow-ups that are due. Click <b>Save</b>.</li>
 <li>Click <b>Send a test now</b> to check it arrives (look in spam the first time).</li></ol>
 <p class="m">The email lists overdue invoices by council with when each was last chased, plus disputes. It goes to staff only — never to councils — and contains customer names, so please don't forward it outside the company.</p>`],
 ["faq","16. Quick answers",`<dl class="hq"><dt>Does an update to the portal delete my data?</dt><dd>No. Data is kept in the database; updates only change the pages. Only an unsaved form you're halfway through is lost on reload.</dd>
 <dt>Can I bill several months on one invoice?</dt><dd>No — one invoice per service month, so double billing can be caught.</dd>
 <dt>Can I delete a sent invoice?</dt><dd>No — cancel it instead, so the number sequence and history stay complete.</dd>
 <dt>Why is an invoice not showing as overdue?</dt><dd>It's probably still <i>Approved</i>. Only invoices marked sent can become overdue.</dd>
 <dt>Two people editing the same invoice?</dt><dd>The portal shows who is editing and pauses editing for others until they finish.</dd></dl>`]];
 return`<div class="c"><h2>How to use the Invoice Portal</h2><p class="m" style="margin-top:0">Short, step-by-step guides. Click a heading to open it.</p><div class="htoc">${T.map(([id,t])=>`<a href="#h-${id}" data-h="${id}">${t}</a>`).join("")}</div></div>${T.map(([id,t,b],k)=>S_(id,t,b)).join("")}`}
document.addEventListener("click",e=>{const a=e.target.closest("[data-h]");if(!a)return;e.preventDefault();const d=document.getElementById("h-"+a.dataset.h);if(d){d.open=true;d.scrollIntoView({behavior:"smooth",block:"start"})}});

/* ======================= Stage A features ======================= */
const dd=(a,b)=>Math.round((new Date(b)-new Date(a))/864e5)+1;
function loadScript(src,test){return test()?Promise.resolve():new Promise((res,rej)=>{const s=document.createElement("script");s.src=src;s.onload=res;s.onerror=()=>rej(new Error("Could not load "+src+". Check your connection and try again."));document.head.appendChild(s)})}

/* ---------- Rate changes over time ---------- */
// p.weekly = rate from the placement start; p.rates = [{from,weekly}] = new rate from that date.
const rateList=p=>(p.rates||[]).filter(r=>r&&r.from&&+r.weekly>0).slice().sort((a,b)=>a.from.localeCompare(b.from));
const rateOn=(p,d)=>{let w=+p.weekly||0;rateList(p).forEach(r=>{if(r.from<=d)w=+r.weekly});return w};
function rateSegs(p,f,t){if(!p||!f||!t||t<f)return[];const ch=[...new Set(rateList(p).map(r=>r.from).filter(x=>x>f&&x<=t))];const pts=[f,...ch],out=[];
 pts.forEach((s,k)=>{const e=k<pts.length-1?addD(pts[k+1],-1):t,d=dd(s,e),w=rateOn(p,s);out.push({f:s,t:e,d,weekly:w,amt:r2(w/7*d)})});return out}
const segsAmt=sg=>r2(sg.reduce((a,s)=>a+s.amt,0));
const segLine=(ref,svc,s)=>({d:`${ref} — ${svc}, ${fd(s.f)} to ${fd(s.t)} (${P(s.weekly)}/wk × ${s.d} days ÷ 7)`,amount:s.amt,mode:"wk",weekly:s.weekly,days:s.d});
const rateRow=(r={},k=Date.now())=>`<div class="rc" data-rc="${k}" style="display:flex;gap:8px;align-items:end;margin-top:6px"><div style="flex:1"><label>New rate from</label><input type="date" data-rk="from" value="${esc(r.from||"")}"></div><div style="flex:1"><label>Weekly rate £</label><input type="number" step="0.01" min="0" data-rk="weekly" value="${r.weekly??""}"></div><button type="button" data-a="rcdel" title="Remove this rate change">✕</button></div>`;
function rateEditor(x){return`<fieldset class="sec"><legend>Rate changes</legend><p class="hint" style="margin:0 0 4px">Use this when the weekly rate changes (e.g. an April uplift). Days before the date are billed at the old rate, days from it at the new rate — even within one month.</p><div id="rcs">${rateList(x).map((r,k)=>rateRow(r,k)).join("")}</div><button type="button" data-a="rcadd" style="margin-top:8px">+ Add rate change</button></fieldset>`}
function readRates(start){const out=[],seen=new Set();for(const el of document.querySelectorAll("#rcs .rc")){const f=el.querySelector('[data-rk="from"]').value,w=el.querySelector('[data-rk="weekly"]').value;if(!f&&!w)continue;
  if(!f||!(+w>0))throw new Error("Each rate change needs a date and a weekly rate above zero.");if(start&&f<=start)throw new Error("A rate change date must be after the start date ("+fd(start)+").");if(seen.has(f))throw new Error("Two rate changes have the same date ("+fd(f)+").");seen.add(f);out.push({from:f,weekly:r2(+w)})}
 return out.sort((a,b)=>a.from.localeCompare(b.from))}

/* ---------- One remittance / payment across several invoices ---------- */
let AL=null;
const remLeft=i=>Math.max(0,r2(tot(i)-adj(i)-rem(i)));
const allocDefault=(i,k)=>k==="remit"?(remLeft(i)||bal(i)):Math.min(bal(i),awaiting(i)>.005?awaiting(i):bal(i));
function allocOpen(cid){AL={k:"remit",councilId:cid||"",date:today(),ref:"",total:"",rows:{}};const o=$("#dlg");delete o.dataset.id;o.dataset.mode="alloc";paintAlloc();if(!o.open)o.showModal()}
function allocList(){return S.invoices.filter(i=>i.councilId===AL.councilId&&i.status!=="Cancelled"&&(open(i)||st(i)==="Disputed")&&bal(i)>.005).sort((a,b)=>a.invoiceDate.localeCompare(b.invoiceDate)||a.number.localeCompare(b.number))}
function paintAlloc(){const o=$("#dlg"),L=AL.councilId?allocList():[];const isR=AL.k==="remit";
 o.innerHTML=`<div class="dh"><div style="flex:1"><h2 style="margin:0">Record a remittance or payment</h2><small>One remittance advice or bank payment that covers one or more invoices</small></div><button data-a="x">✕</button></div>
 <div class="g f"><div><label>What are you recording?</label><select id="al-k"><option value="remit" ${isR?"selected":""}>Remittance advice (council says it is paying)</option><option value="pay" ${!isR?"selected":""}>Bank payment (money is in the bank)</option></select></div>
 <div><label>Council</label><select id="al-c"><option value="">— Choose a council —</option>${S.councils.map(c=>`<option value="${c.id}" ${c.id===AL.councilId?"selected":""}>${esc(c.name)}</option>`).join("")}</select></div>
 <div><label>Date</label><input id="al-d" type="date" value="${esc(AL.date)}"></div><div><label>Reference (remittance / BACS ref)</label><input id="al-r" value="${esc(AL.ref)}"></div>
 <div><label>Total amount £ (from the ${isR?"remittance advice":"bank statement"})</label><input id="al-t" type="number" step="0.01" min="0" value="${AL.total}"></div><div style="align-self:end"><button data-a="alfill" ${L.length?"":"disabled"}>Fill oldest first</button></div></div>
 ${AL.councilId?(L.length?`<p class="m" style="margin:12px 0 6px">Tick the invoices listed on the ${isR?"remittance advice":"payment"} and check each amount.</p><div style="overflow-x:auto"><table class="xi" id="al-tab"><thead><tr><th style="width:34px"></th><th>Invoice</th><th>Customer</th><th>Service month</th><th class="n">Total</th><th class="n">${isR?"Not yet remitted":"Balance"}</th><th class="n" style="width:130px">This ${isR?"remittance":"payment"} £</th></tr></thead><tbody>${L.map(i=>{const r=AL.rows[i.id];return`<tr><td><input type="checkbox" data-al="${i.id}" style="width:auto" ${r?"checked":""}></td><td class="mono">${esc(i.number)}<br><span class="tag ${st(i)}">${st(i)}</span></td><td>${esc(i.customer)}</td><td>${mn(i.period)}</td><td class="n">${xm(tot(i))}</td><td class="n">${xm(isR?remLeft(i):bal(i))}</td><td class="n"><input class="xin n" type="number" step="0.01" min="0" data-ala="${i.id}" value="${r?r.amount:""}" ${r?"":"disabled"}></td></tr>`}).join("")}</tbody></table></div>`:'<p class="m" style="margin-top:12px">This council has no open invoices.</p>'):'<p class="m" style="margin-top:12px">Choose the council first.</p>'}
 ${isR?"":xPayHint()}<div id="al-sum" style="margin-top:12px"></div>
 <div class="frm-act"><button class="p" data-a="alsave" ${canW?"":"disabled"}>Save</button><button data-a="x">Cancel</button></div>`;allocSum()}
function allocSum(){const e=$("#al-sum");if(!e||!AL)return;const ids=Object.keys(AL.rows),a=r2(ids.reduce((t,k)=>t+(+AL.rows[k].amount||0),0)),T=+AL.total||0,d=r2(T-a);
 e.innerHTML=!ids.length?'<p class="m" style="margin:0">No invoices ticked yet.</p>':`<div class="c" style="margin:0;background:var(--bg)"><div class="xt"><span>Total ${AL.k==="remit"?"on the remittance":"received"}</span><b class="mono">${P(T)}</b></div><div class="xt"><span>Shared across ${ids.length} invoice${ids.length>1?"s":""}</span><b class="mono">${P(a)}</b></div>${!T?'<p class="r" style="margin:6px 0 0">Enter the total amount.</p>':Math.abs(d)<.005?'<p class="gn" style="margin:6px 0 0"><b>✔ Matches the total.</b></p>':d>0?`<p class="r" style="margin:6px 0 0"><b>${P(d)} not shared out</b> — the total is more than the invoices ticked. Tick more invoices, or check for an overpayment.</p>`:`<p class="r" style="margin:6px 0 0"><b>${P(-d)} short</b> — the invoices ticked add up to more than the total. The council may have deducted something: the rest stays owing (raise a credit note if you agree the deduction).</p>`}</div>`}
async function allocSave(){const ids=Object.keys(AL.rows),T=r2(+AL.total||0);
 if(!AL.councilId)return notify("Choose the council.");if(!AL.date)return notify("Enter the date.");if(!(T>0))return notify("Enter the total amount.");if(!ids.length)return notify("Tick at least one invoice.");
 for(const k of ids)if(!(+AL.rows[k].amount>0))return notify("Each ticked invoice needs an amount above zero.");
 const a=r2(ids.reduce((t,k)=>t+(+AL.rows[k].amount),0)),d=r2(T-a);
 if(AL.k==="pay"){const over=ids.map(k=>S.invoices.find(i=>i.id===k)).filter(i=>+AL.rows[i.id].amount>bal(i)+.005);if(over.length&&!await ask("More than the balance is being paid on "+over.map(i=>i.number).join(", ")+". Record it anyway as an overpayment?"))return}
 if(Math.abs(d)>=.005&&!await ask(d>0?P(d)+" of the "+P(T)+" is not shared out to any invoice. Save anyway?":"The ticked invoices come to "+P(a)+", which is "+P(-d)+" more than the "+P(T)+" total. Save anyway?"))return;
 const bid="b"+Date.now().toString(36),lbl=(AL.k==="remit"?"Remittance":"Bank payment");let ok=0;const fail=[];
 for(const k of ids){const i=S.invoices.find(x=>x.id===k);if(!i)continue;const n=structuredClone(i),amt=r2(+AL.rows[k].amount),e={date:AL.date,amount:amt,ref:AL.ref.trim(),batch:bid,batchTotal:T,batchCount:ids.length};
  if(AL.k==="remit")n.remittances=[...(n.remittances||[]),e];else n.payments=[...(n.payments||[]),e];
  log(n,lbl+" £"+amt+(ids.length>1?" (part of "+P(T)+" covering "+ids.length+" invoices"+(AL.ref.trim()?", ref "+AL.ref.trim():"")+")":AL.ref.trim()?" (ref "+AL.ref.trim()+")":""));
  try{await save(n);ok++}catch(err){fail.push(i.number+": "+err.message)}}
 $("#dlg").close();AL=null;render();notify(fail.length?"Saved "+ok+", failed "+fail.length+" — "+fail.join("; "):lbl+" recorded on "+ok+" invoice"+(ok>1?"s":"")+".")}
document.addEventListener("change",e=>{if(!AL)return;const t=e.target;
 if(t.id==="al-k"){AL.k=t.value;Object.keys(AL.rows).forEach(k=>{const i=S.invoices.find(x=>x.id===k);if(i)AL.rows[k].amount=allocDefault(i,AL.k)});return paintAlloc()}
 if(t.id==="al-c"){AL.councilId=t.value;AL.rows={};return paintAlloc()}
 if(t.dataset&&t.dataset.al){const i=S.invoices.find(x=>x.id===t.dataset.al);if(t.checked)AL.rows[i.id]={amount:allocDefault(i,AL.k)};else delete AL.rows[i.id];return paintAlloc()}});
document.addEventListener("input",e=>{if(!AL)return;const t=e.target;if(t.id==="al-d")AL.date=t.value;else if(t.id==="al-r")AL.ref=t.value;else if(t.id==="al-t")AL.total=t.value;else if(t.dataset&&t.dataset.ala&&AL.rows[t.dataset.ala])AL.rows[t.dataset.ala].amount=t.value;else return;allocSum()});
function allocFill(){let left=+AL.total||0;if(!(left>0))return notify("Enter the total amount first.");AL.rows={};for(const i of allocList()){if(left<=.005)break;const want=AL.k==="remit"?(remLeft(i)||bal(i)):bal(i),x=r2(Math.min(want,left));if(x>0){AL.rows[i.id]={amount:x};left=r2(left-x)}}paintAlloc()}

/* ---------- Credit notes ---------- */
const allCN=()=>S.invoices.flatMap(i=>(i.adjustments||[]).map(a=>a.cn).filter(Boolean));
const nextCN=()=>{let m=0;allCN().forEach(n=>{const x=String(n).match(/^CN(\d+)$/i);if(x)m=Math.max(m,+x[1])});return"CN"+String(m+1).padStart(3,"0")};

/* ---------- Disputes, notes and follow-ups ---------- */
const DREASONS=["Rate or amount queried","Days or dates queried","Placement not authorised / no PO","Duplicate invoice","Service not received","Other"];
function disputeForm(){$("#form").innerHTML=`<div class="c" style="border:2px solid var(--red)"><h2>Raise a dispute</h2><div class="g f"><div><label>Reason</label><select id="dp-r">${DREASONS.map(r=>`<option>${r}</option>`).join("")}</select></div><div><label>Follow up on (optional)</label><input id="dp-f" type="date"></div></div><label style="display:block;margin-top:8px">What did the council say?</label><textarea id="dp-n" rows="3" style="width:100%" placeholder="e.g. Council says the placement ended on 20 May"></textarea><div class="frm-act"><button class="p" data-a="dpsave">Save dispute</button><button data-a="fclose">Cancel</button></div></div>`}
function resolveForm(){$("#form").innerHTML=`<div class="c" style="border:2px solid var(--grn)"><h2>Resolve the dispute</h2><div class="g f"><div><label>Outcome</label><select id="rs-o"><option>Invoice stands — council will pay</option><option>Agreed a reduction — credit note raised</option><option>Invoice to be cancelled</option><option>Other</option></select></div></div><label style="display:block;margin-top:8px">How was it resolved?</label><textarea id="rs-n" rows="3" style="width:100%"></textarea><div class="frm-act"><button class="p" data-a="rssave">Mark resolved</button><button data-a="fclose">Cancel</button></div></div>`}
function noteForm(){$("#form").innerHTML=`<div class="c" style="border:2px solid var(--blu)"><h2>Add a note or follow-up</h2><label>Note</label><textarea id="nt-n" rows="3" style="width:100%" placeholder="e.g. Spoke to finance — payment promised in the next run"></textarea><div class="g f" style="margin-top:8px"><div><label>Follow up on (optional)</label><input id="nt-f" type="date"></div></div><div class="frm-act"><button class="p" data-a="ntsave">Save</button><button data-a="fclose">Cancel</button></div></div>`}
function detailExtras(i){let h="";
 if(i.status==="Disputed"&&i.dispute)h+=`<div class="warn" style="background:var(--rbg);color:var(--red);border-color:#f3c3bd"><b>Disputed since ${fd(i.dispute.date)}</b> — ${esc(i.dispute.reason)}${i.dispute.note?`: ${esc(i.dispute.note)}`:""}${i.dispute.by?` <small>(${esc(i.dispute.by)})</small>`:""}</div>`;
 if(i.followUp&&i.followUp.date)h+=`<div class="warn" style="display:flex;gap:10px;align-items:center;background:var(--bbg);color:var(--blu);border-color:#a9cbf2"><div style="flex:1"><b>${i.followUp.date<=today()?"Follow-up due":"Follow up on"} ${fd(i.followUp.date)}</b>${i.followUp.note?` — ${esc(i.followUp.note)}`:""}</div><button data-a="fupdone" ${canW?"":"disabled"}>Done</button></div>`;
 const cns=(i.adjustments||[]).filter(a=>a.cn);
 if(cns.length)h+=`<div class="c" style="margin:0 0 12px"><b>Credit notes</b>${cns.map(a=>`<div class="row" style="cursor:default"><div class="x"><b class="mono">${esc(a.cn)}</b> · ${fd(a.date)} · ${esc(a.note||"")}</div><b class="mono">${P(a.amount)}</b><button data-a="dlcn" data-cn="${esc(a.cn)}">Download PDF</button></div>`).join("")}</div>`;
 h+=attList("inv",i,canW);
 return h}
function followUps(){const L=S.invoices.filter(i=>i.followUp&&i.followUp.date&&i.status!=="Cancelled").sort((a,b)=>a.followUp.date.localeCompare(b.followUp.date)),due=L.filter(i=>i.followUp.date<=today()),soon=L.filter(i=>i.followUp.date>today()&&i.followUp.date<=addD(today(),7));
 if(!L.length)return"";const r=i=>`<div class="row" data-i="${i.id}"><div class="x"><b>${esc(i.customer)}</b> <small>· ${esc(cn(i.councilId))} · ${esc(i.number)}<br>${esc(i.followUp.note||"")}</small></div><small class="${i.followUp.date<=today()?"r":""}">${fd(i.followUp.date)}</small><span class="tag ${st(i)}">${st(i)}</span></div>`;
 return`<div class="c"><h2>Follow-ups ${due.length?`<span class="tag Overdue">${due.length} due</span>`:""}</h2>${due.length?due.map(r).join(""):'<p class="m" style="margin:0 0 6px">Nothing due today.</p>'}${soon.length?`<small class="m">Next 7 days</small>${soon.map(r).join("")}`:""}</div>`}

/* ---------- Council statements ---------- */
function stmtData(c){const L=S.invoices.filter(i=>i.councilId===c.id&&i.status!=="Cancelled"&&(open(i)||st(i)==="Disputed")&&bal(i)>.005).sort((a,b)=>a.invoiceDate.localeCompare(b.invoiceDate)||a.number.localeCompare(b.number));
 const B=[["Not yet due",i=>days(i)<=0],["1–30 days overdue",i=>days(i)>0&&days(i)<=30],["31–60 days overdue",i=>days(i)>30&&days(i)<=60],["Over 60 days overdue",i=>days(i)>60]].map(([l,f])=>({l,v:r2(L.filter(f).reduce((t,i)=>t+bal(i),0))}));
 return{L,B,total:r2(L.reduce((t,i)=>t+bal(i),0))}}
function statement(cid){const c=S.councils.find(x=>x.id===cid);if(!c)return;const t=S.settings||{},{L,B,total}=stmtData(c);
 $("#sheet").innerHTML=`<div class="np"><button data-a="sback">← Back</button> <button class="p" data-a="dlstmt" data-id="${c.id}">Download PDF</button> <button data-a="print">Print</button></div>
 ${sheetHead(t,"STATEMENT")}
 <div class="xmeta">${contactBlock(c,"")}${xmeta("Statement date",fd(today()))}${xmeta("Invoices",String(L.length))}${xmeta("Total owed","£"+xm(total),110)}</div>
 ${L.length?`<table class="xi"><thead><tr><th>Invoice</th><th>Date</th><th>Customer</th><th>Service</th><th>Due</th><th class="n">Amount</th><th class="n">Paid / credited</th><th class="n">Balance</th></tr></thead><tbody>${L.map(i=>`<tr><td class="mono">${esc(i.number)}</td><td>${fd(i.invoiceDate)}</td><td>${esc(i.customer)}</td><td>${mn(i.period)}</td><td>${fd(i.dueDate)}${days(i)>0?` <small class="r">(${days(i)} day${days(i)===1?"":"s"} overdue)</small>`:""}${st(i)==="Disputed"?' <small class="r">(disputed)</small>':""}</td><td class="n">${xm(tot(i))}</td><td class="n">${xm(paid(i)+adj(i))}</td><td class="n"><b>${xm(bal(i))}</b></td></tr>`).join("")}</tbody></table>
 <div class="g k" style="margin:14px 0">${B.map(b=>`<div style="border:1px solid #cfd5dc;border-radius:8px;padding:8px 10px"><small>${b.l}</small><div class="mono"><b>£${xm(b.v)}</b></div></div>`).join("")}</div>
 <div class="xtot">${xtr("Total owed","£"+xm(total),"due")}</div>`:'<p>Nothing is owed — all invoices are paid. Thank you.</p>'}
 ${bankBox(t,"Please quote the invoice numbers when paying.")}${sheetFoot(t)}`;
 $("#sheet").hidden=false;$("#dlg").close();document.body.classList.add("pr");scrollTo(0,0)}
function sheetHead(t,title,paid){return`<div style="display:flex;justify-content:space-between;gap:16px;flex-wrap:wrap;align-items:flex-start"><div>${t.logo?`<img src="${esc(t.logo)}" alt="" style="max-height:64px;max-width:220px;display:block;margin-bottom:8px">`:""}<b style="font-size:17px">${esc(t.company||"")}</b>${t.company?"<br>":""}${esc(t.address||"")}</div><div style="text-align:right"><div style="font-size:28px;letter-spacing:2px;font-weight:700">${title}</div>${paid?'<div class="xpaid">PAID</div>':""}</div></div>`}
function sheetFoot(t){const f=footLine(t);return f?`<p style="margin-top:28px;padding-top:10px;border-top:1px solid #ddd;font-size:12px;color:#555">${esc(f)}</p>`:""}
const footLine=t=>[t.company&&t.regNo?t.company+" is registered in "+(t.regCountry||"England and Wales")+", company number "+t.regNo:"",t.regOffice?"Registered office: "+t.regOffice:"",t.email?"Email: "+t.email:"",t.phone?"Tel: "+t.phone:""].filter(Boolean).join(" · ");
function bankBox(t,refLine){const bank=t.bank||t.accName||t.acct||t.sort;return bank?`<div style="border:1px solid #bbb;padding:10px 14px;border-radius:8px;display:inline-block;margin-top:14px"><b>Pay by BACS to</b><br>${t.bank?"Bank: "+esc(t.bank)+"<br>":""}${t.accName?"Account name: "+esc(t.accName)+"<br>":""}${t.sort?"Sort code: <b>"+esc(t.sort)+"</b><br>":""}${t.acct?"Account number: <b>"+esc(t.acct)+"</b><br>":""}${esc(refLine)}</div>`:""}

/* ---------- PDF helpers shared by invoice, credit note and statement ---------- */
function pdfStart(title,paid){const{jsPDF}=window.jspdf,doc=new jsPDF({unit:"mm",format:"a4"}),t=S.settings||{},M=16,R=194;
 const font=(s,z)=>{doc.setFont("helvetica",s);doc.setFontSize(z)},ink=()=>doc.setTextColor(17,17,17),mut=()=>doc.setTextColor(85,85,85);let y=20;
 if(t.logo&&t.logoW&&t.logoH){const h=Math.min(18,t.logoH*48/t.logoW),w=h*t.logoW/t.logoH;try{doc.addImage(t.logo,t.logo.includes("image/png")?"PNG":"JPEG",M,12,w,h);y=12+h+6}catch(e){}}
 font("bold",13);ink();doc.text(t.company||"",M,y);font("bold",title.length>9?20:24);doc.text(title,R,20,{align:"right"});
 if(paid){font("bold",12);doc.setTextColor(19,117,71);doc.setDrawColor(19,117,71);doc.setLineWidth(.6);doc.rect(R-24,26,24,8);doc.text("PAID",R-12,31.8,{align:"center"});ink()}
 font("normal",9.5);mut();const ca=doc.splitTextToSize(t.address||"",95);doc.text(ca,M,y+6);y=Math.max(y+6+ca.length*4.2,40)+8;ink();
 return{doc,t,M,R,font,ink,mut,y}}
function pdfContact(g,c,customer,meta){const{doc,M,R,font,ink}=g;let y=g.y,top=y;font("bold",9);ink();doc.text("Contact",M,y);font("bold",10.5);doc.setTextColor(11,92,173);doc.text(c.name||"",M,y+5);ink();font("normal",9.5);
 let ly=y+10;addrLines(c).forEach(l=>{doc.text(l,M,ly);ly+=4.4});if(addrLines(c).length){doc.text("GBR",M,ly);ly+=4.4}
 if(customer){ly+=3;font("bold",9);doc.text("Customer",M,ly);font("normal",9.5);doc.splitTextToSize(customer,80).forEach(l=>{ly+=4.6;doc.text(l,M,ly)})}
 let ry=top;meta.forEach(([l,v])=>{font("bold",9);doc.text(l,118,ry);font("normal",9.5);doc.text(String(v),R,ry,{align:"right"});ry+=6});g.y=Math.max(ly,ry)+8}
function pdfFoot(g){const f=footLine(g.t);if(!f)return;const{doc,M,R}=g,n=doc.getNumberOfPages();for(let p=1;p<=n;p++){doc.setPage(p);doc.setFont("helvetica","normal");doc.setFontSize(7.5);doc.setTextColor(110,110,110);const L=doc.splitTextToSize(f,R-M);doc.text(L,M,289-L.length*3.4)}}
function pdfBank(g,lines,msg){const{doc,M,R,font,ink,t}=g;let y=g.y;font("normal",9.5);ink();if(msg){const ml=doc.splitTextToSize(msg,R-M);if(y+ml.length*4.6+34>275){doc.addPage();y=20}doc.text(ml,M,y);y+=ml.length*4.6+4}
 const bank=t.bank||t.accName||t.acct||t.sort;if(bank){const L=[t.bank&&"Bank: "+t.bank,t.accName&&"Account name: "+t.accName,t.sort&&"Sort code: "+t.sort,t.acct&&"Account number: "+t.acct,...lines].filter(Boolean);if(y+8+L.length*5>275){doc.addPage();y=20}
  doc.setDrawColor(187,187,187);doc.setLineWidth(.3);doc.roundedRect(M,y,95,8+L.length*5,2,2);font("bold",9.5);doc.text("Pay by BACS to",M+4,y+6);font("normal",9.5);L.forEach((l,k)=>doc.text(l,M+4,y+11.5+k*5));y+=12+L.length*5}g.y=y}
const pdfName=s=>s.replace(/[\\/:*?"<>|]+/g,"").trim()+".pdf";
async function pdfCredit(i,a){await loadPdf();const c=S.councils.find(x=>x.id===i.councilId)||{},g=pdfStart("CREDIT NOTE");const{doc,M,R,font,ink}=g;
 pdfContact(g,c,i.customer,[["Credit note date",fd(a.date)],["Credit note number",a.cn],["Against invoice",i.number],["Invoice date",fd(i.invoiceDate)],["Tax","No VAT"]]);
 let y=g.y;doc.setFillColor(244,246,248);doc.setDrawColor(207,213,220);doc.setLineWidth(.2);doc.rect(M,y,R-M,8,"FD");font("normal",8.5);g.mut();doc.text("Description",M+2,y+5.3);doc.text("Amount GBP",R-2,y+5.3,{align:"right"});ink();y+=8;
 font("normal",9.5);const d=doc.splitTextToSize("Credit against invoice "+i.number+(a.note?" — "+a.note:""),140),h=Math.max(9,d.length*4.4+4.6);doc.text(d,M+2,y+5.6);doc.text(xm(a.amount),R-2,y+5.6,{align:"right"});doc.line(M,y+h,R,y+h);y+=h+10;
 doc.setDrawColor(17,17,17);doc.setLineWidth(.6);doc.line(122,y-4.5,R,y-4.5);font("bold",14);doc.text("Total credit",122,y+2);doc.text("GBP "+xm(a.amount),R,y+2,{align:"right"});doc.line(122,y+5,R,y+5);y+=16;
 font("normal",9.5);const after=doc.splitTextToSize("This credit note reduces the amount owed on invoice "+i.number+". Balance on that invoice after this credit: GBP "+xm(bal(i))+".",R-M);doc.text(after,M,y);g.y=y;
 pdfFoot(g);doc.setProperties({title:"Credit note "+a.cn});const n=pdfName("Credit note "+a.cn+" - "+i.number);doc.save(n);return n}
async function pdfStatement(cid){await loadPdf();const c=S.councils.find(x=>x.id===cid);if(!c)return;const{L,B,total}=stmtData(c),g=pdfStart("STATEMENT");const{doc,M,R,font,ink}=g;
 pdfContact(g,c,"",[["Statement date",fd(today())],["Open invoices",String(L.length)],["Total owed","GBP "+xm(total)]]);let y=g.y;
 const cols=[["Invoice",M+2,"left"],["Date",42,"left"],["Customer",62,"left"],["Service",104,"left"],["Due",127,"left"],["Amount",160,"right"],["Balance",R-2,"right"]];
 const head=()=>{doc.setFillColor(244,246,248);doc.setDrawColor(207,213,220);doc.setLineWidth(.2);doc.rect(M,y,R-M,8,"FD");font("normal",8.5);g.mut();cols.forEach(([l,x,al])=>doc.text(l,x,y+5.3,{align:al}));ink();y+=8};head();
 L.forEach(i=>{font("normal",8.5);const cu=doc.splitTextToSize(i.customer||"",40),h=Math.max(8,cu.length*4+4);if(y+h>262){doc.addPage();y=20;head()}ink();
  doc.text(i.number,M+2,y+5.2);doc.text(fd(i.invoiceDate),42,y+5.2);doc.text(cu,62,y+5.2);doc.text(mn(i.period).replace(/ (\d{4})$/," $1").slice(0,14),104,y+5.2);doc.text(fd(i.dueDate),127,y+5.2);
  if(days(i)>0){doc.setTextColor(180,35,24);doc.setFontSize(7);doc.text(days(i)+(days(i)===1?" day":" days")+" overdue"+(st(i)==="Disputed"?", disputed":""),127,y+8.6);ink();doc.setFontSize(8.5)}else if(st(i)==="Disputed"){doc.setFontSize(7);doc.text("disputed",127,y+8.6);doc.setFontSize(8.5)}
  doc.text(xm(tot(i)),160,y+5.2,{align:"right"});font("bold",8.5);doc.text(xm(bal(i)),R-2,y+5.2,{align:"right"});doc.setDrawColor(207,213,220);doc.line(M,y+h+1,R,y+h+1);y+=h+1});
 if(!L.length){font("normal",10);doc.text("Nothing is owed — all invoices are paid. Thank you.",M+2,y+7);y+=12}
 y+=8;if(y>235){doc.addPage();y=20}font("normal",8.5);B.forEach((b,k)=>{const x=M+k*44.5;doc.setDrawColor(207,213,220);doc.roundedRect(x,y,42,13,1.5,1.5);g.mut();doc.text(b.l,x+2.5,y+5);ink();font("bold",9.5);doc.text("GBP "+xm(b.v),x+2.5,y+10.5);font("normal",8.5)});y+=22;
 doc.setDrawColor(17,17,17);doc.setLineWidth(.6);doc.line(122,y-4.5,R,y-4.5);font("bold",14);doc.text("Total owed",122,y+2);doc.text("GBP "+xm(total),R,y+2,{align:"right"});doc.line(122,y+5,R,y+5);g.y=y+16;
 if(total>.005)pdfBank(g,["Please quote the invoice numbers"],"");pdfFoot(g);doc.setProperties({title:"Statement "+c.name});const n=pdfName("Statement - "+c.name+" - "+today());doc.save(n);return n}

/* ---------- Activity log (Editors) ---------- */
let ACT={rows:[],loading:false,done:false,err:"",who:"",kind:"",people:null,seq:0};
// The database does the filtering, so Person / Type search the whole history, not just the newest 100.
async function actLoad(more){const seq=++ACT.seq;ACT.loading=true;try{const a=await claude.use("audit");if(!a)throw new Error("The activity log isn't available here.");
  if(!ACT.people){ACT.people=[];try{const t=await claude.use("team");ACT.people=t?(await t.list()).map(m=>m.email).sort():[]}catch(e){}}
  const before=more&&ACT.rows.length?ACT.rows[ACT.rows.length-1].at:null;const r=await a.list({limit:100,before,actor:ACT.who===""?undefined:ACT.who==="~auto"?"":ACT.who,kind:ACT.kind||undefined});
  if(seq!==ACT.seq)return;ACT.rows=more?ACT.rows.concat(r):r;ACT.done=r.length<100;ACT.err=""}catch(e){if(seq!==ACT.seq)return;ACT.err=e.message}ACT.loading=false;ACT.at=new Date();if(view==="activity")render()}
// Someone saved something: show it (after a short pause, so a burst of saves is one reload).
function actSoon(){clearTimeout(actSoon.t);actSoon.t=setTimeout(()=>{if(view==="activity"&&!ACT.loading&&!document.hidden)actLoad()},1500)}
setInterval(()=>{if(view==="activity"&&!ACT.loading&&!document.hidden&&ACT.rows.length<=100)actLoad()},60000);// sign-ins don't change any record, so look again every minute
function actWhat(r){const p=r.path,[col,id]=String(p||"").split("/");
 if(r.action==="SIGN_IN"||r.action==="SIGN_IN_REFUSED")return"Portal";
 if(/^MEMBER_/.test(r.action))return"Team access · "+esc(p);
 if(col==="invoices"){const i=S.invoices.find(x=>x.id===id);return i?`Invoice <b class="mono">${esc(i.number)}</b> · ${esc(i.customer)}`:`Invoice <span class="m">(since deleted)</span>`}
 if(col==="councils"){const c=S.councils.find(x=>x.id===id);return"Council "+(c?`<b>${esc(c.name)}</b>`:'<span class="m">(since deleted)</span>')}
 if(col==="placements"){const x=S.placements.find(q=>q.id===id);return"Placement "+(x?`<b>${esc(x.ref)}</b>`:'<span class="m">(since deleted)</span>')}
 if(col==="xero"){const i=S.invoices.find(x=>x.id===id);return"Xero record for "+(i?`invoice <b class="mono">${esc(i.number)}</b>`:'an invoice <span class="m">(since deleted)</span>')}
 if(col==="settings")return"Settings";if(/@/.test(p))return"Team access · "+esc(p);return esc(p)}
const ACTW={INSERT:"Created",UPDATE:"Changed",DELETE:"Deleted",SIGN_IN:"Signed in",SIGN_IN_REFUSED:'<span class="r">Sign-in refused — not on the team</span>',MEMBER_INSERT:"Added to the team",MEMBER_UPDATE:"Team access changed",MEMBER_DELETE:"Removed from the team"};
const ACTK=[["invoices","Invoices"],["councils","Councils"],["placements","Placements"],["settings","Settings"],["xero","Xero"],["signin","Sign-ins"],["team","Team access"]];
function activity(){if(!ADM)return'<div class="c"><h2>Activity log</h2><p class="m">Only Editors can see the activity log.</p></div>';if(!ACT.rows.length&&!ACT.loading&&!ACT.err&&!ACT.done)actLoad();
 const who=[...new Set([...(ACT.people||[]),...ACT.rows.map(r=>r.actor).filter(Boolean),...(ACT.who&&ACT.who!=="~auto"?[ACT.who]:[])])].sort(),R=ACT.rows;
 return`<div class="c"><h2>Activity log</h2><p class="m" style="margin-top:0">Every change saved in the portal, and every sign-in — who and when. Newest first. Kept automatically by the database; it can't be edited. Updates by itself while this page is open.</p>
 <div class="g f"><div><label>Person</label><select id="act-w"><option value="">Everyone</option>${who.map(w=>`<option value="${esc(w)}" ${w===ACT.who?"selected":""}>${esc(w)}</option>`).join("")}<option value="~auto" ${ACT.who==="~auto"?"selected":""}>Automatic (system)</option></select></div><div><label>Type</label><select id="act-k"><option value="">Everything</option>${ACTK.map(([k,l])=>`<option value="${k}" ${k===ACT.kind?"selected":""}>${l}</option>`).join("")}</select></div><div style="align-self:end"><button data-a="actref">Refresh</button> <small class="m" id="act-at">${ACT.at?"Updated "+ACT.at.toLocaleTimeString("en-GB",{hour:"2-digit",minute:"2-digit",second:"2-digit"}):""}</small></div></div></div>
 <div class="c">${ACT.err?`<p class="r">${esc(ACT.err)}</p>`:""}${R.length?`<table class="ht"><tr><th>When</th><th>Who</th><th>What</th><th style="text-align:left">Record</th></tr>${R.map(r=>`<tr><td style="white-space:nowrap">${fd(String(r.at).slice(0,10))} <small>${new Date(r.at).toLocaleTimeString("en-GB",{hour:"2-digit",minute:"2-digit"})}</small></td><td>${r.actor?esc(r.actor):'<span class="m" title="Done by the server, e.g. the weekly email, or by a database administrator">Automatic (system)</span>'}</td><td>${ACTW[r.action]||esc(r.action)}</td><td style="text-align:left">${actWhat(r)}</td></tr>`).join("")}</table>`:`<p class="m">${ACT.loading?"Loading…":"No activity found"+(ACT.who||ACT.kind?" for this person / type.":".")}</p>`}
 ${!ACT.done&&ACT.rows.length?`<button data-a="actmore" ${ACT.loading?"disabled":""}>Load older</button>`:""}</div>`}
document.addEventListener("change",e=>{if(e.target.id==="act-w"){ACT.who=e.target.value;ACT.rows=[];ACT.done=false;actLoad();render()}if(e.target.id==="act-k"){ACT.kind=e.target.value;ACT.rows=[];ACT.done=false;actLoad();render()}});

/* ---------- Settings: company details, logo, backup, retention, import ---------- */
function companyCard(){const s=S.settings||{},F=(id,l,k,ph="",hint="",cls="")=>`<div class="${cls}"><label for="s-${id}">${l}</label><input id="s-${id}" value="${esc(s[k]??"")}" placeholder="${esc(ph)}">${hint?`<small class="hint">${hint}</small>`:""}</div>`;
 return`<div class="c"><h2>Company details (printed on every invoice, credit note and statement)</h2>
 ${sec("Company",F("co","Company name","company","The Prospering Place Ltd")+F("ca","Company address","address","","Shown under your name at the top","s2")+F("rn","Company number","regNo","e.g. 12345678","From Companies House — required on invoices of a limited company")+F("rc","Registered in","regCountry","England and Wales")+F("ro","Registered office (if different)","regOffice","","","s3")+F("em","Accounts email","email","accounts@…")+F("ph","Phone","phone"))}
 ${sec("Logo",`<div class="s3" style="display:flex;flex-direction:row;gap:14px;align-items:center;flex-wrap:wrap">${s.logo?`<img src="${esc(s.logo)}" alt="Logo" style="max-height:60px;max-width:220px;background:#fff;border-radius:8px;padding:6px;border:1px solid var(--line)">`:'<span class="m">No logo yet.</span>'}<label class="lbtn"><input type="file" id="s-logo" accept="image/png,image/jpeg" hidden><span>${s.logo?"Replace logo":"Upload logo"}</span></label>${s.logo?'<button data-a="logodel">Remove logo</button>':""}<small class="hint">PNG or JPG. A wide logo with a white or clear background works best.</small></div>`)}
 ${sec("Bank details",F("bn","Bank name","bank")+F("an","Account name","accName")+F("sc","Sort code","sort","00-00-00")+F("ac","Account number","acct")+F("pw","Payment wording","wording","Payment can be made by BACS to the account details below.","","s2"))}
 <div class="frm-act"><button class="p" data-a="sets">Save details</button><small class="m">Everyone who can open this portal can see these, and councils see them on invoices.</small></div></div>`}
async function logoPick(f){if(!f)return;if(!/^image\/(png|jpeg)$/.test(f.type))return notify("Please choose a PNG or JPG image.");if(f.size>3e6)return notify("That image is too large (over 3 MB).");
 const url=await new Promise((res,rej)=>{const r=new FileReader();r.onload=()=>res(r.result);r.onerror=rej;r.readAsDataURL(f)});
 const img=await new Promise((res,rej)=>{const i=new Image();i.onload=()=>res(i);i.onerror=()=>rej(new Error("That file isn't a readable image."));i.src=url});
 const k=Math.min(1,600/img.naturalWidth,240/img.naturalHeight),w=Math.round(img.naturalWidth*k),h=Math.round(img.naturalHeight*k),cv=document.createElement("canvas");cv.width=w;cv.height=h;cv.getContext("2d").drawImage(img,0,0,w,h);
 const out=cv.toDataURL("image/png");await saveSettings({...S.settings,logo:out,logoW:w,logoH:h});notify("Logo saved.");render()}
document.addEventListener("change",e=>{if(e.target.id==="s-logo")logoPick(e.target.files[0]).catch(err=>notify(err.message))});
function backupCard(){const s=S.settings||{},y=+s.retentionYears||6,el=retentionList(y);
 return`<div class="c"><h2>Backup</h2><p class="m" style="margin-top:0">Download everything in the portal — councils, placements, invoices with all payments and history, and settings — as one file. Keep it somewhere safe (e.g. a restricted Google Drive folder). Do this at least monthly. Attached files (remittance advices etc.) are not inside this file — they stay in the portal’s secure file storage.</p><button class="p" data-a="backup">Download full backup</button> ${s.lastBackup?`<small class="m">Last backup: ${fd(s.lastBackup)}${s.lastBackupBy?" by "+esc(s.lastBackupBy):""}</small>`:'<small class="r">No backup taken yet.</small>'}</div>
 <div class="c"><h2>Data retention</h2><p class="m" style="margin-top:0">Under UK GDPR, personal details shouldn't be kept longer than needed. Financial records are normally kept for 6 years. After that, a customer's name can be <b>anonymised</b>: amounts, dates and invoice numbers stay for your accounts; the name and descriptions are replaced.</p>
 <div class="g f"><div><label>Keep personal details for (years after a placement ends)</label><input id="s-ret" type="number" min="1" max="20" value="${y}"></div><div style="align-self:end"><button data-a="retsave">Save</button></div></div>
 <h3 style="margin:14px 0 6px">Ready to anonymise (${el.length})</h3>${el.length?el.map(p=>`<div class="row" style="cursor:default"><div class="x"><b>${esc(p.ref)}</b> <small>· ${esc(cn(p.councilId))} · ended ${fd(p.end||p._last)} · ${p._n} invoice${p._n===1?"":"s"}</small></div><button data-a="anon" data-id="${p.id}">Anonymise</button></div>`).join(""):'<p class="m">Nothing yet — no placement ended more than '+y+' years ago with everything paid.</p>'}</div>`}
function retentionList(y){const cut=addD(today(),-Math.round(365.25*y));return S.placements.filter(p=>!p.anonymised&&(p.active===false||(p.end&&p.end<today()))).map(p=>{const I=S.invoices.filter(i=>i.placementId===p.id),last=[p.end||"",...I.map(i=>i.invoiceDate),...I.flatMap(i=>(i.payments||[]).map(x=>x.date))].filter(Boolean).sort().pop()||p.start||"";return{...p,_last:last,_n:I.length,_open:I.some(i=>i.status!=="Cancelled"&&bal(i)>.005)}}).filter(p=>p._last&&p._last<cut&&!p._open)}
async function anonymise(id){const p=S.placements.find(x=>x.id===id);if(!p)return;const label="Former customer "+id.slice(-5).toUpperCase(),name=String(p.ref||"");
 if(!await ask("Anonymise "+name+"? Their name will be replaced with “"+label+"” on the placement and its "+S.invoices.filter(i=>i.placementId===id).length+" invoice(s). Amounts and dates are kept. Any attached files are deleted. This can't be undone."))return;
 const swap=s=>name?String(s||"").split(name).join(label):s;
 const gone=[...(p.attachments||[]).map(a=>a.path)];
 for(const i of S.invoices.filter(x=>x.placementId===id)){const n=structuredClone(i);gone.push(...(n.attachments||[]).map(a=>a.path));n.attachments=[];n.customer=label;n.lines=(n.lines||[]).map(l=>({...l,d:swap(l.d)}));n.notes="";n.history=(n.history||[]).map(h=>({...h,t:swap(h.t)}));if(n.dispute)n.dispute.note=swap(n.dispute.note);if(n.followUp)n.followUp.note=swap(n.followUp.note);log(n,"Personal details anonymised (retention)");await save(n)}
 await db.collection("placements").doc(id).update({ref:label,initials:"XX",po:"",dob:"",anonymised:today(),attachments:[]});
 if(gone.length){try{await (await claude.use("files")).remove(gone)}catch(e){notify(name+" anonymised, but "+gone.length+" attached file(s) could not be deleted: "+e.message);return}}
 notify(name+" anonymised."+(gone.length?" "+gone.length+" attached file(s) deleted.":""))}
async function backup(){const data={exportedAt:new Date().toISOString(),exportedBy:ME.email||ME.name,app:"TPP Invoice Portal",councils:S.councils,placements:S.placements,invoices:S.invoices,settings:S.settings};
 const d=await claude.use("downloads");if(!d)return notify("Download isn't available here.");await d.save({filename:"tpp-invoice-portal-backup-"+today()+".json",data:JSON.stringify(data,null,1)});
 try{await saveSettings({...S.settings,lastBackup:today(),lastBackupBy:ME.name})}catch(e){}notify("Backup downloaded — keep the file somewhere safe.")}

/* ---------- Import from the Excel tracker ---------- */
let IMP=null;
const normN=s=>String(s||"").toLowerCase().replace(/&/g,"and").replace(/[^a-z]/g,"");
function matchCouncil(name){const n=normN(name);if(!n)return"";const exact=S.councils.find(c=>normN(c.name)===n);if(exact)return exact.id;const m=S.councils.find(c=>{const x=normN(c.name);return x.startsWith(n)||n.startsWith(x)||(n.length>=5&&x.includes(n))});return m?m.id:""}
const cellV=v=>{if(v==null)return null;if(v instanceof Date)return v;if(typeof v==="object"){if("result"in v)return cellV(v.result);if(v.richText)return v.richText.map(r=>r.text).join("");if(v.text)return v.text;if(v.error)return null;return null}return v};
const isoD=v=>{v=cellV(v);if(v==null||v==="")return"";if(v instanceof Date)return isNaN(v)?"":v.toISOString().slice(0,10);if(typeof v==="number"){const d=new Date(Date.UTC(1899,11,30)+v*864e5);return d.toISOString().slice(0,10)}const m=String(v).trim().match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})$/);if(m){const y=m[3].length===2?"20"+m[3]:m[3];return y+"-"+m[2].padStart(2,"0")+"-"+m[1].padStart(2,"0")}const x=String(v).trim().match(/^\d{4}-\d{2}-\d{2}/);return x?x[0]:""};
const numV=v=>{v=cellV(v);if(v==null||v==="")return 0;const n=typeof v==="number"?v:+String(v).replace(/[£,\s]/g,"");return isFinite(n)?r2(n):NaN};
function svcMonth(txt,inv){const t=String(cellV(txt)||"").trim(),mi=MN.findIndex(m=>t.toLowerCase().startsWith(m.slice(0,3).toLowerCase()));if(mi<0||!inv)return{per:inv?inv.slice(0,7):"",note:t?"Month “"+t+"” not recognised — used the invoice date's month":""};
 let y=+inv.slice(0,4);const im=+inv.slice(5,7)-1;if(mi>im+1)y--;return{per:y+"-"+String(mi+1).padStart(2,"0"),note:/[\/&,]|\band\b/i.test(t)?"Month “"+t+"” covers more than one month — used "+MN[mi]:""}}
async function impRead(f){if(!f)return;if(!/\.xlsx$/i.test(f.name))return notify("Please choose the tracker saved as an Excel .xlsx file.");
 IMP={loading:true};render();try{await loadScript("vendor/exceljs.min.js",()=>window.ExcelJS);const wb=new ExcelJS.Workbook();await wb.xlsx.load(await f.arrayBuffer());IMP=impParse(wb,f.name)}catch(e){IMP=null;notify("Could not read that file: "+e.message)}render()}
function impParse(wb,fname){const sheets=[],cust={},nums=new Set(S.invoices.map(i=>String(i.number).toLowerCase())),seen=new Set();
 const cl=wb.worksheets.find(ws=>{for(let r=1;r<=6;r++){const v=Array.from(ws.getRow(r).values,x=>String(cellV(x)||"").toLowerCase());if(v.includes("customer name")&&v.some(x=>x.includes("credit")))return true}return false});
 if(cl){let hr=0,H=[];for(let r=1;r<=6&&!hr;r++){const v=Array.from(cl.getRow(r).values,x=>String(cellV(x)||"").toLowerCase().trim());if(v.includes("customer name")){hr=r;H=v}}
  const ci=H.indexOf("customer name"),ai=H.findIndex(x=>x==="address"||x.includes("council")),ti=H.findIndex(x=>x.includes("credit"));
  cl.eachRow((row,n)=>{if(n<=hr)return;const v=row.values,name=String(cellV(v[ci])||"").trim();if(!name)return;cust[name.toLowerCase()]={name,council:String(cellV(v[ai])||"").trim(),terms:numV(v[ti])||null}})}
 for(const ws of wb.worksheets){if(ws===cl||ws.state==="hidden"||ws.state==="veryHidden")continue;let hr=0,H=[];for(let r=1;r<=10&&!hr;r++){const v=Array.from(ws.getRow(r).values,x=>String(cellV(x)||"").toLowerCase().trim());if(v.some(x=>x==="inv. num"||x==="inv num"||x==="invoice number")){hr=r;H=v}}if(!hr)continue;
  const col=(...ks)=>H.findIndex(x=>ks.some(k=>x===k||x.startsWith(k)));const C={num:col("inv. num","inv num","invoice number"),date:col("inv. date","inv date","invoice date"),cust:col("customer name","customer"),amt:col("invoice amount","amount"),due:col("due date"),rd:col("remittance date"),ra:col("remittance advice amount","remittance amount"),adj:col("adjustment"),pd:col("date of payment","payment date"),pa:col("amount paid"),mon:col("month"),st:col("status of invoice","status"),po:col("po number","po numbers","po no","po")};
  const rows=[];ws.eachRow((row,n)=>{if(n<=hr)return;const v=row.values,num=String(cellV(v[C.num])||"").trim();if(!num)return;const r={sheet:ws.name,row:n,number:num,customer:String(cellV(v[C.cust])||"").trim(),invoiceDate:isoD(v[C.date]),amount:numV(v[C.amt]),dueDate:C.due>0?isoD(v[C.due]):"",remDate:C.rd>0?isoD(v[C.rd]):"",remAmt:C.ra>0?numV(v[C.ra]):0,adj:C.adj>0?numV(v[C.adj]):0,payDate:C.pd>0?isoD(v[C.pd]):"",paid:C.pa>0?numV(v[C.pa]):0,status:C.st>0?String(cellV(v[C.st])||"").trim().toLowerCase():"",po:C.po>0?String(cellV(v[C.po])||"").trim():"",notes:[],errors:[]};
   const sm=svcMonth(C.mon>0?v[C.mon]:"",r.invoiceDate);r.period=sm.per;if(sm.note)r.notes.push(sm.note);
   if(!r.customer)r.errors.push("no customer name");if(!r.invoiceDate)r.errors.push("no invoice date");if(!(r.amount>0))r.errors.push("invoice amount missing or not above zero");[r.remAmt,r.adj,r.paid].forEach(x=>{if(isNaN(x))r.errors.push("an amount isn't a number")});
   if(nums.has(num.toLowerCase()))r.skip="already in the portal";else if(seen.has(num.toLowerCase()))r.skip="appears twice in the file";seen.add(num.toLowerCase());rows.push(r)});
  sheets.push({name:ws.name,rows,councilId:matchCouncil(ws.name),newName:ws.name.charAt(0)+ws.name.slice(1).toLowerCase()})}
 const clr=sheets.flatMap(s=>s.rows).filter(r=>!r.skip&&!r.errors.length&&r.status==="clear"&&!(r.paid>0)&&r.remAmt>0);
 const link={};Object.entries(impByName(sheets.flatMap(s=>s.rows).filter(r=>!r.skip&&!r.errors.length))).forEach(([k,R])=>{if(S.placements.some(p=>nameKey(p.ref)===k))return;const sg=impSuggest(R[0].customer);link[k]=sg&&sg.sure?sg.p.id:"new"});
 return{fname,sheets,cust,mkPlacements:true,clearPaid:clr.length>0,link}}
function importCard(){if(!ADM)return"";if(IMP&&IMP.loading)return'<div class="c"><h2>Import from Excel tracker</h2><p class="m">Reading the file…</p></div>';
 if(!IMP)return`<div class="c"><h2>Import from Excel tracker</h2><p class="m" style="margin-top:0">Bring in invoices from your “Invoice &amp; Payment Tracking” workbook (one sheet per council). Each row becomes an invoice with its remittance, payment and adjustment. Invoice numbers already in the portal are skipped, so it's safe to run again. You'll see a preview before anything is saved.</p><label class="lbtn p"><input type="file" id="imp-f" accept=".xlsx" hidden><span>Choose Excel file…</span></label></div>`;
 const all=IMP.sheets.flatMap(s=>s.rows.map(r=>({...r,s}))),use=all.filter(r=>!r.skip&&!r.errors.length&&r.s.councilId!=="skip"),bad=all.filter(r=>r.errors.length),skip=all.filter(r=>r.skip),newC=IMP.sheets.filter(s=>s.councilId==="new"&&s.rows.some(r=>!r.skip&&!r.errors.length));
 const byK=impByName(use),pk=new Set(S.placements.map(p=>nameKey(p.ref))),newK=Object.keys(byK).filter(k=>!pk.has(k)&&(IMP.link[k]||"new")==="new"),linkedN=Object.keys(byK).filter(k=>!pk.has(k)&&IMP.link[k]&&IMP.link[k]!=="new").length,unk=Object.keys(byK).filter(k=>!pk.has(k)),newA=newK.filter(k=>!impFormer(byK[k])).length,newE=newK.length-newA;
 return`<div class="c"><h2>Import from Excel tracker — preview</h2><p class="m" style="margin-top:0">File: <b>${esc(IMP.fname)}</b>. Check which council each sheet belongs to, then import.</p>
 <table class="ht"><tr><th>Sheet</th><th>Council in the portal</th><th>Invoices</th><th style="text-align:right">Amount</th></tr>${IMP.sheets.map((s,k)=>{const u=s.rows.filter(r=>!r.skip&&!r.errors.length);return`<tr><td><b>${esc(s.name)}</b></td><td><select data-impc="${k}"><option value="new" ${s.councilId==="new"||!s.councilId?"selected":""}>Create new council “${esc(s.newName)}”</option><option value="skip" ${s.councilId==="skip"?"selected":""}>Don't import this sheet</option>${S.councils.map(c=>`<option value="${c.id}" ${c.id===s.councilId?"selected":""}>${esc(c.name)}</option>`).join("")}</select></td><td>${u.length}${s.rows.length-u.length?` <small class="m">(+${s.rows.length-u.length} skipped)</small>`:""}</td><td style="text-align:right" class="mono">${P(u.reduce((t,r)=>t+r.amount,0))}</td></tr>`}).join("")}</table>
 ${(()=>{const cl=use.filter(r=>r.status==="clear"&&!(r.paid>0)&&r.remAmt>0);if(!cl.length)return"";const sh=cl.filter(r=>r.remAmt<r.amount+(r.adj||0)-.005);return`<label style="display:flex;gap:8px;align-items:flex-start;margin:12px 0 4px;font-weight:400"><input type="checkbox" id="imp-clr" style="width:auto;margin-top:3px" ${IMP.clearPaid?"checked":""}><span><b>My tracker uses “clear” to mean paid.</b> Record the remittance amount as the bank payment, on the remittance date, for the ${cl.length} row${cl.length===1?"":"s"} marked clear (${P(cl.reduce((t,r)=>t+r.remAmt,0))}). Unticked, they come in as <i>Remitted</i> and most will show as overdue.${sh.length?`<br><small class="r">${sh.length} of them had a remittance less than the invoice — the difference (${P(sh.reduce((t,r)=>t+r.amount+(r.adj||0)-r.remAmt,0))}) will still show as owed: ${sh.map(r=>esc(r.s.name+" "+r.number)).join(", ")}.</small>`:""}</span></label>`})()}
 <label style="display:flex;gap:8px;align-items:center;margin:12px 0;font-weight:400"><input type="checkbox" id="imp-p" style="width:auto" ${IMP.mkPlacements?"checked":""}> Also create placements for the ${newK.length} customer${newK.length===1?"":"s"} not yet in the portal: ${newA} invoiced in the last two months (marked <b>Active</b> — add their weekly rate) and ${newE} former customer${newE===1?"":"s"} (marked <b>Ended</b> after their last service month). Names are matched in any word order.${linkedN?` ${linkedN} more will be linked to existing placements (see below).`:""}</label>
 ${unk.length?`<details ${unk.some(k=>impSuggest(byK[k][0].customer))?"open":""}><summary>${unk.length} customer${unk.length===1?"":"s"} not found in the portal by name — choose for each</summary><p class="m" style="margin:6px 0">If one is the same person as an existing placement (e.g. a middle name or spelling differs), link them so no duplicate is created. Suggestions are pre-selected only when every word of the name matches.</p><table class="ht"><tr><th>Name in tracker</th><th>Last invoiced</th><th>Placement in the portal</th></tr>${unk.map(k=>{const R=byK[k],sg=impSuggest(R[0].customer),last=R.map(x=>x.period).sort().pop(),cur=IMP.link[k]||"new",opts=S.placements.slice().sort((a,b)=>(sg&&b.id===sg.p.id)-(sg&&a.id===sg.p.id)||String(a.ref).localeCompare(String(b.ref)));return`<tr><td>${esc(R[0].customer)} <small class="m">(${esc(R[0].s.name)})</small></td><td>${esc(mn(last))}</td><td><select data-implink="${esc(k)}"><option value="new" ${cur==="new"?"selected":""}>Create new placement${impFormer(R)?" (Ended)":" (Active)"}</option>${opts.map(p=>`<option value="${p.id}" ${cur===p.id?"selected":""}>Link to: ${esc(p.ref)} — ${esc(cn(p.councilId))}${sg&&sg.p.id===p.id?" (suggested)":""}</option>`).join("")}</select></td></tr>`}).join("")}</table></details>`:""}
 ${use.some(r=>r.notes.length)?`<details><summary>${use.filter(r=>r.notes.length).length} row(s) with a note</summary>${use.filter(r=>r.notes.length).map(r=>`<div><small><b>${esc(r.s.name)} row ${r.row}</b> ${esc(r.number)}: ${esc(r.notes.join("; "))}</small></div>`).join("")}</details>`:""}
 ${bad.length?`<details open><summary class="r">${bad.length} row(s) can't be imported</summary>${bad.map(r=>`<div><small><b>${esc(r.s.name)} row ${r.row}</b> ${esc(r.number)}: ${esc(r.errors.join("; "))}</small></div>`).join("")}</details>`:""}
 ${skip.length?`<details><summary>${skip.length} row(s) skipped</summary>${skip.map(r=>`<div><small><b>${esc(r.s.name)} row ${r.row}</b> ${esc(r.number)}: ${esc(r.skip)}</small></div>`).join("")}</details>`:""}
 <div class="frm-act"><button class="p" data-a="impgo" ${use.length?"":"disabled"}>Import ${use.length} invoice${use.length===1?"":"s"} (${P(use.reduce((t,r)=>t+r.amount,0))})</button><button data-a="impx">Cancel</button>${newC.length?`<small class="m">Will also create ${newC.length} council${newC.length>1?"s":""}: ${newC.map(s=>esc(s.newName)).join(", ")}</small>`:""}</div></div>`}
document.addEventListener("change",e=>{const t=e.target;if(t.id==="imp-f")return impRead(t.files[0]);if(!IMP||IMP.loading)return;if(t.dataset&&t.dataset.impc!==undefined){IMP.sheets[+t.dataset.impc].councilId=t.value;render()}if(t.id==="imp-p"){IMP.mkPlacements=t.checked;render()}if(t.id==="imp-clr"){IMP.clearPaid=t.checked;render()}if(t.dataset&&t.dataset.implink!==undefined){IMP.link[t.dataset.implink]=t.value;render()}});
async function impGo(btn){const sheets=IMP.sheets.filter(s=>s.councilId!=="skip"),use=sheets.flatMap(s=>s.rows.filter(r=>!r.skip&&!r.errors.length).map(r=>({...r,s})));if(!use.length)return;
 if(!await ask("Import "+use.length+" invoices ("+P(use.reduce((t,r)=>t+r.amount,0))+") now?"))return;btn.disabled=true;
 const cmap={};for(const s of sheets){if(s.councilId&&s.councilId!=="new"){cmap[s.name]=s.councilId;continue}if(!s.rows.some(r=>!r.skip&&!r.errors.length))continue;const ex=matchCouncil(s.newName);if(ex){cmap[s.name]=ex;continue}
  const ref=await db.collection("councils").add({name:s.newName,address:"",submit:"Email",email:"",dueRule:"days",terms:15,finName:"",finEmail:"",escalation:"",portalName:"",portalLink:""});cmap[s.name]=ref.id}
 const pmap={};S.placements.forEach(p=>pmap[nameKey(p.ref)]=p.id);Object.entries(IMP.link||{}).forEach(([k,v])=>{if(v&&v!=="new"&&!pmap[k])pmap[k]=v});let np=0,ne=0;
 if(IMP.mkPlacements){const by=impByName(use);
  for(const[k,R]of Object.entries(by)){if(pmap[k])continue;const first=R.slice().sort((a,b)=>a.period.localeCompare(b.period))[0],former=impFormer(R),lastP=R.map(x=>x.period).sort().pop(),c=IMP.cust[R[0].customer.toLowerCase()],pre=(R[0].number.match(/^[A-Za-z]+/)||[""])[0].toUpperCase().slice(0,4),ini=pre||R[0].customer.split(/\s+/).map(w=>w[0]).join("").toUpperCase().slice(0,4);
   const cid=(c&&matchCouncil(c.council))||cmap[first.s.name],terms=c&&c.terms!=null&&c.terms!==(S.councils.find(x=>x.id===cid)?.terms??15)?c.terms:null;
   const ref=await db.collection("placements").add({ref:R[0].customer,initials:ini,councilId:cid,service:"Accommodation and Support",weekly:0,po:"",start:first.period+"-01",end:former?lastP+"-"+String(dim(lastP)).padStart(2,"0"):"",active:!former,terms,imported:true});pmap[k]=ref.id;np++;if(former)ne++}}
 let n=0;const fail=[];
 for(const r of use){const cid=cmap[r.s.name],c=S.councils.find(x=>x.id===cid),cu=IMP.cust[r.customer.toLowerCase()],terms=cu&&cu.terms!=null?cu.terms:(c?.terms??15);
  const lines=[{d:`${r.customer} — ${mn(r.period)} (imported from Excel tracker)`,amount:r.amount,mode:"fixed"}];if(r.adj>0)lines.push({d:"Adjustment (imported from Excel tracker)",amount:r.adj,mode:"fixed"});
  const inv={number:r.number,councilId:cid,placementId:pmap[nameKey(r.customer)]||"",customer:r.customer,po:r.po||"",ref:"",notes:"",period:r.period,amount:r2(r.amount+(r.adj>0?r.adj:0)),invoiceDate:r.invoiceDate,dueDate:r.dueDate||addD(r.invoiceDate,terms),status:"Sent",sentDate:r.invoiceDate,lines,
   remittances:r.remAmt>0?[{date:r.remDate||r.invoiceDate,amount:r.remAmt,ref:"Imported"}]:[],payments:r.paid>0?[{date:r.payDate||r.remDate||r.invoiceDate,amount:r.paid,ref:"Imported"}]:IMP.clearPaid&&r.status==="clear"&&r.remAmt>0?[{date:r.remDate||r.invoiceDate,amount:r.remAmt,ref:"Imported — tracker marked clear"}]:[],adjustments:r.adj<0?[{date:r.invoiceDate,amount:-r.adj,note:"Adjustment imported from Excel tracker"}]:[],chases:[],
   history:[{d:today(),t:"Imported from Excel tracker (sheet "+r.s.name+", row "+r.row+") by "+ME.name}].concat(!(r.paid>0)&&IMP.clearPaid&&r.status==="clear"&&r.remAmt>0?[{d:today(),t:"Bank payment of "+P(r.remAmt)+" recorded from the remittance — tracker marked the invoice “clear”"}]:[]).concat(r.notes.map(t=>({d:today(),t:"Import note: "+t}))),rev:0,imported:true};
  try{await db.collection("invoices").doc("imp-"+r.number.replace(/[^A-Za-z0-9_-]/g,"_")).set(inv);n++}catch(e){fail.push(r.number+": "+e.message)}}
 IMP=null;render();await inform("Import finished: "+n+" invoice"+(n===1?"":"s")+" imported"+(np?", "+np+" placement"+(np===1?"":"s")+" created"+(ne?" ("+ne+" former customer"+(ne===1?"":"s")+" marked Ended)":"")+(np-ne?" — add the weekly rate for the "+(np-ne)+" active one"+(np-ne===1?"":"s")+" on the Placements tab":""):"")+"."+(fail.length?" Failed: "+fail.join("; "):""))}

/* ---------- Stage B: attachments ----------
   Files live in a private storage bucket ("attachments"); the invoice / placement keeps a small list
   (name, size, who, when, storage path). Upload first, then save the list; if the save fails the file is removed. */
const ATT_MAX=10*1024*1024,ATT_OK=/\.(pdf|png|jpe?g|docx?|xlsx?|csv|txt|eml|msg)$/i;
// The file store only accepts these types, so label each file by its extension (browsers often leave .msg/.csv unlabelled).
const ATT_TYPE={pdf:"application/pdf",png:"image/png",jpg:"image/jpeg",jpeg:"image/jpeg",doc:"application/msword",docx:"application/vnd.openxmlformats-officedocument.wordprocessingml.document",xls:"application/vnd.ms-excel",xlsx:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",csv:"text/csv",txt:"text/plain",eml:"message/rfc822",msg:"application/vnd.ms-outlook"};
const attSafe=n=>String(n).normalize("NFKD").replace(/[^\w.\-]+/g,"_").replace(/_+/g,"_").slice(-80)||"file";
const kb=b=>b>=1048576?(b/1048576).toFixed(1)+" MB":Math.max(1,Math.round(b/1024))+" KB";
const attCanDel=a=>ADM||(canW&&!!a.byEmail&&!!ME.email&&a.byEmail===ME.email);
function attList(kind,x,can){const L=x.attachments||[];
 return`<div class="c" id="att-${kind}" style="margin:0 0 12px"><b>Attachments</b> <small class="m">${kind==="inv"?"remittance advice, council emails, purchase orders":"referral, agreement, signed forms"} — up to 10 MB each</small>${L.length?L.map(a=>`<div class="row" style="cursor:default"><div class="x"><b>${esc(a.name)}</b> <small>· ${kb(+a.size||0)} · ${fd(a.at)}${a.by?" · "+esc(a.by):""}</small></div><button data-a="attget" data-k="${kind}" data-id="${esc(x.id)}" data-p="${esc(a.path)}">Download</button>${can&&attCanDel(a)?`<button data-a="attdel" data-k="${kind}" data-id="${esc(x.id)}" data-p="${esc(a.path)}" style="color:var(--red)">Delete</button>`:""}</div>`).join(""):'<p class="m" style="margin:4px 0">None yet.</p>'}${can?`<label class="lbtn" style="margin-top:6px">+ Attach a file<input type="file" data-att="${kind}" data-id="${esc(x.id)}" hidden accept=".pdf,.png,.jpg,.jpeg,.doc,.docx,.xls,.xlsx,.csv,.txt,.eml,.msg"></label>${kind==="pl"?' <small class="m">Saved straight away.</small>':""}`:""}</div>`}
async function plAtt(id,fn){const p=S.placements.find(x=>x.id===id);if(!p)return false;const L=fn(p.attachments||[]);
 try{await db.collection("placements").doc(id).update({attachments:L})}catch(err){notify("Could not save: "+err.message);return false}
 p.attachments=L;const el=$("#att-pl");if(el)el.outerHTML=attList("pl",p,ADM);return true}
async function attAdd(kind,id,f){
 if(!ATT_OK.test(f.name))return notify("That type of file can't be attached. Use PDF, a picture, Word, Excel, CSV, text or a saved email (.eml/.msg).");
 if(f.size>ATT_MAX)return notify(f.name+" is "+kb(f.size)+" — the limit is 10 MB.");
 const path=(kind==="inv"?"invoices/":"placements/")+id+"/"+Date.now()+"-"+attSafe(f.name),ctype=ATT_TYPE[f.name.split(".").pop().toLowerCase()],meta={name:f.name,path,size:f.size,type:ctype,at:today(),by:ME.name,byEmail:ME.email||""};
 const fs=await claude.use("files");notify("Uploading "+f.name+"…");
 try{await fs.upload(path,f,ctype)}catch(err){return notify("Could not upload "+f.name+": "+err.message)}
 const ok=kind==="inv"?await upd(n=>{n.attachments=[...(n.attachments||[]),meta]},"Attached "+f.name):await plAtt(id,L=>[...L,meta]);
 if(!ok){try{await fs.remove([path])}catch(_){}return}
 notify("Attached "+f.name+".")}
async function attGet(kind,id,path){const x=(kind==="inv"?S.invoices:S.placements).find(v=>v.id===id),a=x&&(x.attachments||[]).find(v=>v.path===path);if(!a)return;
 const b=await (await claude.use("files")).download(path),u=URL.createObjectURL(b),l=document.createElement("a");l.href=u;l.download=a.name;document.body.appendChild(l);l.click();setTimeout(()=>{URL.revokeObjectURL(u);l.remove()},1500)}
async function attDel(kind,id,path){const x=(kind==="inv"?S.invoices:S.placements).find(v=>v.id===id),a=x&&(x.attachments||[]).find(v=>v.path===path);if(!a)return;
 if(!attCanDel(a))return notify("Only an Editor, or the person who attached it, can delete this file.");
 if(!await askDel("the attached file “"+a.name+"”","This can't be undone."))return;
 const ok=kind==="inv"?await upd(n=>{n.attachments=(n.attachments||[]).filter(v=>v.path!==path)},"Removed attachment "+a.name):await plAtt(id,L=>L.filter(v=>v.path!==path));
 if(!ok)return;
 try{await (await claude.use("files")).remove([path]);notify("Deleted "+a.name+".")}catch(err){notify("Removed from the list, but the stored file could not be deleted: "+err.message)}}
document.addEventListener("change",e=>{const t=e.target;if(!t||!t.dataset||!t.dataset.att)return;const f=t.files&&t.files[0];if(!f)return;const k=t.dataset.att,id=t.dataset.id;t.value="";attAdd(k,id,f).catch(err=>notify(err.message))});

/* ---------- Stage B: weekly overdue email (settings) ----------
   Saved in settings/main.weekly. The server function "weekly-overdue" runs every hour, and only sends
   on the chosen day and hour (UK time). It writes what it sent to settings/weekly-status. */
const WK_DAYS=["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"];
function weeklyCard(){const w=(S.settings||{}).weekly||{},dom=window.APP_CONFIG.ALLOWED_DOMAIN||"",day=w.day==null?1:+w.day,hr=w.hour==null?8:+w.hour;
 return`<div class="c" id="wk"><h2>Weekly overdue email</h2><p class="m" style="margin-top:0">Once a week the portal emails a summary to the people you list: overdue invoices grouped by council (with when each was last chased), disputes, follow-ups due and invoices not yet sent. It only goes to company addresses (@${esc(dom)}) — never to councils.</p>
 <div class="g f"><div><label for="wk-on">Weekly email</label><select id="wk-on"><option value="0" ${w.enabled?"":"selected"}>Off</option><option value="1" ${w.enabled?"selected":""}>On</option></select></div>
 <div><label for="wk-day">Day</label><select id="wk-day">${WK_DAYS.map((d,k)=>`<option value="${k}" ${k===day?"selected":""}>${d}</option>`).join("")}</select></div>
 <div><label for="wk-hour">Time (UK)</label><select id="wk-hour">${Array.from({length:24},(_,h)=>`<option value="${h}" ${h===hr?"selected":""}>${String(h).padStart(2,"0")}:00</option>`).join("")}</select></div></div>
 <label for="wk-to" style="display:block;margin-top:10px">Send to — one email address per line</label><textarea id="wk-to" rows="3" style="width:100%" placeholder="finance@${esc(dom)}">${esc((w.to||[]).join("\n"))}</textarea>
 <div style="margin-top:8px;display:flex;flex-direction:column;gap:4px"><label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="wk-dr" ${w.drafts!==false?"checked":""} style="width:auto">Include drafts and approved invoices not yet sent</label><label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="wk-fu" ${w.followUps!==false?"checked":""} style="width:auto">Include follow-ups that are due</label></div>
 <div class="frm-act"><button class="p" data-a="wksave">Save</button><button data-a="wktest">Send a test now</button></div>
 <p class="m" id="wk-st" style="margin:8px 0 0">Checking when it last sent…</p></div>`}
function wkRead(){const dom=String(window.APP_CONFIG.ALLOWED_DOMAIN||"").toLowerCase(),raw=$("#wk-to").value.split(/[\s,;]+/).map(x=>x.trim().toLowerCase()).filter(Boolean),bad=raw.filter(x=>!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x)||(dom&&x.split("@")[1]!==dom));
 return{bad,dom,w:{enabled:$("#wk-on").value==="1",to:[...new Set(raw)],day:+$("#wk-day").value,hour:+$("#wk-hour").value,drafts:$("#wk-dr").checked,followUps:$("#wk-fu").checked}}}
async function wkSave(quiet){const{bad,dom,w}=wkRead();
 if(bad.length){notify("These can't be used — only @"+dom+" addresses are allowed: "+bad.join(", "));return false}
 if(w.enabled&&!w.to.length){notify("Add at least one email address, or switch the weekly email off.");return false}
 await saveSettings({...S.settings,weekly:w});
 if(!quiet)notify(w.enabled?"Saved. The next email goes on "+WK_DAYS[w.day]+" at about "+String(w.hour).padStart(2,"0")+":05 (UK time).":"Saved. The weekly email is off.");
 return true}
async function wkTest(){const{w}=wkRead();if(!w.to.length)return notify("Add at least one email address first.");
 if(!await wkSave(true))return;notify("Sending a test…");
 try{const r=await (await claude.use("functions")).invoke("weekly-overdue",{test:true});notify("Test sent to "+((r&&r.to)||w.to).join(", ")+". Check the inbox (and spam folder).");paintWeekly()}
 catch(err){notify("The test wasn't sent: "+err.message)}}
async function paintWeekly(){const el=$("#wk-st");if(!el||!ADM)return;let d={};
 try{const sn=await db.doc("settings/weekly-status").get();d=sn&&sn.exists?sn.data():{}}catch(e){el.textContent="";return}
 const el2=$("#wk-st");if(!el2)return;const t=x=>{const v=new Date(x);return isNaN(v)?"":v.toLocaleString("en-GB",{timeZone:"Europe/London",day:"numeric",month:"short",year:"numeric",hour:"2-digit",minute:"2-digit"})};
 el2.innerHTML=[d.lastSent?`Last weekly email: <b>${fd(d.lastSent)}</b> to ${esc((d.lastTo||[]).join(", "))}${d.lastCounts&&d.lastCounts.overdue!=null?" · "+(+d.lastCounts.overdue)+" overdue":""}`:"No weekly email sent yet.",d.lastTest?`Last test: ${esc(t(d.lastTest))}${d.lastTestTo?" to "+esc(d.lastTestTo.join(", ")):""}`:""].filter(Boolean).join("<br>")}

/* ---------- Deleting (with confirmation) ---------- */
const askDel=(what,extra="")=>ask("Are you sure you want to delete "+what+"?"+(extra?" "+extra:""),"Yes, delete");
async function rmFiles(x){const ps=(x.attachments||[]).map(a=>a.path);if(!ps.length)return;try{await (await claude.use("files")).remove(ps)}catch(e){/* the record goes anyway; an orphaned file is harmless */}}
async function delInvoice(i){await rmFiles(i);await db.collection("invoices").doc(i.id).delete();if(S.xero&&S.xero[i.id])xNudge()}
async function delPlacement(p){await rmFiles(p);await db.collection("placements").doc(p.id).delete()}

/* ---------- Placement upload (Excel) ----------
   Columns: S/N, Customer name, Customer date of birth, Council name, Council address, Invoice email,
   Date of arrival, Type of service, Weekly rate. Preview first; nothing is saved until Import. */
let PI=null;
const PI_COLS=[["sn","S/N",["s/n","sn","s.n","no","no."]],["name","Customer name",["customer name","customer","name"]],["dob","Customer date of birth",["customer date of birth","date of birth","dob","d.o.b"]],["council","Council name",["council name","council"]],["addr","Council address",["council address","address"]],["email","Invoice email",["invoice email","invoices email","council invoice email","email"]],["arrival","Date of arrival",["date of arrival","arrival date","arrival","start date"]],["service","Type of service",["type of service","service type","service"]],["weekly","Weekly rate",["weekly rate","weekly rate (£)","weekly rate £","rate"]]];
const piNorm=x=>String(x||"").toLowerCase().replace(/\s+/g," ").trim();
const piIni=n=>String(n).split(/\s+/).map(w=>w.replace(/[^A-Za-z]/g,"")[0]||"").join("").toUpperCase().slice(0,4);
function plImportCard(){if(!ADM)return"";const h=`<h2>Upload placements from Excel</h2>`;
 if(PI&&PI.loading)return`<div class="c">${h}<p class="m">Reading the file…</p></div>`;
 if(!PI)return`<div class="c">${h}<p class="m" style="margin-top:0">Add or update many placements at once. One row per customer, with these columns: <b>${PI_COLS.map(c=>c[1]).join(", ")}</b>. Councils not yet in the portal are created from the council name, address and invoice email. A customer already in the portal (same name) is updated, not duplicated. You'll see a preview before anything is saved.</p><div style="display:flex;gap:8px;flex-wrap:wrap"><button data-a="pitpl">Download template</button><label class="lbtn p"><input type="file" id="pi-f" accept=".xlsx" hidden><span>Choose Excel file…</span></label></div></div>`;
 const ok=PI.rows.filter(r=>!r.errors.length&&!r.skip),nw=ok.filter(r=>!r.pid),up=ok.filter(r=>r.pid&&Object.keys(r.upd).length),same=ok.filter(r=>r.pid&&!Object.keys(r.upd).length),bad=PI.rows.filter(r=>r.errors.length),sk=PI.rows.filter(r=>r.skip),nc=Object.values(PI.newC),noted=ok.filter(r=>r.notes.length);
 const row=r=>`<div><small><b>Row ${r.row}${r.sn?" (S/N "+esc(r.sn)+")":""}</b> ${esc(r.name||"")}: `;
 return`<div class="c">${h}<p class="m" style="margin-top:0">File: <b>${esc(PI.fname)}</b>. Check the preview, then import.</p>
 <table class="ht"><tr><th>What</th><th style="text-align:right">How many</th></tr><tr><td>New placements</td><td style="text-align:right">${nw.length}</td></tr><tr><td>Existing placements updated</td><td style="text-align:right">${up.length}</td></tr><tr><td>Already up to date</td><td style="text-align:right">${same.length}</td></tr><tr><td>New councils</td><td style="text-align:right">${nc.length}</td></tr></table>
 ${nc.length?`<p style="margin:10px 0 4px"><b>New councils</b> (created with the address and invoice email from the file):</p>${nc.map(c=>`<div><small>• ${esc(c.name)}${c.address?" — "+esc(c.address):""}${c.email?" — "+esc(c.email):""}</small></div>`).join("")}`:""}
 ${PI.diffs.length?`<p style="margin:12px 0 4px"><b>Councils with different details in the file.</b> The portal's council names are always kept. Tick what to update; anything unticked keeps what's in the portal.</p>${PI.diffs.map((d,k)=>{const cb=(f,l,o,n)=>`<label style="display:flex;gap:8px;align-items:flex-start;font-weight:400;margin:2px 0 2px 14px"><input type="checkbox" data-pid="${k}:${f}" style="width:auto;margin-top:3px" ${d[f==="a"?"useA":"useE"]?"checked":""}><small>${l}: <s>${esc(o||"(blank)")}</s> → ${esc(n)}</small></label>`;return`<div style="margin:6px 0"><b>${esc(d.name)}</b>${d.address!=null?cb("a","Address",d.oldAddress,d.address):""}${d.email!=null?cb("e","Invoice email",d.oldEmail,d.email):""}</div>`}).join("")}`:""}
 ${up.length?`<details><summary>${up.length} existing placement(s) will be updated</summary>${up.map(r=>row(r)+esc(Object.keys(r.upd).map(k=>({dob:"date of birth",start:"date of arrival",service:"type of service",weekly:"weekly rate"})[k]).join(", "))+"</small></div>").join("")}</details>`:""}
 ${noted.length?`<details><summary>${noted.length} row(s) with a note</summary>${noted.map(r=>row(r)+esc(r.notes.join("; "))+"</small></div>").join("")}</details>`:""}
 ${bad.length?`<details open><summary class="r">${bad.length} row(s) can't be imported</summary>${bad.map(r=>row(r)+esc(r.errors.join("; "))+"</small></div>").join("")}</details>`:""}
 ${sk.length?`<details><summary>${sk.length} row(s) skipped</summary>${sk.map(r=>row(r)+esc(r.skip)+"</small></div>").join("")}</details>`:""}
 <div class="frm-act"><button class="p" data-a="pigo" ${nw.length||up.length||PI.diffs.some(d=>d.useA||d.useE)?"":"disabled"}>Import ${nw.length} new and update ${up.length} placement${nw.length+up.length===1?"":"s"}</button><button data-a="pix">Cancel</button></div></div>`}
async function piTemplate(){await loadScript("vendor/exceljs.min.js",()=>window.ExcelJS);const wb=new ExcelJS.Workbook(),ws=wb.addWorksheet("Placements");
 ws.addRow(PI_COLS.map(c=>c[1]));ws.getRow(1).font={bold:true};ws.columns.forEach((c,k)=>c.width=[6,26,22,28,40,30,16,26,12][k]);
 ["C","G"].forEach(L=>{for(let n=2;n<=500;n++)ws.getCell(L+n).numFmt="dd/mm/yyyy"});for(let n=2;n<=500;n++)ws.getCell("I"+n).numFmt="£#,##0.00";
 const g=wb.addWorksheet("How to fill in");[["Column","What to put","Required?"],["S/N","Row number (1, 2, 3…), for your reference","No"],["Customer name","Full name or reference, as you want it on invoices","Yes"],["Customer date of birth","dd/mm/yyyy. Kept on the placement only, not printed on invoices","No"],["Council name","As it appears on the Councils tab (e.g. London Borough of Barnet). A new name creates a new council","Yes"],["Council address","Used when the council is new; if it differs from the portal you can choose to update it","No"],["Invoice email","Where invoices are sent; same rule as the address","No"],["Date of arrival","dd/mm/yyyy — the placement start date","Yes"],["Type of service","e.g. Accommodation and Support (used if blank)","No"],["Weekly rate","£ per week, numbers only (e.g. 700)","Yes, unless you'll add it later"]].forEach(x=>g.addRow(x));g.getRow(1).font={bold:true};g.columns.forEach((c,k)=>c.width=[24,90,24][k]);
 const buf=await wb.xlsx.writeBuffer(),u=URL.createObjectURL(new Blob([buf],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"})),l=document.createElement("a");l.href=u;l.download="Placements upload template.xlsx";document.body.appendChild(l);l.click();setTimeout(()=>{URL.revokeObjectURL(u);l.remove()},1500)}
async function piRead(f){if(!f)return;if(!/\.xlsx$/i.test(f.name))return notify("Please choose the file saved as an Excel .xlsx file.");
 PI={loading:true};render();try{await loadScript("vendor/exceljs.min.js",()=>window.ExcelJS);const wb=new ExcelJS.Workbook();await wb.xlsx.load(await f.arrayBuffer());PI=piParse(wb,f.name)}catch(e){PI=null;notify("Could not read that file: "+e.message)}render()}
function piParse(wb,fname){let ws=null,hr=0,C={};
 for(const w of wb.worksheets){if(w.state==="hidden"||w.state==="veryHidden")continue;for(let r=1;r<=10&&!hr;r++){const H=Array.from(w.getRow(r).values,x=>piNorm(cellV(x)));if(H.includes("customer name")||(H.includes("customer")&&H.some(x=>x.startsWith("council")))){hr=r;ws=w;PI_COLS.forEach(([k,,al])=>{C[k]=H.findIndex(x=>al.includes(x))});if(C.name<0)C.name=H.indexOf("customer")}}if(ws)break}
 if(!ws)throw new Error("no sheet has a “Customer name” heading. Use the template (Download template).");
 const miss=["name","council","arrival","weekly"].filter(k=>!(C[k]>0)).map(k=>PI_COLS.find(c=>c[0]===k)[1]);if(miss.length)throw new Error("these columns are missing: "+miss.join(", "));
 const get=(v,k)=>C[k]>0?v[C[k]]:null,txt=(v,k)=>String(cellV(get(v,k))??"").replace(/\s+/g," ").trim();
 const rows=[],seen=new Set(),newC={},diffs={},nkey=n=>normN(n);
 ws.eachRow((row,n)=>{if(n<=hr)return;const v=row.values;const r={row:n,sn:txt(v,"sn"),name:txt(v,"name"),council:txt(v,"council"),addr:txt(v,"addr"),email:txt(v,"email").toLowerCase(),service:txt(v,"service"),errors:[],notes:[],upd:{}};
  if(!r.name&&!r.council&&!txt(v,"arrival")&&!txt(v,"weekly"))return;
  r.arrival=isoD(get(v,"arrival"));const dobRaw=txt(v,"dob");r.dob=dobRaw?isoD(get(v,"dob")):"";const wr=txt(v,"weekly");r.weekly=wr?numV(get(v,"weekly")):0;
  if(!r.name)r.errors.push("no customer name");if(!r.council)r.errors.push("no council name");if(!r.arrival)r.errors.push(txt(v,"arrival")?"date of arrival not recognised (use dd/mm/yyyy)":"no date of arrival");
  if(isNaN(r.weekly)||r.weekly<0)r.errors.push("weekly rate isn't a number");else if(!wr)r.notes.push("no weekly rate — add it on the Placements tab before invoicing");
  if(dobRaw&&!r.dob){r.notes.push("date of birth not recognised — left blank");}else if(r.dob&&r.dob>today()){r.notes.push("date of birth is in the future — left blank");r.dob=""}
  if(r.email&&!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(r.email)){r.notes.push("invoice email “"+r.email+"” doesn't look right — ignored");r.email=""}
  if(r.errors.length){rows.push(r);return}
  const key=r.name.toLowerCase();if(seen.has(key)){r.skip="customer appears more than once in the file";rows.push(r);return}seen.add(key);
  // council
  let cid=matchCouncil(r.council);
  if(cid){const c=S.councils.find(x=>x.id===cid);r.councilName=c.name;const d=diffs[cid]=diffs[cid]||{cid,name:c.name,useA:false,useE:false};
   if(r.addr&&piNorm(r.addr)!==piNorm(c.address)&&d.address==null){d.address=r.addr;d.oldAddress=c.address||""}
   if(r.email&&r.email!==String(c.email||"").toLowerCase()&&d.email==null){d.email=r.email;d.oldEmail=c.email||""}}
  else{const k=nkey(r.council);const c=newC[k]=newC[k]||{name:r.council,address:"",email:""};if(!c.address&&r.addr)c.address=r.addr;if(!c.email&&r.email)c.email=r.email;cid="new:"+k;r.councilName=c.name}
  r.cid=cid;
  // existing placement?
  const p=S.placements.find(x=>String(x.ref||"").toLowerCase()===key);
  if(p){r.pid=p.id;if(r.dob&&r.dob!==(p.dob||""))r.upd.dob=r.dob;if(r.arrival!==p.start)r.upd.start=r.arrival;if(r.service&&r.service!==(p.service||""))r.upd.service=r.service;
   if(r.weekly>0&&r.weekly!==+p.weekly){if(!(+p.weekly>0))r.upd.weekly=r.weekly;else r.notes.push("weekly rate in the portal is "+P(p.weekly)+", file says "+P(r.weekly)+" — portal kept; add a rate change on the Placements tab if it has changed")}
   if(!cid.startsWith("new:")&&p.councilId!==cid)r.notes.push("council in the file ("+r.councilName+") differs from the portal ("+cn(p.councilId)+") — portal kept")}
  rows.push(r)});
 return{fname,rows,newC,diffs:Object.values(diffs).filter(d=>d.address!=null||d.email!=null)}}
async function piGo(btn){const ok=PI.rows.filter(r=>!r.errors.length&&!r.skip),nw=ok.filter(r=>!r.pid),up=ok.filter(r=>r.pid&&Object.keys(r.upd).length),dif=PI.diffs.filter(d=>d.useA||d.useE),nc=Object.entries(PI.newC).filter(([k])=>nw.some(r=>r.cid==="new:"+k));
 if(!await ask("Import now? This adds "+nw.length+" placement(s), updates "+up.length+", creates "+nc.length+" council(s) and updates "+dif.length+" council(s).","Yes, import"))return;btn.disabled=true;
 const cmap={},fail=[];let a=0,u=0,c1=0,c2=0;
 try{
 for(const[k,c]of nc){const ref=await db.collection("councils").add({name:c.name,address:c.address,submit:"Email",email:c.email,dueRule:"days",terms:15,finName:"",finEmail:"",escalation:"",portalName:"",portalLink:""});cmap["new:"+k]=ref.id;c1++}
 for(const d of dif){const o={};if(d.useA&&d.address!=null)o.address=d.address;if(d.useE&&d.email!=null)o.email=d.email;await db.collection("councils").doc(d.cid).update(o);c2++}
 }catch(e){fail.push("councils: "+e.message)}
 for(const r of nw){const cid=cmap[r.cid]||r.cid;if(cid.startsWith("new:")){fail.push(r.name+": council not created");continue}
  try{await db.collection("placements").add({ref:r.name,initials:piIni(r.name)||"XX",dob:r.dob,councilId:cid,service:r.service||"Accommodation and Support",weekly:r.weekly>0?r.weekly:0,po:"",start:r.arrival,end:"",active:true,terms:null,imported:true});a++}catch(e){fail.push(r.name+": "+e.message)}}
 for(const r of up){try{await db.collection("placements").doc(r.pid).update(r.upd);u++}catch(e){fail.push(r.name+": "+e.message)}}
 PI=null;render();await inform("Placement upload finished: "+a+" added, "+u+" updated"+(c1?", "+c1+" council(s) created":"")+(c2?", "+c2+" council(s) updated":"")+"."+(fail.length?" Problems: "+fail.join("; "):""))}
document.addEventListener("change",e=>{const t=e.target;if(t.id==="pi-f"){const f=t.files[0];t.value="";return piRead(f)}if(PI&&!PI.loading&&t.dataset&&t.dataset.pid!==undefined){const[k,f]=t.dataset.pid.split(":");PI.diffs[+k][f==="a"?"useA":"useE"]=t.checked;render()}});
document.addEventListener("click",async e=>{const t=e.target.closest&&e.target.closest("[data-a]");if(!t)return;const a=t.dataset.a;
 if(a==="pitpl"){t.disabled=true;try{await piTemplate()}catch(err){notify(err.message)}finally{t.disabled=false}}
 if(a==="pix"){PI=null;render()}
 if(a==="pigo"&&PI&&!PI.loading){try{await piGo(t)}catch(err){notify(err.message);t.disabled=false}}});

/* Tracker import helpers: match customers by name in any word order; a customer whose latest
   service month is more than two months ago is a former customer (placement created as Ended). */
const nameKey=n=>String(n||"").toLowerCase().replace(/[^a-z\s]/g," ").split(/\s+/).filter(Boolean).sort().join(" ");
const ymAdd=(m,n)=>{const[y,mm]=m.split("-").map(Number);return new Date(Date.UTC(y,mm-1+n,1)).toISOString().slice(0,7)};
const impFormer=R=>R.map(r=>r.period).sort().pop()<ymAdd(thisM(),-2);
function impByName(rows){const by={};rows.forEach(r=>{const k=nameKey(r.customer);(by[k]=by[k]||[]).push(r)});return by}

// Suggest an existing placement for a tracker name: "sure" when every word of the shorter name is in the
// longer one (e.g. a middle name added); otherwise a weaker hint (two or more words alike).
function impSuggest(name){const T=nameKey(name).split(" ").filter(Boolean);if(T.length<2)return null;let best=null;
 for(const p of S.placements){const P=nameKey(p.ref).split(" ").filter(Boolean);if(P.length<2)continue;const[a,b]=T.length<=P.length?[T,P]:[P,T];
  const exact=a.filter(w=>b.includes(w)).length,near=a.filter(w=>!b.includes(w)&&w.length>3&&b.some(x=>x.length>3&&(x.startsWith(w.slice(0,4))||w.startsWith(x.slice(0,4))))).length,sure=exact===a.length,score=exact*2+near;
  if(exact+near>=2&&(!best||score>best.score))best={p,sure,score}}
 return best}

/* ---------- Placements: filters ---------- */
const PF0={q:"",c:"",svc:"",st:"a",rmin:"",rmax:"",from:"",to:""};/* starts on Active only */
let PF={...PF0};
const pfOn=()=>Object.keys(PF0).some(k=>PF[k]!==PF0[k]);
// Opening one placement from elsewhere: if the filters would hide it, show everything.
function plShow(id){if(!plFiltered().some(p=>p.id===id))PF={...PF0,st:""}}
const svcOf=p=>p.service||"Accommodation and Support";
function plFiltered(over){const PFx={...PF,...over},q=PFx.q.toLowerCase().trim();
 return S.placements.filter(p=>{
  if(q&&!String(p.ref||"").toLowerCase().includes(q)&&String(p.initials||"").toLowerCase()!==q)return false;
  if(PFx.c&&p.councilId!==PFx.c)return false;
  if(PFx.svc&&svcOf(p)!==PFx.svc)return false;
  if(PFx.st==="a"&&!p.active)return false;if(PFx.st==="e"&&p.active)return false;
  const w=p.weekly>0?+rateOn(p,today())||0:0;
  if(PFx.rmin!==""&&w<+PFx.rmin)return false;if(PFx.rmax!==""&&w>+PFx.rmax)return false;
  if(PFx.from&&!(p.start&&p.start>=PFx.from))return false;if(PFx.to&&!(p.start&&p.start<=PFx.to))return false;
  return true}).sort((a,b)=>String(a.ref||"").localeCompare(String(b.ref||"")))}
// Each choice in a filter shows how many placements it would list, with the other filters as they are.
const plOpts=()=>({"pq-c":[["","All councils"],...S.councils.slice().sort((a,b)=>a.name.localeCompare(b.name)).map(c=>[c.id,c.name])],"pq-svc":[["","All services"],...[...new Set(S.placements.map(svcOf))].sort().map(v=>[v,v])],"pq-st":[["","Active and ended"],["a","Active only"],["e","Ended only"]]});
const plSel=id=>plOpts()[id].map(([v,l])=>`<option value="${esc(v)}" ${PF[PQ[id]]===v?"selected":""}>${esc(l)} (${plFiltered({[PQ[id]]:v}).length})</option>`).join("");
function plTotals(){const n=S.placements.length,a=S.placements.filter(p=>p.active),past=a.filter(p=>p.end&&p.end<today()).length;return`Overall <b>${n}</b> · Active <b>${a.length}</b> · Ended <b>${n-a.length}</b>${past?` <small class="m">(${past} marked Active ${past===1?"has":"have"} an end date that has passed)</small>`:""}`}
function plFilters(){const on=pfOn();
 return`<div class="g f" id="pl-f" style="margin:0 0 10px">
 <div><label for="pq-q">Search name</label><input id="pq-q" value="${esc(PF.q)}" placeholder="Name or initials"></div>
 <div><label for="pq-c">Council</label><select id="pq-c">${plSel("pq-c")}</select></div>
 <div><label for="pq-svc">Service</label><select id="pq-svc">${plSel("pq-svc")}</select></div>
 <div><label for="pq-st">Status</label><select id="pq-st">${plSel("pq-st")}</select></div>
 <div><label for="pq-rmin">Weekly rate from (£)</label><input id="pq-rmin" type="number" min="0" step="0.01" placeholder="Any" value="${esc(PF.rmin)}"></div>
 <div><label for="pq-rmax">Weekly rate to (£)</label><input id="pq-rmax" type="number" min="0" step="0.01" placeholder="Any" value="${esc(PF.rmax)}"></div>
 <div><label for="pq-from">Started on or after</label><input id="pq-from" type="date" value="${esc(PF.from)}"></div>
 <div><label for="pq-to">Started on or before</label><input id="pq-to" type="date" value="${esc(PF.to)}"></div>
 </div><div style="display:flex;gap:10px;align-items:center;margin-bottom:8px"><small class="m" id="pl-n"></small><button data-a="pqclear" id="pq-clear" style="${on?"":"display:none"}">Clear filters</button></div>`}
function plList(){const L=plFiltered();setTimeout(()=>{const n=$("#pl-n");if(n)n.textContent=`Showing ${L.length} of ${S.placements.length}`+(L.length?" · "+P(L.filter(p=>p.active&&p.weekly>0).reduce((t,p)=>t+(+rateOn(p,today())||0),0))+"/wk across the active ones shown":"")},0);
 return L.map(plRow).join("")||`<p class="m">${S.placements.length?"No placements match these filters.":"None yet."}</p>`}
const PQ={"pq-q":"q","pq-c":"c","pq-svc":"svc","pq-st":"st","pq-rmin":"rmin","pq-rmax":"rmax","pq-from":"from","pq-to":"to"};
function plRepaint(){const el=$("#pl-list");if(el)el.innerHTML=plList();["pq-c","pq-svc","pq-st"].forEach(id=>{const s=$("#"+id);if(s)s.innerHTML=plSel(id)})}
document.addEventListener("input",e=>{const k=PQ[e.target.id];if(!k)return;PF[k]=e.target.value;plRepaint();const b=$("#pq-clear");if(b)b.style.display=pfOn()?"":"none"});
document.addEventListener("change",e=>{const k=PQ[e.target.id];if(!k||e.target.tagName!=="SELECT")return;PF[k]=e.target.value;render()});
document.addEventListener("click",e=>{const t=e.target.closest&&e.target.closest("[data-a]");if(!t)return;
 if(t.dataset.a==="pqclear"){PF={...PF0};render()}
 if(t.dataset.a==="ccust"){e.stopPropagation();const id=t.dataset.id;CX.has(id)?CX.delete(id):CX.add(id);render()}
 if(t.dataset.a==="pgo"){e.stopPropagation();view="placements";editP=t.dataset.id;editC=null;plShow(editP);render();focusForm()}
 if(t.dataset.a==="cplf"){e.stopPropagation();view="placements";PF={...PF0,c:t.dataset.id,st:""};editP=null;render()}},true);

/* ---------- Councils: customers under each council ---------- */
const CX=new Set();
function councilCustomers(c){const L=S.placements.filter(p=>p.councilId===c.id).sort((a,b)=>(b.active?1:0)-(a.active?1:0)||String(a.ref||"").localeCompare(String(b.ref||""))),act=L.filter(p=>p.active);
 return`<div class="c" style="margin:-4px 0 10px 18px;padding:10px 14px" id="cc-${c.id}"><div style="display:flex;gap:10px;align-items:center;margin-bottom:6px"><b>Customers of ${esc(c.name)}</b><small class="m">${act.length} active · ${L.length-act.length} ended${act.length?" · "+P(act.filter(p=>p.weekly>0).reduce((t,p)=>t+(+rateOn(p,today())||0),0))+"/wk":""}</small>${L.length?`<button data-a="cplf" data-id="${c.id}" style="margin-left:auto">Open in Placements →</button>`:""}</div>
 ${L.length?`<table class="ht"><tr><th>Customer</th><th>Service</th><th style="text-align:right">Weekly rate</th><th>Start</th><th>End</th><th>Status</th></tr>${L.map(p=>`<tr data-a="pgo" data-id="${p.id}" style="cursor:pointer" title="Open this placement"><td><b>${esc(p.ref)}</b> <small class="m">(${esc(p.initials||"")})</small></td><td>${esc(svcOf(p))}</td><td style="text-align:right" class="mono">${p.weekly>0?P(rateOn(p,today())):'<span class="r">none</span>'}</td><td>${fd(p.start)}</td><td>${p.end?fd(p.end):"—"}</td><td><span class="tag ${p.active?"Paid":""}">${p.active?"Active":"Ended"}</span></td></tr>`).join("")}</table>`:'<p class="m" style="margin:0">No customers yet.</p>'}</div>`}

/* ---------- Import invoices from a CSV file ----------
   Columns (by header name): Invoice no, Reference, Council, Customer, Period, PO number, Weekly rate, Days,
   Line descriptions (lines joined with " | "), Gross, Subtotal, VAT amount, Total, Remitted, Paid in bank,
   Adjustments, Invoice date, Due date, Status, Sent via, Sent date. Preview first; nothing is saved until Import. */
let CI=null;
function csvRows(txt){txt=String(txt).replace(/^\uFEFF/,"");const rows=[];let r=[],f="",q=false,line=1,start=1;
 for(let i=0;i<txt.length;i++){const ch=txt[i];if(q){if(ch==='"'){if(txt[i+1]==='"'){f+='"';i++}else q=false}else{if(ch==="\n")line++;f+=ch}}
  else if(ch==='"')q=true;else if(ch===","){r.push(f);f=""}
  else if(ch==="\n"||ch==="\r"){if(ch==="\r"&&txt[i+1]==="\n")i++;r.push(f);f="";if(r.some(x=>x.trim()))rows.push({v:r,line:start});r=[];line++;start=line}else f+=ch}
 r.push(f);if(r.some(x=>x.trim()))rows.push({v:r,line:start});return rows}
const ciTxt=s=>String(s||"").replace(/\s+/g," ").trim();
const ciDate=s=>{s=String(s||"").trim();if(/^\d{4}-\d{2}-\d{2}$/.test(s))return s;return isoD(s)};
const CI_ST={draft:"Draft",approved:"Approved",sent:"Sent",disputed:"Disputed",cancelled:"Cancelled",remitted:"Sent","part-paid":"Sent","part paid":"Sent",overdue:"Sent",paid:"Sent"};
async function ciRead(f){if(!f)return;if(!/\.csv$/i.test(f.name))return notify("Please choose a .csv file.");
 try{CI=ciParse(await f.text(),f.name)}catch(e){CI=null;notify("Could not read that file: "+e.message)}render()}
function ciParse(txt,fname){const R=csvRows(txt);if(!R.length)throw new Error("the file is empty");
 const H=R[0].v.map(h=>ciTxt(h).toLowerCase()),col=(...k)=>H.findIndex(h=>k.includes(h));
 const C={num:col("invoice no","invoice number","number"),ref:col("reference"),council:col("council"),cust:col("customer"),per:col("period","service month"),po:col("po number","po"),desc:col("line descriptions","description"),gross:col("gross"),sub:col("subtotal"),vat:col("vat amount"),tot:col("total"),rem:col("remitted"),paid:col("paid in bank","paid"),adj:col("adjustments"),idate:col("invoice date"),due:col("due date","due"),st:col("status"),via:col("sent via"),sd:col("sent date")};
 const miss=Object.entries({num:"Invoice no",council:"Council",cust:"Customer",per:"Period",tot:"Total",idate:"Invoice date"}).filter(([k])=>C[k]<0).map(([,l])=>l);
 if(miss.length)throw new Error("these columns are missing: "+miss.join(", "));
 const g=(v,k)=>C[k]>=0?v[C[k]]??"":"",nums=new Set(S.invoices.map(i=>String(i.number).trim().toLowerCase()));
 const rows=R.slice(1).map(({v,line})=>{const r={line,number:ciTxt(g(v,"num")),ref:ciTxt(g(v,"ref")),council:ciTxt(g(v,"council")),customer:ciTxt(g(v,"cust")),period:ciTxt(g(v,"per")),po:ciTxt(g(v,"po")),
   parts:String(g(v,"desc")).split(" | ").map(ciTxt).filter(Boolean),gross:numV(g(v,"gross")),sub:numV(g(v,"sub")),vat:numV(g(v,"vat")),total:numV(g(v,"tot")),rem:numV(g(v,"rem")),paid:numV(g(v,"paid")),adj:numV(g(v,"adj")),
   invoiceDate:ciDate(g(v,"idate")),dueDate:ciDate(g(v,"due")),stRaw:ciTxt(g(v,"st")),via:ciTxt(g(v,"via")),sentDate:ciDate(g(v,"sd")),errors:[],notes:[]};
  r.status=CI_ST[r.stRaw.toLowerCase()]||"";
  if(!r.number)r.errors.push("no invoice number");if(!r.customer)r.errors.push("no customer");if(!/^\d{4}-\d{2}$/.test(r.period))r.errors.push("period should look like 2026-12");
  if(!r.invoiceDate)r.errors.push("invoice date missing or not a date");if(!r.dueDate)r.notes.push("no due date — the council's payment terms will be used");else if(r.invoiceDate&&r.dueDate<r.invoiceDate)r.errors.push("due date is before the invoice date");
  if(isNaN(r.total)||!(r.total>0))r.errors.push("total missing or not above zero");if(!r.status)r.errors.push("status “"+r.stRaw+"” isn't recognised");
  if(r.status==="Draft"||r.status==="Approved")r.sentDate="";
  // Lines: the first description carries the gross; the rest (deductions) carry subtotal − gross.
  if(!(r.gross>0))r.gross=r.total;if(!(r.sub>0))r.sub=r.total;const d1=r.parts[0]||(r.customer+" — "+(r.period?mn(r.period):"")),rest=r.parts.slice(1).join("; "),diff=r2(r.sub-r.gross);
  r.lines=[{d:d1,amount:r2(r.gross),mode:"fixed"}];if(Math.abs(diff)>.005)r.lines.push({d:rest||"Deduction",amount:diff,mode:"fixed"});else if(rest)r.lines[0].d+=" — "+rest;
  if(r.vat>0)r.lines.push({d:"VAT",amount:r2(r.vat),mode:"fixed"});
  if(!r.errors.length&&Math.abs(r2(r.lines.reduce((t,l)=>t+l.amount,0))-r.total)>.01)r.errors.push("lines add up to "+P(r.lines.reduce((t,l)=>t+l.amount,0))+", not the total "+P(r.total));
  [r.rem,r.paid,r.adj].forEach(x=>{if(isNaN(x))r.errors.push("an amount isn't a number")});
  if(r.rem>0||r.paid>0||r.adj)r.notes.push("remitted/paid/adjustment amounts are not imported (the file has no dates for them) — record them on the invoice");
  return r});
 // Same number twice in the file: the later row wins.
 const last={};rows.forEach((r,k)=>{if(r.number)last[r.number.toLowerCase()]=k});
 rows.forEach((r,k)=>{const n=r.number.toLowerCase();if(!n)return;if(nums.has(n))r.skip="already in the portal";else if(last[n]!==k){const w=rows[last[n]];r.skip="same number again on line "+w.line+" ("+(w.stRaw||"?")+(w.sentDate?", sent "+fd(w.sentDate):"")+") — that later row is used"+(Math.abs(w.total-r.total)>.005?" (totals differ: "+P(r.total)+" here, "+P(w.total)+" there)":"")}});
 const cmap={};rows.forEach(r=>{if(r.council&&!(r.council in cmap))cmap[r.council]=matchCouncil(r.council)||"skip"});
 const link={};rows.forEach((r,k)=>{link[k]=ciSuggest(r,cmap[r.council])});
 return{fname,rows,cmap,link}}
// Best placement for a row: same name (any word order), then a sure name match, then the invoice-number letters = initials in that council.
function ciSuggest(r,cid){const k=nameKey(r.customer),inC=S.placements.filter(p=>p.councilId===cid);
 const ex=inC.find(p=>nameKey(p.ref)===k)||S.placements.find(p=>nameKey(p.ref)===k);if(ex)return ex.id;
 const sg=impSuggest(r.customer);if(sg&&sg.sure)return sg.p.id;
 const pre=(r.number.replace(/^#/,"").match(/^[A-Za-z]+/)||[""])[0].toUpperCase(),byI=inC.filter(p=>String(p.initials||"").toUpperCase()===pre);return pre&&byI.length===1?byI[0].id:""}
const ciUse=()=>CI.rows.map((r,k)=>({...r,k})).filter(r=>!r.skip&&!r.errors.length&&CI.cmap[r.council]&&CI.cmap[r.council]!=="skip");
function ciCard(){if(!ADM)return"";
 if(!CI)return`<div class="c"><h2>Import invoices from a CSV file</h2><p class="m" style="margin-top:0">For invoices raised outside the portal and listed in a CSV (columns such as <i>Invoice no, Council, Customer, Period, Line descriptions, Gross, Subtotal, Total, Invoice date, Due date, Status, Sent via, Sent date</i>). Invoice numbers already in the portal are skipped. You'll see a preview and choose the council and placement for each before anything is saved.</p><label class="lbtn p"><input type="file" id="ci-f" accept=".csv" hidden><span>Choose CSV file…</span></label></div>`;
 const use=ciUse(),bad=CI.rows.filter(r=>r.errors.length),skip=CI.rows.filter(r=>r.skip),off=CI.rows.filter(r=>!r.skip&&!r.errors.length&&CI.cmap[r.council]==="skip"),plOf=id=>S.placements.find(p=>p.id===id);
 const cs=Object.keys(CI.cmap);
 return`<div class="c" id="ci"><h2>Import invoices from CSV — preview</h2><p class="m" style="margin-top:0">File: <b>${esc(CI.fname)}</b>. Check the council and the placement for each invoice, then import.</p>
 <table class="ht"><tr><th>Council in the file</th><th>Council in the portal</th><th>Invoices</th></tr>${cs.map(n=>{const c=CI.cmap[n],cnt=CI.rows.filter(r=>r.council===n&&!r.skip&&!r.errors.length).length;return`<tr><td><b>${esc(n)}</b></td><td><select data-cic="${esc(n)}"><option value="skip" ${c==="skip"?"selected":""}>— Not in the portal: don't import these —</option>${S.councils.map(x=>`<option value="${x.id}" ${x.id===c?"selected":""}>${esc(x.name)}</option>`).join("")}</select>${c==="skip"?' <small class="r">add this council on the Councils tab first, then choose the file again</small>':""}</td><td>${cnt}</td></tr>`}).join("")}</table>
 ${use.length?`<table class="ht" style="margin-top:12px"><tr><th>Invoice</th><th>Customer in the file</th><th>Placement in the portal</th><th>Month</th><th>Status</th><th style="text-align:right">Total</th></tr>${use.map(r=>{const cid=CI.cmap[r.council],cur=CI.link[r.k]||"",sg=ciSuggest(r,cid),opts=S.placements.slice().sort((a,b)=>(b.councilId===cid)-(a.councilId===cid)||String(a.ref).localeCompare(String(b.ref)));
   return`<tr><td><b>${esc(r.number)}</b></td><td>${esc(r.customer)}</td><td><select data-cil="${r.k}" style="max-width:300px"><option value="" ${cur?"":"selected"}>No placement link</option>${opts.map(p=>`<option value="${p.id}" ${cur===p.id?"selected":""}>${esc(p.ref)} (${esc(p.initials||"")}) — ${esc(cn(p.councilId))}${sg===p.id?" ✓":""}</option>`).join("")}</select>${cur?(plOf(cur)&&nameKey(plOf(cur).ref)!==nameKey(r.customer)?' <small class="m">name differs — check</small>':""):' <small class="r">not linked</small>'}</td><td>${esc(mn(r.period))}</td><td>${esc(r.status)}${r.sentDate?` <small class="m">${esc(r.via||"")} ${fd(r.sentDate)}</small>`:""}</td><td style="text-align:right" class="mono">${P(r.total)}</td></tr>`}).join("")}</table>`:""}
 ${use.some(r=>r.notes.length)?`<details><summary>${use.filter(r=>r.notes.length).length} row(s) with a note</summary>${use.filter(r=>r.notes.length).map(r=>`<div><small><b>Line ${r.line}</b> ${esc(r.number)}: ${esc(r.notes.join("; "))}</small></div>`).join("")}</details>`:""}
 ${bad.length?`<details open><summary class="r">${bad.length} row(s) can't be imported</summary>${bad.map(r=>`<div><small><b>Line ${r.line}</b> ${esc(r.number)}: ${esc(r.errors.join("; "))}</small></div>`).join("")}</details>`:""}
 ${off.length?`<details open><summary class="r">${off.length} row(s) left out — council not chosen</summary>${off.map(r=>`<div><small><b>Line ${r.line}</b> ${esc(r.number)} (${esc(r.council)})</small></div>`).join("")}</details>`:""}
 ${skip.length?`<details><summary>${skip.length} row(s) skipped</summary>${skip.map(r=>`<div><small><b>Line ${r.line}</b> ${esc(r.number)}: ${esc(r.skip)}</small></div>`).join("")}</details>`:""}
 <div class="frm-act"><button class="p" data-a="cigo" ${use.length?"":"disabled"}>Import ${use.length} invoice${use.length===1?"":"s"} (${P(use.reduce((t,r)=>t+r.total,0))})</button><button data-a="cix">Cancel</button></div></div>`}
async function ciGo(btn){const use=ciUse();if(!use.length)return;const nl=use.filter(r=>!CI.link[r.k]).length;
 if(!await ask("Import "+use.length+" invoice"+(use.length===1?"":"s")+" ("+P(use.reduce((t,r)=>t+r.total,0))+") now?"+(nl?" "+nl+" will have no placement link.":""),"Import"))return;btn.disabled=true;
 let n=0;const fail=[];
 for(const r of use){const cid=CI.cmap[r.council],c=S.councils.find(x=>x.id===cid),pid=CI.link[r.k]||"";
  if(S.invoices.some(i=>String(i.number).trim().toLowerCase()===r.number.toLowerCase())){fail.push(r.number+": already in the portal");continue}
  const inv={number:r.number,councilId:cid,placementId:pid,customer:r.customer,po:r.po,ref:r.ref,notes:"",period:r.period,amount:r2(r.total),invoiceDate:r.invoiceDate,dueDate:r.dueDate||addD(r.invoiceDate,c?.terms??15),status:r.status,lines:r.lines,
   remittances:[],payments:[],adjustments:[],chases:[],history:[{d:today(),t:"Imported from CSV file "+CI.fname+" (line "+r.line+") by "+ME.name}].concat(r.sentDate?[{d:r.sentDate,t:"Sent"+(r.via?" via "+r.via:"")}]:[]).concat(r.notes.map(t=>({d:today(),t:"Import note: "+t}))),rev:0,imported:true};
  if(r.sentDate)inv.sentDate=r.sentDate;
  try{await db.collection("invoices").doc("csv-"+r.number.replace(/[^A-Za-z0-9_-]/g,"_")).set(inv);n++}catch(e){fail.push(r.number+": "+e.message)}}
 CI=null;render();await inform("Import finished: "+n+" invoice"+(n===1?"":"s")+" imported."+(fail.length?" Not imported: "+fail.join("; "):""))}
document.addEventListener("change",e=>{const t=e.target;if(t.id==="ci-f"){const f=t.files[0];t.value="";return ciRead(f)}if(!CI||!t.dataset)return;
 if(t.dataset.cic!==undefined){CI.cmap[t.dataset.cic]=t.value;CI.rows.forEach((r,k)=>{if(r.council===t.dataset.cic)CI.link[k]=ciSuggest(r,t.value)});render()}
 if(t.dataset.cil!==undefined){CI.link[+t.dataset.cil]=t.value;render()}});
document.addEventListener("click",async e=>{const t=e.target.closest&&e.target.closest("[data-a]");if(!t)return;const a=t.dataset.a;
 if(a==="cix"){CI=null;render()}
 if(a==="cigo"&&CI){try{await ciGo(t)}catch(err){notify(err.message);t.disabled=false}}});

/* ---------- Keep what's on screen through background redraws ----------
   The data reloads by itself (timer + other people's saves). A redraw rebuilds the page, so first note
   what the user has changed on screen — ticks, typed text, open lists, cursor, scroll — and put it back.
   A typed value is only put back if the underlying data for that box hasn't changed. */
function uiKey(el){if(el.id)return"#"+el.id;const d=Object.entries(el.dataset||{}).map(([k,v])=>k+"="+v).join("&");return d?"["+el.tagName+d+"]":""}
const uiDef=el=>{const o=[...el.options].find(x=>x.defaultSelected)||el.options[0];return o?o.value:""};
function detKeys(root){const n={};return[...root.querySelectorAll("details")].map(d=>{const b=d.id||(d.querySelector("summary")?.textContent||"").replace(/[\d£.,]+/g,"#").trim();n[b]=(n[b]||0)+1;return[d,b+"~"+n[b]]})}
function uiSnap(root){if(!root)return null;const s={f:{},d:{},focus:null,x:scrollX,y:scrollY};
 root.querySelectorAll("input,select,textarea").forEach(el=>{if(el.type==="file")return;const k=uiKey(el);if(!k)return;
  if(el.type==="checkbox"||el.type==="radio"){if(el.checked!==el.defaultChecked)s.f[k]={c:el.checked,dc:el.defaultChecked}}
  else if(el.tagName==="SELECT"){const dv=uiDef(el);if(el.value!==dv)s.f[k]={v:el.value,dv}}
  else if(el.value!==el.defaultValue)s.f[k]={v:el.value,dv:el.defaultValue}});
 detKeys(root).forEach(([d,k])=>s.d[k]=d.open);
 const a=document.activeElement;if(a&&root.contains(a)&&a.matches("input,select,textarea")){const k=uiKey(a);let ss=null,se=null;try{ss=a.selectionStart;se=a.selectionEnd}catch(e){}if(k)s.focus={k,ss,se}}
 return s}
function uiRestore(root,s){if(!root||!s)return;
 root.querySelectorAll("input,select,textarea").forEach(el=>{if(el.type==="file")return;const k=uiKey(el),f=s.f[k];
  if(f){if("c" in f){if(el.defaultChecked===f.dc&&!el.disabled)el.checked=f.c}
   else if(el.tagName==="SELECT"){if(uiDef(el)===f.dv&&[...el.options].some(o=>o.value===f.v))el.value=f.v}
   else if(el.defaultValue===f.dv)el.value=f.v}
  if(s.focus&&s.focus.k===k&&document.activeElement!==el){el.focus({preventScroll:true});try{if(s.focus.ss!=null)el.setSelectionRange(s.focus.ss,s.focus.se)}catch(e){}}});
 detKeys(root).forEach(([d,k])=>{if(k in s.d)d.open=s.d[k]});
 if(scrollX!==s.x||scrollY!==s.y)scrollTo(s.x,s.y)}
// Invoice pop-up: is the user in the middle of something there?
const dlgBusy=()=>{const f=$("#form");return!!(f&&f.innerHTML.trim())};
function dlgNote(){if($("#dchg"))return;const f=$("#form");if(f)f.insertAdjacentHTML("beforebegin",'<div class="warn" id="dchg">Someone has just changed this invoice. Finish or cancel what you\'re doing, then close and reopen it to see their changes.</div>')}
// Typing in a box on the page: hold background redraws until the box is left, then catch up.
function typingIn(){const a=document.activeElement,m=$("#main");return!!(a&&m&&m.contains(a)&&(a.tagName==="TEXTAREA"||(a.tagName==="INPUT"&&!["checkbox","radio","file","button","submit"].includes(a.type))))}
function deferRender(){if(deferRender.on)return;deferRender.on=1;const a=document.activeElement;a.addEventListener("blur",()=>setTimeout(()=>{if(!deferRender.on)return;deferRender.on=0;render(1)},400),{once:true})}

/* ---------- Xero opening balance export ----------
   Lists every invoice issued before the Xero start date that was still unpaid at the close of the day before,
   with only the amount then owed, in Xero's sales-invoice import layout (Business → Invoices → Import).
   Payments and credits dated on/after the start date are ignored, so the file is the same whenever it is made. */
let XO={start:"2027-01-01"};
const XO_ACC="200",XO_TAX="No VAT";
const dmy=d=>d?d.slice(8,10)+"/"+d.slice(5,7)+"/"+d.slice(0,4):"";
const sumBefore=(L,d)=>r2((L||[]).filter(x=>(x.date||"")<d).reduce((t,x)=>t+(+x.amount||0),0));
const balAt=(i,d)=>Math.max(0,r2(tot(i)-sumBefore(i.payments,d)-sumBefore(i.adjustments,d)));
function xoRows(){const d=XO.start,pre=S.invoices.filter(i=>(i.invoiceDate||"")<d);
 const use=pre.filter(i=>!["Draft","Approved","Cancelled"].includes(i.status)&&tot(i)>.005).map(i=>({i,owed:balAt(i,d)})).filter(r=>r.owed>.005).sort((a,b)=>cn(a.i.councilId).localeCompare(cn(b.i.councilId))||a.i.invoiceDate.localeCompare(b.i.invoiceDate)||String(a.i.number).localeCompare(String(b.i.number)));
 const notSent=pre.filter(i=>["Draft","Approved"].includes(i.status));
 return{use,notSent,total:r2(use.reduce((t,r)=>t+r.owed,0))}}
function xoCard(){if(!ADM)return"";if(!XO.touched)XO.start=xcfg().start;const{use,notSent,total}=xoRows(),by={};use.forEach(r=>{const k=cn(r.i.councilId);by[k]=by[k]||{n:0,t:0};by[k].n++;by[k].t=r2(by[k].t+r.owed)});
 return`<div class="c" id="xo"><h2>Xero opening balance</h2><p class="m" style="margin-top:0">What councils owed at the close of the day before you start Xero — one line per unpaid invoice, for the amount still owed then. Download it and import it in Xero: <b>Business → Invoices → Import</b>. It uses account <b>${XO_ACC} – Sales</b> and <b>${XO_TAX}</b>, and keeps each invoice's own number, date and due date, so January payments match the right invoice.</p>
 <div class="g f"><div><label for="xo-d">Xero start date</label><input type="date" id="xo-d" value="${esc(XO.start)}"></div><div style="align-self:end"><button class="p" data-a="xodl" ${use.length?"":"disabled"}>Download Xero file (${use.length} invoice${use.length===1?"":"s"}, ${P(total)})</button></div></div>
 <p style="margin:10px 0 4px">Owed at the close of <b>${fd(addD(XO.start,-1))}</b>: <b class="mono">${P(total)}</b> — check this matches Xero's opening “Accounts Receivable” after the import. Payments and credits dated ${fd(XO.start)} or later are not taken off.</p>
 ${use.length?`<table class="ht"><tr><th>Council</th><th>Invoices</th><th style="text-align:right">Owed</th></tr>${Object.entries(by).map(([k,v])=>`<tr><td>${esc(k)}</td><td>${v.n}</td><td style="text-align:right" class="mono">${P(v.t)}</td></tr>`).join("")}</table>`:'<p class="m">Nothing was owed before that date.</p>'}
 ${notSent.length?`<details><summary class="r">${notSent.length} invoice${notSent.length===1?" is":"s are"} still Draft or Approved, dated before ${fd(XO.start)} — not included</summary><p class="m" style="margin:6px 0">If any of these were actually sent to the council, open it and click <b>Mark sent</b>, then come back here.</p>${notSent.map(i=>`<div><small><b class="mono">${esc(i.number)}</b> · ${esc(cn(i.councilId))} · ${esc(i.status)} · ${P(tot(i))}</small></div>`).join("")}</details>`:""}</div>`}
const XO_H=["*ContactName","EmailAddress","POAddressLine1","POAddressLine2","POAddressLine3","POAddressLine4","POCity","PORegion","POPostalCode","POCountry","*InvoiceNumber","Reference","*InvoiceDate","*DueDate","Total","InventoryItemCode","*Description","*Quantity","*UnitAmount","Discount","*AccountCode","*TaxType","TaxAmount","TrackingName1","TrackingOption1","TrackingName2","TrackingOption2","Currency","BrandingTheme"];
function xoCsv(){const{use}=xoRows(),q=v=>{v=String(v??"");return/[",\n\r]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v};
 const rows=use.map(({i,owed})=>{const c=S.councils.find(x=>x.id===i.councilId)||{},part=owed<tot(i)-.005;
  const desc=`Opening balance — ${i.customer||""}, ${i.period?mn(i.period):""}${part?` (remaining ${P(owed)} of ${P(tot(i))})`:""}`;
  return[cn(i.councilId),c.email||"",String(c.address||"").replace(/\s+/g," ").trim(),"","","","","","","",i.number,i.po||i.ref||"",dmy(i.invoiceDate),dmy(i.dueDate||i.invoiceDate),"","",desc,1,owed.toFixed(2),"",XO_ACC,XO_TAX,"","","","","","GBP",""]});
 return[XO_H,...rows].map(r=>r.map(q).join(",")).join("\r\n")+"\r\n"}
document.addEventListener("change",e=>{if(e.target.id==="xo-d"&&e.target.value){XO.start=e.target.value;XO.touched=1;render()}});
document.addEventListener("click",async e=>{const t=e.target.closest&&e.target.closest('[data-a="xodl"]');if(!t)return;
 const d=await claude.use("downloads");if(!d)return notify("Download isn't available in this view.");
 await d.save({filename:"xero-opening-invoices-"+addD(XO.start,-1)+".csv",data:xoCsv()});notify("Saved. In Xero: Business → Invoices → Import, then choose this file.")});

/* ---------- Header identity + Dashboard welcome ---------- */
const ROLE_NAME=()=>SA?["Super Admin",""]:ADM?["Editor","ed"]:canW?["Contributor","co"]:["Viewer","vi"];
function paintWho(){const w=$("#who");if(!w||!ME)return;const n=(ME.name||"").trim()||"Someone",ini=n.split(/\s+/).filter(Boolean).map(x=>x[0]).slice(0,2).join("").toUpperCase(),[r,c]=ROLE_NAME();
 w.innerHTML=`<span class="av" title="${esc(ME.email||n)}">${esc(ini)}</span><span class="who-t"><b>${esc(n)}</b><span class="rtag ${c}">${SA?"★ ":""}${r}</span></span>`;
 const l=$("#hlogo"),lg=(S.settings||{}).logo;if(l){if(lg&&!l.querySelector("img")){l.classList.add("img");l.innerHTML=`<img src="${esc(lg)}" alt="">`}else if(!lg&&l.querySelector("img")){l.classList.remove("img");l.textContent="TPP"}}}
function welcomeCard(){const h=new Date().getHours(),g=h<12?"Good morning":h<18?"Good afternoon":"Good evening",f=((ME&&ME.name)||"").trim().split(/\s+/)[0];
 const od=S.invoices.filter(i=>st(i)==="Overdue").length;
 return`<div class="c welcome"><div><h2>${g}${f&&f!=="Someone"?", "+esc(f):""} 👋</h2><p class="m">${(d=>d.toLocaleDateString("en-GB",{weekday:"long"})+" "+d.toLocaleDateString("en-GB",{day:"numeric",month:"long",year:"numeric"}))(new Date())}${od?` · ${od} invoice${od===1?" is":"s are"} overdue`:""}</p></div><div class="wb"><button data-a="alopen" ${canW?"":"disabled"}>Record payment</button><button class="p" data-v="batch" ${canW?"":"disabled"}>Raise invoices</button></div></div>`}
// Placement form: show the chosen council's own payment terms as the hint.
function termsHint(cid){const c=S.councils.find(x=>x.id===cid);if(!c)return"council default";return c.dueRule==="month-end"?"council default: end of service month":"council default: "+(c.terms??15)+" days"}
document.addEventListener("change",e=>{if(e.target.id!=="pf-council")return;const t=$("#pf-terms");if(t)t.placeholder=termsHint(e.target.value)});
// Invoice window: the button whose form is open stays dark (the CSS drops it once the form closes).
document.addEventListener("click",e=>{const b=e.target.closest(".iact button");if(!b||!["remit","pay","cred","edit","chs","fup","disp","undisp"].includes(b.dataset.a))return;if(E&&b.dataset.a!=="edit")endEdit();b.parentNode.querySelectorAll(".on").forEach(x=>x.classList.remove("on"));b.classList.add("on")});
/* ---------- Xero sync: invoices go to Xero (part 1), payments come back (part 2) ----------
   The server function "xero-sync" does the sending (supabase/functions/xero-sync). The portal only:
   saves the settings (settings/main.xero), asks the server to run straight after an invoice changes,
   and shows what Xero holds (the "xero" collection, written only by the server). */
const XERO_ON_DEF={on:false,start:"2027-01-01",account:"200",tax:"NONE",pay:false};
function xcfg(){const x=(S.settings||{}).xero||{};const c={...XERO_ON_DEF,...x};c.on=x.on===true;c.pay=c.on&&x.pay===true;if(!/^\d{4}-\d{2}-\d{2}$/.test(c.start||""))c.start=XERO_ON_DEF.start;return c}
// Same rule as xero.js "wanted": Approved, Sent or Disputed, dated from the start date, above £0.
const xWanted=(i,c=xcfg())=>["Approved","Sent","Disputed"].includes(i.status)&&(i.invoiceDate||"")>=c.start&&tot(i)>.005;
const xSt=id=>(S.xero||{})[id]||null;
const xPayHint=()=>xcfg().pay?'<p class="m" style="margin:8px 0 0;grid-column:1/-1">Payments matched in Xero arrive here by themselves within the hour, so you don\'t need to type them in. If you do, use the same amount and it will be linked, not counted twice.</p>':"";
function subXero(){S.xero=S.xero||{};db.collection("xero").onSnapshot(s=>{const v={};s.docs.forEach(d=>{v[d.id]=d.data()});if(!dataIn("xero",v))return;
 const o=$("#dlg"),i=o&&o.open&&S.invoices.find(x=>x.id===o.dataset.id),el=$("#xst");if(i&&el)el.innerHTML=xLine(i);
 if(view==="settings"&&!typingIn())paintXero()},()=>{})}
const xWhen=x=>{const v=new Date(x);return isNaN(v)?"":v.toLocaleString("en-GB",{timeZone:"Europe/London",day:"numeric",month:"short",year:"numeric",hour:"2-digit",minute:"2-digit"})};
function xLine(i){const c=xcfg(),s=xSt(i.id),btn=(a,l)=>ADM||canW?` <button data-a="${a}" data-id="${esc(i.id)}" style="padding:2px 8px">${l}</button>`:"";
 if(s&&s.error)return`<div class="warn" style="background:var(--rbg);color:var(--red);border-color:#f3c3bd"><b>Xero: not ${i.status==="Cancelled"?"voided":"sent"}</b> — ${esc(s.error)}${s.errorAt?` <small>(${esc(xWhen(s.errorAt))})</small>`:""}${c.on?btn("xretry","Try again"):""}</div>`;
 if(s&&s.xeroId&&s.status==="VOIDED")return`<p class="m" style="margin:6px 0">Xero: <b>voided</b>${s.voidedAt?" on "+esc(xWhen(s.voidedAt)):""}.</p>`;
 if(s&&s.xeroId){const pend=c.on&&i.status==="Cancelled";return`<p class="m" style="margin:6px 0">Xero: <b class="g">✓ in Xero</b>${s.firstSentAt?" since "+esc(xWhen(s.firstSentAt)):""}${s.sentAt&&s.sentAt!==s.firstSentAt?" · last updated "+esc(xWhen(s.sentAt)):""}${pend?" · will be voided on the next run":""}.</p>`}
 if(!c.on||i.status==="Cancelled"||i.status==="Draft")return"";
 if((i.invoiceDate||"")<c.start)return["Sent","Disputed"].includes(i.status)&&bal(i)>.005?`<p class="m" style="margin:6px 0">Xero: dated before the Xero start (${fd(c.start)}) — goes in with the opening balance file, not one by one.</p>`:"";
 if(xWanted(i,c))return`<p class="m" style="margin:6px 0">Xero: <b>waiting to send</b> — goes within the hour.${btn("xnow1","Send now")}</p>`;
 return""}
// Ask the server to send straight away (quietly; the hourly run catches anything missed).
function xNudge(){if(!xcfg().on||!canW)return;clearTimeout(xNudge.t);xNudge.t=setTimeout(async()=>{try{const f=await claude.use("functions");if(f)await f.invoke("xero-sync",{})}catch(e){/* shown on the invoice by the next run */}},2500)}
async function xRun(body,quiet){const f=await claude.use("functions");if(!f)throw new Error("Server functions aren't available here.");
 const r=await f.invoke("xero-sync",body||{});if(!quiet&&r&&r.skipped)notify(r.reason);return r}
const xCounts=k=>!k?"":[k.created&&k.created+" new",k.updated&&k.updated+" updated",k.voided&&k.voided+" voided",k.failed&&k.failed+" with a problem",k.waiting&&k.waiting+" left for the next run"].filter(Boolean).join(", ")||"nothing needed sending";
function xeroCard(){const c=xcfg(),X=S.xero||{},probs=Object.entries(X).filter(([,s])=>s.error),inX=Object.values(X).filter(s=>s.xeroId&&s.status!=="VOIDED").length,
  wait=S.invoices.filter(i=>i.status!=="Cancelled"&&xWanted(i,c)&&!(X[i.id]&&(X[i.id].xeroId||X[i.id].error)));
 return`<div class="c" id="xs"><h2>Xero connection</h2><p class="m" style="margin-top:0">When this is <b>On</b>, every invoice dated from the start date goes to Xero by itself as soon as it's <b>Approved</b> (or Sent): same number, council as the contact, account <b>${esc(c.account)}</b>, No VAT. Edits made in the portal update the Xero copy, and cancelling voids it. Drafts never go. Invoices dated before the start date go in once, with the <b>Xero opening balance</b> file below. Payments come back by themselves too, once <b>Bring payments back</b> is On.</p>
 <div class="g f"><div><label for="xs-on">Send invoices to Xero</label><select id="xs-on"><option value="0" ${c.on?"":"selected"}>Off</option><option value="1" ${c.on?"selected":""}>On</option></select></div>
 <div><label for="xs-start">Start date</label><input type="date" id="xs-start" value="${esc(c.start)}"></div>
 <div><label for="xs-acc">Sales account code</label><input id="xs-acc" value="${esc(c.account)}"></div>
 <div><label for="xs-pay">Bring payments back</label><select id="xs-pay"><option value="0" ${c.pay?"":"selected"}>Off</option><option value="1" ${c.pay?"selected":""}>On</option></select></div></div>
 <div class="frm-act"><button class="p" data-a="xsave">Save</button><button data-a="xtest">Test connection</button><button data-a="xnow" ${c.on?"":"disabled"}>Send to Xero now</button></div>
 <p class="m" id="xs-st" style="margin:8px 0 0">Checking the connection…</p>
 <div style="margin-top:14px;padding-top:12px;border-top:1px solid var(--line,#e3e8ee)"><h3 style="margin:0 0 4px">Payments from Xero</h3><p class="m" style="margin:0 0 8px">When <b>Bring payments back</b> is On, a payment you match to an invoice in Xero's bank reconciliation appears on that invoice here within the hour. One already typed in here for the same amount is linked, not added twice. Nothing in Xero is changed. <b>Preview</b> shows what would happen without changing anything.</p>
 <div class="frm-act" style="margin-top:0"><button data-a="xpv">Preview payments</button><button data-a="xpay" ${c.pay?"":"disabled"}>Check for payments now</button></div><div id="xs-pv"></div><div id="xs-pp"></div></div>
 <div style="margin-top:14px;padding-top:12px;border-top:1px solid var(--line,#e3e8ee)"><h3 style="margin:0 0 4px">Check with a test invoice</h3><p class="m" style="margin:0 0 8px">Sends a copy of one invoice to Xero exactly as it would go, but as a <b>Draft</b> numbered <b>TEST-…</b>, so you can open it in Xero and check the contact, lines, account and total. Drafts don't affect your accounts. Works while sending is Off. If the council isn't a contact in Xero yet, Xero adds it.</p>
 <div class="g f"><div><label for="xs-ti">Invoice to test with</label><select id="xs-ti">${xTestList().map(i=>`<option value="${esc(i.id)}">${esc(i.number)} · ${esc(cn(i.councilId))} · ${fd(i.invoiceDate)} · ${P(tot(i))}</option>`).join("")||'<option value="">No invoices yet</option>'}</select></div><div style="align-self:end"><button data-a="xtinv">Send test draft</button></div></div>
 <p class="m" id="xs-tst" style="margin:8px 0 0"></p></div>
 <p style="margin:8px 0 0">${inX} invoice${inX===1?"":"s"} in Xero · ${wait.length} waiting${probs.length?` · <b class="r">${probs.length} with a problem</b>`:""}</p>
 ${probs.length?`<div style="margin-top:6px">${probs.map(([id,s])=>{const i=S.invoices.find(x=>x.id===id);return`<div class="${i?"row":""}" ${i?`data-i="${esc(id)}"`:""} style="padding:6px 8px"><div class="x"><b class="mono">${esc((i&&i.number)||s.number||id)}</b> <small class="r">${esc(s.error)}</small></div></div>`}).join("")}</div>`:""}</div>`}
async function paintXero(){const el=$("#xs-st");if(!el||!ADM)return;let d={};
 try{const sn=await db.doc("settings/xero-status").get();d=sn&&sn.exists?sn.data():{}}catch(e){el.textContent="";return}
 const e2=$("#xs-st");if(!e2)return;const tt=$("#xs-tst");if(tt)tt.innerHTML=xTestHtml(d.lastTest);const pp=$("#xs-pp");if(pp)pp.innerHTML=xPayHtml(d);
 e2.innerHTML=[d.org?`Connected to <b>${esc(d.org)}</b>${d.account?" · account "+esc(d.account):""}${d.testedAt?` <small>(tested ${esc(xWhen(d.testedAt))})</small>`:""}`:"Not tested yet — press <b>Test connection</b> once the Xero secrets are in Supabase (SETUP.md section 15).",
  d.lastRun?`Last run: ${esc(xWhen(d.lastRun))}${d.lastMode==="cron"?" (hourly)":""} — ${esc(xCounts(d.lastCounts))}`:"",
  d.lastError?`<span class="r">Last problem: ${esc(d.lastError)}</span>`:""].filter(Boolean).join("<br>")}
document.addEventListener("click",async e=>{const t=e.target.closest&&e.target.closest('[data-a^="x"]');if(!t)return;const a=t.dataset.a;
 if(a==="xsave"){if(!ADM)return;const on=$("#xs-on").value==="1",start=$("#xs-start").value,account=$("#xs-acc").value.trim(),pay=$("#xs-pay").value==="1";
  if(!/^\d{4}-\d{2}-\d{2}$/.test(start))return notify("Choose a start date.");if(!account)return notify("Enter the Xero sales account code (usually 200).");
  const was=xcfg();if(on&&!was.on&&!await ask("Switch on sending to Xero? From now on, invoices dated "+fd(start)+" or later are created in Xero as soon as they're approved (or sent). Drafts stay here.","Yes, switch on"))return;
  if(pay&&!on)return notify("Payments can only come back while sending invoices to Xero is On.");
  if(pay&&!was.pay&&!await ask("Bring payments back from Xero? From now on, payments matched to the bank in Xero are added to the invoices here every hour. Use Preview payments first if you haven't.","Yes, switch on"))return;
  await saveSettings({...S.settings,xero:{on,start,account,tax:"NONE",pay}});notify(!on?"Saved. Xero sending is off — nothing more goes to Xero.":"Saved. Xero sending is on"+(pay?", and payments come back every hour.":"."));if(on&&!was.on)xNudge();return render()}
 if(a==="xtest"){if(!ADM)return;notify("Testing the Xero connection…");
  try{const r=await xRun({test:true},true);notify("Connected to "+(r.org||"Xero")+(r.accountMissing?" — but account "+xcfg().account+" wasn't found in Xero. Check the code.":r.account?" · account "+r.account:""));paintXero()}
  catch(err){notify("The Xero test failed: "+err.message)}return}
 if(a==="xnow"||a==="xnow1"||a==="xretry"){notify("Sending to Xero…");
  try{const r=await xRun(a==="xretry"?{retry:t.dataset.id}:{});if(r&&!r.skipped)notify("Xero: "+xCounts(r.counts)+".");paintXero()}
  catch(err){notify("Xero: "+err.message)}return}});
// Payments from Xero: the preview, and what the last run left for a person to check.
const xPList=(L,why)=>`<table class="ht" style="margin-top:6px"><tr><th>Invoice</th><th>Date</th><th style="text-align:right">Amount</th><th style="text-align:left">${why?"Why":"What happens"}</th></tr>${L.map(p=>{const i=S.invoices.find(x=>x.id===p.id);return`<tr><td>${i?`<button class="lk mono" data-a="xopen" data-id="${esc(p.id)}">${esc(p.number)}</button>`:`<span class="mono">${esc(p.number||"(no number)")}</span>`}</td><td>${fd(p.date)}</td><td style="text-align:right" class="mono">${P(+p.amount||0)}</td><td style="text-align:left">${why?esc(p.why):{add:"Added to the invoice",link:"Already recorded here: linked, not added again",remove:"Removed in Xero: taken off, or left and noted if typed in by hand"}[p.kind]||""}</td></tr>`}).join("")}</table>`;
const xPCounts=k=>!k?"":[k.added&&k.added+" added",k.linked&&k.linked+" already here and linked",k.removed&&k.removed+" removed",k.busy&&k.busy+" left for the next run",k.problems&&k.problems+" to check"].filter(Boolean).join(", ")||"nothing new";
function xPayHtml(d){const L=d.payProblems||[];return`${d.payRun?`<p class="m" style="margin:8px 0 0">Last checked ${esc(xWhen(d.payRun))} — ${esc(xPCounts(d.payCounts))}.</p>`:""}${d.payError?`<p class="r" style="margin:8px 0 0">Last problem: ${esc(d.payError)}</p>`:""}${L.length?`<p class="r" style="margin:10px 0 0"><b>${L.length} payment${L.length===1?"":"s"} to check</b> — not added to the portal</p>${xPList(L,1)}`:""}`}
document.addEventListener("click",async e=>{const t=e.target.closest&&e.target.closest('[data-a="xpv"],[data-a="xpay"],[data-a="xopen"]');if(!t||!ADM)return;
 if(t.dataset.a==="xopen"){const i=S.invoices.find(x=>x.id===t.dataset.id);return i&&detail(i)}
 const pv=$("#xs-pv"),go=t.dataset.a==="xpay";t.disabled=true;notify(go?"Checking Xero for payments…":"Reading payments from Xero…");
 try{const r=await xRun(go?{payments:true}:{previewPayments:true});
  if(go){if(r&&!r.skipped){if(pv)pv.innerHTML="";notify("Payments from Xero: "+xPCounts(r.payments)+".")}paintXero()}
  else{const L=r.preview||[],B=r.problems||[],u=(r.counts||{}).unmatched||0;if(pv)pv.innerHTML=`<p style="margin:10px 0 0"><b>Preview only. Nothing has been changed.</b> ${L.length?"":"There are no new payments to bring back."}</p>${L.length?xPList(L):""}${B.length?`<p class="r" style="margin:10px 0 0"><b>${B.length} to check</b> — would not be added</p>${xPList(B,1)}`:""}${u?`<p class="m" style="margin:8px 0 0">${u} payment${u===1?" is":"s are"} recorded in Xero but not matched to the bank yet, so ${u===1?"it isn't":"they aren't"} included.</p>`:""}`;notify("Preview ready.")}}
 catch(err){notify(err.message)}finally{t.disabled=false}});
// Test draft: invoices to choose from (newest first, not cancelled, with a council).
const xTestList=()=>S.invoices.filter(i=>i.status!=="Cancelled"&&tot(i)>.005&&S.councils.some(c=>c.id===i.councilId)).sort((a,b)=>(b.invoiceDate||"").localeCompare(a.invoiceDate||"")||String(b.number).localeCompare(String(a.number))).slice(0,100);
function xTestHtml(t){if(!t||!t.xeroId)return"";const ok=Math.abs((+t.xeroTotal||0)-(+t.portalTotal||0))<.005;
 if(t.deletedAt)return`Last test draft <b class="mono">${esc(t.number)}</b> was deleted from Xero ${esc(xWhen(t.deletedAt))}.`;
 return`Test draft <b class="mono">${esc(t.number)}</b> is in Xero (${esc(xWhen(t.at))}) for <b>${esc(t.contact)}</b>, ${+t.lines||0} line${+t.lines===1?"":"s"}. Xero total <b class="mono">${P(+t.xeroTotal||0)}</b> ${ok?'<b class="g">✓ matches the portal</b>':`<b class="r">✗ portal says ${P(+t.portalTotal||0)}</b>`}.<br>Check it in Xero: <b>Business → Invoices → Draft</b> → <a href="https://go.xero.com/AccountsReceivable/View.aspx?InvoiceID=${encodeURIComponent(t.xeroId)}" target="_blank" rel="noopener">open ${esc(t.number)} in Xero</a>. When you're happy: <button data-a="xtdel" style="padding:2px 8px">Delete the test draft</button>`}
document.addEventListener("click",async e=>{const t=e.target.closest&&e.target.closest('[data-a="xtinv"],[data-a="xtdel"]');if(!t||!ADM)return;const out=$("#xs-tst");
 if(t.dataset.a==="xtinv"){const id=$("#xs-ti").value;if(!id)return notify("Choose an invoice first.");t.disabled=true;notify("Sending a test draft to Xero…");
  try{const r=await xRun({testInvoice:id},true);if(out)out.innerHTML=xTestHtml(r.test);notify("Test draft "+r.test.number+" is in Xero — check it there.")}catch(err){notify(err.message)}finally{t.disabled=false}return}
 if(t.dataset.a==="xtdel"){t.disabled=true;try{await xRun({deleteTest:true},true);notify("Test draft deleted from Xero.");paintXero()}catch(err){notify(err.message);t.disabled=false}}});

/* ---------- Pages remember where you are ----------
   The page is kept in the address (e.g. …/#inv), so a refresh stays on it; the name and logo link to #dash. */
const VIEWS=["dash","inv","batch","reports","councils","placements","settings","auto","activity","help"];
function viewFromHash(){const h=location.hash.replace(/^#/,"");return VIEWS.includes(h)&&(h!=="activity"||ADM)?h:"dash"}
window.addEventListener("hashchange",()=>{if(!db)return;const v=viewFromHash();if(v===view&&location.hash==="#"+v)return;view=v;try{$("#dlg").close()}catch(e){}if(view==="activity"){ACT.rows=[];ACT.done=false;actLoad()}render.shown=v;render();scrollTo(0,0)});
