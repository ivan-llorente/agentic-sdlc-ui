"use strict";
const el = id => document.getElementById(id);
const token = location.hash.slice(1) || sessionStorage.getItem("review");
if (location.hash) {
  history.replaceState(null, "", "/");
  sessionStorage.setItem("review", token);
}
let state = "confirmed", selected, inspectedDecision, records = [], request = 0;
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
  if (res.status === 403) throw Object.assign(Error("Acceso denegado."), {status:403});
  if (res.status === 401) throw Object.assign(Error("Abre el enlace de revisión que muestra el servidor local."), {status:res.status});
  if (res.status === 404) throw Object.assign(Error("El registro ya no está disponible. Actualiza la vista."), {status:res.status});
  if (res.status === 400 && version === 2) throw Error("Revisa los identificadores, las propiedades y los tipos admitidos por el catálogo.");
  if (res.status === 409) throw Object.assign(Error("Esta revisión ya cambió. Cancela y actualiza la lista."), {status:res.status});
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
  const item = selected ? records.find(r => r.id === selected) : records[0];
  if (selected && !item) {
    detail.append(node("h2", "La decisión ya no está disponible en esta lista."),
      button("Volver a la lista", () => change(state)));
    detail.focus();
    return;
  }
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
    button.append(node("span", labels[r.kind] + " · " + r.changed.slice(0,10)), node("b", r.title), node("span", r.id));
    button.onclick = () => { selected = r.id; render(); detail.focus(); };
    list.append(button);
  }
  detail.append(node("span", labels[item.kind] + " / " + (state === "pending" ? "Por revisar" : "Confirmada")),
    node("h2", item.title), node("p", item.body), node("h3", "Fuente declarada"),
    node("p", item.source), node("span", item.id + " · rev. " + item.revision),
    node("span", "Origen " + item.channel + " · " + new Date(item.changed).toLocaleString("es")));
  const footer = node("footer", "");
  if (state === "confirmed")
    footer.append(button("Ver vínculos", () => change("knowledge", "", item.id)));
  for (const target of state === "pending" ? ["dismissed", "confirmed"] : ["withdrawn"]) {
    const button = node("button", actions[target][0]);
    if (target === "confirmed") button.className = "primary";
    button.onclick = () => review(item, target);
    footer.append(button);
  }
  detail.append(footer);
}
async function load(message = "", focus = false) {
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
    if (focus) el("detail").focus();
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
  load(message, Boolean(id));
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
    if (buttons[1].disabled) return;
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
    change(target === "confirmed" ? target : state, "Revisión guardada.", target === "confirmed" ? item.id : null);
  });
}
el("create").onclick = () => openForm("compose", async form => {
  const body = Object.fromEntries(new FormData(form));
  // Persist only the operation key and fingerprint in this tab, never the draft.
  const bytes = new TextEncoder().encode(JSON.stringify(body));
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  const slot = "proposal:" + el("project").textContent + ":" + Array.from(digest).join("-");
  const key = sessionStorage.getItem(slot) || crypto.randomUUID();
  sessionStorage.setItem(slot, key);
  let result;
  try {
    result = await api("decisions", {...body, request_id:key});
  } catch (error) {
    throw Error(error.message + " Comprueba la bandeja antes de editar. Reenviar sin cambios en esta pestaña conserva la clave " + key + ".");
  }
  sessionStorage.removeItem(slot);
  change("pending", result.replayed ? "Recibo recuperado. Comprueba el estado actual." :
    "Propuesta pendiente de revisión.", result.id);
});
for (const id of ["confirmed","pending","knowledge"]) el(id).onclick = () => {
  if (state === "knowledge" && id === "confirmed") {
    change(id, "", inspectedDecision);
    return;
  }
  change(id, "", state === "confirmed" && id === "knowledge" ? selected : undefined);
};
el("query").oninput = () => { selected = undefined; load(); };
el("refresh").onclick = () => load();
load();
