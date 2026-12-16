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
