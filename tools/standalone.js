/* ==========================================================
   Losse versie: opslag op het toestel, foto's, bestanden,
   weekelijkse promolijst, reservekopie en installeren.
   ========================================================== */
const COLLS=["products","steps","promos","treatments","empties","diary","purchases","shopping","settings"];
const LocalDB=(()=>{
  const P="hr1:";const subs={};
  const load=c=>{try{return JSON.parse(localStorage.getItem(P+c)||"{}")||{}}catch(e){return {}}};
  const save=(c,o)=>{try{localStorage.setItem(P+c,JSON.stringify(o));}catch(e){throw {code:"quota_exceeded"};}};
  const notify=c=>(subs[c]||[]).forEach(f=>f());
  const clone=v=>JSON.parse(JSON.stringify(v));
  const newId=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,8);
  const listen=(c,f)=>{(subs[c]=subs[c]||[]).push(f);setTimeout(f,0);return()=>{subs[c]=(subs[c]||[]).filter(x=>x!==f);};};
  function docRef(c,id){return{
    set:async v=>{const o=load(c);o[id]=clone(v);save(c,o);notify(c);},
    update:async v=>{const o=load(c);if(!o[id])throw {code:"not_found"};Object.assign(o[id],clone(v));save(c,o);notify(c);},
    delete:async()=>{const o=load(c);delete o[id];save(c,o);notify(c);},
    onSnapshot:(cb)=>listen(c,()=>{const o=load(c);cb({exists:!!o[id],data:()=>o[id],metadata:{fromCache:false}});})
  };}
  function coll(c){return{
    doc:id=>docRef(c,id),
    add:async v=>{const id=newId();await docRef(c,id).set(v);return {id};},
    onSnapshot:cb=>listen(c,()=>{const o=load(c);cb({docs:Object.keys(o).map(id=>({id,data:()=>o[id]})),metadata:{fromCache:false}});})
  };}
  window.addEventListener("storage",e=>{if(e.key&&e.key.startsWith(P))notify(e.key.slice(P.length));});
  return{collection:coll,doc:p=>{const i=p.lastIndexOf("/");return docRef(p.slice(0,i),p.slice(i+1));},
    dump:()=>Object.fromEntries(COLLS.map(c=>[c,load(c)])),
    restore:data=>{COLLS.forEach(c=>{save(c,data&&typeof data[c]==="object"&&data[c]?data[c]:{});});COLLS.forEach(notify);}};
})();
try{navigator.storage&&navigator.storage.persist&&navigator.storage.persist();}catch(e){}

/* Foto's in IndexedDB */
const Photos=(()=>{
  let dbp=null;const urls={},pending={};
  const open=()=>dbp||(dbp=new Promise((res,rej)=>{const r=indexedDB.open("huidroutine",1);r.onupgradeneeded=()=>r.result.createObjectStore("photos");r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error);}));
  const tx=async(mode,fn)=>{const d=await open();return new Promise((res,rej)=>{const t=d.transaction("photos",mode);const st=t.objectStore("photos");const r=fn(st);t.oncomplete=()=>res(r&&r.result);t.onerror=()=>rej(t.error);});};
  const ok=id=>typeof id==="string"&&/^foto_[a-z0-9]+$/.test(id);
  return{
    put:async blob=>{const id="foto_"+Date.now().toString(36)+Math.random().toString(36).slice(2,6);await tx("readwrite",st=>st.put(blob,id));return id;},
    get:id=>tx("readonly",st=>st.get(id)),
    del:async id=>{if(!ok(id))return;await tx("readwrite",st=>st.delete(id));if(urls[id]){URL.revokeObjectURL(urls[id]);delete urls[id];}},
    all:async()=>{const d=await open();return new Promise((res,rej)=>{const out={};const t=d.transaction("photos","readonly");const r=t.objectStore("photos").openCursor();r.onsuccess=()=>{const c=r.result;if(c){out[c.key]=c.value;c.continue();}};t.oncomplete=()=>res(out);t.onerror=()=>rej(t.error);});},
    clear:()=>tx("readwrite",st=>st.clear()),
    putWithId:(id,blob)=>tx("readwrite",st=>st.put(blob,id)),
    src:(id,rerender)=>{
      if(!ok(id))return "";if(urls[id])return urls[id];
      if(!pending[id]){pending[id]=true;Photos.get(id).then(b=>{if(b){urls[id]=URL.createObjectURL(b);rerender&&rerender();}}).catch(()=>{});}
      return "";
    }
  };
})();

