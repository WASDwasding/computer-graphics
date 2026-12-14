(() => {
    "use strict";
    const L = globalThis.MotionLab;
    const $ = id => document.getElementById(id);
    const canvas = $("view"), world = new L.Workcell();
    const modes = { transfer: ["TRANSFER", "搬运控制"], fk: ["FORWARD KINEMATICS", "手动关节"], ik: ["TWO-LINK IK", "解析两关节 IK"],
        body: ["FULL-BODY FABRIK", "全身多目标 IK"], gait: ["PROCEDURAL GAIT", "双腿步态"] };
    const states = { table: "取件台上", held: "随右手移动", falling: "下落中", bin: "料盒内", floor: "地面上" };
    const stageGroup = { toPick: 0, reach: 1, grasp: 1, raise: 1, lift: 1, toBin: 2, align: 3, lower: 3, release: 3, settle: 3, done: 4 };
    const frames = [], keyTimes = [], sliders = {}, axes = ["x", "y", "z"];
    let renderer, bones = false, dirty = true, playing = false, preview = false, method = "linear", time = 0, last = 0;
    try {
        renderer = new L.Renderer(canvas);
    }
    catch (e) {
        $("engine").textContent = "渲染未启动";
        $("error").hidden = false;
        $("error").textContent = e.message;
        return;
    }
    $("engine").innerHTML = "<i></i>WebGL 2.0";
    const camera = renderer.camera;
    let handView = false, viewBeforeHand = null, selectedKey = -1;
    const number = (v, d = 2) => Math.abs(v) < .5 * 10 ** -d ? (0).toFixed(d) : v.toFixed(d);
    function pressed(el, yes) { el.setAttribute("aria-pressed", String(yes)); }
    function text(id, value) { const el = $(id); if (el.textContent !== value)
        el.textContent = value; }
    // The timeline samples only a display pose. The live pose and prop physics belong to the workcell.
    let previewPose = null, timelineIssue = "", previewDraft = false;
    const endTime = () => keyTimes.at(-1) ?? 0;
    const cursorTime = () => Math.round(time * 1000) / 1000;
    const uprightClaw = () => world.mode === "transfer" || world.cube.state === "held";
    const displayPose = () => preview && previewPose ? previewPose : world.pose;
    function stopPreview() { preview = false; previewPose = null; previewDraft = false; playing = false; timelineIssue = ""; dirty = true; }
    function timelineControl() { world.active = false; world.walking = false; playing = false; preview = true; dirty = true; }
    function applyTime(t, advancing = false) {
        if (!frames.length) return false;
        const end = L.clamp(t, 0, endTime());
        previewDraft = false;
        const { safe, hit } = L.sweepTimeline(frames, advancing ? time : end, end, method, uprightClaw(), keyTimes);
        if (safe) {
            time = safe.time;
            previewPose = safe.pose;
        } else if (!advancing) {
            time = end;
            previewPose ??= {...world.pose};
        }
        timelineIssue = hit
            ? number(hit.time) + " s： " + hit.parts.join(" 与 ") + " 相交。" +
                (advancing ? "已暂停。可在这里调整姿势并补帧。" : "保留安全姿势，可在此调整并补帧。")
            : "";
        dirty = true;
        return !hit;
    }
    function slider(parent, id, label, min, max, step, format, onInput, showLimits = false) {
        const row = document.createElement("div");
        row.className = "slider";
        const top = document.createElement("label");
        top.className = "slider-top";
        top.htmlFor = id;
        const title = document.createElement("span");
        title.textContent = label;
        const output = document.createElement("output");
        output.htmlFor = id;
        const input = document.createElement("input");
        input.type = "range";
        input.id = id;
        input.min = min;
        input.max = max;
        input.step = step;
        top.append(title, output);
        row.append(top, input);
        if (showLimits) {
            const bounds = document.createElement("div");
            bounds.className = "bounds";
            bounds.innerHTML = "<span>" + format(min) + "</span><span>" + format(max) + "</span>";
            row.append(bounds);
        }
        parent.append(row);
        input.addEventListener("input", () => { onInput(Number(input.value)); dirty = true; });
        sliders[id] = { input, output, format };
    }
    function sync(id, value) {
        const item = sliders[id];
        if (!item || !item.input.isConnected)
            return;
        const formatted = item.format(value);
        if (item.output.value !== formatted)
            item.output.value = formatted;
        if (Math.abs(Number(item.input.value) - value) > 1e-7)
            item.input.value = value;
    }
    function makeJoints() {
        const p = $("joint-controls");
        p.replaceChildren();
        for (const [k, c] of Object.entries(L.controls))
            if (c.group === $("joint-group").value) {
                slider(p, "joint-" + k, c.label, c.min, c.max, 1, v => number(v, 0) + (k === "grip" ? "%" : "°"), v => {
                    if (preview) {
                        playing = false;
                        previewPose ??= {...world.pose};
                        L.setAngle(previewPose, k, v);
                        previewDraft = true;
                        timelineIssue = "";
                        dirty = true;
                    } else {
                        L.setAngle(world.pose, k, v);
                        world.updateBlock(0);
                    }
                }, true);
                sync("joint-" + k, displayPose()[k]);
            }
        dirty = true;
    }
    makeJoints();
    $("joint-group").addEventListener("change", makeJoints);
    const dims = [[-2.5, 1.8], [.12, 2.20], [-2.55, 2.55]];
    function target(t) {
        stopPreview();
        world.setTarget(t.map((v, i) => L.clamp(v, ...dims[i])));
        world.updateBlock(0);
        dirty = true;
    }
    axes.forEach((a, i) => slider($("target-controls"), "target-" + a, ["横向 X", "拾取高度 Y", "纵深 Z"][i], ...dims[i], .005, v => number(v, 3) + " m", v => {
        const t = world.target.slice();
        t[i] = v;
        target(t);
    }));
    for (const [k, label, lo, hi, step, u] of [["step", "步长", .18, .44, .01, " m"], ["cadence", "步频", .8, 2.8, .1, " 步/s"], ["lift", "抬脚高度", .055, .18, .005, " m"]])
        slider($("gait-controls"), "gait-" + k, label, lo, hi, step, v => number(v, k === "cadence" ? 1 : k === "lift" ? 3 : 2) + u, v => { world.params[k] = v; });
    function panes() {
        const m = world.mode, t = m === "ik" || m === "body";
        document.querySelectorAll("[data-mode]").forEach(b => pressed(b, b.dataset.mode === m));
        for (const name of ["transfer", "fk", "gait"])
            $("pane-" + name).hidden = m !== name;
        $("pane-target").hidden = !t;
        $("body-metrics").hidden = m !== "body";
        text("ins-en", modes[m][0]);
        text("ins-title", modes[m][1]);
        $("stage").classList.toggle("picking", t);
        text("view-hint", t ? "点击 / 拖动定目标 · 右键拖动旋转" : "拖动旋转 · 滚轮缩放");
        dirty = true;
    }
    document.querySelectorAll("[data-mode]").forEach(b => b.onclick = () => {
        stopPreview();
        world.select(b.dataset.mode);
        panes();
    });
    $("reset-work").onclick = () => { stopPreview(); world.reset(); time = 0; panes(); };
    $("solid").onclick = () => { bones = false; dirty = true; };
    $("bones").onclick = () => { bones = true; dirty = true; };
    function setHandView(enabled) {
        if (enabled) {
            viewBeforeHand = { focus: camera.focus.slice(), zoom: camera.zoom };
            camera.zoom = 3.25;
        } else if (viewBeforeHand) {
            Object.assign(camera, viewBeforeHand);
            viewBeforeHand = null;
        }
        handView = enabled;
        pressed($("camera-hand"), enabled);
        dirty = true;
    }
    $("camera-hand").onclick = () => setHandView(!handView);
    $("camera-home").onclick = () => { setHandView(false); camera.reset(); dirty = true; };
    function zoom(k) { camera.zoom = L.clamp(camera.zoom * k, .65, handView ? 4.5 : 2.4); dirty = true; }
    $("zoom-out").onclick = () => zoom(1 / 1.15);
    $("zoom-in").onclick = () => zoom(1.15);
    $("near").onclick = () => {
        const p = world.mode === "body" ? world.rest : world.pose;
        target(world.mode === "body" ? [p.x - .99, .99, p.z + .26] : [p.x - .52, 1.22, p.z + .30]);
    };
    $("far").onclick = () => { const p = world.mode === "body" ? world.rest : world.pose; target([p.x - 1.60, .94, p.z + .40]); };
    $("demo").onclick = () => { stopPreview(); world.startDemo(); panes(); };
    $("hold").onclick = () => { stopPreview(); world.active = !world.active; dirty = true; };
    document.querySelectorAll("[data-command]").forEach(b => b.onclick = () => { stopPreview(); world.command(b.dataset.command); });
    $("walk").onclick = () => { stopPreview(); world.oneStep = false; world.walking = !world.walking; };
    $("step-once").onclick = () => { stopPreview(); world.oneStep = true; world.walking = true; };
    function renderKeyMarks() {
        const marks = $("marks");
        marks.replaceChildren();
        frames.forEach((_, i) => {
            const el = document.createElement("button");
            el.type = "button";
            el.dataset.key = i;
            el.title = "跳到第 " + (i + 1) + " 帧（" + number(keyTimes[i],3) + " s）";
            el.setAttribute("aria-label", el.title);
            el.style.left = (100 * keyTimes[i] / (endTime() || 1)) + "%";
            pressed(el, i === selectedKey);
            el.onclick = () => { timelineControl(); selectedKey = i; applyTime(keyTimes[i]); };
            marks.append(el);
        });
    }
    function saveFrame(atCursor) {
        if (atCursor && playing) return;
        const pose = displayPose(), hit = L.poseConflict(pose, uprightClaw());
        if (hit) {
            timelineIssue = hit.parts.join(" 与 ") + " 相交，未录入。请先把它们分开。";
            dirty = true;
            return;
        }
        timelineIssue = "";
        const stamp = atCursor ? cursorTime() : frames.length ? endTime() + 1 : 0;
        const existing = keyTimes.indexOf(stamp), next = keyTimes.findIndex(t => t > stamp);
        selectedKey = existing >= 0 ? existing : next >= 0 ? next : frames.length;
        if (existing >= 0) frames[selectedKey] = {...pose};
        else { keyTimes.splice(selectedKey, 0, stamp); frames.splice(selectedKey, 0, {...pose}); }
        time = stamp;
        previewDraft = false;
        playing = false;
        dirty = true;
        renderKeyMarks();
    }
    $("record").onclick = () => saveFrame(false);
    $("insert-key").onclick = () => saveFrame(true);
    $("delete-key").onclick = () => {
        if (playing || selectedKey < 0 || selectedKey >= frames.length) return;
        const oldIndex = selectedKey;
        frames.splice(oldIndex, 1);
        keyTimes.splice(oldIndex, 1);
        selectedKey = Math.min(oldIndex, frames.length - 1);
        timelineControl();
        if (selectedKey < 0) {
            time = 0;
            stopPreview();
            $("record").focus();
        } else {
            applyTime(keyTimes[selectedKey]);
        }
        renderKeyMarks();
        dirty = true;
    };
    $("exit-preview").onclick = () => stopPreview();
    $("play").onclick = () => {
        if (playing) {
            playing = false;
            dirty = true;
            return;
        }
        timelineControl();
        selectedKey = -1;
        playing = applyTime(time >= endTime() ? 0 : time);
    };
    $("scrub").oninput = () => { timelineControl(); selectedKey = -1; applyTime(Number($("scrub").value)); };
    function interpolation(m) {
        method = m;
        if (frames.length) {
            const resume = playing;
            timelineControl();
            playing = applyTime(time) && resume;
        }
        dirty = true;
    }
    $("linear").onclick = () => interpolation("linear");
    $("bezier").onclick = () => interpolation("bezier");
    $("compare").onchange = () => { if (frames.length)
        interpolation(method); dirty = true; };
    let drag = null;
    function pick(e) {
        const r = canvas.getBoundingClientRect();
        target(camera.onPlane(e.clientX - r.left, e.clientY - r.top, r.width, r.height, world.target[1]));
    }
    canvas.addEventListener("pointerdown", e => {
        const picking = (world.mode === "ik" || world.mode === "body") && e.button === 0 && !e.shiftKey;
        drag = { id: e.pointerId, x: e.clientX, y: e.clientY, picking };
        canvas.setPointerCapture(e.pointerId);
        if (picking)
            pick(e);
    });
    canvas.addEventListener("pointermove", e => {
        if (!drag || e.pointerId !== drag.id)
            return;
        if (drag.picking)
            pick(e);
        else {
            camera.az -= (e.clientX - drag.x) * .39;
            camera.el = L.clamp(camera.el + (e.clientY - drag.y) * .33, 10, 72);
            dirty = true;
        }
        drag.x = e.clientX;
        drag.y = e.clientY;
    });
    canvas.addEventListener("lostpointercapture", () => drag = null);
    canvas.addEventListener("pointerup", () => drag = null);
    canvas.addEventListener("pointercancel", () => drag = null);
    canvas.addEventListener("contextmenu", e => e.preventDefault());
    canvas.addEventListener("wheel", e => { e.preventDefault(); zoom(Math.exp(-e.deltaY * .0014)); }, { passive: false });
    canvas.addEventListener("keydown", e => {
        if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "+", "-"].includes(e.key))
            return;
        e.preventDefault();
        if (e.key === "Home")
            camera.reset();
        if (e.key === "ArrowLeft")
            camera.az -= 6;
        if (e.key === "ArrowRight")
            camera.az += 6;
        if (e.key === "ArrowUp")
            camera.el = L.clamp(camera.el + 4, 10, 72);
        if (e.key === "ArrowDown")
            camera.el = L.clamp(camera.el - 4, 10, 72);
        if (e.key === "+")
            zoom(1.12);
        if (e.key === "-")
            zoom(1 / 1.12);
        dirty = true;
    });
    new ResizeObserver(() => dirty = true).observe(canvas);
    canvas.addEventListener("webglcontextlost", e => { e.preventDefault(); $("error").hidden = false; text("error", "图形上下文已暂停，正在等待浏览器恢复。"); });
    canvas.addEventListener("webglcontextrestored", () => { const old = renderer.camera; renderer = new L.Renderer(canvas); renderer.camera = old; $("error").hidden = true; dirty = true; });
    function label(id, pos) {
        const el = $(id), [x, y] = camera.project(pos, canvas.clientWidth, canvas.clientHeight);
        el.hidden = x < 22 || x > canvas.clientWidth - 22 || y < 20 || y > canvas.clientHeight - 14;
        el.style.left = x + "px";
        el.style.top = y + "px";
    }
    function render() {
        const p = displayPose(), rig = L.skeleton(p), compare = $("compare").checked && preview && frames.length >= 2;
        const alt = compare ? L.skeleton(L.sample(frames, time, method === "linear" ? "bezier" : "linear", keyTimes)) : null;
        if (handView)
            camera.focus = world.mode === "transfer" || world.cube.state === "held" ?
                L.gripCenter(rig.frames.rHand) : rig.points.rHand;
        renderer.render(preview ? { ...world, pose: p } : world, rig, { bones, ghost: alt });
        label("table-tag", [-1.25, 1.02, -.86]);
        label("bin-tag", [-.90, .88, 1.46]);
        if (bones)
            label("root-tag", rig.points.pelvis);
        else
            $("root-tag").hidden = true;
        const marker = $("target-mark");
        if (world.mode === "ik" || world.mode === "body") {
            label("target-mark", world.target);
            marker.classList.toggle("bad", L.dist(rig.points.rHand, world.target) > .012);
        }
        else
            marker.hidden = true;
        axes.forEach((a, i) => text("hand-" + a, number(rig.points.rHand[i], 3)));
        pressed($("solid"), !bones);
        pressed($("bones"), bones);
        if (world.mode === "transfer") {
            const pausable = !["idle", "done", "blocked"].includes(world.phase);
            const reachLabel = { lift: "抬高夹爪", above: "移到方块上方", lower: "垂直落爪" };
            const phaseLabel = world.phase === "reach" ? reachLabel[world.reachStep] : L.stages[world.phase];
            text("phase", preview ? "关键帧预览" : phaseLabel + (pausable && !world.active ? " · 已暂停" : ""));
            $("hold").disabled = !pausable;
            text("hold", world.active || !pausable ? "暂停" : "继续");
            text("demo", world.phase === "idle" ? "▶ 开始搬运" : "↺ 重新搬运");
            const step = stageGroup[world.phase] ?? -1;
            [...$("progress").children].forEach((el, i) => { el.className = i < step ? "past" : i === step ? "on" : ""; });
            text("cube-state", states[world.cube.state]);
            text("task-note", world.note);
        }
        if (world.mode === "fk")
            for (const k of Object.keys(L.controls))
                sync("joint-" + k, p[k]);
        if (world.mode === "ik" || world.mode === "body") {
            axes.forEach((a, i) => sync("target-" + a, world.target[i]));
            const error = L.dist(rig.points.rHand, world.target), ok = error <= .012;
            text("reach-state", preview ? "录帧姿势" : ok ? "目标可达" : "超出可达域");
            text("reach-error", "残差 " + number(error * 1000, 1) + " mm");
            $("reach-state").parentElement.classList.toggle("bad", !ok);
            if (world.mode === "body") {
                const errs = L.sides.map(s => number(1000 * L.dist(rig.points[s + "Ankle"], world.anchors[s]), 2));
                text("body-metrics", "足锚误差　右 " + errs[0] + " / 左 " + errs[1] + " mm　·　骨盆位移 " + number(100 * L.dist([p.x, p.y, p.z], [world.rest.x, world.rest.y, world.rest.z]), 1) + " cm");
            }
        }
        if (world.mode === "gait") {
            Object.entries(world.params).forEach(([k, v]) => sync("gait-" + k, v));
            text("walk", world.walking ? "暂停行走" : "▶ 开始行走");
            $("step-once").disabled = world.walking;
            text("support", ({ r: "右脚支撑", l: "左脚支撑", both: "双足接地" })[world.gait.support]);
            text("spacing", world.gait.landings.length ? number(world.gait.lastStep, 3) + " m" : "—");
        }
        $("exit-preview").hidden = !preview;
        text("key-count", frames.length + " 帧" + (selectedKey < 0 ? "" : " · 选中第 " + (selectedKey + 1) + " 帧"));
        $("delete-key").disabled = selectedKey < 0 || playing;
        $("delete-key").title = selectedKey < 0 ? "点击时间线下方的菱形选择一帧" : "删除第 " + (selectedKey + 1) + " 帧";
        [...$("marks").children].forEach((el, i) => pressed(el, i === selectedKey));
        text("clock", number(time) + " s");
        $("scrub").disabled = frames.length < 2;
        $("scrub").max = endTime() || 1;
        $("insert-key").disabled = playing || frames.length < 2;
        text("insert-key", keyTimes.includes(cursorTime()) ? "替换游标帧" : "在游标处添加");
        $("scrub").value = time;
        $("play").disabled = frames.length < 2;
        text("play", playing ? "暂停播放" : "▶ 播放");
        pressed($("linear"), method === "linear");
        pressed($("bezier"), method === "bezier");
        $("time-note").classList.toggle("timeline-warning", Boolean(timelineIssue));
        text("time-note", timelineIssue || (compare ? "紫色骨架 " + (method === "linear" ? "Bézier" : "线性") + " · 末端差 " + number(L.dist(rig.points.rHand, alt.points.rHand) * 1000, 1) + " mm" :
            previewDraft ? "正在调整 " + number(time, 3) + " s 的姿势，可在游标处保存" :
            frames.length < 2 ? "录入两个姿势后可播放" : "拖动时间线后可在游标处补帧"));
    }
    // The easter egg renders a separate pose and camera; no live world or timeline data is written.
    let dance = null, logoTaps = [];
    const freezeEvents = ["click","input","change","pointerdown","pointermove","pointerup","wheel","keydown"];
    const freezeWhileDancing = event => {
        if (!dance || (event.type === "keydown" && event.key === "Escape")) return;
        event.preventDefault();
        event.stopImmediatePropagation();
    };
    for (const name of freezeEvents)
        document.querySelector("main").addEventListener(name, freezeWhileDancing, {capture:true,passive:false});
    const danceIntro = .85, danceOutro = .80;
    function startDance() {
        if (dance) return;
        dance = { elapsed: 0, startedAt: performance.now(),
            savedPose: {...displayPose()},
            view:{az:camera.az,el:camera.el,zoom:camera.zoom,focus:camera.focus.slice()} };
        $("stage").classList.add("dance-stage");
        $("dance-status").hidden = false;
        for (const tag of ["table-tag","bin-tag","root-tag","target-mark"]) $(tag).hidden = true;
        dirty = true;
    }
    function finishDance() {
        if (!dance) return;
        Object.assign(camera,dance.view);
        dance = null;
        $("stage").classList.remove("dance-stage");
        $("dance-status").hidden = true;
        dirty = true;
    }
    window.addEventListener("pagehide", finishDance);
    $("kinema-logo").addEventListener("click", () => {
        const now = performance.now();
        logoTaps = logoTaps.filter(t => now-t < 950);
        logoTaps.push(now);
        if (logoTaps.length === 3) { logoTaps=[]; startDance(); }
    });
    document.addEventListener("keydown", event => {
        if (event.key === "Escape" && dance) {
            event.preventDefault();
            event.stopImmediatePropagation();
            finishDance();
        }
    }, true);
    function renderDance() {
        const elapsed = dance.elapsed;
        const intro = danceIntro, outro = danceOutro, duration = L.danceDuration;
        const pct = L.smooth(L.clamp(elapsed/intro,0,1));
        const restore = L.smooth(L.clamp((elapsed-intro-duration)/outro,0,1));
        const blend = pct*(1-restore);
        const sample = L.dancePose(elapsed-intro);
        const pose = Object.fromEntries(Object.entries(sample.pose).map(([k,v]) =>
            [k,L.mix(dance.savedPose[k] ?? v, v, blend)]));
        const rig=L.danceRig(pose,sample.facing*blend,sample.track,blend);
        camera.az=L.mix(dance.view.az,12,blend);
        camera.el=L.mix(dance.view.el,14,blend);
        camera.zoom=L.mix(dance.view.zoom,1.28,blend);
        camera.focus=L.vmix(dance.view.focus,[-.01,1.11,.04],blend);
        const props = blend * 5.2;
        const cube = {...world.cube, matrix:L.product(L.translation(world.cube.state==="bin"? props : -props,0,0),world.cube.matrix)};
        renderer.render({...world,pose,mode:"dance",active:false,cube},rig,{
            bones:false, tableShift:-props, binShift:props, danceLight:blend,
            beat:.5 + .5*Math.cos(Math.PI*2*(elapsed-intro-L.dancePickup)/L.danceBeat)
        });
        axes.forEach((a,i)=>text("hand-"+a,number(rig.points.rHand[i],3)));
    }
    function frame(now) {
        const dt = last ? Math.min(.22, (now - last) / 1000) : 0;
        last = now;
        if (dance) {
            // Sample the original choreography in real seconds, even after a dropped frame.
            dance.elapsed = Math.max(0, (now - dance.startedAt) / 1000);
            if (dance.elapsed >= L.danceDuration + danceIntro + danceOutro) finishDance();
            else {
                if (!renderer.gl.isContextLost()) renderDance();
                requestAnimationFrame(frame);
                return;
            }
        }
        const simulating = !preview && (world.active || world.walking || world.cube.state === "falling");
        const moving = simulating || playing;
        if (playing) {
            if (!applyTime(time + dt, true) || time >= endTime())
                playing = false;
        }
        if (simulating) {
            let remaining = dt;
            while (remaining > 1e-8) {
                const step = Math.min(1 / 50, remaining);
                world.tick(step);
                remaining -= step;
            }
        }
        if ((dirty || moving) && !renderer.gl.isContextLost()) {
            render();
            dirty = false;
        }
        requestAnimationFrame(frame);
    }
    // Read-only measurement surface used by the browser acceptance run. Inputs still go through the UI.
    window.Kinema = Object.freeze({
        inspect: () => structuredClone({ mode: world.mode, pose: displayPose(), livePose: world.pose, preview, points: L.skeleton(displayPose()).points,
            target: world.target, anchors: world.anchors, rest: world.rest, result: world.result, phase: world.phase,
            cube: world.cube, events: world.events, active: world.active, walking: world.walking, support: world.gait.support,
            feet: world.gait.feet, landings: world.gait.landings, params: world.params, frames, keyTimes, time, method, playing, bones,
            gripCenter: L.gripCenter(L.skeleton(displayPose()).frames.rHand), handView,
            selectedKey, timelineIssue, dance: dance ? {elapsed:dance.elapsed, sound:"silent"} : null, compare: $("compare").checked && preview, draws: renderer.draws, context: renderer.gl.getParameter(renderer.gl.VERSION) }),
        project: v => camera.project(v, canvas.clientWidth, canvas.clientHeight)
    });
    panes();
    requestAnimationFrame(frame);
})();
