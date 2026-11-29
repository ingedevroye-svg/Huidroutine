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
  try{const j=JSON.parse(await f.text());
    if(j.app==="mijn-huidroutine"&&j.kind==="aanvulling"){showAddition(j);return;}
    if(j.app!=="mijn-huidroutine"||!j.collections)throw 0;pendingImport=j;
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


/* Aanvulling: voegt items toe (bv. aankopen die Claude klaarzette) zonder iets te wissen */
const ADD_COLLS=["products","steps","promos","treatments","purchases","shopping","empties"];
function showAddition(j){
  const add=j.add&&typeof j.add==="object"?j.add:{};const rem=j.remove&&typeof j.remove==="object"?j.remove:{};
  const lines=[];
  ADD_COLLS.forEach(c=>{const docs=add[c]&&typeof add[c]==="object"?add[c]:{};Object.values(docs).forEach(d=>{if(d&&typeof d==="object")lines.push((c==="purchases"?"Aankoop: ":c==="products"?"Product: ":c==="shopping"?"Boodschappen: ":"")+(d.name||d.type||"")+(typeof d.price==="number"?" ("+eur(d.price)+")":""));});});
  const nrem=ADD_COLLS.reduce((a,c)=>a+(Array.isArray(rem[c])?rem[c].length:0),0);
  $("importConfirm").innerHTML=`<div class="notice info" style="margin:12px 0 0"><span><strong>${esc(j.label||"Aanvulling")}</strong><br>${lines.map(esc).join("<br>")}${nrem?`<br><span class="small">${esc(j.removeLabel||nrem+" item(s) worden van je lijst gehaald.")}</span>`:""}<br><span class="small">Je andere gegevens blijven gewoon staan.</span></span><span class="row"><button class="btn sm primary" id="addOk">Toevoegen</button><button class="btn sm" id="addNo">Annuleren</button></span></div>`;
  $("addNo").onclick=()=>{$("importConfirm").innerHTML="";};
  $("addOk").onclick=async()=>{
    await write(async()=>{
      for(const c of ADD_COLLS){
        const docs=add[c]&&typeof add[c]==="object"?add[c]:{};
        for(const [id,d] of Object.entries(docs)){if(/^[A-Za-z0-9_\-]{1,80}$/.test(id)&&d&&typeof d==="object")await db.collection(c).doc(id).set(d);}
        for(const id of (Array.isArray(rem[c])?rem[c]:[])){if(typeof id==="string")await db.collection(c).doc(id).delete();}
      }
    },"Toegevoegd.");
    $("importConfirm").innerHTML="";
  };
}
