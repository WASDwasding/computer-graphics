"""Isolated Edge acceptance: silent dance, original timing, Escape and state restoration."""
from pathlib import Path
import json
import os
import time
import atexit
from playwright.sync_api import sync_playwright
from audio_meter import OwnedAudioMeter

ROOT = Path(__file__).resolve().parent.parent
RUNTIME = ROOT / "tests" / ".browser-runtime"
RUNTIME.mkdir(exist_ok=True)
os.environ.update(TMP=str(RUNTIME), TEMP=str(RUNTIME), TMPDIR=str(RUNTIME))
meter = OwnedAudioMeter()
initial_system_audio = meter.read()
atexit.register(meter.close)
with sync_playwright() as pw:
    browser = pw.chromium.launch(channel="msedge", headless=False, ignore_default_args=["--mute-audio"])
    tested_browser = browser.version
    page = browser.new_page(viewport={"width": 1390, "height": 880})
    errors = []
    page.on("pageerror", lambda err: errors.append(str(err)))
    media_requests = []
    def check_request(req):
        if req.resource_type == 'media' or '.mp3' in req.url.lower():
            media_requests.append(req.url)
    page.on('request', check_request)
    # Observe attempted playback without disabling sound or changing system settings.
    page.add_init_script("""(() => {
        window.mediaPlayCalls = 0;
        const play = HTMLMediaElement.prototype.play;
        HTMLMediaElement.prototype.play = function (...args) {
            window.mediaPlayCalls++;
            return play.apply(this, args);
        };
    })()""")
    page.goto((ROOT / "index.html").as_uri())
    tested_entry = page.url
    page.bring_to_front()
    page.evaluate("""() => {
        const status = document.getElementById('dance-status');
        window.danceChanges = [];
        new MutationObserver(() => danceChanges.push({hidden:status.hidden, ms:performance.now()}))
            .observe(status, {attributes:true, attributeFilter:['hidden']});
    }""")
    state = lambda: page.evaluate("Kinema.inspect()")
    ready = lambda condition, timeout=12000: page.wait_for_function(condition, timeout=timeout)
    logo = page.locator("#kinema-logo")
    assert page.locator("audio,video").count() == 0
    assert page.locator("#dance-status").is_hidden()
    page.locator("#record").click()
    page.locator("#record").click()
    baseline = state()
    logo.click(click_count=2, delay=40)
    assert not state()["dance"]
    logo.click()
    ready("Kinema.inspect().dance !== null")
    assert page.locator("#dance-status").is_visible()
    ready("Kinema.inspect().dance?.elapsed > 1.0")
    assert state()["dance"]["sound"] == "silent"
    assert not media_requests and not page.evaluate("mediaPlayCalls")
    assert meter.read()['peak'] == 0
    assert page.locator("#table-tag").is_hidden() and page.locator("#bin-tag").is_hidden()
    page.locator("#record").click()
    same = state()
    assert same["frames"] == baseline["frames"] and same["livePose"] == baseline["livePose"]
    assert same["cube"] == baseline["cube"] and same["keyTimes"] == baseline["keyTimes"]
    page.keyboard.press("Escape")
    ready("Kinema.inspect().dance === null")
    assert page.locator("#dance-status").is_hidden()
    assert page.locator("#table-tag").is_visible()
    restored = state()
    for key in ("frames", "keyTimes", "livePose", "cube", "mode", "active", "time"):
        assert restored[key] == baseline[key], key
    page.locator("#demo").click()
    ready("Kinema.inspect().cube.state === 'held'", 20000)
    logo.click(click_count=3, delay=25)
    ready("Kinema.inspect().dance?.elapsed > .25")
    at_dance = state()
    assert at_dance["active"] and at_dance["cube"]["state"] == "held"
    assert at_dance["dance"]["sound"] == "silent"
    audio_samples = []
    next_shot = 0
    shot_times = [(5.7, "10-dance"), (8.00, "11-drum-low"), (14.62, "12-drum-fold"),
                  (27.17, "13-chest-first"), (27.67, "14-chest-second"),
                  (28.17, "15-chest-third")]
    start = time.monotonic()
    while time.monotonic() - start < 40:
        current = state()
        if current["dance"] is None:
            break
        assert current['dance']['sound'] == 'silent'
        level = meter.read()
        level["time"] = current["dance"]["elapsed"]
        audio_samples.append(level)
        if next_shot < len(shot_times) and level["time"] >= shot_times[next_shot][0]:
            page.locator("#view").screenshot(path=str(ROOT / "screenshots" / (shot_times[next_shot][1] + ".png")))
            next_shot += 1
        if level["time"] < 28.55:
            assert current["livePose"] == at_dance["livePose"] and current["cube"] == at_dance["cube"]
        page.wait_for_timeout(45)
    assert next_shot == len(shot_times)
    assert state()["dance"] is None
    changes = page.evaluate("danceChanges")
    assert [e["hidden"] for e in changes] == [False,True,False,True], changes
    elapsed_s = (changes[-1]["ms"]-changes[-2]["ms"])/1000
    assert abs(elapsed_s - 29.47275) < .4, elapsed_s
    assert audio_samples[0]["time"] < 1 and audio_samples[-1]["time"] > 29
    peak = max(sample['peak'] for sample in audio_samples)
    assert peak == 0, peak
    assert not media_requests and not page.evaluate("mediaPlayCalls")
    assert page.locator("audio,video").count() == 0
    resume = state()
    print('Silent dance passed, resuming transfer from '+resume['phase']+', active='+str(resume['active']),flush=True)
    page.bring_to_front()
    try:
        ready("Kinema.inspect().phase === 'done'", 45000)
    except Exception:
        (ROOT/'evidence/dance-resume-diagnostic.json').write_text(json.dumps(state(),indent=2),encoding='utf-8')
        raise
    end = state()
    assert end["cube"]["state"] == "bin" and end["frames"] == baseline["frames"]
    assert end["keyTimes"] == baseline["keyTimes"] and not errors, errors
    play_calls = page.evaluate("mediaPlayCalls")
    assert not media_requests and not play_calls
    browser.close()
meter.close()
(ROOT/"evidence"/"dance-results.json").write_text(json.dumps({
    "hidden_triple_click": True, "stage_objects_moved_out": True, "escape_restores": True,
    "completed_full_choreography": True, "live_transfer_resumed": True,
    "recorded_frames_preserved": True, "silent_dance": True,
    "browser_errors": errors, "headed_edge": True,
    "media_requests": media_requests, "media_play_calls": play_calls,
    "full_duration_s": round(elapsed_s, 4), "expected_duration_s": 29.47275,
    "browser": tested_browser, "entry": tested_entry,
    "system_mute_before": initial_system_audio['master_muted'],
    "system_mute_restored": meter.restored_muted == initial_system_audio['master_muted'],
    "measured_audio_samples": len(audio_samples),
    "audio_measurement": "Windows Core Audio meter, scoped to this test's Edge process tree",
    "dance_clock_range": [audio_samples[0]['time'], audio_samples[-1]['time']],
    "peak": peak, "samples_with_audio_sessions": sum(bool(x['sessions']) for x in audio_samples),
    "ending_chest_frames_saved": 3
}, indent=2), encoding="utf-8")
(ROOT/"evidence"/"audio-meter-results.json").write_text(json.dumps(audio_samples, indent=2), encoding="utf-8")
print(f"Edge: {elapsed_s:.3f}s dance, {len(audio_samples)} samples, peak {peak}, no media requested or played, Escape and live state restoration passed.")
