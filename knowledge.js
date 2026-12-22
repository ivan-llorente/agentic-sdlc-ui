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
      if (body.base) {
        const accepted = body.state === "confirmed" || body.state === "withdrawn";
        if (result.state !== body.state || result.id !== (accepted ? body.base.id : body.id)
            || result.revision !== (accepted ? body.base.revision : body.revision) + 1
            || (accepted && result.proposal !== body.id) || result.error) throw Error();
      }
      el("edit").close();
      const message = body.base && body.state === "withdrawn" ? "Retirada confirmada. La ficha y sus citas ya no están disponibles." :
        body.base ? (body.state === "confirmed" ? "Cambio confirmado · rev. "+result.revision+"." : "Propuesta descartada.") :
        path === "catalog" ? "Catálogo publicado." :
        path === "review" ? "Revisión guardada." : "Propuesta pendiente de confirmación.";
      change("knowledge", message, returnId || (result.state === "pending" || result.state === "confirmed" ? result.id : null));
    } catch (e) {
      if (path === "review" && last && JSON.parse(last).base) {
        if ([401,403,404,409].includes(e.status)) {
          el("edit").close();
          const conflict = JSON.parse(last).impact ? "La ficha o sus vínculos cambiaron. Revisa de nuevo el impacto." :
            "La revisión cambió. Comprueba el estado actual.";
          change("knowledge",e.status === 409 ? conflict : e.message,selected);
          return;
        }
        error.textContent = "Resultado desconocido. Reintenta en este diálogo con la misma solicitud o cancela y actualiza la lista.";
      } else error.textContent = e.message;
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
function showBatch(detail, batch, pending, open=true) {
  const block = node("details","");
  block.className = "batch";
  block.open = open;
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
function identityLine(type, record) {
  const values = record.values;
  const fields = type.identity.fields.map(name=>name+" = "+JSON.stringify(values[name]));
  return [type.label, record.batch.repository || "Organización", fields.join(" · ") || "Ficha única"].join(" · ");
}
function withdrawalIdentity(type, record) {
  const fields = type.identity.fields.map(id=>definition(type.properties,id).label+" = "+JSON.stringify(record.key[id]));
  const scope = type.identity.scope === "repository" ? record.batch.repository : "Organización";
  return {scope:display(type)+" · "+scope, key:fields.join(" · ") || "Ficha única"};
}
function inspectWithdrawal(detail, catalog, record) {
  const {current,base,links,impact} = record;
  const {scope,key} = withdrawalIdentity(definition(catalog.concepts, record.type),record);
  detail.append(node("span","Retirada propuesta · "+scope),node("h2",current.title),
    node("p",key+" · Revisión de partida "+base.revision),
    node("span","Ficha · "+base.id),node("span","Propuesta · "+record.id));
  if (record.obsolete) {
    const warning = node("p","La propuesta está obsoleta. Ahora está vigente la rev. "+current.revision+
      ". Consulta la ficha antes de proponer otra retirada.");
    warning.className = "outdated";
    detail.append(warning);
  }
  detail.append(node("h3","Fuente vigente"),node("p",current.source),
    node("h3","Motivo y evidencia"),node("p",record.reason),node("p","Fuente de la propuesta · "+record.source));
  showBatch(detail,record.batch,true,false);
  detail.append(node("p","Una fuente incompleta puede omitir información vigente."));
  const effect = "La ficha y sus citas dejarán de aparecer incluso en consultas históricas. Las demás fichas se conservan.";
  if (!record.obsolete) detail.append(node("h3","Impacto de la retirada"),node("p",effect));
  detail.append(node("strong","Vínculos visibles · "+links.length));
  for (const link of links) {
    const relation = definition(catalog.relations,link.type);
    const label = link.direction === "out" ? relation.label : relation.inverse;
    detail.append(node("p",label+" · "+link.other.title),node("span",link.other.id+" · rev. "+link.other.revision));
  }
  detail.append(node("p","Puede haber otros consumidores fuera de esta vista."));
  const choices = node("div","");
  choices.className = "choices";
  function action(confirm) {
    const title = confirm ? "Confirmar retirada" : "Descartar propuesta";
    return button(confirm ? "Revisar retirada" : title,()=>{
      editor(catalog,"review",title,title, fields=>{
        fields.append(node("b",scope),node("p",key),node("strong",current.title+" · rev. "+base.revision),
          node("p",base.id),node("p",confirm ? effect+" Recuperar la clave requerirá una nueva alta." :
            "Solo se descartará esta propuesta. La ficha vigente seguirá disponible."));
        return ()=>({...endpoints(record), base, impact, state:confirm ? "withdrawn" : "dismissed"});
      },confirm ? null : current.id);
      el("edit").querySelector("footer button").focus();
    },confirm);
  }
  choices.append(action(false),record.obsolete ? button("Ver ficha actual",()=>change("knowledge","",current.id)) : action(true));
  detail.append(choices);
}
function inspectChange(detail, catalog, record) {
  const type = definition(catalog.concepts, record.type);
  const current = record.current;
  const identity = identityLine(type, record);
  detail.append(node("span","Cambio · "+identity), node("h2",current.title));
  if (record.obsolete) {
    const message = current.revision === record.base.revision ? "La ubicación ha cambiado." :
      "La propuesta partía de la rev. "+record.base.revision+". Ahora está vigente la rev. "+current.revision+".";
    const warning = node("p",message+" Consulta la ficha y envía otra propuesta.");
    warning.className = "outdated";
    detail.append(warning);
  } else {
    detail.append(node("p","Hasta que confirmes, las consultas seguirán mostrando la revisión "+current.revision+"."));
  }
  const ids = node("details","");
  ids.append(node("summary","Datos sin cambios e identificadores"),node("span","Ficha · "+current.id),
    node("span","Propuesta · "+record.id));
  const compare = (label, before, after) => {
    if (before === after) {
      if (before !== undefined) ids.append(node("h3",label),node("p",String(before)));
      return;
    }
    const pair = node("div","");
    pair.className = "comparison";
    for (const [heading,value] of [["Vigente · rev. "+current.revision,before ?? "Sin valor"],
                                   ["Propuesta",after ?? "Se elimina"]]) {
      const cell = node("div",heading);
      cell.append(node("b",String(value)));
      pair.append(cell);
    }
    detail.append(node("h3",label),pair);
  };
  compare("Título",current.title,record.title);
  for (const prop of type.properties)
    compare(prop.label+" · "+prop.id,current.values[prop.id],record.values[prop.id]);
  compare("Fuente",current.source,record.source);
  detail.append(ids);
  showBatch(detail,record.batch,true,false);
  const choices = node("div","");
  choices.className = "choices";
  function action(confirm) {
    const title = confirm ? "Confirmar cambio" : "Descartar propuesta";
    return button(title,()=>{
      editor(catalog,"review",title,title, fields=>{
        fields.append(node("b",identity),node("p",current.title+" · rev. "+current.revision),
          node("p",confirm ? "Se publicará una revisión de esta ficha. Para corregirla hará falta otra propuesta." :
          "Solo se descartará esta propuesta. La ficha vigente seguirá disponible."));
        return ()=>({...endpoints(record), base:record.base, state:confirm ? "confirmed" : "dismissed"});
      }, current.id);
      el("edit").querySelector("footer button").focus();
    },confirm);
  }
  choices.append(action(false));
  if (record.obsolete) choices.append(button("Ver ficha actual",()=>change("knowledge","",current.id)));
  else {
    detail.append(node("p","Los vínculos de la revisión anterior quedarán en el historial y dejarán de aparecer en las consultas actuales."));
    choices.append(action(true));
  }
  detail.append(choices);
}
function readingCount(count) {
  return count + (count === 1 ? " ficha" : " fichas");
}
function readingMembers(readings, items) {
  // The list and the reading marks come from different requests. Do not mix generations.
  const members = new Map(readings.map(r=>[r.id,[]]));
  const stale = Error("La lectura cambió o está incompleta. Actualiza la vista.");
  for (const item of items) {
    if (!item.reading) continue;
    if (!members.has(item.reading)) throw stale;
    members.get(item.reading).push(item);
  }
  for (const r of readings) {
    const rows = members.get(r.id);
    if (!r.id || !r.repository || !r.producer || !r.source_revision ||
        rows.length !== r.count || rows.some(item=>item.type !== r.type)) throw stale;
  }
  return members;
}
function backToDirectory(detail) {
  detail.append(button("Volver al listado",()=>el("directory").querySelector('[aria-current=true]').focus()));
}
function inspectReading(detail, catalog, reading, members) {
  const label = definition(catalog.concepts,reading.type).label;
  detail.append(node("span","Lectura técnica · "+label+" · "+reading.producer),
    node("h2",reading.repository),node("h3","Última lectura completa"),
    node("p",reading.source_revision+" · Recibida el "+utc(reading.received_at)),
    node("h3","Última integración conocida"),node("p",reading.integrated || "Sin información"));
  if (reading.integrated && reading.integrated !== reading.source_revision) {
    const warning = node("p","Revisiones distintas. Falta comprobar qué cambió.");
    warning.className = "outdated";
    detail.append(warning);
  }
  detail.append(node("h3","Fichas de esta lectura"),
    node("p","La lectura completa encontró "+readingCount(reading.count)+" en este ámbito."));
  for (const item of members) {
    const link = button(item.title,()=>change("knowledge","",item.id));
    link.className = "edge";
    link.append(node("span",item.id+" · rev. "+item.revision));
    detail.append(link);
  }
  detail.append(node("span","Para corregir el resultado, revisa la fuente y completa otra lectura."),
    node("span","Generación "+reading.generation+" · "+reading.id));
  backToDirectory(detail);
}
function showVersions(detail, history) {
  const box = node("details","");
  box.append(node("summary","Historial de contenido · "+history.length));
  for (const row of [...history].reverse()) {
    box.append(node("h3","Rev. "+row.revision+" · "+utc(row.changed)),node("strong",row.title),
      node("p",JSON.stringify(row.values)),node("p","Fuente · "+row.source),
      node("span","Catálogo "+row.version+" · "+row.evidence));
    if (row.reading) {
      box.append(node("span","Lectura técnica · "+row.reading));
    } else if (row.batch) {
      showBatch(box,row.batch,false,false);
    }
  }
  detail.append(box);
}
function inspect(catalog, record, links, items, locations=[], history=[]) {
  const detail = el("inspector");
  detail.replaceChildren();
  if (record.base) return inspectChange(detail,catalog,record);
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
  if (record.reading) {
    detail.append(node("strong","Derivada del código · Gestionada por el productor"),
      node("p","Para corregir esta ficha, revisa la fuente y completa otra lectura."));
  } else if (record.batch) showBatch(detail, record.batch, pending);
  const actionsRow = node("div","");
  actionsRow.className = "choices";
  detail.append(actionsRow);
  if (pending) {
    actionsRow.append(reviewAction(catalog,record,"dismissed"),reviewAction(catalog,record,"confirmed"));
    return;
  }
  if (history.length) showVersions(detail,history);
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
  if (record.reading) {
    actionsRow.append(button("Ver lectura",()=>change("knowledge","",record.reading)));
  } else if (record.type === "decision") {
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
  if (record.reading) backToDirectory(detail);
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
    const [{items},{items:pending,moves=[],changes=[],withdrawals=[],readings=[]}] =
      await Promise.all([getKnowledge("items"),getKnowledge("pending")]);
    if (seq !== request) return;
    const members = readingMembers(readings,items);
    const all = [...withdrawals,...changes,...moves,...pending,...readings,...items];
    const current = focus ? all.find(r=>r.id===focus) : all[0];
    if (focus && !current) throw Error("La selección ya no está disponible. Abre Conocimiento para consultar las entradas actuales.");
    const answer = current?.state === "confirmed" ?
      await getKnowledge("items?id=" + encodeURIComponent(current.id)) : null;
    if (seq !== request) return;
    if (answer && answer.item.reading !== current.reading)
      throw Error("La lectura cambió. Actualiza la vista.");
    if (all.some(row=>row.version>catalog.version || row.links?.some(link=>link.version>catalog.version)) ||
        answer?.links.some(link=>link.version>catalog.version))
      throw Error("El catálogo cambió. Actualiza la vista.");
    el("project").textContent = catalog.project;
    bar.append(node("b","Catálogo · versión " + catalog.version),
      button("Tipos de ficha",()=>editType(catalog,false)),
      button("Tipos de vínculo",()=>editType(catalog,true)));
    if (catalog.concepts.length>1) bar.append(button("Nueva ficha",()=>editItem(catalog),true));
    for (const [rows,title] of [[withdrawals,"Retiradas por revisar"],[changes,"Cambios por revisar"],[moves,"Traslados pendientes"],[pending,"Por revisar"],[readings,"Lecturas técnicas"],[items,"Confirmadas"]]) {
      if (!rows.length) continue;
      list.append(node("h3",title + " · " + rows.length));
      for (const row of rows) {
        const b = button("",()=>change("knowledge","",row.id));
        if (rows === readings) {
          b.append(node("b",row.repository+" · "+definition(catalog.concepts,row.type).label),
            node("span",row.producer+" · "+readingCount(row.count)));
        } else if (row.reading) {
          b.append(node("b",row.title),node("span","Derivada del código · "+definition(readings,row.reading).repository));
        } else if (rows === withdrawals) {
          const {scope,key} = withdrawalIdentity(definition(catalog.concepts,row.type),row);
          b.append(node("span",scope),node("b",key),
            node("span",(row.obsolete ? "Retirada obsoleta" : "Retirada")+" · rev. "+row.base.revision+" · "+row.batch.source_revision));
        } else if (row.base) {
          const type = definition(catalog.concepts,row.type);
          b.append(node("span",identityLine(type,row)),node("b",row.current.title),
            node("span",(row.obsolete ? "Requiere conciliación" : "Cambio sobre rev. "+row.base.revision)+" · "+row.batch.source_revision));
        } else if (row.subject) {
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
    if (readings.includes(current)) inspectReading(detail,catalog,current,members.get(current.id));
    else if (withdrawals.includes(current)) inspectWithdrawal(detail,catalog,current);
    else if (current) inspect(catalog,answer?.item || current, answer?.links || [],items,answer?.locations,answer?.history);
    else detail.append(node("h2","Define el vocabulario de tu proyecto"),
      node("p","Crea un tipo de ficha con sus propiedades. Luego registra una ficha y confirma su contenido para poder vincularla."));
    if (readings.includes(current))
      status.textContent = message || ["Lectura técnica", current.repository, definition(catalog.concepts,current.type).label,
        current.producer, readingCount(current.count)].join(" · ");
    else status.textContent = message || (withdrawals.includes(current) ? "Bandeja de revisión · Comprueba el motivo y el impacto de la retirada." : current?.base ? "Bandeja de revisión · Compara la propuesta con la ficha vigente." : current?.subject ? "Revisa la evidencia antes de confirmar la continuidad de la ficha." : "Las etiquetas corresponden al catálogo actual. Cada registro conserva su versión de origen.");
    if (focus) detail.focus();
  } catch (e) {
    if (seq !== request) return;
    clear();
    status.className = "error";
    status.textContent = message + " " + (e instanceof TypeError ?
      "No se pudo consultar el conocimiento. Comprueba la conexión y actualiza la vista." : e.message);
    if (focus) {
      detail.append(node("h2","No se puede continuar con esta selección"),
        button("Volver al catálogo",()=>change("knowledge")));
      detail.focus();
    }
  }
}

// Keep this capability out of the catalog, URL query string and storage.
const custodyLink = el("custodyLink");
el("openCustody").onclick = () => custodyLink.showModal();
el("leaveInvite").onclick = () => custodyLink.close();
custodyLink.onclose = () => {
  el("invite").value = "";
  custodyLink.querySelector(".error").textContent = "";
};
el("goInvite").onclick = () => {
  const invite = el("invite").value.trim();
  const match = /^http:\/\/localhost:(\d{4,5})\/#[-_A-Za-z0-9]{43}$/.exec(invite);
  if (!match || Number(match[1]) < 1024 || Number(match[1]) > 65535) {
    custodyLink.querySelector(".error").textContent = "Comprueba el enlace de sesión local.";
    return;
  }
  el("invite").value = "";
  custodyLink.close();
  location.assign(invite);
};
