"""用已安装的桌面 Edge 操作实际启动入口。页面的只读测量接口仅用于断言与相机投影。"""

import json
import math
import os
from pathlib import Path
import subprocess
import sys
from datetime import datetime
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
EVIDENCE = ROOT / "evidence"
SHOTS = ROOT / "screenshots"
EVIDENCE.mkdir(exist_ok=True)
SHOTS.mkdir(exist_ok=True)
RUNTIME = ROOT / "tests" / ".browser-runtime"
RUNTIME.mkdir(exist_ok=True)
os.environ.update(TMP=str(RUNTIME), TEMP=str(RUNTIME), TMPDIR=str(RUNTIME))
sys.stdout.reconfigure(encoding="utf-8")


def http_subdirectory(context):
    class Handler(SimpleHTTPRequestHandler):
        def __init__(self, *args, **kwargs):
            super().__init__(*args, directory=str(ROOT), **kwargs)

        def do_GET(self):
            if not self.path.startswith("/term05/"):
                self.send_error(404)
                return
            self.path = self.path[len("/term05") :]
            super().do_GET()

        def log_message(self, *args):
            pass

    with ThreadingHTTPServer(("127.0.0.1", 0), Handler) as server:
        worker = Thread(target=server.serve_forever, daemon=True)
        worker.start()
        page = context.new_page()
        try:
            bad = []
            page.on(
                "response", lambda r: bad.append(r.status) if r.status >= 400 else None
            )
            page.goto(f"http://127.0.0.1:{server.server_port}/term05/")
            page.wait_for_function("window.Kinema && Kinema.inspect().draws>0")
            page.locator('[data-mode="ik"]').click()
            page.locator("#near").click()
            assert page.evaluate("Kinema.inspect().result.reachable")
            resources = page.evaluate(
                "performance.getEntriesByType('resource').map(x=>x.name).filter(x=>!x.startsWith('data:'))"
            )
            assert (
                len(resources) >= 10
                and all("/term05/" in url for url in resources)
                and not bad
            )
            return {
                "path": "/term05/",
                "loaded_relative_resources": len(resources),
                "http_errors": bad,
            }
        finally:
            page.close()
            server.shutdown()
            worker.join()


