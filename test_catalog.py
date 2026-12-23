"""Cross-repository acceptance check with a fresh project and runtime-only vocabulary."""
import hashlib
import json
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from uuid import uuid4

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
SERVER = ROOT / "agentic-sdlc-brain/server.py"
CLI = ROOT / "agentic-sdlc/recall.py"


def fingerprint():
    files = [SERVER, CLI, *SERVER.parent.glob("*.py")]
    files += [Path(__file__).parent / f for f in ("app.js", "knowledge.js", "app.css", "index.html")]
    return {path: hashlib.sha256(path.read_bytes()).digest() for path in files}


class CatalogUI(unittest.TestCase):
    def test_hot_publication_from_open_session(self):
        before = fingerprint()
        with tempfile.TemporaryDirectory() as data, sync_playwright() as pw:
            server = subprocess.Popen([sys.executable, "-B", SERVER, "--data", data,
                                       "--project", "Demo", "--port", "0"],
                                      stdout=subprocess.PIPE, text=True)
            try:
                url = server.stdout.readline().strip()
                browser = pw.chromium.launch(executable_path=shutil.which("chromium"))
                page = browser.new_page(viewport={"width": 1280, "height": 860})
                page.set_default_timeout(4000)
                errors = []
                page.on("pageerror", lambda e: errors.append(str(e)))

                def cli(*args):
                    return json.loads(subprocess.check_output([sys.executable, "-B", CLI, "--data", data, *args]))

                def click(name):
                    page.get_by_role("button", name=name, exact=True).click()

                def field(name):
                    return page.locator('#fields [name="' + name + '"]')

                def save(source):
                    field("source").fill(source)
                    page.locator("#save").press("Enter")
                    expect(page.locator("#edit")).not_to_be_visible()

                def confirm():
                    click("Confirmar")
                    page.locator("#save").press("Enter")
                    expect(page.locator("#edit")).not_to_be_visible()

                page.goto(url)
                expect(page.locator("#project")).to_have_text("Demo")
                old = cli("propose", "--kind", "ADR", "--title", "Cambio",
                          "--body", "Mantener el horario por compatibilidad.", "--source", "Doc v1")
                click("Por revisar")
                click("Confirmar")
                page.locator("#accept").click()
                expect(page.locator("#detail")).to_contain_text("Confirmada")
                click("Conocimiento")
                expect(page.locator("#catalogBar")).to_contain_text("versión 1")
                kind, prop, rel = ["x" + uuid4().hex[:12] for _ in range(3)]
                click("Tipos de ficha")
                field("id").fill(kind)
                field("label").fill("Ventana")
                field("description").fill("Intervalo de mantenimiento")
                click("Añadir propiedad")
                field("property").fill(prop)
                field("propertyLabel").fill("Zona")
                field("required").check()
                save("Glosario v1")
                expect(page.locator("#catalogBar")).to_contain_text("versión 2")
                click("Tipos de vínculo")
                field("id").fill(rel)
                field("label").fill("limita")
                field("inverse").fill("limitada por")
                field("description").fill("Restringe el horario")
                field("target").select_option(kind)
                save("Glosario v2")
                expect(page.locator("#catalogBar")).to_contain_text("versión 3")
                click("Nueva ficha")
                field("itemTitle").fill("Viernes")
                field("value-" + prop).fill("UTC <b>literal</b>")
                save("Calendario v1")
                self.assertEqual(len(cli("items")["items"]), 1)
                confirm()
                expect(page.locator("#inspector")).to_contain_text("UTC <b>literal</b>")
                page.locator("#directory button").filter(has_text="Cambio").click()
                click("Vincular ficha")
                key = next(x["id"] for x in cli("items")["items"] if x["type"] == kind)
                field("target").select_option(key)
                save("Acta v1")
                confirm()
                expect(page.locator("#inspector")).to_contain_text("Fuente del vínculo")
                self.assertEqual(cli("items", "--id", old["id"])["links"][0]["other"]["id"], key)
                self.assertEqual(cli("items", "--id", key)["links"][0]["other"]["source"], "Doc v1")
                fresh = browser.new_page(viewport={"width": 360, "height": 780})
                fresh.goto(url)
                expect(fresh.locator("#project")).to_have_text("Demo")
                fresh.get_by_role("button", name="Conocimiento").press("Enter")
                fresh.locator("#directory button").filter(has_text="Viernes").press("Enter")
                expect(fresh.locator(".edge")).to_contain_text("limitada por")
                self.assertTrue(fresh.evaluate("document.documentElement.scrollWidth <= innerWidth"))
                fresh.locator(".edge").press("Enter")
                expect(fresh.locator("#inspector")).to_contain_text("por compatibilidad")
                click("Tipos de ficha")
                field("definition").select_option(kind)
                field("label").fill("Turno")
                save("Glosario v3")
                fresh.locator("#refresh").click()
                expect(fresh.locator("#directory")).to_contain_text("Turno")
                self.assertEqual(cli("catalog", "--version", "3")["concepts"][1]["label"], "Ventana")
                self.assertEqual(cli("catalog")["concepts"][1]["label"], "Turno")
                self.assertEqual(errors, [])
                self.assertIsNone(server.poll())
                self.assertEqual(before, fingerprint())
                browser.close()
            finally:
                server.terminate()
                server.wait(timeout=5)
                server.stdout.close()
