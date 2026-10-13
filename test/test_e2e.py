"""Browser tests for Grow Melbourne (TC-21 to TC-31, TC-39, TC-40 in the test report).

What is tested
    The pages a resident uses, driven through a real Chrome: the Plant-at-home walkthrough
    (Epic 7) and the parts of the report flow that changed with it — picking several reasons,
    and the map refusing a pin it has not been able to check yet.

How it is tested
    Playwright drives the locally installed Chrome against the built site on
    http://localhost:4173. Every /api/* call is answered by the Api class below, so:
      - no test writes to the production database,
      - no test spends model credit or waits on the real model, and
      - a failure (503, 429, empty answer) can be produced on demand.
    Each case ends with a screenshot and a row in results.json. Both are written outside the
    repository, under %TEMP%/grow-melbourne-tests (set GM_TEST_OUT to put them somewhere else);
    the run prints the folder when it finishes.

Setup, from the repository root:
    cd frontend && npm ci && npm run build && npx vite preview --port 4173
    pip install playwright requests
    python test/test_e2e.py            # all cases
    python test/test_e2e.py TC-29      # one case
"""
import json
import os
import re
import sys
import tempfile
import time
import traceback

import requests
from playwright.sync_api import expect, sync_playwright

# Screenshots and results are build output, so they are kept out of the repository.
OUT = os.environ.get("GM_TEST_OUT") or os.path.join(tempfile.gettempdir(), "grow-melbourne-tests")
SHOTS = os.path.join(OUT, "screenshots")
APP = "http://localhost:4173/"
PROD = "https://grow-melbourne.com"
expect.set_options(timeout=15000)

# Two plants in the shape the page expects, so a test never depends on what the model says.
PLANTS = [
    {
        "id": "correa-alba", "commonName": "White Correa", "scientificName": "Correa alba",
        "matureSize": "1-2 m tall, 1-2 m wide", "lightAndSoil": "Full sun to part shade, drains freely",
        "wildlife": "Nectar for honeyeaters", "reason": "Copes with clay and keeps its size near a path.",
        "plantingWindow": "Autumn or early spring", "source": "Yarra Ranges plant directory",
        "sourceUrl": "https://www.yarraranges.vic.gov.au/",
    },
    {
        "id": "dianella-revoluta", "commonName": "Black-anther Flax-lily", "scientificName": "Dianella revoluta",
        "matureSize": "0.5-1 m tall", "lightAndSoil": "Sun or shade, tolerates dry soil",
        "wildlife": "Berries for small birds", "reason": "Low and tough, good along a fence line.",
        "plantingWindow": "Autumn or spring", "source": "Yarra Ranges plant directory",
        "sourceUrl": "https://www.yarraranges.vic.gov.au/",
    },
]


class Api:
    """What the app's /api/* calls receive in the current test.

    `plants` is either the list to return or an HTTP status to fail with; `plant_bodies` keeps
    every request body, so a test can check what the page actually sent.
    """

    def __init__(self, live_spots):
        self.live_spots = live_spots
        self.reset()

    def reset(self):
        self.spots = "live"        # "live" | "error" | list
        self.plants = PLANTS       # list to return, or an int status to fail with
        self.plant_bodies = []
        self.report = "ok"         # "ok" | "error"
        self.posted = []

    def handle(self, route):
        req = route.request
        path = req.url.split("4173", 1)[1]
        if path.startswith("/api/spots") and req.method == "GET":
            if self.spots == "error":
                return route.fulfill(status=503, body="down")
            return route.fulfill(status=200, json=self.live_spots if self.spots == "live" else self.spots)
        if path == "/api/plants" and req.method == "POST":
            self.plant_bodies.append(json.loads(req.post_data))
            if isinstance(self.plants, int):
                return route.fulfill(status=self.plants, json={"detail": "unavailable"})
            return route.fulfill(status=200, json=self.plants)
        if path == "/api/reports" and req.method == "POST":
            self.posted.append(json.loads(req.post_data))
            if self.report == "error":
                return route.fulfill(status=500, body="database down")
            return route.fulfill(status=200, json={"reference": "GM-TEST"})
        return route.fulfill(status=404, body="not mocked")


API: Api
CASES = []