def check(page, version, errors):
    measurements = {}
    state = lambda: page.evaluate("Kinema.inspect()")
    click = lambda selector: page.locator(selector).click()
    mode = lambda name: click(f'[data-mode="{name}"]')

    def wait(condition, timeout=20000):
        page.wait_for_function(
            "() => {const s=Kinema.inspect(); return (" + condition + ");}",
            timeout=timeout,
        )

    def slider(selector, value):
        # Use native keyboard events on the actual range control. Home/End and arrows also test focus.
        item = page.locator(selector)
        lo, hi, step = item.evaluate("(el)=>[+el.min,+el.max,+el.step]")
        base = lo if value - lo <= hi - value else hi
        item.focus()
        item.press("Home" if base == lo else "End")
        count = int(round(abs(value - base) / step))
        for _ in range(count):
            page.keyboard.press("ArrowRight" if base == lo else "ArrowLeft")
        return float(item.input_value())

    def scrub(t):
        # Click the native track (not a synthetic input event), then address an exact key with Home/End.
        item = page.locator("#scrub")
        if t == 0 or t == len(state()["frames"]) - 1:
            item.focus()
            item.press("Home" if t == 0 else "End")
        else:
            rect = item.bounding_box()
            offset = 8 + (rect["width"] - 16) * t / (len(state()["frames"]) - 1)
            item.click(position={"x": offset, "y": rect["height"] / 2})

    def shot(name):
        page.screenshot(path=str(SHOTS / name), animations="disabled")

    def checkpoint(name, data):
        measurements[name] = data
        print(name, json.dumps(data, ensure_ascii=False), flush=True)

    def click_world(t, drag_to=None):
        rect = page.locator("#view").bounding_box()

        def pixel(v):
            x, y = page.evaluate("(t)=>Kinema.project(t)", v)
            assert 0 <= x < rect["width"] and 0 <= y < rect["height"], (v, x, y, rect)
            return rect["x"] + x, rect["y"] + y

        page.mouse.move(*pixel(t))
        page.mouse.down()
        if drag_to:
            page.mouse.move(*pixel(drag_to), steps=4)
        page.mouse.up()

    page.wait_for_function("window.Kinema && Kinema.inspect().draws>0", timeout=30000)
    assert page.url.lower().startswith("file:") and page.url.endswith("/index.html")
    page.locator("#engine").get_by_text("WebGL 2.0").wait_for()
    shot("01-workcell.png")
    if "--preview" in sys.argv:
        return
    from PIL import Image

    viewport = page.locator("#view").bounding_box()
    with Image.open(SHOTS / "01-workcell.png") as im:
        left, top, width, height = (
            int(viewport[k]) for k in ["x", "y", "width", "height"]
        )
        pixels = im.crop(
            (left + 20, top + 20, left + width - 20, top + height - 42)
        ).convert("RGB")
        golden = sum(
            r > 150 and r > g * 1.17 and g > b * 1.28 for r, g, b in pixels.getdata()
        )
        dark = sum(max(r, g, b) < 110 for r, g, b in pixels.getdata())
        assert golden > 120 and dark > 300, (golden, dark)
    checkpoint(
        "实际浏览器与绘图",
        {
            "browser": version,
            "entry": "start.cmd → file:///…/Team Project/index.html",
            "context": state()["context"],
            "colored_pixels": golden,
            "dark_pixels": dark,
        },
    )

    mode("fk")
    click("#bones")
    wait("s.bones && s.mode==='fk'")
    before = state()
    slider("#joint-rArm", 55)
    after = state()
    assert math.dist(before["points"]["rHand"], after["points"]["rHand"]) > 0.4
    assert math.dist(before["points"]["lHand"], after["points"]["lHand"]) < 1e-8
    assert math.dist(before["points"]["rAnkle"], after["points"]["rAnkle"]) < 1e-8
    for group, key in [
        ("lArm", "lElbow"),
        ("rLeg", "rKnee"),
        ("lLeg", "lHip"),
        ("trunk", "spineLean"),
    ]:
        page.select_option("#joint-group", group)
        page.locator("#joint-" + key).focus()
        page.keyboard.press("End")
        page.keyboard.press("ArrowRight")
        assert state()["pose"][key] == float(
            page.locator("#joint-" + key).get_attribute("max")
        )
    checkpoint(
        "必做1 层次与骨架",
        {
            "nodes": len(after["points"]),
            "other_branch_displacement_m": math.dist(
                before["points"]["lHand"], after["points"]["lHand"]
            ),
        },
    )
    checkpoint(
        "必做2 FK 操控与限位",
        {
            "rHand_displacement_m": math.dist(
                before["points"]["rHand"], after["points"]["rHand"]
            ),
            "groups_driven": 5,
        },
    )
    click("#reset-work")
    mode("fk")
    click("#solid")
    page.select_option("#joint-group", "rArm")
    for angle in [-35, 80, 15]:
        slider("#joint-rArm", angle)
        click("#record")
    assert [p["rArm"] for p in state()["frames"]] == [-35, 80, 15]
    scrub(0)
    click("#play")
    wait("s.playing && s.time>.12")
    click("#play")
    assert not state()["playing"]
    click("#play")
    wait("!s.playing && s.time===2")
    assert state()["pose"] == state()["frames"][-1]
    checkpoint(
        "必做3 实姿录制和回放",
        {
            "angles_deg": [p["rArm"] for p in state()["frames"]],
            "duration_s": state()["time"],
        },
    )
    click("#compare")
    scrub(0.25)
    click("#linear")
    a = state()
    click("#bezier")
    b = state()
    assert a["time"] == b["time"] and 0.20 < a["time"] < 0.30
    assert abs(a["pose"]["rArm"] - b["pose"]["rArm"]) > 4
    shot("02-keyframes.png")
    keys = []
    for i in range(3):
        click(f'[data-key="{i}"]')
        for interp in ["linear", "bezier"]:
            click("#" + interp)
            s = state()
            assert s["time"] == i and s["pose"] == s["frames"][i], (i, s["time"])
        keys.append(i)
    checkpoint(
        "选做4 Bézier 同帧对照",
        {
            "same_time_s": a["time"],
            "linear_deg": a["pose"]["rArm"],
            "bezier_deg": b["pose"]["rArm"],
            "shared_key_times_s": keys,
        },
    )
    click("#compare")
    click("#reset-work")
    mode("ik")
    click("#near")
    s = state()
    t = s["target"]
    goal = [t[0] - 0.12, t[1], t[2] + 0.04]
    click_world(t, goal)
    wait("s.result.reachable")
    s = state()
    near_error = math.dist(s["target"], s["points"]["rHand"])
    assert math.dist(s["target"], goal) < 0.018 and near_error < 0.012
    assert (
        abs(float(page.locator("#hand-y").text_content()) - s["points"]["rHand"][1])
        < 0.001
    )
    shoulder = s["points"]["rShoulder"]
    # A mouse click on the same plane well outside the arm radius must yield an explicit residual.
    far = [shoulder[0] - 0.94, goal[1], goal[2] + 0.12]
    click_world(far)
    wait("!s.result.reachable")
    far_error = state()["result"]["error"]
    assert page.locator("#reach-state").inner_text() == "超出可达域" and far_error > 0.1
    checkpoint(
        "必做4 鼠标指定三维 IK",
        {"reachable_error_m": near_error, "unreachable_error_m": far_error},
    )

    click("#reset-work")
    mode("body")
    click("#near")
    click("#bones")
    s = state()
    p = s["pose"]
    rest = s["rest"]
    body_errs = s["result"]["footErrors"]
    root_delta = math.dist([p["x"], p["y"], p["z"]], [rest["x"], rest["y"], rest["z"]])
    assert (
        s["result"]["reachable"]
        and max(body_errs) < 0.001
        and root_delta > 0.045
        and abs(p["spineLean"]) > 5
    )
    fixed_error = (
        math.dist([rest["x"] - 0.297, rest["y"] + 0.535, rest["z"]], s["target"]) - 0.79
    )
    assert fixed_error > 0.09
    t = s["target"]
    drag_goal = [t[0] + 0.07, t[1], t[2] - 0.04]
    click_world(t, drag_goal)
    w = state()
    assert (
        math.dist(w["target"], drag_goal) < 0.018
        and max(w["result"]["footErrors"]) < 0.001
    )
    for side in ["r", "l"]:
        for j, k, d in [
            ("Shoulder", "Elbow", 0.40),
            ("Elbow", "Hand", 0.39),
            ("Hip", "Knee", 0.47),
            ("Knee", "Ankle", 0.45),
        ]:
            assert (
                abs(math.dist(w["points"][side + j], w["points"][side + k]) - d) < 1e-7
            )
    click("#record")
    assert state()["frames"][-1] == w["pose"]
    shot("03-fabrik.png")
    click("#far")
    wait("!s.result.reachable")
    assert max(state()["result"]["footErrors"]) < 0.001
    checkpoint(
        "选做1 分支 FABRIK",
        {
            "fixed_shoulder_shortfall_m": fixed_error,
            "pelvis_shift_m": root_delta,
            "spine_deg": p["spineLean"],
            "foot_errors_m": body_errs,
            "hand_error_m": s["result"]["error"],
        },
    )

    click("#reset-work")
    mode("gait")
    click("#solid")
    slider("#gait-cadence", 0.8)
    slider("#gait-step", 0.18)
    click("#step-once")
    wait("!s.walking && s.landings.length===1")
    step1 = state()["landings"][-1]
    slider("#gait-step", 0.40)
    click("#step-once")
    wait("!s.walking && s.landings.length===2")
    step2 = state()["landings"][-1]
    assert abs(step1["spacing"] - 0.18) < 1e-7 and abs(step2["spacing"] - 0.40) < 1e-7
    assert step1["side"] != step2["side"]
    click("#walk")
    wait(
        "s.support!=='both' && Math.max(s.feet.r[1],s.feet.l[1])>.135 && Math.max(s.feet.r[1],s.feet.l[1])<.16"
    )
    first = state()
    support = first["support"]
    wait("s.support==='" + support + "' && Math.max(s.feet.r[1],s.feet.l[1])>.18")
    click("#walk")
    s = state()
    support = s["support"]
    assert support != "both"
    slip = math.dist(first["points"][support + "Ankle"], s["points"][support + "Ankle"])
    drift = math.dist(s["points"][support + "Ankle"], s["feet"][support])
    assert slip < 1e-6 and drift < 1e-6 and abs(s["feet"][support][1] - 0.105) < 1e-6
    shot("04-gait.png")
    checkpoint(
        "选做2 程序步态",
        {
            "first_foot": step1["side"],
            "next_foot": step2["side"],
            "measured_steps_m": [step1["spacing"], step2["spacing"]],
            "support_fk_error_m": drift,
            "support_slip_m": slip,
        },
    )

    click("#reset-work")
    click("#manual > summary")
    click('[data-command="grasp"]')
    wait("s.phase==='blocked'")
    assert state()["cube"]["state"] == "table"
    click("#manual > summary")
    click("#demo")
    wait("s.active && s.phase==='toBin' && s.cube.state==='held'", 45000)
    click("#hold")
    s = state()
    assert not s["active"] and s["cube"]["state"] == "held"
    at_pause = s["pose"]
    page.wait_for_timeout(280)
    assert state()["pose"] == at_pause
    shot("05-carry.png")
    click("#solid")
    click("#camera-hand")
    wait("s.handView")
    assert page.locator("#camera-hand").get_attribute("aria-pressed") == "true"
    page.locator("#view").screenshot(path=str(SHOTS / "08-gripper-detail.png"))
    click("#camera-hand")
    wait("!s.handView")
    held_before_preview = state()["cube"]
    click('[data-key="0"]')
    wait("s.preview")
    assert state()["pose"] != at_pause
    click("#play")
    wait("!s.playing && s.preview", 12000)
    assert state()["cube"] == held_before_preview
    assert state()["livePose"] == at_pause
    click("#hold")
    wait("!s.preview && s.active")
    wait("s.phase==='done'", 45000)
    s = state()
    assert s["cube"]["state"] == "bin" and abs(s["cube"]["matrix"][13] - 0.55) < 1e-6
    end = s["cube"]["matrix"][12:15]
    delivered = s["cube"]
    delivered_pose = s["pose"]
    click("#record")
    click('[data-key="0"]')
    click("#play")
    wait("s.playing && s.preview")
    wait("!s.playing && s.preview", 12000)
    assert state()["cube"] == delivered and state()["phase"] == "done"
    click("#exit-preview")
    wait("!s.preview")
    assert state()["cube"] == delivered and state()["pose"] == delivered_pose
    checkpoint("时间线与搬运独立", {"held_pose_restored": True, "placed_block_unchanged": True})
    shot("06-delivered.png")
    for phase in [
        "toPick",
        "reach",
        "grasp",
        "raise",
        "lift",
        "toBin",
        "align",
        "lower",
        "release",
        "settle",
        "done",
    ]:
        assert phase in [e["phase"] for e in s["events"]]
    mode("fk")
    page.select_option("#joint-group", "rArm")
    slider("#joint-rArm", 50)
    assert math.dist(state()["cube"]["matrix"][12:15], end) < 1e-6
    mode("transfer")
    click("#demo")
    wait("s.phase==='done'", 60000)
    assert math.dist(state()["cube"]["matrix"][12:15], end) < 0.012
    mode("gait")
    slider("#gait-cadence", 2.3)
    slider("#gait-step", 0.32)
    click("#reset-work")
    click("#manual > summary")
    held_at = None
    for command, expected in [
        ("toPick", "table"),
        ("reach", "table"),
        ("grasp", "held"),
        ("raise", "held"),
        ("toBin", "held"),
        ("align", "held"),
        ("release", "bin"),
    ]:
        click(f'[data-command="{command}"]')
        wait("!s.active && (s.phase==='idle' || s.phase==='blocked')", 25000)
        manual = state()
        assert manual["phase"] == "idle" and manual["cube"]["state"] == expected, (
            command,
            manual["phase"],
            manual["cube"]["state"],
        )
        if command == "reach":
            assert (
                math.dist(manual["gripCenter"], manual["cube"]["matrix"][12:15])
                < 0.012
                and manual["pose"]["grip"] == 0
            )
        elif command == "raise":
            held_at = manual["cube"]["matrix"][12:15]
        elif command == "toBin":
            assert math.dist(held_at, manual["cube"]["matrix"][12:15]) > 1.7
    checkpoint(
        "选做3 抓取搬运放置",
        {
            "automatic_cycles": 2,
            "manual_cycles": 1,
            "distant_grasp": "blocked",
            "held_while_paused": True,
            "release_settled_xyz_m": end,
            "manual_end_xyz_m": manual["cube"]["matrix"][12:15],
        },
    )
    original = state()["frames"]
    assert len(original) >= 3
    click('[data-key="1"]')
    wait("s.selectedKey===1")
    click("#delete-key")
    wait("s.frames.length===" + str(len(original) - 1))
    assert state()["frames"] == original[:1] + original[2:]
    assert state()["pose"] == original[2]
    click("#play")
    wait("s.playing")
    assert page.locator("#delete-key").is_disabled()
    click("#play")
    while state()["frames"]:
        click('[data-key="0"]')
        click("#delete-key")
    wait("s.frames.length===0 && s.time===0")
    assert page.locator("#play").is_disabled()
    assert page.locator("#delete-key").is_disabled()
    assert page.locator("#marks button").count() == 0
    click("#record")
    wait("s.frames.length===1 && s.selectedKey===0")
    checkpoint("关键帧单帧删除", {"other_frames_preserved": True, "empty_timeline_reusable": True})
    page.set_viewport_size({"width": 390, "height": 844})
    click("#reset-work")
    wait("s.mode==='transfer'")
    assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
    assert page.locator("#view").bounding_box()["height"] >= 260
    assert not errors, errors
    checkpoint(
        "页面完整性",
        {
            "script_or_console_errors": errors,
            "narrow_viewport_px": 390,
            "horizontal_overflow": False,
        },
    )
    checkpoint("本机静态子目录", http_subdirectory(page.context))
    report = {
        "checked_at": datetime.now().astimezone().isoformat(timespec="seconds"),
        "measurements": measurements,
    }
    (EVIDENCE / "browser-results.json").write_text(
        json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )


