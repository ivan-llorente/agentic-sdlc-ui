"""One real terminal submission and a person reviewing only its first proposal."""
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest
from urllib.request import Request, urlopen

from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]


def fixture(test, changes=False, linked=False):
    tmp = tempfile.TemporaryDirectory()
    test.addCleanup(tmp.cleanup)
    data = Path(tmp.name)
    service = subprocess.Popen([sys.executable, "-B", ROOT / "agentic-sdlc-brain/server.py",
                                "--project", "Laboratorio", "--data", data, "--port", "0"],
                               text=True, stdout=subprocess.PIPE)
    test.addCleanup(service.stdout.close)
    test.addCleanup(service.wait, 6)
    test.addCleanup(service.terminate)
    review = service.stdout.readline().strip()
    url, token = review.split("#")

    def entry(name, label, keys):
        props = [dict(id=k, label="Repositorio" if k == "repo" else k, primitive="string", required=True)
                 for k in ["repo"] + keys]
        return dict(id=name, label=label, description=label, properties=props,
                    identity=dict(owner="Platform", practice="api", scope="repository", repository_field="repo",
                                  cardinality="many" if keys else "one", fields=keys))

    document = dict(version=1, request_id="first", source="setup", relations=[], concepts=[
        entry("inventory", "Inventario", []), entry("route", "Ruta", ["method", "pattern"])])
    if linked:
        document["relations"].append(dict(id="documents", origin="route", target="inventory", label="Documenta",
                                          inverse="Documentado por", description="Uso en el inventario"))
        for prop, label in zip(document["concepts"][1]["properties"], ["Repositorio", "Método", "Ruta"]):
            prop["label"] = label
    if changes:
        document["concepts"][0]["properties"].extend([
            dict(id="team", label="Responsable", primitive="string", required=True),
            dict(id="note", label="Nota", primitive="string", required=False)])
    with urlopen(Request(url + "v2/catalog", json.dumps(document).encode(),
                         {"Authorization": "Bearer " + token, "Content-Type": "application/json"}), timeout=5) as r:
        test.assertEqual(json.load(r)["version"], 2)
    items = [dict(type="inventory", title="Inventario de arquitectura",
                  source="Manifiesto de servicios", values=dict(repo="acme/web"))]
    if changes:
        items[0]["values"].update(team="Plataforma", note="Por revisar")
    for method in ["GET", "POST"]:
        items.append(dict(type="route", title=method + " /drafts", source="Contrato HTTP del servicio" if linked else "API",
                          values=dict(repo="acme/web", method=method, pattern="/drafts")))
    body = dict(request_id="scan-18", version=2, producer="api-indexer", source_revision="a81c92",
                repository="acme/web", work=dict(system="board", id="T17"),
                observed_at="2026-03-08T10:15:00Z", items=items)
    output = subprocess.check_output([sys.executable, "-B", ROOT / "agentic-sdlc/recall.py",
                                      "--data", data, "batch"], input=json.dumps(body).encode(), timeout=6)
    return review, json.loads(output)["receipt"]


class BatchReview(unittest.TestCase):
    def test_keyboard_and_independent_review(self):
        review, receipt = fixture(self)
        with sync_playwright() as pw:
            browser = pw.chromium.launch(executable_path=shutil.which("chromium"))
            page = browser.new_page(viewport={"width": 375, "height": 812})
            page.goto(review)
            expect(page.locator("#project")).to_have_text("Laboratorio")
            page.locator("#knowledge").press("Enter")
            page.locator("#directory button").filter(has_text="Inventario").press("Enter")
            detail = page.locator("#inspector")
            block = detail.locator(".batch")
            for text in ["Ficha 1 de 3", "Cliente", "api-indexer", "acme/web", "a81c92", "board · T17",
                         "scan-18", "2026-03-08 10:15:00 UTC", receipt["received_at"][:10]]:
                expect(block).to_contain_text(text)
            self.assertTrue(page.evaluate("document.documentElement.scrollWidth <= innerWidth"))
            block.locator("summary").press("Enter")
            expect(block.locator("dl")).to_be_hidden()
            block.locator("summary").press("Enter")
            action = detail.get_by_role("button", name="Confirmar solo esta ficha")
            action.press("Enter")
            expect(page.locator("#edit")).to_contain_text("Las demás fichas conservan su estado")
            expect(page.locator("#edit footer button").first).to_be_focused()
            page.keyboard.press("Escape")
            expect(action).to_be_focused()
            action.press("Enter")
            page.locator("#save").press("Enter")
            expect(page.locator("#directory")).to_contain_text("Por revisar · 2")
            expect(page.locator("#directory")).to_contain_text("Confirmadas · 1")
            expect(block).to_contain_text("scan-18")
            expect(block).to_contain_text("independiente")
            browser.close()
