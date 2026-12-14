#!/usr/bin/env python3
"""
Visual acceptance & performance verification script for Sơn Hải Nguyên Giới.
Renders ALL 11 mandatory viewpoints + HUD desktop + mobile touch view in real headless Chrome WebGL2.
"""
import json
import os
import sys
import time
from playwright.sync_api import sync_playwright

BASE_URL = os.environ.get("SHNG_URL", "http://127.0.0.1:4173")
OUT_DIR = os.environ.get("SHNG_OUT", "/home/antigravity/son-hai-nguyen-gioi/screenshots")
os.makedirs(OUT_DIR, exist_ok=True)

VIEWPOINTS = [
    ("01", "continent-offshore"),
    ("02", "ocean-skim"),
    ("03", "sea-cliffs"),
    ("04", "coastline-high"),
    ("05", "ocean-waterfall"),
    ("06", "primordial-valley"),
    ("07", "above-clouds"),
    ("08", "rift-canyon"),
    ("09", "archipelago"),
    ("10", "open-horizon"),
    ("11", "abyss-underwater"),
]


def main():
    results = []
    console_errors = []
    page_errors = []

    with sync_playwright() as p:
        browser = p.chromium.launch(
            executable_path="/usr/bin/google-chrome",
            headless=True,
            args=[
                "--use-gl=angle",
                "--use-angle=swiftshader",
                "--enable-webgl",
                "--ignore-gpu-blocklist",
            ],
        )

        # Desktop 1280x720 context
        context = browser.new_context(viewport={"width": 1280, "height": 720}, device_scale_factor=1)
        page = context.new_page()

        page.on("console", lambda msg: console_errors.append(msg.text) if msg.type == "error" else None)
        page.on("pageerror", lambda err: page_errors.append(str(err)))

        print(f"Loading {BASE_URL} ...")
        page.goto(f"{BASE_URL}/?view=continent-offshore&t=12.0", wait_until="domcontentloaded", timeout=60000)
        page.wait_for_function("() => window.__SHNG__ && window.__SHNG__.ready === true", timeout=60000)
        page.evaluate("() => window.__SHNG__.waitFrames(2)")
        time.sleep(0.2)

        # Capture 00 HUD desktop check
        hud_path = os.path.join(OUT_DIR, "00-desktop-hud.png")
        page.evaluate("() => window.__SHNG__.setPaused(true)")
        page.screenshot(path=hud_path, timeout=60000)
        page.evaluate("() => window.__SHNG__.setPaused(false)")
        print(f"Captured {hud_path}")

        # Test interactive flight input (hold W briefly, verify position changes)
        pos_before = page.evaluate("() => window.__SHNG__.getState().pos")
        page.keyboard.down("KeyW")
        page.evaluate("() => window.__SHNG__.waitFrames(2)")
        page.keyboard.up("KeyW")
        pos_after = page.evaluate("() => window.__SHNG__.getState().pos")
        moved = sum((a - b) ** 2 for a, b in zip(pos_before, pos_after)) ** 0.5
        print(f"Flight input movement test: delta={moved:.2f} m")

        # Hide HUD & switch through all 11 viewpoints cleanly
        page.evaluate("() => window.__SHNG__.setHud(false)")

        for order, vid in VIEWPOINTS:
            ok = page.evaluate(f"() => window.__SHNG__.setView('{vid}')")
            if not ok:
                raise RuntimeError(f"Viewpoint {vid} failed to activate")
            page.evaluate("() => window.__SHNG__.setTime(12.0)")
            telemetry = page.evaluate("() => window.__SHNG__.waitFrames(2)")
            out_path = os.path.join(OUT_DIR, f"{order}-{vid}.png")
            page.evaluate("() => window.__SHNG__.setPaused(true)")
            page.screenshot(path=out_path, timeout=60000)
            page.evaluate("() => window.__SHNG__.setPaused(false)")
            app_errors = page.evaluate("() => window.__SHNG__.getErrors()")
            state = page.evaluate("() => window.__SHNG__.getState()")
            print(
                f"[{order}] {vid}: pos={ [round(v) for v in state['pos']] } "
                f"frame={telemetry['frameMs']:.1f}ms draws={telemetry['drawCalls']} "
                f"tris={telemetry['triangles']} flora={telemetry['floraInstances']} errs={len(app_errors)}"
            )
            results.append(
                {
                    "order": order,
                    "viewId": vid,
                    "mood": state["mood"],
                    "pos": state["pos"],
                    "telemetry": telemetry,
                    "appErrors": app_errors,
                    "screenshot": out_path,
                }
            )

        context.close()

        # Mobile 390x844 touch HUD check
        m_ctx = browser.new_context(
            viewport={"width": 390, "height": 844},
            has_touch=True,
            is_mobile=True,
            device_scale_factor=1,
        )
        m_page = m_ctx.new_page()
        m_page.on("console", lambda msg: console_errors.append(msg.text) if msg.type == "error" else None)
        m_page.on("pageerror", lambda err: page_errors.append(str(err)))
        m_page.goto(f"{BASE_URL}/?view=ocean-waterfall&t=12.0&quality=1", wait_until="domcontentloaded", timeout=60000)
        m_page.wait_for_function("() => window.__SHNG__ && window.__SHNG__.ready === true", timeout=60000)
        m_page.evaluate("() => window.__SHNG__.waitFrames(2)")
        m_path = os.path.join(OUT_DIR, "12-mobile-touch.png")
        m_page.evaluate("() => window.__SHNG__.setPaused(true)")
        m_page.screenshot(path=m_path, timeout=60000)
        print(f"Captured {m_path}")
        m_ctx.close()

        browser.close()

    summary = {
        "baseUrl": BASE_URL,
        "flightMovedMeters": moved,
        "consoleErrors": console_errors,
        "pageErrors": page_errors,
        "viewpoints": results,
    }
    report_path = os.path.join(OUT_DIR, "report.json")
    with open(report_path, "w", encoding="utf-8") as f:
        json.dump(summary, f, indent=2)
    print(f"Saved report -> {report_path}")

    if console_errors or page_errors or any(r["appErrors"] for r in results) or moved < 1.0:
        print("ACCEPTANCE ERRORS DETECTED:", console_errors, page_errors)
        sys.exit(1)


if __name__ == "__main__":
    main()
