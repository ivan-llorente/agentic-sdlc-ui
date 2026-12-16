"use strict";
const el = id => document.getElementById(id);
const token = location.hash.slice(1) || sessionStorage.getItem("review");
if (location.hash) {
  history.replaceState(null, "", "/");
  sessionStorage.setItem("review", token);
}
let state = "confirmed", selected, records = [], request = 0;
const labels = {MD:"Microdecisión", ADR:"Arquitectura", PDR:"Producto"};
const actions = {
  confirmed: ["Confirmar", "La decisión estará disponible para consultas en este proyecto. Confirmarla no crea una norma."],
  dismissed: ["Descartar", "La propuesta saldrá de la bandeja y quedará fuera de las consultas."],
  withdrawn: ["Retirar", "La decisión dejará de aparecer en futuras consultas. El historial local se conserva."]
};
async function api(path, data, version = 1) {
  const res = await fetch("/v" + version + "/" + path, {
    method: data ? "POST" : "GET",
    headers: {Authorization:"Bearer " + token, "Content-Type":"application/json"},
    body: data ? JSON.stringify(data) : undefined
  });
  if (res.status === 401) throw Error("Abre el enlace de revisión que muestra el servidor local.");
  if (res.status === 404) throw Error("El registro ya no está disponible. Actualiza la vista.");
  if (res.status === 400 && version === 2) throw Error("Revisa los identificadores, las propiedades y los tipos admitidos por el catálogo.");
  if (res.status === 409) throw Error("Esta revisión ya cambió. Cancela y actualiza la lista.");
  if (!res.ok) throw Error("No se pudo completar la operación. Revisa los datos y la conexión.");
  const result = await res.json();
  if (result.schema !== version || (el("project").textContent && result.project !== el("project").textContent))
    throw Error("El proyecto o la versión del servicio han cambiado. Vuelve a abrir la sesión.");
  return result;
}
function node(tag, text) {
  const n = document.createElement(tag);
  n.textContent = text;
  return n;
}
function render() {
  const list = el("list"), detail = el("detail");
  list.replaceChildren();
  detail.replaceChildren();
  const item = records.find(r => r.id === selected) || records[0];
  if (!item) {
    const filtered = el("query").value.trim();
    detail.append(node("h2", filtered ? "Sin coincidencias" :
      state === "pending" ? "Bandeja al día" : "Aún no hay decisiones confirmadas"),
      node("p", filtered ? "Prueba con otros términos." :
      "Crea una propuesta y revísala antes de compartirla como contexto."));
    return;
  }
  selected = item.id;
  for (const r of records) {
    const button = node("button", "");
    button.setAttribute("aria-current", String(r.id === selected));
    button.append(node("span", labels[r.kind] + " · " + r.changed.slice(0,10)), node("b", r.title));
    button.onclick = () => { selected = r.id; render(); detail.focus(); };
    list.append(button);
  }
  detail.append(node("span", labels[item.kind] + " / " + (state === "pending" ? "Por revisar" : "Confirmada")),
    node("h2", item.title), node("p", item.body), node("h3", "Fuente declarada"),
    node("p", item.source), node("span", item.id + " · rev. " + item.revision),
    node("span", "Origen " + item.channel + " · " + new Date(item.changed).toLocaleString("es")));
  const footer = node("footer", "");
  for (const target of state === "pending" ? ["dismissed", "confirmed"] : ["withdrawn"]) {
    const button = node("button", actions[target][0]);
    if (target === "confirmed") button.className = "primary";
    button.onclick = () => review(item, target);
    footer.append(button);
  }
  detail.append(footer);
}
async function load(message = "") {
  const exploring = state === "knowledge";
  document.querySelector("h1").textContent = exploring ? "Conocimiento del proyecto" : "Memoria de decisiones";
  document.querySelector(".heading p").textContent = exploring ?
    "Define conceptos y sigue los vínculos entre fichas y decisiones." :
    "Recupera el motivo de un cambio y consulta su fuente.";
  el("decisions").hidden = exploring;
  el("explorer").hidden = !exploring;
  el("create").hidden = exploring;
  el("knowledge").setAttribute("aria-pressed", String(exploring));
  if (exploring) {
    records = [];
    el("list").replaceChildren();
    el("detail").replaceChildren();
    for (const id of ["confirmed", "pending"]) el(id).setAttribute("aria-pressed", "false");
    return explore(message, selected);
  }
  for (const id of ["directory","inspector","catalogBar"]) el(id).replaceChildren();
  const seq = ++request;
  el("list").replaceChildren();
  el("detail").replaceChildren();
  el("status").className = "";
  el("status").textContent = "Consultando…";
  for (const id of ["confirmed", "pending"]) el(id).setAttribute("aria-pressed", String(state === id));
  try {
    const params = new URLSearchParams({state, q: el("query").value});
    const result = await api("decisions?" + params);
    if (seq !== request) return;
    records = result.items;
    el("project").textContent = result.project;
    el("create").disabled = false;
    el("status").textContent = message || (records.length + (records.length === 1 ? " resultado" : " resultados"));
    render();
  } catch (e) {
    if (seq !== request) return;
    el("create").disabled = true;
    el("status").className = "error";
    el("status").textContent = message + " " + e.message;
  }
}
function change(next, message, id) {
  state = next;
  selected = id;
  el("query").value = "";
  load(message);
}
function openForm(id, submit) {
  const dialog = el(id), form = dialog.querySelector("form");
  const error = form.querySelector(".error");
  error.textContent = "";
  const buttons = form.querySelectorAll("button");
  buttons[0].onclick = () => dialog.close();
  dialog.oncancel = e => { if (buttons[1].disabled) e.preventDefault(); };
  form.onsubmit = async e => {
    e.preventDefault();
    buttons.forEach(b => b.disabled = true);
    try {
      await submit(form);
      form.reset();
      dialog.close();
    } catch (err) {
      error.textContent = err.message;
    } finally {
      buttons.forEach(b => b.disabled = false);
    }
  };
  dialog.showModal();
}
function review(item, target) {
  el("action").textContent = actions[target][0] + " decisión";
  el("subject").textContent = item.title + " · rev. " + item.revision;
  el("effect").textContent = actions[target][1];
  el("accept").textContent = actions[target][0];
  openForm("review", async () => {
    await api("review", {id:item.id, revision:item.revision, state:target});
    change(target === "confirmed" ? target : state, "Revisión guardada.", item.id);
  });
}
el("create").onclick = () => openForm("compose", async form => {
  const result = await api("decisions", Object.fromEntries(new FormData(form)));
  change("pending", "Propuesta pendiente de revisión.", result.id);
});
for (const id of ["confirmed","pending","knowledge"]) el(id).onclick = () => change(id);
el("query").oninput = () => load();
el("refresh").onclick = () => load();
load();
