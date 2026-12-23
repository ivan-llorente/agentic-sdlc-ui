# Agentic SDLC · Memoria de decisiones

Interfaz web de propuesta, revisión y consulta. El servicio local entrega los recursos de la interfaz desde el mismo origen. Las fuentes se muestran como texto declarado. La vista se actualiza al consultar o al pulsar el botón de actualización. No abras el HTML directamente.

La prueba opcional requiere Playwright para Python y Chromium (en PATH o instalado por Playwright). Desde el directorio padre ejecuta `python3 agentic-sdlc-ui/test_ui.py`. Usa un directorio temporal y datos ficticios.

## Continuar desde una decisión

En una decisión confirmada pulsa «Ver vínculos». «Ver decisión» devuelve el foco al detalle de ese mismo UUID. Si deja de estar disponible, elige otra ficha explícitamente. Comprueba el UUID al distinguir homónimos. Los cambios externos se ven al volver a consultar.

Para crear propuestas se requiere la versión del servicio con recibos v1. Ante un fallo, comprueba la bandeja. Si se perdió la respuesta, la misma pestaña conserva una clave por proyecto y huella del contenido hasta recuperar el recibo. Reenvía sin cambios. Al cambiar de pestaña, editar o usar versiones anteriores concilia antes de repetir. La identidad no depende del título.

## Probar el catálogo desde la web

1. Confirma una decisión en «Por revisar». Abre «Conocimiento» y pulsa «Tipos de ficha». Crea un tipo, añade una propiedad y publica con una referencia de origen.
2. En «Tipos de vínculo» registra una relación desde Decisión hacia ese tipo. Escribe cómo debe leerse en cada sentido. El identificador es estable y la etiqueta se puede cambiar.
3. Pulsa «Nueva ficha», completa el formulario generado y confirma la propuesta tras revisar su contenido. Selecciona la decisión y pulsa «Vincular ficha». El vínculo tiene su propia fuente y pasa por una segunda revisión.
4. Abre otra sesión con la URL privada o pulsa actualizar. Navega en ambos sentidos, retira la decisión desde la pestaña «Confirmadas» y vuelve a consultar la ficha.

Las etiquetas corresponden a la versión actual. La web muestra el número de catálogo de origen. El cliente de terminal permite consultar esa versión. La sesión solo se actualiza al consultar. La pestaña de conocimiento requiere el servicio v2. Con Playwright y Chromium disponibles, ejecuta `python3 -B -m unittest -v` en este repositorio para incluir la prueba entre sesiones.

## Probar el recorrido completo

Prototipo para un único usuario local de confianza. Usa Python 3.11 o posterior en Linux o macOS. La terminal usa la biblioteca estándar. El servicio utiliza jsonschema en un entorno virtual. Desde un directorio de trabajo nuevo, deja estos tres repositorios como hermanos. Los comandos usan las ramas de prueba. Tras su integración se puede omitir la opción de rama en los tres repositorios.

```sh
git clone --branch codex/catalogo-v2 https://github.com/ivan-llorente/agentic-sdlc.git
git clone --branch codex/catalogo-v2 https://github.com/ivan-llorente/agentic-sdlc-brain.git
git clone --branch codex/catalogo-v2 https://github.com/ivan-llorente/agentic-sdlc-ui.git
python3 -m venv .venv
. .venv/bin/activate
python3 -m pip install -r agentic-sdlc-brain/requirements.txt
python3 agentic-sdlc-brain/server.py --project laboratorio --data ./datos-lab
```

Abre en tu navegador local la URL privada impresa por el servicio. Solo se escucha en 127.0.0.1. Usa «Nueva propuesta» en la web o ejecuta este ejemplo ficticio en otra terminal desde el mismo directorio padre.

```sh
python3 agentic-sdlc/recall.py --data ./datos-lab propose --title 'Conservar referencia' --body 'El importador Norte la usa hasta migrar a v2.' --source 'Contrato CSV v1 §3'
python3 agentic-sdlc/recall.py --data ./datos-lab find referencia
```

La primera consulta devuelve una lista vacía. En «Por revisar», actualiza, lee la propuesta y confirma. Repite la consulta desde otra terminal. Reinicia el servidor con el mismo directorio y repite. Para retirar el registro usa «Confirmadas» y «Retirar». La consulta siguiente debe quedar vacía. Al reiniciar cambia la URL de revisión.

Usa un directorio privado nuevo por proyecto fuera de los repositorios. No compartas la URL, el historial de consola, la base ni client.json. Las credenciales de sesión son locales. No hay aislamiento frente a otros procesos con tu cuenta, acreditación individual, cifrado en disco ni autorización empresarial. No expongas el puerto ni uses datos sensibles. Retirar excluye de consultas futuras y conserva el historial local. No borra copias ya leídas. Confirmar una decisión no crea una norma.

