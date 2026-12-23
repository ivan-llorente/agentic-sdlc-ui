"""Optional browser test. Requires Playwright and Chromium, plus sibling repos."""
import json
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]


class ReviewTest(unittest.TestCase):
    def test_retry_and_homonyms_by_keyboard(self):
        with tempfile.TemporaryDirectory() as data, sync_playwright() as pw:
            proc = subprocess.Popen([sys.executable, "-B", ROOT / "agentic-sdlc-brain/server.py",
                                     "--data", data, "--project", "Local", "--port", "0"],
                                    stdout=subprocess.PIPE, text=True)
            self.addCleanup(proc.stdout.close)
            self.addCleanup(proc.wait, timeout=5)
            self.addCleanup(proc.terminate)
            url = proc.stdout.readline().strip()
            browser = pw.chromium.launch(executable_path=shutil.which("chromium"))
            page = browser.new_page(viewport={"width": 360, "height": 780})
            page.set_default_timeout(5000)
            page.goto(url)
            expect(page.locator("#project")).to_have_text("Local")

            def press(label):
                page.get_by_role("button", name=label, exact=True).press("Enter")

            def lost_response(route):
                # Commit on the real server, cut the response before the page receives it.
                response = route.fetch()
                self.assertEqual(response.status, 200)
                route.abort()

            for reason in ("Primera", "Segunda"):
                page.locator("#create").press("Enter")
                page.locator("[name=title]").fill("Igual")
                page.locator("textarea").fill(reason)
                page.locator("[name=source]").fill("Doc")
                if reason == "Primera":
                    page.route("**/v1/decisions", lost_response, times=1)
                    press("Enviar a revisión")
                    expect(page.locator("#compose .error")).to_contain_text("conserva la clave")
                press("Enviar a revisión")
                expect(page.locator("#detail")).to_contain_text(reason)
                expect(page.locator("#list button")).to_have_count(1)
                press("Confirmar")
                page.locator("#accept").press("Enter")
                expect(page.locator("#detail")).to_contain_text("Confirmada")

            expect(page.locator("#list button")).to_have_count(2)
            page.locator("#list button").last.press("Enter")
            expect(page.locator("#detail")).to_contain_text("Primera")
            identity = page.locator("#list button[aria-current=true] span").last.inner_text()
            press("Ver vínculos")
            expect(page.locator("#inspector")).to_be_focused()
            expect(page.locator("#inspector")).to_contain_text(identity)
            press("Ver decisión")
            expect(page.locator("#detail")).to_be_focused()
            expect(page.locator("#detail")).to_contain_text(identity)
            press("Conocimiento")
            expect(page.locator("#inspector")).to_contain_text(identity)
            press("Confirmadas")
            expect(page.locator("#detail")).to_contain_text(identity)
            other = browser.new_page()
            other.goto(url)
            other.locator("#list button").filter(has_text=identity).press("Enter")
            other.get_by_role("button", name="Retirar", exact=True).press("Enter")
            other.locator("#accept").press("Enter")
            expect(other.locator("#list button")).to_have_count(1)
            press("Ver vínculos")
            expect(page.locator("#inspector")).to_contain_text("No se puede continuar")
            expect(page.locator("#explorer")).not_to_contain_text("Segunda")
            expect(page.locator("#explorer")).not_to_contain_text("Primera")
            press("Volver al catálogo")
            expect(page.locator("#inspector")).to_contain_text("Segunda")
            self.assertTrue(page.evaluate("document.documentElement.scrollWidth <= innerWidth"))
            browser.close()

    def test_review(self):
        with tempfile.TemporaryDirectory() as data, sync_playwright() as pw:
            server = subprocess.Popen([sys.executable, "-B", ROOT / "agentic-sdlc-brain/server.py",
                                       "--data", data, "--project", "Laboratorio", "--port", "0"],
                                      stdout=subprocess.PIPE, text=True)
            try:
                url = server.stdout.readline().strip()
                browser = pw.chromium.launch(executable_path=shutil.which("chromium"))
                page = browser.new_page(viewport={"width": 1280, "height": 800})
                page.set_default_timeout(4000)
                page.goto(url)
                expect(page.locator("#project")).to_have_text("Laboratorio")
                self.assertNotIn("#", page.url)

                def lookup():
                    return json.loads(subprocess.check_output([
                        sys.executable, ROOT / "agentic-sdlc/recall.py",
                        "--data", data, "find", "referencia"]))["items"]

                def click(name):
                    page.get_by_role("button", name=name, exact=True).click()

                page.locator("#create").click()
                page.locator("[name=title]").fill("Conservar la columna de referencia")
                page.locator("textarea").fill("El importador Norte usa esta columna. Revisar al migrar a v2.")
                page.locator("[name=source]").fill("Contrato CSV v1 §3")
                click("Enviar a revisión")
                expect(page.locator("#detail")).to_contain_text("Norte")
                self.assertEqual(lookup(), [])
                click("Confirmar")
                page.keyboard.press("Escape")
                self.assertEqual(lookup(), [])
                click("Confirmar")
                page.locator("#accept").press("Enter")
                expect(page.locator("#detail")).to_contain_text("Confirmada")
                self.assertEqual(lookup()[0]["source"], "Contrato CSV v1 §3")
                page.reload()
                expect(page.locator("#detail")).to_contain_text("Norte")
                page.set_viewport_size({"width": 360, "height": 740})
                self.assertTrue(page.evaluate("document.documentElement.scrollWidth <= innerWidth"))
                page.locator("#query").fill("ausente")
                expect(page.locator("#detail")).to_contain_text("Sin coincidencias")
                page.locator("#query").fill("norte")
                click("Retirar")
                page.locator("#accept").click()
                expect(page.locator("#detail")).to_contain_text("Aún no hay")
                self.assertEqual(lookup(), [])
                browser.close()
            finally:
                server.terminate()
                server.wait(timeout=5)
                server.stdout.close()


if __name__ == "__main__":
    unittest.main()