def main():
    with sync_playwright() as pw:
        context = pw.chromium.launch_persistent_context(
            "",
            channel="msedge",
            headless=False,
            viewport={"width": 1390, "height": 880},
            args=[
                "--disable-background-networking",
                "--disable-component-update",
                "--disable-sync",
                "--no-default-browser-check",
            ],
        )
        try:
            version_page = context.pages[0]
            version_page.goto("edge://version")
            profile = Path(version_page.locator("#profile_path").inner_text()).parent
            env = {**os.environ, "KINEMA_TEST_PROFILE": str(profile)}
            errors = []

            def observe(new_page):
                new_page.on("pageerror", lambda err: errors.append(str(err)))
                new_page.on(
                    "console",
                    lambda msg: errors.append(msg.text)
                    if msg.type == "error"
                    else None,
                )

            context.on("page", observe)
            with context.expect_page(timeout=25000) as opened:
                subprocess.run(
                    ["cmd", "/d", "/c", "start.cmd"], cwd=ROOT, env=env, check=True
                )
            page = opened.value
            page.wait_for_load_state()
            assert (ROOT / "index.html").as_uri().lower() == page.url.lower(), page.url
            page.bring_to_front()
            check(page, context.browser.version, errors)
        finally:
            context.close()


if __name__ == "__main__":
    main()
