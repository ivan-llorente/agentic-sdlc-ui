"""Review the demo over HTTP with a keyboard and stale sessions."""
from pathlib import Path
import shutil
import signal
import subprocess
import sys
import unittest

from playwright.sync_api import sync_playwright, expect

DEMO = Path(__file__).resolve().parents[1] / "agentic-sdlc-brain/demo.py"


class Transfer(unittest.TestCase):
    def test_move_review(self):
        for approve in (True, False):
            with self.subTest(approve=approve), sync_playwright() as pw:
                proc = subprocess.Popen([sys.executable, "-B", DEMO], stdout=subprocess.PIPE, text=True)
                try:
                    url = proc.stdout.readline().strip()
                    browser = pw.chromium.launch(executable_path=shutil.which("chromium"))
                    page = browser.new_page(viewport={"width": 1220, "height": 975})
                    other = browser.new_page()
                    for tab in (page, other):
                        tab.goto(url)
                        expect(tab.locator("#project")).to_have_text("Laboratorio")
                        tab.locator("#knowledge").press("Enter")
                        tab.locator("#directory button").filter(has_text="Traslado").press("Enter")
                        expect(tab.locator(".comparison")).to_contain_text(["a.txt"])
                        expect(tab.locator(".comparison")).to_contain_text("b.txt")
                        expect(tab.locator("#inspector")).to_contain_text("demo/exportador@a6f2891")
                        expect(tab.locator("#inspector")).to_contain_text("2025-03-08")
                    label = "Confirmar continuidad" if approve else "Descartar propuesta"
                    page.set_viewport_size({"width": 360, "height": 780})
                    self.assertTrue(page.evaluate("document.documentElement.scrollWidth <= innerWidth"))
                    action = page.get_by_role("button", name=label)
                    action.press("Enter")
                    expect(page.locator("#edit footer button").first).to_be_focused()
                    page.keyboard.press("Escape")
                    expect(action).to_be_focused()
                    action.press("Enter")
                    other.get_by_role("button", name=label).press("Enter")
                    page.locator("#save").press("Enter")
                    expect(page.locator("#inspector details")).to_contain_text("a.txt")
                    if approve:
                        expect(page.locator("#inspector details")).to_contain_text("b.txt")
                    else:
                        expect(page.locator("#inspector details")).not_to_contain_text("b.txt")
                    expect(page.locator("#inspector")).to_contain_text("Conservar referencia")
                    other.locator("#save").press("Enter")
                    expect(other.locator("#edit .error")).to_contain_text("actualiza")
                    browser.close()
                finally:
                    proc.send_signal(signal.SIGINT)
                    proc.wait(timeout=8)
                    proc.stdout.close()