/* Bestand aan de gebruiker geven */
async function saveFile(name,blob){
  const file=typeof File==="function"?new File([blob],name,{type:blob.type}):null;
  const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download=name;document.body.appendChild(a);a.click();
  setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove();},4000);
  return file;
}

/* Weekelijkse promolijst (promos.json naast de app) */
state.localPromos=[];state.listItems=[];state.promoUpdated=null;state.promoListError=false;
const norm=s=>String(s||"").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g,"").replace(/[^a-z0-9]+/g," ").trim();
const toks=s=>norm(s).split(" ").filter(w=>w.length>2||/\d/.test(w));
function shopMatch(shop){const n=norm(shop);return shops().some(s=>{const m=norm(s);return m&&(n.includes(m)||m.includes(n));});}
function itemMatches(it,p){
  if(!p||p.active===false)return false;
  const pb=norm(p.brand),ib=norm(it.brand);
  if(!ib||!pb||!(pb===ib||pb.includes(ib)||ib.includes(pb)))return false;
  if(it.brandWide)return true;
  const a=new Set(toks(p.name)),b=new Set(toks(it.product));if(!a.size||!b.size)return false;
  let hit=0;a.forEach(w=>{if(b.has(w))hit++;});
  return hit/a.size>=0.6||hit/b.size>=0.8;
}
function mergePromos(){
  const hidden=new Set(ls.get("hiddenPromos")||[]);const out=[...state.localPromos];
  state.listItems.forEach(it=>{
    if(!it||typeof it!=="object"||!shopMatch(it.shop))return;
    state.products.forEach(p=>{
      if(!itemMatches(it,p))return;
      const id="lijst:"+String(it.id||norm(it.shop+" "+it.brand+" "+it.product).replace(/ /g,"-"))+":"+p.id;
      if(hidden.has(id))return;
      out.push({id,productId:p.id,shop:String(it.shop||""),title:String(it.title||""),
        promoPrice:typeof it.promoPrice==="number"?it.promoPrice:null,
        regularPrice:typeof it.regularPrice==="number"?it.regularPrice:(typeof p.price==="number"?p.price:null),
        validUntil:typeof it.validUntil==="string"?it.validUntil:null,url:safeUrl(it.url),source:"lijst",foundAt:state.promoUpdated});
    });
  });
  state.promos=out;
}
async function loadPromoList(){
  try{
    const r=await fetch("promos.json",{cache:"no-cache"});if(!r.ok)throw new Error(r.status);
    const j=await r.json();
    state.listItems=Array.isArray(j.items)?j.items:[];state.promoUpdated=typeof j.updated==="string"?j.updated:null;state.promoListError=false;
  }catch(e){state.promoListError=true;}
  render();
}
document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible")loadPromoList();});

/* Aandachtspunten voor de aanbevelingen */
const CONCERNS=["anti-aging","couperose / roodheid","puistjes","droge huid","vette huid","pigmentvlekken","gevoelige huid"];
function renderConcernChips(){
  const cur=new Set(concerns());
  $("concernChips").innerHTML=CONCERNS.map(c=>`<label><input type="checkbox" data-concern="${esc(c)}"${cur.has(c)?" checked":""}> ${esc(c)}</label>`).join("");
}
document.addEventListener("change",async e=>{
  const t=e.target;if(!t.dataset||t.dataset.concern==null)return;
  const cur=new Set(concerns());t.checked?cur.add(t.dataset.concern):cur.delete(t.dataset.concern);
  await saveSettings({skinConcerns:CONCERNS.filter(c=>cur.has(c))});
});
const _renderRecs=renderRecs;renderRecs=function(){_renderRecs();renderConcernChips();};

