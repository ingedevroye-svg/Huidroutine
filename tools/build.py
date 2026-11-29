#!/usr/bin/env python3
"""Zet de Claude-artifact 'Mijn huidroutine' om naar een losse PWA (index.html).
Gebruik: python3 tools/build.py src.html site/index.html"""
import sys, pathlib
src = pathlib.Path(sys.argv[1]).read_text(encoding="utf-8")
out = pathlib.Path(sys.argv[2])

def rep(old, new, count=1):
    global src
    n = src.count(old)
    if n != count:
        sys.exit(f"Verwacht {count}x, gevonden {n}x: {old[:90]!r}")
    src = src.replace(old, new)

# ---- head ----
head_end = src.index("<title>Mijn huidroutine</title>")
src = src[head_end:]
rep('<meta name="claude:viewport-fit-sides" content="cover">\n', "")
HEAD = """<!doctype html>
<html lang="nl-BE"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#1E6B66">
<meta name="description" content="Je huidroutine, producten, promoties en boodschappen. Alles blijft op je eigen toestel.">
<link rel="manifest" href="manifest.webmanifest">
<link rel="icon" href="icons/icon-192.png" type="image/png">
<link rel="apple-touch-icon" href="icons/apple-touch-icon.png">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="Huidroutine">
<style>html{-webkit-text-size-adjust:100%}body{margin:0;padding:0;padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px)}img{max-width:100%}[hidden]{display:none!important}</style>
"""
src = HEAD + src
rep("</title>\n", "</title>\n</head><body>\n")

# ---- teksten ----
rep('<div class="row" style="margin-top:12px"><button class="btn" id="askClaudeBtn">',
    '<div class="row" style="margin-top:12px" hidden><button class="btn" id="askClaudeBtn">')
rep('<div class="small muted" id="recConcerns" style="margin:2px 0 10px"></div>',
    '<div class="small muted" style="margin:2px 0 6px">Waar wil je op letten?</div><div class="checks" id="concernChips" style="margin-bottom:10px"></div><div class="small muted" id="recConcerns" style="margin:2px 0 10px"></div>')
rep("Claude zoekt in deze winkels naar promoties op je producten.",
    "Elke week verschijnt er een promolijst. De app toont daaruit de promoties op jouw producten bij deze winkels. Merken die niet in de lijst staan, kun je zelf toevoegen.")
rep('m.source==="claude"?"gevonden door Claude":"zelf toegevoegd"',
    'm.source==="lijst"?"uit de weeklijst":"zelf toegevoegd"')
rep('const lc=state.settings&&state.settings.lastPromoCheck;', 'const lc=state.promoUpdated;')
rep('"Laatst gecontroleerd op "', '"Promolijst bijgewerkt op "')
rep('"Nog niet gecontroleerd door Claude."', '(state.promoListError?"De promolijst kon niet geladen worden. Ben je online?":"Er is nog geen promolijst. Die komt elke zondagavond.")')
rep('const DEFAULT_SHOPS=["Kruidvat","Di","Ici Paris XL","Delhaize","Farmaline","Newpharma","Apotheek"];',
    'const DEFAULT_SHOPS=["Maison Charlotte","Douglas","Sephora","Kruidvat","Di","Ici Paris XL","bol.com","me-shop.be","Belliza","Delizia","Kybeau","Skin-Lab","Parfuma","24pharma","Apotheek Biloba"];')
rep('await write(()=>db.doc("settings/main").set(body),"Winkels bijgewerkt.");',
    'await write(()=>db.doc("settings/main").set(body),"Opgeslagen.");')

rep("Je oogpatches gebruik je wekelijks. Een lichte oogcrème met peptiden of cafeïne kan dat dagelijks aanvullen.",
    "Een lichte oogcrème met peptiden of cafeïne kan je routine aanvullen.")

# ---- foto bij aankopen ----
rep('<label class="f">Datum<input id="uf-date" type="date"></label>',
    '<label class="f">Datum<input id="uf-date" type="date"></label>\n          <label class="f">Foto van de aankoop (optioneel)<input id="uf-photo" type="file" accept="image/*"></label>')
rep('$("uf-date").value=todayIso;$("purchForm").hidden=false;', '$("uf-date").value=todayIso;$("uf-photo").value="";$("purchForm").hidden=false;')
rep('await write(()=>db.collection("purchases").add({productId:pid,name,',
    'let photoId=null;const pf=$("uf-photo").files[0];if(pf){try{photoId=await Photos.put(await shrinkImage(pf));}catch(err){setStatus("De foto kon niet opgeslagen worden.","warn");}}\n  await write(()=>db.collection("purchases").add({photoId,productId:pid,name,')
rep('<div style="min-width:0"><div class="pname">${esc(p.name)}</div><div class="small muted">${esc(p.shop||"")}</div></div>',
    '<div style="min-width:0;display:flex;gap:10px;align-items:center">${purchPhoto(p)}<div style="min-width:0"><div class="pname">${esc(p.name)}</div><div class="small muted">${esc(p.shop||"")}</div></div></div>')
