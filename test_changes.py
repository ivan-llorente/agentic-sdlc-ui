"""Review a proposed change, including a concurrent decision in another session."""
import json
import shutil
import unittest
from urllib.request import Request, urlopen
from playwright.sync_api import sync_playwright, expect
from test_batch_review import fixture


def scenario(test):
    review, receipt = fixture(test, changes=True)
    url, token = review.split("#")

    def send(path, **body):
        with urlopen(Request(url+"v2/"+path, json.dumps(dict(body, version=2)).encode(),
                             {"Authorization": "Bearer "+token, "Content-Type": "application/json"}), timeout=5) as r:
            return json.load(r)

    subject = receipt["items"][0]["id"]
    base = dict(id=subject, revision=2)
    send("review", request_id="start", id=subject, revision=1, state="confirmed")
    for pos, team in enumerate(["Experiencia", "Infraestructura"], 1):
        item = dict(type="inventory", title="Inventario de arquitectura", source="Catálogo de servicios",
                    base=base, values=dict(repo="acme/web", team=team))
        send("batches", request_id="update-"+str(pos), producer="inventory", source_revision="ref-"+str(pos),
             repository="acme/web", items=[item])
    return review


class Changes(unittest.TestCase):
    def test_conflict(self):
        review = scenario(self)
        with sync_playwright() as pw:
            browser = pw.chromium.launch(executable_path=shutil.which("chromium"))
            pages = [browser.new_page(viewport={"width": 375, "height": 812}) for _ in range(2)]
            for i, page in enumerate(pages):
                page.goto(review)
                page.locator("#knowledge").press("Enter")
                expect(page.locator("#directory")).to_contain_text("Cambios por revisar · 2")
                page.locator("#directory button").filter(has_text="ref-"+str(i+1)).press("Enter")
                panel = page.locator("#inspector")
                expect(panel).to_contain_text("Se elimina")
                self.assertTrue(page.evaluate("document.documentElement.scrollWidth <= innerWidth"))
                action = panel.get_by_role("button", name="Confirmar cambio")
                action.press("Enter")
                expect(page.locator("#edit footer button").first).to_be_focused()
                page.keyboard.press("Escape")
                expect(action).to_be_focused()
                action.press("Enter")
            first, second = pages
            first.locator("#save").press("Enter")
            expect(first.locator("#status")).to_contain_text("Cambio confirmado · rev. 3")
            expect(first.locator("#inspector")).to_contain_text("Historial de contenido · 2")
            second.locator("#save").press("Enter")
            expect(panel).to_contain_text("Ahora está vigente la rev. 3")
            expect(action).to_have_count(0)
            panel.get_by_role("button", name="Descartar propuesta").press("Enter")
            second.locator("#save").press("Enter")
            expect(second.locator("#status")).to_contain_text("Propuesta descartada")
            expect(panel).to_contain_text("Experiencia")
            expect(second.locator("#directory")).not_to_contain_text("Cambios por revisar")
            browser.close()