/* Welkom voor wie nog niets heeft */
const _renderChrome=renderChrome;renderChrome=function(){
  _renderChrome();
  if(state.loaded.p&&!state.products.length&&!$("exampleNote").innerHTML)
    $("exampleNote").innerHTML=`<div class="notice info"><span><strong>Welkom!</strong> Begin bij Producten: voeg toe wat je gebruikt. Zet ze daarna in je Schema, dan zie je hier elke dag je routine.</span><a class="btn sm" href="#producten">Naar producten</a></div>`;
};

/* Reservekopie */
const blobToDataUrl=b=>new Promise((res,rej)=>{const r=new FileReader();r.onload=()=>res(r.result);r.onerror=()=>rej(r.error);r.readAsDataURL(b);});
function showLastBackup(){const d=ls.get("lastBackup");$("lastBackup").textContent=d?"Laatste reservekopie: "+new Date(d).toLocaleDateString("nl-BE",{day:"numeric",month:"long",year:"numeric"})+".":"Nog geen reservekopie gemaakt.";}
showLastBackup();
$("exportBtn").onclick=async()=>{
  try{
    const photos={};const all=await Photos.all().catch(()=>({}));
    for(const [k,v] of Object.entries(all))photos[k]=await blobToDataUrl(v);
    const data={app:"mijn-huidroutine",version:1,exportedAt:new Date().toISOString(),collections:LocalDB.dump(),photos,hiddenPromos:ls.get("hiddenPromos")||[]};
    await saveFile("huidroutine-reservekopie-"+todayIso+".json",new Blob([JSON.stringify(data)],{type:"application/json"}));
    ls.set("lastBackup",new Date().toISOString());showLastBackup();
    setStatus("Reservekopie gemaakt. Bewaar het bestand op een veilige plek, bv. in je mail of in de cloud.");
  }catch(e){setStatus("De reservekopie kon niet gemaakt worden.","warn");}
};
let pendingImport=null;
$("importBtn").onclick=()=>{$("importFile").value="";$("importFile").click();};
$("importFile").onchange=async()=>{
  const f=$("importFile").files[0];if(!f)return;
  try{const j=JSON.parse(await f.text());if(j.app!=="mijn-huidroutine"||!j.collections)throw 0;pendingImport=j;
    const n=Object.keys(j.collections.products||{}).length;
    $("importConfirm").innerHTML=`<div class="notice warn" style="margin:12px 0 0"><span>Reservekopie van ${esc(new Date(j.exportedAt).toLocaleDateString("nl-BE",{day:"numeric",month:"long",year:"numeric"}))} met ${n} producten. Dit vervangt alles wat nu in de app staat.</span><span class="row"><button class="btn sm danger" id="importOk">Ja, terugzetten</button><button class="btn sm" id="importNo">Annuleren</button></span></div>`;
    $("importOk").onclick=doImport;$("importNo").onclick=()=>{pendingImport=null;$("importConfirm").innerHTML="";};
  }catch(e){setStatus("Dat bestand is geen reservekopie van deze app.","warn");}
};
async function doImport(){
  const j=pendingImport;if(!j)return;
  try{
    await Photos.clear().catch(()=>{});
    for(const [k,v] of Object.entries(j.photos||{})){if(/^foto_[a-z0-9]+$/.test(k)&&typeof v==="string"&&v.startsWith("data:image/")){const b=await (await fetch(v)).blob();await Photos.putWithId(k,b);}}
    ls.set("hiddenPromos",Array.isArray(j.hiddenPromos)?j.hiddenPromos:[]);
    LocalDB.restore(j.collections);
    pendingImport=null;$("importConfirm").innerHTML="";setStatus("Je reservekopie is teruggezet.");
  }catch(e){setStatus("Terugzetten is niet gelukt.","warn");}
}

/* Installeren */
let installEvt=null;
const standalone=window.matchMedia("(display-mode: standalone)").matches||navigator.standalone===true;
if(!standalone){
  const ios=/iphone|ipad|ipod/i.test(navigator.userAgent);
  if(ios){$("installPanel").hidden=false;$("installHelp").textContent="Tik in Safari onderaan op het deel-icoon (vierkant met pijl) en kies 'Zet op beginscherm'.";}
  window.addEventListener("beforeinstallprompt",e=>{e.preventDefault();installEvt=e;$("installPanel").hidden=false;$("installBtn").hidden=false;});
  $("installBtn").onclick=async()=>{if(!installEvt)return;installEvt.prompt();try{await installEvt.userChoice;}catch(e){}installEvt=null;$("installPanel").hidden=true;};
}
if("serviceWorker" in navigator&&location.protocol==="https:")navigator.serviceWorker.register("sw.js").catch(()=>{});