## Comprobar un traslado

Con el servicio y el portal actualizados como carpetas hermanas, ejecuta `python3 -B ../agentic-sdlc-brain/demo.py` desde el portal. Abre la dirección de revisión local, selecciona **Conocimiento** y elige el traslado pendiente. Verifica la propiedad, el identificador de ficha, la fuente y el instante de vigencia. Confirma la continuidad o descarta la propuesta y examina el historial. No se mueve ningún archivo. La confirmación solo acredita la actuación del rol local.

La prueba `python3 -B -m unittest test_transfer` recorre ambos desenlaces por teclado y comprueba la respuesta a una segunda revisión concurrente.

## Revisar propuestas de un lote

En **Conocimiento**, abre una ficha de **Por revisar**. Comprueba su fuente y despliega «Procedencia del envío» si está cerrado. El productor y la revisión de origen son declaraciones. El actor local describe la credencial que usó el remitente. La hora observada puede faltar. La de recepción procede del servidor.

«Confirmar solo esta ficha» mantiene las demás propuestas en su estado actual. Escape cancela antes de guardar. Tras confirmar, vuelve a la ficha para consultar la procedencia. Una confirmación no activa una norma. Usar el servidor y el portal actualizados. Para ejecutar `test_batch_review.py` se necesitan los tres repositorios hermanos, Playwright y Chromium.

En Conocimiento, la bandeja «Cambios por revisar» muestra propuestas sobre fichas existentes. Compara los valores vigentes, la fuente y las eliminaciones. Abre los identificadores y la procedencia antes de decidir. Confirmar conserva el UUID y añade una revisión al historial. Los vínculos anteriores necesitan otra revisión para poder citar el cambio. Si otra persona se adelantó, consulta la ficha vigente y descarta la propuesta obsoleta. Solo el revisor local dispone de esta vista.

En «Retiradas por revisar», comprueba el ámbito, la clave, el UUID y la revisión de la ficha. Contrasta el motivo con ambas fuentes y los vínculos visibles. Una fuente incompleta puede omitir información vigente. «Revisar retirada» abre la confirmación. Escape o «Cancelar» dejan la propuesta pendiente. «Descartar propuesta» mantiene la ficha. Tras confirmar la retirada, las consultas actuales e históricas dejan de mostrar la ficha y sus citas. Dar de alta la misma clave creará otra identidad.

Si cambian los vínculos, vuelve a comprobar el impacto actualizado. Si la propuesta queda obsoleta, consulta la ficha vigente o descarta la propuesta. Si se pierde la respuesta, reintenta en el mismo diálogo para recuperar el recibo sin duplicar la decisión. Si cierras el diálogo, actualiza la bandeja antes de continuar.

## Consultar lecturas técnicas

En **Conocimiento**, elige una entrada de **Lecturas técnicas** por repositorio, tipo y productor. Comprueba qué revisión de origen se leyó y cuándo se recibió. La última integración conocida se registra por separado. Dos identificadores distintos por sí solos no indican cuál es posterior. «Sin información» indica que falta la integración.

Solo una lectura completa permite mostrar «0 fichas» en su ámbito. No acredita la cobertura de otros tipos, productores ni repositorios. Si el servicio deja de responder o cambia la lectura durante la consulta, actualiza la vista. Si la selección anterior ya no existe, vuelve al listado de Conocimiento.

Abre una ficha de la lectura para consultar su fuente. «Ver lectura» regresa al conjunto. «Volver al listado» devuelve el foco a la entrada seleccionada. El productor autorizado gestiona estas fichas. Para corregirlas se necesita una nueva lectura completa. La revisión de propuestas manuales sigue disponible para otras fichas.

La prueba `python3 -B -m unittest test_technical_readings` usa Chromium, Playwright y el servicio local actualizado.

### Actualizaciones del Brain

En Conocimiento, «Actualizaciones del Brain» abre una invitación temporal de un operador local de confianza. También se puede abrir el enlace directamente. Esta vista se ejecuta en un origen local independiente que sirve los tres recursos `custody.html`, `custody.css` y `custody.js`. Requiere un servicio de custodia compatible, un navegador actual con WebAuthn y verificación del usuario. La instalación básica del catálogo por sí sola no emite invitaciones.

El adaptador recibe el secreto de sesión en el fragmento, lo quita de la barra y usa POST JSON autenticado al mismo origen para `login`, `authenticate`, `view`, `check`, `start` y `decide` bajo /api/. No pegar claves privadas ni compartir enlaces. El servidor controla propuesta, permiso y activación. Una decisión solo se presenta como activa tras una nueva consulta verificada.
