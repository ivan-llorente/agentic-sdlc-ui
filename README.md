# Agentic SDLC · Memoria de decisiones

Interfaz web de propuesta, revisión y consulta. El servicio local entrega los tres archivos de la interfaz desde el mismo origen. Las fuentes se muestran como texto declarado. La vista se actualiza al consultar o al pulsar el botón de actualización. No abras el HTML directamente.

La prueba opcional requiere Playwright para Python y Chromium (en PATH o instalado por Playwright). Desde el directorio padre ejecuta `python3 agentic-sdlc-ui/test_ui.py`. Usa un directorio temporal y datos ficticios.

## Probar el recorrido completo

Prototipo para un único usuario local de confianza. Usa Python 3.11 o posterior en Linux o macOS. El servicio y el cliente usan la biblioteca estándar. Desde un directorio de trabajo nuevo, deja estos tres repositorios como hermanos.

```sh
git clone https://github.com/ivan-llorente/agentic-sdlc.git
git clone https://github.com/ivan-llorente/agentic-sdlc-brain.git
git clone https://github.com/ivan-llorente/agentic-sdlc-ui.git
python3 agentic-sdlc-brain/server.py --project laboratorio --data ./datos-lab
```

Abre en tu navegador local la URL privada impresa por el servicio. Solo se escucha en 127.0.0.1. Usa «Nueva propuesta» en la web o ejecuta este ejemplo ficticio en otra terminal desde el mismo directorio padre.

```sh
python3 agentic-sdlc/recall.py --data ./datos-lab propose --title 'Conservar referencia' --body 'El importador Norte la usa hasta migrar a v2.' --source 'Contrato CSV v1 §3'
python3 agentic-sdlc/recall.py --data ./datos-lab find referencia
```

La primera consulta devuelve una lista vacía. En «Por revisar», actualiza, lee la propuesta y confirma. Repite la consulta desde otra terminal. Reinicia el servidor con el mismo directorio y repite. Para retirar el registro usa «Confirmadas» y «Retirar». La consulta siguiente debe quedar vacía. Al reiniciar cambia la URL de revisión.

Usa un directorio privado nuevo por proyecto fuera de los repositorios. No compartas la URL, el historial de consola, la base ni client.json. Las credenciales de sesión son locales. No hay aislamiento frente a otros procesos con tu cuenta, acreditación individual, cifrado en disco ni autorización empresarial. No expongas el puerto ni uses datos sensibles. Retirar excluye de consultas futuras y conserva el historial local. No borra copias ya leídas. Confirmar una decisión no crea una norma.