/* Foto bij een aankoop */
(function(){
  const css=document.createElement("style");
  css.textContent=`.thumb{flex:none;width:44px;height:44px;border-radius:8px;overflow:hidden;border:1px solid var(--line);padding:0;background:var(--sunk)}
.thumb img{width:100%;height:100%;object-fit:cover;display:block}
.addphoto{flex:none;width:44px;height:44px;border-radius:8px;border:1px dashed var(--line);background:transparent;color:var(--muted);font-size:.7rem;line-height:1.1;padding:2px}
.photoview{position:fixed;inset:0;z-index:50;background:rgb(0 0 0 / .85);display:grid;place-items:center;padding:16px}
.photoview img{max-width:100%;max-height:78vh;border-radius:10px}
.photoview .row{justify-content:center;margin-top:12px}`;
  document.head.appendChild(css);
  const inp=document.createElement("input");inp.type="file";inp.accept="image/*";inp.hidden=true;document.body.appendChild(inp);
  let target=null;
  inp.onchange=async()=>{
    const f=inp.files[0];const pu=state.purchases.find(x=>x.id===target);inp.value="";if(!f||!pu)return;
    try{const id=await Photos.put(await shrinkImage(f));const old=pu.photoId;
      await write(()=>db.collection("purchases").doc(pu.id).update({photoId:id}),"Foto opgeslagen.");
      if(old){try{await Photos.del(old);}catch(e){}}
    }catch(e){setStatus("De foto kon niet opgeslagen worden.","warn");}
  };
  function closeView(){const v=document.querySelector(".photoview");if(v)v.remove();}
  document.addEventListener("click",async e=>{
    const t=e.target.closest("button");if(!t)return;const d=t.dataset;
    if(d.addphoto){target=d.addphoto;inp.click();return;}
    if(d.viewphoto){
      const pu=state.purchases.find(x=>x.id===d.viewphoto);if(!pu)return;const src=Photos.src(pu.photoId);if(!src)return;
      closeView();const v=document.createElement("div");v.className="photoview";v.setAttribute("role","dialog");v.setAttribute("aria-label","Foto van de aankoop");
      v.innerHTML=`<div><img alt=""><div class="row"><button class="btn" data-photoclose="1">Sluiten</button><button class="btn" data-photoreplace="${esc(pu.id)}">Andere foto</button><button class="btn danger" data-photodel="${esc(pu.id)}">Foto verwijderen</button></div></div>`;
      v.querySelector("img").src=src;v.querySelector("img").alt="Foto van "+(pu.name||"de aankoop");
      v.addEventListener("click",ev=>{if(ev.target===v)closeView();});document.body.appendChild(v);return;
    }
    if(d.photoclose){closeView();return;}
    if(d.photoreplace){closeView();target=d.photoreplace;inp.click();return;}
    if(d.photodel){const pu=state.purchases.find(x=>x.id===d.photodel);closeView();if(!pu)return;
      await write(async()=>{await db.collection("purchases").doc(pu.id).update({photoId:null});if(pu.photoId){try{await Photos.del(pu.photoId);}catch(e){}}},"Foto verwijderd.");return;}
  });
  document.addEventListener("keydown",e=>{if(e.key==="Escape")closeView();});
})();
function purchPhoto(p){
  if(p.photoId){const src=Photos.src(p.photoId,renderSpending);
    return `<button class="thumb" data-viewphoto="${esc(p.id)}" aria-label="Foto bekijken">${src?`<img src="${esc(src)}" alt="">`:""}</button>`;}
  return `<button class="addphoto" data-addphoto="${esc(p.id)}" aria-label="Foto toevoegen">+ foto</button>`;
}

