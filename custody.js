"use strict";
const $ = id => document.getElementById(id);
const token = location.hash.slice(1);
history.replaceState(null,"",location.pathname);
const pilot=document.documentElement.dataset.pilot==="local";
let actor, expiry;
let session, timer, epoch=0;
const dialog=document.querySelector("dialog");
const node=(tag,text="",className="")=>{
  const el=document.createElement(tag); el.textContent=text; el.className=className; return el;
};
function button(label,style,fn){
  const el=node("button",label,style); el.onclick=fn; return el;
}
async function call(op,fields={}){
  const response=await fetch("/api/"+op,{method:"POST",headers:{
    Authorization:"Bearer "+token,"Content-Type":"application/json"},
    body:JSON.stringify({session,...fields}),signal:AbortSignal.timeout(60000)});
  if(!response.ok) throw new Error(response.status===409?"changed":"closed");
  return response.json();
}
function reset(){
  if(pilot)document.querySelector("h1").textContent="Bandeja de conocimiento";
  epoch++;
  if(dialog.open) dialog.close();
  $("content").replaceChildren();
  $("question").textContent=$("effect").textContent=$("notice").textContent="";
  $("confirm").onclick=null;
  $("subtitle").textContent="";
  $("reload").hidden=true;
}
function status(text,style=""){
  $("status").className="state dot "+style;
  $("status").textContent=text;
}
function stop(error){
  reset();
  status("Revisión detenida","amber");
  const changed=error.message==="changed";
  $("notice").textContent=changed?"La propuesta cambió. Consulta la versión vigente y vuelve a revisarla.":
    "No se pudo verificar el acceso o el resultado. Consulta el estado antes de volver a decidir.";
  $("reload").hidden=!session;
  $("actor").textContent="Verificación pendiente";
  clearTimeout(timer);
}
async function credential({create,options}){
  if(!window.PublicKeyCredential || !PublicKeyCredential.parseRequestOptionsFromJSON)
    throw new Error("unsupported");
  const publicKey=create?PublicKeyCredential.parseCreationOptionsFromJSON(options):
    PublicKeyCredential.parseRequestOptionsFromJSON(options);
  const proof=await navigator.credentials[create?"create":"get"]({publicKey});
  return proof.toJSON();
}
function login(){
  reset();
  status("Acceso protegido");
  const panel=node("article","","intro");
  panel.append(node("h2","Identifícate como custodio"),node("p",
    "Usa la clave de acceso de tu dispositivo. Si es tu primera sesión autorizada, podrás registrarla aquí.","sub"));
  const enter=button("Continuar con clave de acceso","primary",async()=>{
    enter.disabled=true;
    try{
      const response=await credential(await call("login"));
      session=(await call("authenticate",{response})).session;
      await refresh();
    }catch(error){
      enter.disabled=false;
      $("notice").textContent=error.message==="unsupported"?"Usa un navegador actualizado con soporte para claves de acceso.":
        "No se completó el acceso. Comprueba tu clave o solicita una sesión nueva.";
    }
  });
  panel.append(enter); $("content").append(panel);
}
function details(label,body){
  const el=node("details"); el.append(node("summary",label),node("pre",body));return el;
}
function block(label,text,after=false){
  const el=node("div","","block"+(after?" after":""));
  el.append(node("div",label,"label"),node("pre",text||"∅"));return el;
}
function card(key,a,b,index){
  const changed=a!==b;
  const box=node("article"),title=node("div","","title"),info=node("div","","text");
  const icon=node("span","","icon");
  icon.innerHTML='<svg fill="none" stroke="currentColor" stroke-width="1.7" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3h10l4 4v14H5zM14 3v6h5M8 13h8M8 17h6"/></svg>';
  info.append(node("h2",index?"Coordinación":key.split("/").pop().replace(/\.md$/,"")),node("div",key,"path"));
  title.append(icon,info,node("span",changed?"Modificada":"Sin cambios",changed?"badge green":"badge"));
  box.append(title);
  if(changed){
    const old=a.split("\n"),next=b.split("\n");
    let start=0,end=0;
    while(start<Math.min(old.length,next.length)&&old[start]===next[start])start++;
    while(end<Math.min(old.length,next.length)-start && old.at(-end-1)===next.at(-end-1))end++;
    const visible=lines=>lines.slice(Math.max(start-1,0),lines.length-end+Math.min(1,end)).join("\n");
    box.append(block("Antes",visible(old)),block("Después",visible(next),true),
      details("Texto completo anterior",a),details("Texto completo propuesto",b));
  }else box.append(details("Ver texto completo",a));
  return box;
}
function ask(view,action){
  const yes=action==="approve";
  $("question").textContent=yes?"¿Autorizar la indexación?":"¿Rechazar la indexación?";
  $("effect").textContent=Object.keys(view.after).map(x=>x.split("/").pop()).join(" y ")+
    " · Revisión "+view.head.slice(0,12)+". "+(yes?"Ambos textos se activarán juntos en el Brain.":
    "El guardián seguirá sin poder usar este conjunto hasta que se corrija.")+" Git y las normas quedan intactos.";
  $("confirm").className=yes?"primary":"danger";
  $("confirm").textContent=pilot?(yes?"Confirmar actualización":"Confirmar rechazo"):yes?"Autorizar con clave de acceso":"Rechazar con clave de acceso";
  $("confirm").onclick=async()=>{
    dialog.close();
    reset();
    const id=epoch;
    status("Verificando decisión…");
    const target={action,key:view.key};
    try{
      const challenge=await call("start",target);
      const response=pilot?challenge.nonce:await credential(challenge);
      if(epoch!==id)return;
      await call("decide",{...target,response});
      if(epoch!==id)return;
      status("Decisión registrada · Verificando lectura…");
      await refresh(action);
    }catch(e){
      if(epoch===id)stop(e.name==="NotAllowedError"?new Error("cancelled"):e);
      if(e.name==="NotAllowedError"&&$("status").textContent==="Revisión detenida")
        $("notice").textContent="Autenticación cancelada. Consulta el estado para volver a revisar.";
    }
  };
  dialog.showModal(); $("cancel").focus();
}
let returnTo;
function intake(v){
  const kinds={item:"Ficha",evidence:"Evidencia",link:"Relación",reference:"Referencia"};
  const labels={pending:"Pendiente",approve:"Aprobada",reject:"Rechazada",reference:"Ya incorporada"};
  const byId=new Map(v.rows.map(r=>[r.id,r]));
  const heading=document.querySelector("h1"),content=$("content");
  const pending=v.rows.filter(r=>r.state==="pending").length;
  const title=r=>r.id+" · "+r.title;
  const progress=(kind,label)=>{
    const rows=v.rows.filter(r=>r.kind===kind);
    return label+" "+rows.filter(r=>r.state!=="pending").length+"/"+rows.length;
  };
  heading.tabIndex=-1;
  function showList(focus){
    content.replaceChildren();
    heading.textContent="Bandeja de conocimiento";
    status(pending?pending+" pendientes":"Revisión completa",pending?"amber":"green");
    $("subtitle").textContent=v.scope+"　·　"+[progress("item","Fichas"),progress("evidence","Evidencias"),
      progress("link","Relaciones")].join("　");
    for(const [question,ids] of v.groups){
      const section=node("article","","inbox intake");
      section.append(node("h2",question));
      if(!content.childElementCount)section.append(node("p",
        "Decide sobre cada elemento por separado. El índice y las normas quedan intactos.","sub"));
      for(const id of ids.split(" ")){
        const r=byId.get(id),row=node("div","","row entry");
        const info=node("div","","entryText");
        info.append(node("span",kinds[r.kind]+" · "+id,"label"),node("b",r.title));
        const open=button(r.state==="pending"?"Revisar →":"Consultar","",()=>detail(r));
        open.id="entry-"+id;
        open.setAttribute("aria-label",open.textContent+" "+title(r));
        row.append(info,node("span",r.missing.length && r.state==="pending"?"Con dependencias":labels[r.state],
          "badge "+(r.state==="pending"?"amber":r.state==="approve"?"green":"")),open);
        section.append(node("hr"),row);
      }
      content.append(section);
    }
    if(focus)$("entry-"+focus)?.focus();
  }
  function detail(r){
    heading.textContent=title(r);
    $("subtitle").textContent=kinds[r.kind]+" · "+v.scope;
    status(labels[r.state],r.state==="pending"?"amber":"");
    content.replaceChildren(button("← Volver a la bandeja","back",()=>showList(r.id)));
    const panel=node("article","","inbox intake");
    panel.append(node("h2",r.kind==="link"?"Fundamento del vínculo":"Interpretación y límites"),
      node("p",r.note),node("p","Fuente · "+v.base.slice(0,12)+"　/　Revisión · "+v.key.slice(0,12),"helper"));
    for(const c of r.citations){
      panel.append(block(c.path+" · líneas "+c.lines,c.text));
    }
    panel.append(details("Revisiones y huellas completas",[
      "Fuente "+v.base,"Propuesta "+v.key,...r.citations.map(c=>c.path+" · "+c.lines+" · "+c.sha)].join("\n")));
    if(r.requires.length){
      panel.append(node("h3","Referencias y dependencias"));
      for(const k of r.requires){
        const d=byId.get(k);
        panel.append(details(title(d)+" · "+labels[d.state],d.note+"\n\n"+d.citations.map(c=>c.text).join("\n")));
      }
    }
    if(r.state==="pending"){
      panel.append(node("hr"),node("p","Solo se registra tu decisión para la incorporación. No se publica en el índice ni se crea una norma."));
      const actions=node("div","","row");
      if(r.missing.length)panel.append(node("p","Para aprobar, faltan respaldos aprobados · "+r.missing.join(", ")+". Revisa su estado en la bandeja.","notice"));
      else actions.append(button("Aprobar solo esta "+kinds[r.kind].toLowerCase(),"primary",()=>confirmOne(r,"approve")));
      actions.append(button("Rechazar propuesta","danger",()=>confirmOne(r,"reject")));
      panel.append(actions);
    }else panel.append(node("p",r.kind==="reference"?"Referencia existente de solo lectura.":"Decisión registrada para esta revisión.","receipt"));
    content.append(panel);
    heading.focus();
  }
  function confirmOne(r,action){
    const yes=action==="approve";
    $("question").textContent=(yes?"¿Aprobar ":"¿Rechazar ")+title(r)+"?";
    $("effect").textContent=v.scope+" · "+v.key.slice(0,12)+". Se registrará solo esta decisión. No se podrá editar en esta versión. El índice y las normas quedan intactos.";
    $("confirm").textContent=yes?"Confirmar aprobación":"Confirmar rechazo";
    $("confirm").className=yes?"primary":"danger";
    $("confirm").onclick=async()=>{
      returnTo=r.id;
      reset();clearTimeout(timer);
      const id=epoch,target={key:v.key,item:r.id,action};
      status("Verificando decisión…");
      try{
        const challenge=await call("start",target);
        if(id!==epoch)return;
        await call("decide",{...target,response:challenge.nonce});
        if(id===epoch)await refresh();
      }catch(e){if(id===epoch)stop(e)}
    };
    dialog.showModal();$("cancel").focus();
  }
  showList(returnTo);
  if(returnTo){
    const r=byId.get(returnTo);
    if(r)$("notice").textContent=title(r)+" · "+labels[r.state];
    returnTo=null;
  }
}