def case(cid, feature):
    def wrap(fn):
        CASES.append((cid, feature, fn))
        return fn
    return wrap


# ---------------------------------------------------------------- helpers

def open_what_to_plant(page):
    """Open #/plant and show step 1. The step list works whether or not the 3D garden loaded,
    so these tests do not depend on WebGL being available."""
    page.goto(APP + "#/plant")
    page.get_by_role("button", name="What to plant").click()
    expect(page.get_by_role("button", name="Find plants")).to_be_visible()


def fill_spot(page, space="Garden bed", description="Faces north, clay soil, full sun after lunch"):
    if space:
        page.get_by_role("radio", name=space).check()
    page.locator("#plant-description").fill(description)


def alert_text(page):
    page.wait_for_selector("[role=alert]")
    return " | ".join(a.inner_text().strip() for a in page.locator("[role=alert]").all())


def report_map_box(page):
    for canvas in page.locator("[role=dialog] canvas.maplibregl-canvas").all():
        box = canvas.bounding_box()
        if box and box["width"] > 100:
            return box
    raise AssertionError("the report map did not render")


def place_pin(page, place="Clayton"):
    """Jump to a suburb, then click points until the map accepts one. The map refuses roads,
    buildings, and anywhere it has not finished checking, so a grid search is needed."""
    dialog = page.locator("[role=dialog]")
    dialog.locator("#jump").fill(place)
    dialog.get_by_role("button", name="Go").click()
    page.wait_for_timeout(3000)
    box = report_map_box(page)
    for dy in (0, -40, 40, -80, 80, -120, 120):
        for dx in (0, -45, 45, -90, 90, -135, 135):
            page.mouse.click(box["x"] + box["width"] / 2 + dx, box["y"] + box["height"] / 2 + dy)
            page.wait_for_timeout(400)
            text = dialog.inner_text()
            if re.search(r"-3\d\.\d{5}, 14\d\.\d{5}", text) and not re.search(
                r"Zoom in closer|on the road|is a building|still loading|could not load|brought into view|into view", text
            ):
                return
    raise AssertionError("no accepted pin after the grid search")


# ---------------------------------------------------------------- Plant at home (Epic 7)

@case("TC-21", "Plant at home - plant suggestions")
def tc21(page):
    open_what_to_plant(page)
    fill_spot(page)
    page.get_by_role("button", name="Find plants").click()
    cards = page.locator("article").filter(has_text="White Correa")
    expect(cards.first).to_be_visible()
    panel = page.locator("[aria-labelledby=plant-panel-title]").inner_text()
    for wanted in ("Correa alba", "Mature size", "Light and soil", "Wildlife", "Why it suits you", "AI"):
        assert wanted in panel, wanted
    body = API.plant_bodies[-1]
    assert body == {"space": "bed", "nearServiceLines": False, "underPowerLines": False,
                    "description": "Faces north, clay soil, full sun after lunch"}, body
    return f"2 plant cards shown with the table facts and an AI-marked reason; request body {json.dumps(body)}"


@case("TC-22", "Plant at home - no space chosen")
def tc22(page):
    open_what_to_plant(page)
    page.locator("#plant-description").fill("Faces north, clay soil, full sun after lunch")
    page.get_by_role("button", name="Find plants").click()
    text = alert_text(page)
    assert "Choose where it will grow first." in text, text
    assert not API.plant_bodies, API.plant_bodies
    expect(page.locator("#plant-space-bed")).to_be_focused()
    return f"{text} No request sent; focus moved to the first space option."


@case("TC-23", "Plant at home - description too short")
def tc23(page):
    open_what_to_plant(page)
    fill_spot(page, description="sunny")
    page.get_by_role("button", name="Find plants").click()
    text = alert_text(page)
    assert "at least 10 characters" in text, text
    assert not API.plant_bodies, API.plant_bodies
    return f"{text} No request sent."


@case("TC-24", "Plant at home - description length limit")
def tc24(page):
    open_what_to_plant(page)
    fill_spot(page, description="x" * 600)
    value = page.locator("#plant-description").input_value()
    counter = page.get_by_text(re.compile(r"^\d+ / 500$")).inner_text()
    assert len(value) == 500 and counter == "500 / 500", (len(value), counter)
    return f"Typed 600 characters, kept {len(value)}; counter reads {counter}"


