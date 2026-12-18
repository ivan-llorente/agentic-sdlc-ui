"use strict";
// Keep the visible snapshot tied to a single catalog revision. Never interpret labels as markup.
const getKnowledge = path => api(path, null, 2);
const endpoints = item => ({id:item.id, revision:item.revision});
const definition = (list, id) => list.find(d => d.id === id);
const display = d => d.label + " · " + d.id;
function button(text, fn, primary=false) {
  const b = node("button", text);
  b.type = "button";
  b.onclick = fn;
  if (primary) b.className = "primary";
  return b;
}
function control(parent, label, name, options, required=true) {
  const wrap = node("label", label);
  const input = node(options ? "select" : "input", "");
  input.name = name;
  input.required = required;
  if (options) for (const [value, text] of options) input.add(new Option(text, value));
  wrap.append(input);
  parent.append(wrap);
  return input;
}
function textInput(parent, label, name, length, value="") {
  const input = control(parent, label, name);
  input.maxLength = length;
  input.value = value;
  return input;
}
function group(parent, title) {
  const box = node("fieldset", "");
  box.append(node("legend", title));
  parent.append(box);
  return box;
}
function editor(catalog, path, title, action, build, returnId) {
  const fields = el("fields");
  fields.replaceChildren();
  el("editTitle").textContent = title;
  el("save").textContent = action;
  const read = build(fields);
  const source = path === "review" ? null : textInput(fields, "Fuente y versión", "source", 300);
  let last, key;
  const form = el("edit").querySelector("form");
  el("edit").onclose = () => fields.replaceChildren();
  const cancel = form.querySelector("footer button");
  const error = form.querySelector(".error");
  error.textContent = "";
  cancel.onclick = () => el("edit").close();
  el("edit").oncancel = event => { if (el("save").disabled) event.preventDefault(); };
  form.onsubmit = async event => {
    event.preventDefault();
    if (el("save").disabled) return;
    try {
      const body = {...read(), version:catalog.version};
      if (source) body.source = source.value;
      const snapshot = JSON.stringify(body);
      if (snapshot !== last) key = crypto.randomUUID();
      last = snapshot;
      el("save").disabled = cancel.disabled = true;
      const result = await api(path, {...body, request_id:key}, 2);
      el("edit").close();
      const message = path === "catalog" ? "Catálogo publicado." :
        path === "review" ? "Revisión guardada." : "Propuesta pendiente de confirmación.";
      change("knowledge", message, returnId || (result.state === "pending" || result.state === "confirmed" ? result.id : null));
    } catch (e) {
      error.textContent = e.message;
    } finally {
      el("save").disabled = cancel.disabled = false;
    }
  };
  el("edit").showModal();
}
function editType(catalog, relation) {
  const choices = relation ? catalog.relations : catalog.concepts.filter(c => c.id !== "decision");
  editor(catalog, "catalog", relation ? "Tipo de vínculo" : "Tipo de ficha", "Publicar", fields => {
    fields.append(node("p", "Se publicará en este proyecto. El vocabulario no crea normas ni cambia permisos."));
    const edit = control(fields, "Definición", "definition", [["", "Nueva definición"],
      ...choices.map(d=>[d.id,display(d)])], false);
    const section = node("div", "");
    fields.append(section);
    let read;
    function populate() {
      const old = definition(choices, edit.value);
      section.replaceChildren();
      function identifier(parent, name, value) {
        const input = textInput(parent, "Identificador estable", name, 48, value);
        input.pattern = "[a-z][a-z0-9_\\-]{0,47}";
        input.placeholder = "Letras minúsculas, cifras, _ o -";
        input.readOnly = !!value;
        return input;
      }
      const id = identifier(section,"id",old?.id);
      const label = textInput(section, "Nombre visible", "label", 80, old?.label);
      const description = textInput(section, "Significado", "description", 300, old?.description);
      description.readOnly = !!old;
      const base = () => ({id:id.value, label:label.value, description:description.value});
      if (relation) {
        const inverse = textInput(section,"Nombre inverso","inverse",80,old?.inverse);
        const types = catalog.concepts.map(c=>[c.id,display(c)]);
        const start = control(section,"Tipo de origen","origin",types);
        const end = control(section,"Tipo de destino","target",types);
        if (old) {
          start.value = old.origin;
          end.value = old.target;
          start.disabled = end.disabled = true;
        }
        read = () => ({concepts:[], relations:[{...base(), inverse:inverse.value,
          origin:start.value, target:end.value}]});
      } else {
        const props = node("div","");
        const readers = new Map();
        function add(prior) {
          const box = group(props,"Propiedad");
          const key = identifier(box,"property",prior?.id);
          const title = textInput(box,"Etiqueta","propertyLabel",80,prior?.label);
          const names = {string:"Texto",integer:"Número entero",boolean:"Sí o no"};
          const primitive = control(box,"Valor","primitive",catalog.capabilities.primitives.map(p=>[p,names[p] || p]));
          const required = control(box,"Obligatoria","required",null,false);
          required.type = "checkbox";
          required.checked = !!prior?.required;
          required.disabled = !!old;
          if (prior) {
            primitive.value = prior.primitive;
            primitive.disabled = true;
          } else {
            box.append(button("Quitar propiedad", () => { readers.delete(box); box.remove(); }));
          }
          readers.set(box, () => ({id:key.value,label:title.value,primitive:primitive.value,required:required.checked}));
        }
        section.append(props,button("Añadir propiedad", () => add(null)));
        old?.properties.forEach(add);
        read = () => ({concepts:[{...base(),properties:Array.from(readers.values(), fn=>fn())}],relations:[]});
      }
    }
    edit.onchange = populate;
    populate();
    return () => read();
  });
}
function editItem(catalog) {
  editor(catalog,"items","Nueva ficha","Proponer ficha", fields => {
    const types = catalog.concepts.filter(c=>c.id !== "decision");
    const type = control(fields,"Tipo de ficha","type",types.map(c=>[c.id,display(c)]));
    const title = textInput(fields,"Título de la ficha","itemTitle",140);
    const props = node("div","");
    fields.append(props);
    let readers;
    function populate() {
      const selectedType = definition(types,type.value);
      props.replaceChildren(node("p",selectedType.description));
      readers = selectedType.properties.map(p => {
        const input = control(props, p.label + (p.required ? " *" : " (opcional)"), "value-" + p.id,
          p.primitive === "boolean" ? [["","Sin valor"],["true","Sí"],["false","No"]] : null, p.required);
        if (p.primitive === "integer") {
          input.type = "number";
          input.min = String(Number.MIN_SAFE_INTEGER);
          input.max = String(Number.MAX_SAFE_INTEGER);
          input.step = "1";
        } else if (p.primitive === "string") input.maxLength = 500;
        else if (p.primitive !== "boolean") {
          input.disabled = true;
          props.append(node("p","Tipo de dato no compatible. Actualiza el cliente."));
        }
        return () => {
          if (input.disabled) throw Error("No se puede guardar este tipo de dato.");
          if (!input.value) return [];
          const value = p.primitive === "integer" ? input.valueAsNumber :
            p.primitive === "boolean" ? input.value === "true" : input.value;
          return [[p.id,value]];
        };
      });
    }
    type.onchange = populate;
    populate();
    return () => ({title:title.value,type:type.value,values:Object.fromEntries(readers.flatMap(fn=>fn()))});
  });
}
function editLink(catalog, origin, items, relations) {
  editor(catalog,"links","Proponer un vínculo","Proponer vínculo", fields => {
    fields.append(node("p","Origen · " + origin.title + " · rev. " + origin.revision));
    const type = control(fields,"Relación","type",relations.map(r=>[r.id,display(r)]));
    const note = node("p","");
    fields.append(note);
    const target = control(fields,"Ficha de destino","target",[]);
    function populate() {
      const rel = definition(relations,type.value);
      note.textContent = rel.description;
      target.replaceChildren(new Option("Selecciona una ficha",""));
      for (const item of items.filter(i=>i.type === rel.target))
        target.add(new Option(item.title + " · " + item.id, item.id));
    }
    type.onchange = populate;
    populate();
    return () => ({origin:endpoints(origin), target:endpoints(definition(items,target.value)),type:type.value});
  });
}
function sourceLine(record) {
  const title = record.target ? record.origin.title + " → " + record.target.title : record.title;
  return title + " · rev. " + record.revision + " · " + record.source;
}
function reviewAction(catalog, record, target) {
  const single = record.batch && target === "confirmed";
  const action = single ? "Confirmar solo esta ficha" : actions[target][0];
  return button(action, () => editor(catalog,"review",single ? action : action + " registro",action, fields => {
    if (record.batch) {
      fields.append(node("p","Envío " + record.batch.request_id + " · Ficha " + record.batch.position +
        " de " + record.batch.size + ". Las demás fichas conservan su estado."));
    }
    fields.append(node("strong",sourceLine(record)),node("p", target === "withdrawn" ?
      "El registro y sus vínculos desaparecerán de futuras consultas." :
      target === "confirmed" ? "Quedará disponible para este proyecto. Confirmarlo no crea una norma." :
      "La propuesta dejará de estar disponible para revisión."));
    return () => ({...endpoints(record),state:target});
  }, record.origin?.id), target === "confirmed");
}
function describe(parent, catalog, record) {
  const type = definition(catalog.concepts, record.type);
  parent.append(node("span",display(type)),node("h2",record.title));
  if (record.body) parent.append(node("p",record.body));
  for (const [key,value] of Object.entries(record.values)) {
    const property = definition(type.properties,key);
    parent.append(node("h3",property.label),node("p",typeof value === "boolean" ? (value ? "Sí" : "No") : String(value)));
  }
}
function utc(stamp) {
  return stamp ? stamp.replace("T"," ").replace(/(\.0+)?(Z|\+00:00)$/," UTC") : "Inicio desconocido";
}
function inspectMove(detail, catalog, move) {
  const subject = move.subject;
  const type = definition(catalog.concepts,subject.type);
  const review = (state, label) => button(label, () => {
    editor(catalog,"review",label,label,fields => {
      fields.append(node("strong",subject.title + " · " + subject.id),
        node("p",move.source),node("p",state === "confirmed" ?
        "Se conservarán la identidad y los vínculos en " + move.destination + ". Los archivos permanecerán intactos." :
        "Se descartará esta propuesta. La ubicación confirmada se mantendrá sin cambios."));
      return () => ({...endpoints(move),state});
    },subject.id);
    el("edit").querySelector("footer button").focus();
  }, state === "confirmed");
  detail.append(node("span","Traslado pendiente · " + type.label + " · " + definition(type.properties,move.field).label),node("h2","¿Es el mismo objeto?"));
  const comparison = node("div","");
  comparison.className = "comparison";
  for (const [label,value] of [["Origen",move.original],["Destino propuesto",move.destination]]) {
    const cell = node("div",label);
    cell.append(node("b",value));
    comparison.append(cell);
  }
  detail.append(comparison,node("h3","Ficha"),node("p",subject.title + " · rev. " + move.subject_rev),
    node("span",subject.id),node("h3","Fuente de la propuesta"),node("p",move.source),
    node("h3","Vigente desde"),node("p",utc(move.valid_from)));
  const choices = node("div","");
  choices.className = "choices";
  choices.append(review("dismissed","Descartar propuesta"));
  if (move.obsolete) {
    detail.append(node("p","La ubicación ha cambiado. Descarta esta propuesta y revisa la ficha actual."));
    choices.append(button("Ver ficha actual",()=>change("knowledge","",subject.id)));
  } else {
    detail.append(node("p","Si confirmas, la ficha conservará su identidad y sus vínculos en la nueva ubicación. Los archivos permanecerán intactos."));
    choices.append(review("confirmed","Confirmar continuidad"));
  }
  detail.append(choices);
}
function showBatch(detail, batch, pending) {
  const block = node("details","");
  block.className = "batch";
  block.open = true;
  const list = node("dl","");
  const row = (label, value) => {
    const pair = node("div","");
    pair.append(node("dt",label),node("dd",value));
    list.append(pair);
  };
  row("Productor declarado",batch.producer);
  row("Actor local",batch.actor === "client" ? "Cliente" : "Revisión local");
  row(batch.repository ? "Repositorio" : "Ámbito",batch.repository || "Organización");
  row("Revisión de origen",batch.source_revision);
  row("Observado",batch.observed_at ? utc(batch.observed_at) : "Sin declarar");
  row("Recibido",utc(batch.received_at));
  row("Trabajo",batch.work ? batch.work.system + " · " + batch.work.id : "Sin declarar");
  row("Identificador del envío",batch.request_id);
  block.append(node("summary","Procedencia del envío · Ficha " + batch.position + " de " + batch.size), list,
    node("p",pending ? "La recepción del lote deja cada ficha pendiente de revisión." :
      "La confirmación de esta ficha es independiente de las demás."));
  detail.append(block);
}
function inspect(catalog, record, links, items, locations=[]) {
  const detail = el("inspector");
  detail.replaceChildren();
  if (record.subject) return inspectMove(detail,catalog,record);
  const pending = record.state === "pending";
  if (record.target) {
    const relation = definition(catalog.relations,record.type);
    detail.append(node("h2",relation.label),node("p",relation.description),node("h3","Origen"),
      node("p",sourceLine(record.origin)),node("h3","Destino"),node("p",sourceLine(record.target)));
    for (const end of [record.origin,record.target]) {
      detail.append(node("span",end.id + " · " + (end.body || JSON.stringify(end.values))));
    }
  } else describe(detail,catalog,record);
  detail.append(node("h3","Fuente declarada"),node("p",record.source),
    node("span",record.id + " · rev. " + record.revision + " · catálogo " + record.version));
  if (record.batch) showBatch(detail, record.batch, pending);
  const actionsRow = node("div","");
  actionsRow.className = "choices";
  detail.append(actionsRow);
  if (pending) {
    actionsRow.append(reviewAction(catalog,record,"dismissed"),reviewAction(catalog,record,"confirmed"));
    return;
  }
  if (locations.length) {
    const history = node("details","");
    history.open = true;
    history.append(node("summary","Historial de ubicación · " + locations.length));
    for (const entry of [...locations].reverse()) {
      history.append(node("strong",entry.value),node("p","Vigente desde · " + utc(entry.valid_from)),
        node("p","Confirmación · " + utc(entry.recorded_at) + " · " + entry.actor),
        node("span",entry.source));
    }
    detail.append(history);
  }
  const relations = catalog.relations.filter(r=>r.origin===record.type && items.some(i=>i.type===r.target));
  if (relations.length)
    actionsRow.append(button("Vincular ficha", () => editLink(catalog,record,items,relations), true));
  if (record.type === "decision") {
    actionsRow.append(button("Ver decisión",()=>change("confirmed","",record.id)));
  } else actionsRow.append(reviewAction(catalog,record,"withdrawn"));
  detail.append(node("h3","Vínculos confirmados"));
  if (!links.length) {
    const hint = relations.length ? "Esta ficha aún no tiene vínculos." :
      "Para vincular desde aquí hacen falta una relación de origen compatible y un destino confirmado.";
    detail.append(node("p",hint));
  }
  for (const link of links) {
    const rel = definition(catalog.relations,link.type);
    const title = link.direction === "out" ? rel.label : rel.inverse;
    const b = button("",()=>change("knowledge","",link.other.id));
    b.className = "edge";
    b.append(node("span",title + " · " + rel.id),node("b",link.other.title));
    const source = node("p","Fuente del vínculo · " + link.source + " · rev. " + link.revision + " · catálogo " + link.version);
    source.className = "caption";
    const withdraw = reviewAction(catalog,{...link,title:title + " · " + link.other.title},"withdrawn");
    withdraw.textContent = "Retirar vínculo";
    detail.append(b,source,withdraw);
  }
}
async function explore(message, focus) {
  const seq = ++request;
  const status = el("status"), bar = el("catalogBar"), list = el("directory"), detail = el("inspector");
  function clear() { for (const node of [bar,list,detail]) node.replaceChildren(); }
  clear();
  inspectedDecision = undefined;
  status.textContent = "Consultando el catálogo…";
  status.className = "";
  try {
    const catalog = await getKnowledge("catalog");
    if (catalog.capabilities.primitives.some(p=>!["string","integer","boolean"].includes(p)))
      throw Error("El catálogo incluye tipos de valor incompatibles. Actualiza el cliente.");
    const [{items},{items:pending,moves=[]}] = await Promise.all([getKnowledge("items"),getKnowledge("pending")]);
    if (seq !== request) return;
    const current = [...moves,...pending,...items].find(r=>r.id===focus) || (!focus && (moves[0] || pending[0] || items[0]));
    if (focus && !current) throw Error("La ficha ya no está disponible. Abre Conocimiento para elegir otra.");
    const answer = current?.state === "confirmed" ?
      await getKnowledge("items?id=" + encodeURIComponent(current.id)) : null;
    if (seq !== request) return;
    if ([...items,...pending,...moves].some(row=>row.version>catalog.version) ||
        answer?.links.some(link=>link.version>catalog.version))
      throw Error("El catálogo cambió. Actualiza la vista.");
    el("project").textContent = catalog.project;
    bar.append(node("b","Catálogo · versión " + catalog.version),
      button("Tipos de ficha",()=>editType(catalog,false)),
      button("Tipos de vínculo",()=>editType(catalog,true)));
    if (catalog.concepts.length>1) bar.append(button("Nueva ficha",()=>editItem(catalog),true));
    for (const [rows,title] of [[moves,"Traslados pendientes"],[pending,"Por revisar"],[items,"Confirmadas"]]) {
      if (!rows.length) continue;
      list.append(node("h3",title + " · " + rows.length));
      for (const row of rows) {
        const b = button("",()=>change("knowledge","",row.id));
        if (row.subject) {
          const type = definition(catalog.concepts,row.subject.type);
          b.append(node("span","Traslado · " + type.label),node("b",row.original+" → "+row.destination),
            node("span",row.subject.title));
        } else {
          const type = definition(row.target ? catalog.relations : catalog.concepts,row.type);
          b.append(node("span",display(type)),node("b",row.target ? row.origin.title+" → "+row.target.title : row.title),
            node("span",row.location?.value || row.id));
        }
        b.setAttribute("aria-current",String(row.id===current.id));
        list.append(b);
      }
    }
    selected = current?.id;
    if (current?.type === "decision" && answer) inspectedDecision = selected;
    if (current) inspect(catalog,answer?.item || current, answer?.links || [],items,answer?.locations);
    else detail.append(node("h2","Define el vocabulario de tu proyecto"),
      node("p","Crea un tipo de ficha con sus propiedades. Luego registra una ficha y confirma su contenido para poder vincularla."));
    status.textContent = message || (current?.subject ? "Revisa la evidencia antes de confirmar la continuidad de la ficha." : "Las etiquetas corresponden al catálogo actual. Cada registro conserva su versión de origen.");
    if (focus) detail.focus();
  } catch (e) {
    if (seq !== request) return;
    clear();
    status.className = "error";
    status.textContent = message + " " + e.message;
    if (focus) {
      detail.append(node("h2","No se puede continuar con esta ficha"),
        button("Volver al catálogo",()=>change("knowledge")));
      detail.focus();
    }
  }
}
