"""Review technical readings in the portal with a live local producer."""
from hashlib import sha256
import json
from pathlib import Path
import secrets
import shutil
import subprocess
import sys
import tempfile
import unittest
from urllib.request import Request, urlopen
from uuid import uuid4

from playwright.sync_api import sync_playwright, expect


class Readings(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.data = Path(tmp.name)
        server = Path(__file__).resolve().parents[1] / "agentic-sdlc-brain/server.py"
        service = subprocess.Popen([sys.executable, "-B", server, "--project", "Laboratorio",
                                    "--data", self.data, "--port", "0"], text=True, stdout=subprocess.PIPE)
        self.addCleanup(service.stdout.close)
        self.addCleanup(service.wait, 6)
        self.addCleanup(service.terminate)
        self.review = service.stdout.readline().strip()
        props = [dict(id=k, label=label, primitive="string", required=True)
                 for k, label in [("repo", "Repositorio"), ("path", "Ruta")]]
        identity = dict(owner="Platform", practice="api", scope="repository", repository_field="repo", fields=["path"])
        route = dict(id="route", label="Rutas", description="Puntos de acceso",
                     origin="derived", properties=props, identity=identity)
        self.send("catalog", version=1, source="Catálogo inicial", concepts=[route], relations=[])
        self.reading("acme/web", "c3", [])
        self.send("integrations", repository="acme/web", source_revision="c4", generation=0, source="CI")
        self.reading("acme/app", "c2", ["GET /drafts", "POST /drafts"])
        pw = self.enterContext(sync_playwright())
        browser = pw.chromium.launch(executable_path=shutil.which("chromium"))
        self.addCleanup(browser.close)
        self.page = browser.new_page(viewport={"width": 375, "height": 812})
        self.page.goto(self.review)
        self.page.locator("#knowledge").press("Enter")
        self.panel = self.page.locator("#inspector")
        self.directory = self.page.locator("#directory")
        expect(self.directory).to_contain_text("Lecturas técnicas · 2")

    def send(self, path, version=2, **fields):
        url, token = self.review.split("#")
        body = dict(version=version, request_id=str(uuid4()), **fields)
        raw = json.dumps(body, sort_keys=True, ensure_ascii=False, separators=(",", ":")).encode()
        if path == "batches":
            token = secrets.token_urlsafe(32)
            grant = dict(token_sha256=sha256(token.encode()).hexdigest(), digest=sha256(raw).hexdigest(),
                         producer=body["producer"], repository=body["repository"], type="route")
            permissions = self.data / "derived.json"
            permissions.touch(mode=0o600)
            permissions.write_text(json.dumps(dict(project="Laboratorio", grants=[grant])), encoding="utf-8")
        headers = {"Authorization": "Bearer " + token, "Content-Type": "application/json"}
        with urlopen(Request(url+"v2/"+path, raw, headers), timeout=5) as response:
            self.assertEqual(response.status, 200)

    def reading(self, repo, revision, paths, generation=0):
        items = [dict(type="route", title=path, source="Contrato HTTP", values=dict(repo=repo, path=path))
                 for path in paths]
        self.send("batches", producer="Indexador", source_revision=revision, repository=repo,
                  snapshot=dict(type="route", complete=True, count=len(paths), generation=generation), items=items)

    def select(self, name):
        row = self.directory.get_by_role("button", name=name)
        row.press("Enter")
        expect(row).to_have_attribute("aria-current", "true")
        expect(self.panel).to_be_focused()

    def test_scoped_empty_reading_and_related_facts(self):
        self.select("acme/web · Rutas")
        for text in ["c3", "c4", "Revisiones distintas", "encontró 0 fichas en este ámbito"]:
            expect(self.panel).to_contain_text(text)
        expect(self.panel).not_to_contain_text("GET /drafts")
        self.reading("acme/web", "c4", ["GET /drafts"], generation=1)
        self.page.locator("#knowledge").press("Enter")
        expect(self.directory).to_contain_text("Confirmadas · 3")
        self.select("acme/web · Rutas")
        expect(self.panel).not_to_contain_text("Revisiones distintas")
        expect(self.panel).not_to_contain_text("POST /drafts")
        self.select("acme/app · Rutas")
        expect(self.panel).to_contain_text("Sin información")
        self.panel.get_by_role("button", name="GET /drafts").press("Enter")
        expect(self.panel).to_contain_text("Gestionada por el productor")
        expect(self.panel).to_contain_text("acme/app")
        expect(self.panel.get_by_role("button", name="Retirar")).to_have_count(0)
        self.assertTrue(self.page.evaluate("document.documentElement.scrollWidth <= innerWidth"))
        self.panel.get_by_role("button", name="Ver lectura").press("Enter")
        expect(self.panel).to_contain_text("POST /drafts")
        self.panel.get_by_role("button", name="Volver al listado").press("Enter")
        expect(self.directory.get_by_role("button", name="acme/app · Rutas")).to_be_focused()

    def test_unavailable_is_not_empty_and_partial_responses_are_not_mixed(self):
        self.select("acme/app · Rutas")
        page = self.page
        refresh = page.locator("#refresh")
        page.route("**/v2/pending", lambda route: route.fulfill(status=403), times=1)
        refresh.press("Enter")
        expect(page.locator("#status")).to_contain_text("Acceso denegado")
        expect(self.directory).to_be_empty()
        expect(self.panel).not_to_contain_text("acme/app")
        expect(self.panel).not_to_contain_text("0 fichas")
        page.locator("#knowledge").press("Enter")
        self.select("acme/app · Rutas")

        def incomplete(route):
            response = route.fetch()
            route.fulfill(response=response, json=dict(response.json(), items=[]))

        page.route("**/v2/items", incomplete, times=1)
        refresh.press("Enter")
        expect(page.locator("#status")).to_contain_text("Actualiza la vista")
        expect(self.directory).to_be_empty()
        expect(self.panel).not_to_contain_text("0 fichas")
        refresh.press("Enter")
        expect(self.panel).to_contain_text("POST /drafts")