function display(v,action){
  $("actor").textContent=pilot?"Piloto local · "+actor:"Custodio · Sesión verificada";
  $("test").textContent=v.trial?"Ensayo · Sin efectos reales":"";
  if(v.groups)return intake(v);
  const keys=Object.keys(v.after);
  const count=keys.filter(k=>v.before[k]!==v.after[k]).length;
  const pending=v.status==="pending";
  const states={
    current:[action==="approve"?"Autorizada y activa":"Sin cambios pendientes","Lectura verificada. El guardián puede usar ambas fuentes.","green"],
    pending:["Pendiente",(count===1?"Cambia 1":"Cambian "+count)+" de 2 fuentes. Revisa el contenido que recibirá el guardián de Arquitectura.","amber"],
    rejected:["Indexación rechazada","El guardián se abstiene. El operador debe preparar una corrección.","amber"],
    outdated:["Revisión necesaria","La propuesta no está vigente. Solicita una nueva preparación.","amber"],
    unverified:["Lectura pendiente","No se ha podido verificar la lectura. Contacta con el operador.","amber"]
  };
  const [title,text,color]=states[v.status];
  status(title,color); $("subtitle").textContent=text;
  if(pilot){
    const heading=document.querySelector("h1");
    heading.tabIndex=-1;
    heading.textContent="Bandeja de conocimiento";
    const panel=node("article","","inbox");
    const changed=keys.filter(k=>v.before[k]!==v.after[k]).map(k=>k.split("/").pop());
    const row=node("div","","title"),info=node("div","","text");
    info.append(node("h2","Índice de Arquitectura"),node("p",pending?
      changed.join(" · ")+" · "+count+" de 2 fuentes con cambios":text,"sub"));
    row.append(node("span","▤","icon"),info);
    panel.append(row);
    if(pending){
      status("1 pendiente","amber");
      $("subtitle").textContent="Revisa las propuestas antes de incorporarlas al índice del Brain.";
      const open=button("Revisar propuesta →","primary",()=>{
        panel.remove();
        heading.textContent="Actualización de Arquitectura";
        $("subtitle").textContent=text;
        $("content").append(button("← Volver a la bandeja","back",()=>refresh()));
        renderPair();
        heading.focus();
      });
      row.append(open);
      panel.append(node("hr"),node("p","El guardián espera tu decisión. Git y las normas quedan intactos."));
    }else{
      $("subtitle").textContent=v.status==="current"||v.status==="rejected"?"0 pendientes":"";
      row.append(button("Consultar estado","",()=>refresh()));
    }
    $("content").append(panel);
    heading.focus();
    return;
  }
  renderPair();
  function renderPair(){
  const grid=node("div","","grid"),list=node("section"),side=node("aside");
  keys.forEach((k,i)=>list.append(card(k,v.before[k],v.after[k],i)));
  side.append(node("h2",pending?"Decisión del custodio":"Estado del índice"));
  const meta=node("dl");
  for(const [name,value] of [["Alcance","2 fuentes"],["Base",v.base],["Revisión",v.head]]){
    const row=node("div"),dd=node("dd");dd.append(node(name==="Alcance"?"span":"code",value.slice(0,10)));
    row.append(node("dt",name),dd);meta.append(row);
  }
  side.append(meta,details("Ver huellas completas","Base\n"+v.base+"\nRevisión\n"+v.head+"\nConjunto\n"+v.key),node("hr"));
  if(pending){
    side.append(node("p","Tu decisión afecta a las dos fuentes del índice. Git y las normas quedan intactos."),
      button(pilot?"Actualizar índice":"Autorizar indexación","primary",()=>ask(v,"approve")),
      button(pilot?"Rechazar propuesta":"Rechazar indexación","danger",()=>ask(v,"reject")),node("p",pilot?"El rechazo se conserva para este contenido.":"Confirma con tu clave de acceso.","helper"));
  }else side.append(node("p",text),button("Consultar estado","",()=>refresh()));
  grid.append(list,side); $("content").append(grid);
  }
}
async function refresh(action){
  reset();clearTimeout(timer);
  const id=epoch;
  status("Comprobando fuentes…");
  try{
    const v=await call("view");
    if(id!==epoch)return;
    display(v,action);
    const monitor=async()=>{
      if(id!==epoch)return;
      try{
        await call("check");
        if(id===epoch)timer=setTimeout(monitor,6000);
      }catch(e){if(id===epoch)stop(e)}
    };
    timer=setTimeout(monitor,6000);
  }catch(e){if(id===epoch)stop(e)}
}
$("cancel").onclick=()=>dialog.close();
$("reload").onclick=()=>refresh();
window.addEventListener("pagehide",()=>{clearTimeout(timer);reset();session=null});
async function enterPilot(){
  document.title="SoDeLiC · Bandeja de conocimiento";
  document.querySelector(".crumb").textContent="Conocimiento　 /　 Bandeja";
  document.querySelector("h1").textContent="Bandeja de conocimiento";
  $("content").before(node("p","Identidad asignada por el operador. Sin verificación personal.","helper"));
  status("Abriendo sesión local…");
  try{
    const access=await call("redeem");
    session=access.session;
    actor=access.actor;
    expiry=setTimeout(()=>{
      session=null;
      stop(new Error("closed"));
      $("notice").textContent="La sesión ha caducado. Solicita otra invitación.";
    },access.remaining*1000);
    await refresh();
  }catch(e){
    stop(e);
    $("notice").textContent="Invitación no disponible. Solicita otra al operador.";
  }
}
if(pilot)enterPilot();else login();