@case("TC-25", "Plant at home - pots hide the utility questions")
def tc25(page):
    open_what_to_plant(page)
    fill_spot(page)
    page.get_by_role("checkbox", name="Near service lines").check()
    page.get_by_role("checkbox", name="Under power lines").check()
    page.get_by_role("radio", name="Pots only").check()
    expect(page.get_by_text("Anything underground or overhead?")).to_have_count(0)
    page.get_by_role("button", name="Find plants").click()
    expect(page.locator("article").filter(has_text="White Correa").first).to_be_visible()
    body = API.plant_bodies[-1]
    assert body["space"] == "pots" and body["nearServiceLines"] is False and body["underPowerLines"] is False, body
    return f"Utility questions removed for pots; request body {json.dumps(body)}"


@case("TC-26", "Plant at home - utility notice")
def tc26(page):
    open_what_to_plant(page)
    fill_spot(page)
    page.get_by_role("checkbox", name="Near service lines").check()
    notice = page.get_by_role("note").first
    expect(notice).to_be_visible()
    text = notice.inner_text()
    assert "asset owner" in text and "not guaranteed" in text, text
    return "Notice shown: " + text[:120] + "…"


@case("TC-27", "Plant at home - results drop when the question changes")
def tc27(page):
    open_what_to_plant(page)
    fill_spot(page)
    page.get_by_role("button", name="Find plants").click()
    expect(page.locator("article").filter(has_text="White Correa").first).to_be_visible()
    page.locator("#plant-description").fill("Deep shade under a gum tree, dry sandy soil")
    expect(page.locator("article").filter(has_text="White Correa")).to_have_count(0)
    return "Editing the description cleared the cards from the previous conditions"


@case("TC-28", "Plant at home - no plant matches")
def tc28(page):
    API.plants = []
    open_what_to_plant(page)
    fill_spot(page)
    page.get_by_role("button", name="Find plants").click()
    message = page.get_by_text("No plants match these choices. Try another space.")
    expect(message).to_be_visible()
    return message.inner_text()


@case("TC-29", "Plant at home - AI service unavailable")
def tc29(page):
    API.plants = 503
    open_what_to_plant(page)
    fill_spot(page)
    page.get_by_role("button", name="Find plants").click()
    message = page.get_by_text("We couldn't get plant suggestions right now.")
    expect(message).to_be_visible()
    expect(page.get_by_role("button", name="Find plants")).to_be_enabled()
    page.get_by_role("button", name="Dismiss").click()
    expect(message).to_have_count(0)
    return "Error shown, Find plants can be pressed again, and the message can be dismissed"


@case("TC-30", "Plant at home - too many requests")
def tc30(page):
    API.plants = 429
    open_what_to_plant(page)
    fill_spot(page)
    page.get_by_role("button", name="Find plants").click()
    message = page.get_by_text("We couldn't get plant suggestions right now.")
    expect(message).to_be_visible()
    expect(page.get_by_role("button", name="Finding plants…")).to_have_count(0)
    return "Rate-limited answer shows the same error; the button leaves its loading state"


@case("TC-31", "Plant at home - 3D garden cannot start")
def tc31(page):
    errors = []
    page.on("pageerror", lambda exc: errors.append(str(exc)))
    # Take WebGL away, which is what an old machine or a blocked GPU looks like to the page.
    page.add_init_script("HTMLCanvasElement.prototype.getContext = () => null")
    open_what_to_plant(page)
    fill_spot(page)
    page.get_by_role("button", name="Find plants").click()
    expect(page.locator("article").filter(has_text="White Correa").first).to_be_visible()
    assert not errors, errors[:2]
    return "Without WebGL the garden does not render, but the walkthrough still returns plants; no page error"


# ---------------------------------------------------------------- Report flow