rep('if(d.delpurch){await write(()=>db.collection("purchases").doc(d.delpurch).delete());return;}',
    'if(d.delpurch){const pu=state.purchases.find(x=>x.id===d.delpurch);await write(async()=>{if(pu&&pu.photoId){try{await Photos.del(pu.photoId);}catch(err){}}await db.collection("purchases").doc(d.delpurch).delete();});return;}')

# ---- extra panelen op Vandaag ----
rep('<button class="btn" id="icsBtn">Agenda-bestand downloaden</button></div></div>\n',
    '''<button class="btn" id="icsBtn">Agenda-bestand downloaden</button></div></div>
    <div class="panel" id="installPanel" hidden><div class="spread"><div><h3>Zet de app op je startscherm</h3><div class="small muted" id="installHelp">Dan open je hem als een gewone app, ook zonder internet.</div></div><button class="btn primary" id="installBtn" hidden>Installeren</button></div></div>
    <div class="panel"><div class="spread"><div><h3>Je gegevens</h3><div class="small muted">Alles wat je invult, blijft alleen op dit toestel. Niemand anders kan het zien. Maak af en toe een reservekopie, zeker voor je van gsm verandert of je browsergegevens wist.</div><div class="small muted" id="lastBackup"></div></div><div class="row"><button class="btn" id="exportBtn">Reservekopie maken</button><button class="btn" id="importBtn">Reservekopie terugzetten</button></div></div><input type="file" id="importFile" accept="application/json,.json" hidden><div id="importConfirm"></div></div>
''')

# ---- foto's ----
rep('''    if(f){const assets=await window.claude?.use?.("assets");
      if(!assets){setStatus("Foto's opslaan lukt niet in deze weergave. Je notitie wordt wel bewaard.","warn");}
      else{try{const r=await assets.upload(await shrinkImage(f));photoId=r.id;}catch(err){setStatus(err&&err.code==="too_large"?"Die foto is te groot. Probeer een kleinere.":"De foto kon niet opgeslagen worden. Je notitie wordt wel bewaard.","warn");}}}''',
    '''    if(f){try{photoId=await Photos.put(await shrinkImage(f));}catch(err){setStatus("De foto kon niet opgeslagen worden. Je notitie wordt wel bewaard.","warn");}}''')
rep('const src=typeof e.photoId==="string"&&/^[0-9a-f]{32}$/.test(e.photoId)?"/_blob/"+e.photoId:"";',
    'const src=Photos.src(e.photoId,renderDiary);')
rep('if(en&&en.photoId){const a=await window.claude?.use?.("assets");try{await a?.delete(en.photoId);}catch(err){}}',
    'if(en&&en.photoId){try{await Photos.del(en.photoId);}catch(err){}}')

# ---- downloads ----
rep('''  const dl=await window.claude?.use?.("downloads");
  if(!dl){setStatus("Downloaden lukt niet in deze weergave. Vraag Claude in je project om het agenda-bestand.","warn");return;}
  try{await dl.save({filename:"huidroutine-herinneringen.ics",data:new Blob([buildIcs()],{type:"text/calendar"})});''',
    '''  try{await saveFile("huidroutine-herinneringen.ics",new Blob([buildIcs()],{type:"text/calendar"}));''')

# ---- promoties: lokale + weeklijst ----
rep('function render(){renderToday();', 'function render(){mergePromos();renderToday();')
rep('db.collection("promos").onSnapshot(s=>{state.promos=map(s);',
    'db.collection("promos").onSnapshot(s=>{state.localPromos=map(s);')
rep('if(d.delpromo){await write(()=>db.collection("promos").doc(d.delpromo).delete(),"Promo verwijderd.");return;}',
    'if(d.delpromo){if(d.delpromo.startsWith("lijst:")){const h=new Set(ls.get("hiddenPromos")||[]);h.add(d.delpromo);ls.set("hiddenPromos",[...h]);render();return;}await write(()=>db.collection("promos").doc(d.delpromo).delete(),"Promo verwijderd.");return;}')

# ---- opslag ----
rep('''  db=await window.claude?.use?.("db");
  if(!db){clearTimeout(timer);setStatus("De gegevensopslag is niet beschikbaar in deze weergave. Open de app op claude.ai terwijl je aangemeld bent.","warn");return;}''',
    '''  db=LocalDB;loadPromoList();''')

# ---- eigen code invoegen vlak voor de afsluiting van de hoofd-IIFE ----
EXTRA = pathlib.Path(__file__).with_name("standalone.js").read_text(encoding="utf-8")
rep("/* ---------- data ---------- */\nrender();", EXTRA + "\n/* ---------- data ---------- */\nrender();")

out.parent.mkdir(parents=True, exist_ok=True)
out.write_text(src, encoding="utf-8")
print("OK", out, len(src), "bytes")