/* Product toevoegen via de streepjescode (foto of cijfers) + Open Beauty Facts */
(function(){
  const box=document.createElement("div");
  box.className="panel";box.style.cssText="background:var(--accent-soft);border:0;margin-bottom:14px;padding:12px";
  box.innerHTML=`<div class="small" style="font-weight:600;margin-bottom:6px">Snel invullen met de streepjescode</div>
    <div class="row"><label class="btn sm primary" style="cursor:pointer">Foto van de streepjescode<input type="file" accept="image/*" capture="environment" id="bcPhoto" hidden></label>
    <form class="row" id="bcForm" style="flex:1;min-width:200px"><label class="f" style="flex:1;min-width:120px"><input id="bcCode" inputmode="numeric" placeholder="of typ de cijfers" aria-label="Streepjescode"></label><button class="btn sm" type="submit">Zoeken</button></form></div>
    <div class="small" id="bcMsg" style="margin-top:6px"></div>`;
  const form=$("prodFormEl");form.insertBefore(box,form.querySelector(".grid2"));
  const msg=t=>{$("bcMsg").textContent=t;};
  const _open=openProdForm;openProdForm=function(p){_open(p);box.hidden=!!p;msg("");$("bcCode").value="";};
  const CATMAP=[[/reinig|cleans|wash|demaquil|make-up-remov|micellar/,"reiniger"],[/zon|sun|spf/,"spf"],[/mask/,"masker"],[/serum/,"serum"],[/oog|eye/,"oog"],[/toner|tonic|lotion-tonique/,"toner"],[/essence/,"essence"],[/peel|exfol|scrub/,"exfoliant"],[/olie|oil/,"olie"],[/lip/,"lip"],[/creme|cream|moistur|hydrat/,"creme"]];
  async function lookup(code){
    code=String(code).replace(/\D/g,"");if(code.length<8){msg("Dat lijkt geen volledige streepjescode.");return;}
    msg("Zoeken naar "+code+"…");
    try{
      const r=await fetch("https://world.openbeautyfacts.org/api/v2/product/"+code+".json?fields=product_name,product_name_nl,brands,quantity,categories_tags");
      const j=await r.json();
      if(j.status!==1||!j.product){msg("Product "+code+" staat niet in de productdatabank. Vul de naam en het merk zelf in.");$("pf-notes").value=$("pf-notes").value||("Streepjescode "+code);return;}
      const p=j.product;const brand=String(p.brands||"").split(",")[0].trim();
      let name=String(p.product_name_nl||p.product_name||"").trim();
      if(brand&&name.toLowerCase().startsWith(brand.toLowerCase()))name=name.slice(brand.length).trim();
      if(name)$("pf-name").value=name;if(brand)$("pf-brand").value=brand;
      const tags=(p.categories_tags||[]).join(" ").toLowerCase()+" "+name.toLowerCase();
      const hit=CATMAP.find(([re])=>re.test(tags));if(hit)$("pf-cat").value=hit[1];
      if(p.quantity&&!$("pf-notes").value)$("pf-notes").value=String(p.quantity);
      msg(name?"Gevonden. Kijk de gegevens na en vul aan wat ontbreekt.":"Gevonden, maar zonder naam. Vul de naam zelf in.");
    }catch(e){msg("Opzoeken lukt niet. Ben je online?");}
  }
  $("bcForm").addEventListener("submit",e=>{e.preventDefault();lookup($("bcCode").value);});
  $("bcPhoto").onchange=async()=>{
    const f=$("bcPhoto").files[0];$("bcPhoto").value="";if(!f)return;
    if(!("BarcodeDetector" in window)){msg("Je gsm kan geen streepjescode uit een foto lezen. Typ de cijfers onder de streepjescode in het vakje.");return;}
    msg("Streepjescode lezen…");
    try{
      const det=new BarcodeDetector({formats:["ean_13","ean_8","upc_a","upc_e","code_128"]});
      const codes=await det.detect(await createImageBitmap(f));
      if(!codes.length){msg("Geen streepjescode gevonden. Neem de foto van dichterbij en scherp, of typ de cijfers.");return;}
      $("bcCode").value=codes[0].rawValue;await lookup(codes[0].rawValue);
    }catch(e){msg("De foto kon niet gelezen worden. Typ de cijfers onder de streepjescode.");}
  };
})();