@case("TC-39", "Report - choose up to four reasons")
def tc39(page):
    page.goto(APP + "#/explore/report")
    dialog = page.locator("[role=dialog]")
    place_pin(page)
    dialog.get_by_role("button", name="Continue").click()
    reasons = ["No shade on the footpath", "School or childcare walking route", "Shopping strip or high street",
               "Playground or park needs shade", "Bus stop or station approach"]
    for reason in reasons:
        dialog.get_by_role("button", name=reason).click()
    # the fifth is refused, and the four already picked stay picked
    assert dialog.get_by_role("button", name=reasons[4]).get_attribute("aria-pressed") == "false"
    limit = dialog.get_by_role("status").inner_text().strip()
    # unpick and repick one, to check the toggle
    dialog.get_by_role("button", name=reasons[0]).click()
    assert dialog.get_by_role("button", name=reasons[0]).get_attribute("aria-pressed") == "false"
    dialog.get_by_role("button", name=reasons[4]).click()
    dialog.get_by_role("button", name="Continue").click()
    dialog.get_by_role("button", name="Submit report").click()
    expect(dialog.get_by_text("GM-TEST")).to_be_visible(timeout=30000)
    sent = API.posted[-1]["reason"].split(" | ")
    assert len(sent) == 4 and reasons[0] not in sent and reasons[4] in sent, sent
    return f'Fifth pick refused ("{limit}"); picks toggle; sent reason "{API.posted[-1]["reason"]}"'


@case("TC-40", "Report - pin refused until the map can check it")
def tc40(page):
    page.goto(APP + "#/explore/report")
    dialog = page.locator("[role=dialog]")
    expect(dialog.get_by_role("button", name="Continue")).to_be_disabled()
    page.wait_for_timeout(3000)
    box = report_map_box(page)
    # at the city-wide zoom the map cannot tell a footpath from a road
    page.mouse.click(box["x"] + box["width"] / 2, box["y"] + box["height"] * 0.6)
    expect(dialog.get_by_text("Zoom in closer to place the pin.")).to_be_visible()
    expect(dialog.get_by_role("button", name="Continue")).to_be_disabled()
    first = dialog.inner_text()
    # now cut off the map tiles and zoom in: the pin cannot be checked, so it must stay refused
    page.route("**/tiles/**", lambda route: route.abort())
    page.route("**/planet/**", lambda route: route.abort())
    dialog.locator("#jump").fill("Sunshine")
    dialog.get_by_role("button", name="Go").click()
    page.wait_for_timeout(3000)
    box = report_map_box(page)
    page.mouse.click(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
    page.wait_for_timeout(1500)
    text = dialog.inner_text()
    assert re.search(r"still loading|could not load|so it can be checked", text), text
    expect(dialog.get_by_role("button", name="Continue")).to_be_disabled()
    refusal = re.search(r"(One moment[^\n]*|The map could not load[^\n]*|Bring the pin[^\n]*)", text).group(1)
    assert "Zoom in closer to place the pin." in first
    return f"Zoomed out: refused. Tiles blocked: {refusal} Continue stays disabled in both cases."


# ---------------------------------------------------------------- runner

def main():
    global API
    only = set(sys.argv[1:])
    os.makedirs(SHOTS, exist_ok=True)
    API = Api(requests.get(f"{PROD}/api/spots", timeout=30).json())
    results = []
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="chrome", headless=True,
                                    args=["--use-angle=swiftshader", "--enable-unsafe-swiftshader"])
        for cid, feature, fn in CASES:
            if only and cid not in only:
                continue
            API.reset()
            context = browser.new_context(viewport={"width": 1440, "height": 900}, reduced_motion="reduce",
                                          locale="en-AU", timezone_id="Australia/Melbourne")
            page = context.new_page()
            page.route("http://localhost:4173/api/**", API.handle)
            started = time.time()
            try:
                actual, status = fn(page), "PASS"
            except Exception as exc:  # noqa: BLE001
                actual, status = str(exc).splitlines()[0][:400], "FAIL"
                traceback.print_exc()
            page.screenshot(path=os.path.join(SHOTS, f"{cid}.png"))
            context.close()
            results.append(dict(id=cid, feature=feature, status=status, actual=actual,
                                seconds=round(time.time() - started, 1)))
            print(f"{cid} {status} {actual}", flush=True)
        browser.close()
    json.dump(results, open(os.path.join(OUT, "results.json"), "w", encoding="utf-8"), indent=1)
    print(f"\nScreenshots and results.json: {OUT}")
    sys.exit(1 if any(r["status"] == "FAIL" for r in results) else 0)


if __name__ == "__main__":
    main()
