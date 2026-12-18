"""Review the exact scoped withdrawal with the live service."""
import json
import shutil
import unittest
from urllib.request import Request, urlopen
from uuid import uuid4

from playwright.sync_api import sync_playwright, expect
from test_batch_review import fixture


class Scenario:
    def __init__(self, test):
        self.review, receipt = fixture(test, linked=True)
        self.inventory, self.target = [self.confirm(item) for item in receipt["items"][:2]]
        self.link = self.confirm(self.send("links", type="documents", origin=self.target, target=self.inventory,
                                           source="Mapa de uso"))
        self.key = dict(method="GET", pattern="/drafts")
        self.proposal = self.batch(operation="withdraw", type="route", key=self.key, base=self.target,
                                   reason="Se eliminó la ruta en el cambio 84 del contrato HTTP.", source="Cambio 84")

    def send(self, path, **body):
        url, token = self.review.split("#")
        data = dict(body, version=2, request_id=str(uuid4()))
        headers = {"Authorization": "Bearer " + token, "Content-Type": "application/json"}
        with urlopen(Request(url+"v2/"+path, json.dumps(data).encode(), headers), timeout=5) as r:
            return json.load(r)

    def batch(self, repository="acme/web", **item):
        result = self.send("batches", producer="api-indexer", source_revision="ref-84",
                           repository=repository, items=[item])
        return result["receipt"]["items"][0]

    def confirm(self, item, **fields):
        result = self.send("review", id=item["id"], revision=item["revision"], state="confirmed", **fields)
        return dict(id=result["id"], revision=result["revision"])


class Withdrawals(unittest.TestCase):
    def open(self, scenario):
        pw = self.enterContext(sync_playwright())
        browser = pw.chromium.launch(executable_path=shutil.which("chromium"))
        self.addCleanup(browser.close)
        page = browser.new_page(viewport={"width": 375, "height": 812})
        page.goto(scenario.review)
        page.locator("#knowledge").press("Enter")
        page.locator("#directory button").filter(has_text="acme/web").first.press("Enter")
        expect(page.locator("#inspector")).to_contain_text(scenario.target["id"])
        return page

    def test_scoped_confirmation_cancel_and_lost_response(self):
        scenario = Scenario(self)
        other = scenario.confirm(scenario.batch("acme/mobile", type="route", title="GET /drafts",
                                 values=dict(scenario.key, repo="acme/mobile"), source="Contrato móvil"))
        scenario.batch("acme/mobile", type="route", operation="withdraw", key=scenario.key, base=other,
                       reason="Ruta duplicada", source="Cambio 85")
        page = self.open(scenario)
        panel = page.locator("#inspector")
        expect(page.locator("#directory")).to_contain_text("Retiradas por revisar · 2")
        for text in [scenario.proposal["id"], "acme/web", "cambio 84", "Contrato HTTP", "Cambio 84",
                     "Vínculos visibles · 1", "Documenta · Inventario de arquitectura"]:
            expect(panel).to_contain_text(text)
        panel.locator("summary").press("Enter")
        expect(panel).to_contain_text("api-indexer")
        self.assertTrue(page.evaluate("document.documentElement.scrollWidth <= innerWidth"))
        action = panel.get_by_role("button", name="Revisar retirada")
        action.press("Enter")
        for text in ["acme/web", "/drafts", "GET", scenario.target["id"]]:
            expect(page.locator("#edit")).to_contain_text(text)
        expect(page.locator("#edit footer button").first).to_be_focused()
        page.keyboard.press("Escape")
        expect(action).to_be_focused()
        action.press("Enter")
        sent = []

        def lose_response(route):
            sent.append(route.request.post_data_json)
            if len(sent) == 1:
                self.assertTrue(route.fetch().ok)
                route.abort()
            else:
                route.continue_()

        page.route("**/v2/review", lose_response)
        page.locator("#save").press("Enter")
        expect(page.locator("#edit .error")).to_contain_text("Resultado desconocido")
        page.locator("#save").press("Enter")
        expect(page.locator("#status")).to_contain_text("Retirada confirmada")
        self.assertEqual(sent[0], sent[1])
        expect(page.locator("#directory")).to_contain_text("Retiradas por revisar · 1")
        expect(panel).to_contain_text(other["id"])
        expect(panel).not_to_contain_text(scenario.target["id"])

    def test_changed_impact_then_changed_revision(self):
        scenario = Scenario(self)
        page = self.open(scenario)
        panel = page.locator("#inspector")
        action = panel.get_by_role("button", name="Revisar retirada")
        action.press("Enter")
        scenario.send("review", state="withdrawn", **scenario.link)
        page.locator("#save").press("Enter")
        expect(panel).to_contain_text("Vínculos visibles · 0")
        expect(page.locator("#status")).to_contain_text("Revisa de nuevo el impacto")
        action.press("Enter")
        proposal = scenario.batch(type="route", base=scenario.target, title="Ruta activa", source="Corrección",
                                  values=dict(scenario.key, repo="acme/web"))
        scenario.confirm(proposal, base=scenario.target)
        page.locator("#save").press("Enter")
        expect(panel).to_contain_text("Ahora está vigente la rev. 3")
        expect(action).to_have_count(0)
        expect(panel.get_by_role("button", name="Ver ficha actual")).to_be_visible()
        panel.get_by_role("button", name="Descartar propuesta").press("Enter")
        page.locator("#save").press("Enter")
        expect(page.locator("#status")).to_contain_text("Propuesta descartada")
        expect(panel).to_contain_text("Ruta activa")
        expect(page.locator("#directory")).not_to_contain_text("Retiradas por revisar")
