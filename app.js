import { saveProject, readProject } from "./project.js?v=7";
import { sampler } from "./sampler.js?v=6";
const $ = (id) => document.getElementById(id);
const presets = [
  ["Eredeti", "1f399", {}],
  ["Gyerek", "1f476", { pitch: 6, speed: 1.12, tone: 25 }],
  ["Részeg", "1f974", { speed: 0.82, pitch: -2, wobble: 92 }],
  ["Robot", "1f916", { robot: 87, drive: 14 }],
  ["Űrlény", "1f47d", { pitch: 5, robot: 52, wobble: 50, echo: 26 }],
  ["Mókus", "1f43f", { pitch: 11, speed: 1.42 }],
  ["Démon", "1f608", { pitch: -9, drive: 35, echo: 44 }],
  ["Szellem", "1f47b", { pitch: 4, speed: 0.86, echo: 84, wobble: 26 }],
  ["Varázsló", "1f9d9", { pitch: -4, echo: 53, speed: 0.91 }],
  ["Bálna", "1f433", { pitch: -12, speed: 0.65, tone: -69 }],
  ["Rádió", "1f4fb", { tone: 90, drive: 45 }],
  ["Telefon", "1f4de", { tone: 100, drive: 6, pitch: 1 }],
  ["Stadion", "1f3df", { echo: 92 }],
  ["Víz alatt", "1f30a", { tone: -100, wobble: 61, echo: 30 }],
  ["Teknős", "1f422", { speed: 0.55, pitch: -3 }],
  ["Rakéta", "1f680", { speed: 1.85, pitch: 2 }],
  ["Videójáték", "1f47e", { pitch: 8, robot: 74, drive: 44 }],
  ["Didergő", "1f976", { pitch: 2, wobble: 100, robot: 19 }],
  ["Megafon", "1f4e3", { drive: 90, tone: 75, echo: 32 }],
  ["Visszafelé", "1f504", { reverse: true }],
];
const settings = {
  speed: ["Sebesség", 0.5, 2, 0.01, 1, "×"],
  pitch: ["Hangmagasság", -12, 12, 1, 0, " félhang"],
  echo: ["Visszhang", 0, 100, 1, 0, "%"],
  wobble: ["Ingadozás", 0, 100, 1, 0, "%"],
  robot: ["Robothang", 0, 100, 1, 0, "%"],
  drive: ["Torzítás", 0, 100, 1, 0, "%"],
  tone: ["Hangszín", -100, 100, 1, 0, "%"],
};
const rate = 44100;

let context, recorder, analyser, start, frame, timeout, masterGain;
let busy = false,
  recording = false,
  pausedAt = 0,
  detailed = false,
  serial = 0;
let active = null,
  deleted = null,
  masterLevel = 1,
  running = null;
const tracks = [];
const seconds = (n) => n.toFixed(2).replace(".", ",") + " mp";
const duration = () =>
  Math.max(0, ...tracks.map((t) => t.at + t.audio.length / rate));
const offsetOf = (t) => Math.round(t.at * rate);
const totalFrames = () =>
  Math.max(0, ...tracks.map((t) => offsetOf(t) + t.audio.length));
const pending = () => tracks.some((t) => t.job);
function mixedValue(i) {
  let value = 0;
  for (const t of tracks)
    if (!t.muted) value += (t.audio[i - offsetOf(t)] ?? 0) * t.gain;
  return value * masterLevel;
}

const primary = $("primary"),
  canvas = document.querySelector("canvas"),
  pen = canvas.getContext("2d");
const icon = (name) => '<i style="--icon:url(assets/' + name + '.svg)"></i>';
document
  .querySelectorAll("i[data-icon]")
  .forEach((i) => (i.outerHTML = icon(i.dataset.icon)));
const dialog = document.querySelector("dialog");
$("help").onclick = () => dialog.showModal();
$("close").onclick = () => dialog.close();
$("advanced").onclick = () => {
  $("panel").hidden = !$("panel").hidden;
  $("advanced").setAttribute("aria-expanded", !$("panel").hidden);
};

const cursor = $("cursor");
function seek(at) {
  stop();
  pausedAt = Math.max(0, Math.min(at, duration()));
  cursor.value = pausedAt;
  time(pausedAt);
  draw();
  controls();
}
function pause() {
  if (running) seek(context.currentTime - start);
}
cursor.oninput = () => seek(+cursor.value);
const creditsFor = sampler({ unlock, pause, insert, position: () => pausedAt });
function progressTime() {
  return running ? Math.max(0, context.currentTime - start) : pausedAt;
}

// Lejátszáskor csak a lejátszófej mozog, az amplitúdókat elég szerkesztéskor számolni.
let peaks = [];
function draw(reuse = false) {
  const progress = !recording && active ? progressTime() / duration() : 0;
  $("tracks").style.setProperty("--playhead", progress * 100 + "%");

  const w = canvas.clientWidth,
    h = canvas.clientHeight,
    scale = devicePixelRatio;
  canvas.width = w * scale;
  canvas.height = h * scale;
  pen.scale(scale, scale);
  const gradient = pen.createLinearGradient(0, 0, w, 0);
  ["#9371ff", "#8681ff", "#61baff", "#43edef", "#52f2ca"].forEach((color, i) =>
    gradient.addColorStop(i / 4, color),
  );
  const count = Math.floor(w / (w < 600 ? 5 : 7));
  const stride = totalFrames() / count;
  if (!reuse || peaks.length !== count) peaks = new Array(count);
  const live = recording && new Uint8Array(analyser.fftSize);
  if (live) analyser.getByteTimeDomainData(live);
  for (let i = 0; i < count; i++) {
    const x = (i + 0.5) / count;
    let a = 0;
    if (live) a = Math.abs(live[Math.floor(x * live.length)] - 128) / 65;
    else if (active) {
      if (peaks[i] === undefined) {
        for (let j = 0; j < stride; j += Math.max(1, Math.floor(stride / 150)))
          a = Math.max(
            a,
            Math.abs(mixedValue(Math.floor(i * stride + j))) * 1.5,
          );
        peaks[i] = a;
      } else a = peaks[i];
    } else {
      for (const [center, height, width] of [
        [0.13, 0.21, 0.035],
        [0.24, 0.51, 0.047],
        [0.33, 0.25, 0.03],
        [0.42, 0.9, 0.05],
        [0.51, 0.45, 0.04],
        [0.61, 0.78, 0.045],
        [0.71, 0.31, 0.05],
        [0.8, 0.47, 0.03],
        [0.89, 0.16, 0.03],
      ]) {
        a += height * Math.exp(-(((x - center) / width) ** 2));
      }
      a *= 0.33 + 0.72 * Math.sin(i * 37.81) ** 2;
    }
    const bar = Math.max(4, Math.min(0.96, a) * h);
    pen.fillStyle = progress && x > progress ? "#45485f" : gradient;
    pen.globalAlpha = Math.min(1, Math.min(x, 1 - x) * 13 + 0.12);
    pen.beginPath();
    pen.roundRect(x * w - 2, h / 2 - bar / 2, 4, bar, 2);
    pen.fill();
  }
}
new ResizeObserver(() => draw()).observe(canvas);
function time(seconds) {
  const digits = (n) => String(Math.floor(n)).padStart(2, "0");
  $("timer").innerHTML =
    digits(seconds / 60) +
    ":" +
    digits(seconds % 60) +
    "<span>." +
    digits((seconds * 100) % 100) +
    "</span>";
}

function tick() {
  const elapsed = Math.max(0, context.currentTime - start);
  time(elapsed);
  if (running) cursor.value = elapsed;
  draw(true);
  frame = requestAnimationFrame(tick);
}
function controls() {
  const locked = busy || recording;
  cursor.hidden = !active || locked;
  $("levels").hidden = !active || locked;
  $("recordMore").hidden = !active || locked;
  $("recordMore").disabled = pending();
  $("library").disabled = locked || pending();
  primary.disabled = busy || !!pending();
  primary.classList.toggle("live", recording);
  primary.innerHTML = recording
    ? icon("square") + "Leállítás"
    : running
      ? icon("pause") + "Szünet"
      : active
        ? icon("play") + (pausedAt ? "Folytatás" : "Lejátszás")
        : icon("mic") + "Felvétel indítása";
  $("projects").disabled = locked || pending();
  $("save").disabled = locked || !active || pending();
  $("upload").disabled = locked || pending();
  $("restart").hidden = !active && !deleted;
  $("restart").disabled = locked;
  $("project").hidden = !active && !deleted;
  $("project").inert = locked;
  $("effects").inert = $("panel").inert = locked;
  $("undo").hidden = !deleted;
  $("solo").disabled = pending();
  $("solo").setAttribute("aria-pressed", !!running?.solo);
  $("duplicate").disabled = !!active?.job;
  $("empty").hidden = !detailed || !!active;
}
function stop() {
  cancelAnimationFrame(frame);
  if (running) {
    for (const node of running.nodes) {
      node.onended = null;
      node.stop();
    }
    masterGain.disconnect();
    running = null;
  }
}
function play(solo = false, at = pausedAt) {
  stop();
  if (!active || pending()) return;
  unlock();
  const end = solo ? active.at + active.audio.length / rate : duration();
  if (at >= end) at = 0;
  const session = { solo, nodes: [], gains: new Map() };
  running = session;
  masterGain = context.createGain();
  masterGain.gain.value = masterLevel;
  masterGain.connect(context.destination);
  const scheduled = [];
  for (const t of solo ? [active] : tracks) {
    if (t.at + t.audio.length / rate <= at) continue;
    const node = context.createBufferSource();
    node.buffer = context.createBuffer(1, t.audio.length, rate);
    node.buffer.copyToChannel(t.audio, 0);
    const gain = context.createGain();
    gain.gain.value = t.muted && !solo ? 0 : t.gain;
    node.connect(gain).connect(masterGain);
    session.nodes.push(node);
    session.gains.set(t, gain);
    scheduled.push({ node, t });
  }
  let left = scheduled.length;
  const when = context.currentTime + 0.008;
  start = when - at;
  for (const { node, t } of scheduled) {
    node.onended = () => {
      if (session !== running || --left) return;
      stop();
      pausedAt = solo ? active.at : 0;
      cursor.value = pausedAt;
      time(end);
      controls();
      draw();
    };
    node.start(when + Math.max(0, t.at - at), Math.max(0, at - t.at));
  }
  controls();
  tick();
}
function level(input) {
  const value = input.valueAsNumber / 100;
  input.previousElementSibling.querySelector("output").value =
    input.value + "%";
  input.setAttribute("aria-valuetext", input.value + "%");
  if (input.id === "masterLevel") {
    masterLevel = value;
    if (running)
      masterGain.gain.setTargetAtTime(value, context.currentTime, 0.01);
  } else if (active) {
    active.gain = value;
    running?.gains
      .get(active)
      ?.gain.setTargetAtTime(
        active.muted && !running.solo ? 0 : value,
        context.currentTime,
        0.01,
      );
  }
  draw();
}
for (const input of document.querySelectorAll("#levels input"))
  input.oninput = () => level(input);

function presetOptions(index) {
  const options = { ...presets[index][2] };
  for (const key in settings) options[key] ??= settings[key][4];
  return options;
}
let draft = { preset: 0, options: presetOptions(0) };
function insert(raw, name, symbol, sample = null) {
  stop();
  const initial = tracks.length
    ? { preset: 0, options: presetOptions(0) }
    : draft;
  const t = {
    raw,
    name,
    symbol,
    sample,
    at: pausedAt,
    gain: sample ? 0.7 : 1,
    muted: false,
    from: 0,
    to: raw.length,
    audio: raw,
    preset: initial.preset,
    options: { ...initial.options },
  };
  tracks.push(t);
  active = t;
  refresh();
  if (
    t.preset ||
    Object.keys(settings).some((k) => t.options[k] !== settings[k][4])
  )
    processTrack(t, !!sample);
  else if (sample) play(false, t.at);
}
function cancelJob(t) {
  clearTimeout(t.job?.timer);
  t.job?.worker?.terminate();
  t.job = null;
}
function processTrack(t, listen = true, wait = 0) {
  stop();
  cancelJob(t);
  const job = {};
  t.job = job;
  controls();
  job.timer = setTimeout(() => {
    const worker = new Worker("./process.js", { type: "module" });
    job.worker = worker;
    worker.onmessage = ({ data }) => {
      if (t.job !== job) return;
      cancelJob(t);
      t.audio = data;
      refresh();
      if (
        listen &&
        t === active &&
        !pending() &&
        !busy &&
        !recording &&
        !document.querySelector("dialog[open]")
      )
        play(detailed, t.at);
    };
    worker.onerror = () => {
      if (t.job !== job) return;
      cancelJob(t);
      t.options = presetOptions(0);
      t.preset = 0;
      t.audio = t.raw.subarray(t.from, t.to);
      refresh();
      $("message").textContent =
        "Az effekt nem sikerült, a vágást megtartottuk.";
    };
    const samples = t.raw.slice(t.from, t.to);
    worker.postMessage({ samples, options: t.options }, [samples.buffer]);
  }, wait);
}

for (const [key, [title, min, max, step]] of Object.entries(settings)) {
  const box = document.createElement("div");
  box.innerHTML =
    '<label for="' +
    key +
    '">' +
    title +
    '<output></output></label><input id="' +
    key +
    '" type="range" min="' +
    min +
    '" max="' +
    max +
    '" step="' +
    step +
    '">';
  $("sliders").append(box);
  $(key).oninput = () => {
    (active ?? draft).options[key] = +$(key).value;
    updateSlider(key);
    context?.resume();
    if (active) processTrack(active, true, 200);
  };
}
function updateSlider(key) {
  $(key).value = (active ?? draft).options[key];
  $(key).previousElementSibling.querySelector("output").value =
    (active ?? draft).options[key].toLocaleString("hu-HU") + settings[key][5];
}

function showEffects() {
  const t = active ?? draft;
  $("name").textContent = presets[t.preset][0];
  for (const key in settings) updateSlider(key);
  Array.from($("effects").children).forEach((button, i) =>
    button.setAttribute("aria-pressed", i === t.preset),
  );
  $("target").hidden = !active;
  $("target").textContent = active
    ? "Kijelölve: " + active.symbol + " " + active.name
    : "";
}
function select(index) {
  const t = active ?? draft;
  t.preset = index;
  t.options = presetOptions(index);
  showEffects();
  if (active) {
    unlock();
    processTrack(t);
  }
}

presets.forEach(([name, id], i) => {
  const button = document.createElement("button");
  button.innerHTML =
    '<img src="assets/' + id + '.webp" alt="">' + name + icon("check");
  button.onclick = () => select(i);
  $("effects").append(button);
});

$("reset").onclick = () => select((active ?? draft).preset);

function waveform(element, audio) {
  const ctx = element.getContext("2d");
  element.width = 720;
  element.height = 80;
  ctx.fillStyle = "white";
  const step = audio.length / 180;
  for (let i = 0; i < 180; i++) {
    let peak = 0;
    for (let n = 0; n < step; n += Math.max(1, Math.floor(step / 160)))
      peak = Math.max(peak, Math.abs(audio[Math.floor(i * step + n)] || 0));
    const h = Math.min(80, 4 + peak * 100);
    ctx.fillRect(i * 4, 40 - h / 2, 2.7, h);
  }
}
function layout() {
  const length = duration();
  cursor.max = length;
  $("marks").replaceChildren();
  for (const [index, t] of tracks.entries()) {
    const row = $("tracks").children[index];
    if (detailed) {
      const clip = row.querySelector(".clip");
      clip.style.left = (t.at / length) * 100 + "%";
      clip.style.width = (t.audio.length / rate / length) * 100 + "%";
    }
    if (t.at || t.sample) {
      const pin = document.createElement("span");
      pin.textContent = t.symbol;
      pin.style.left = "clamp(12px," + (t.at / length) * 100 + "%,100% - 12px)";
      $("marks").append(pin);
    }
  }
}
// A húzás kezdetekor mért időskála marad érvényes az ujj elengedéséig.
function draggable(lane, track) {
  const clip = lane.querySelector(".clip");
  clip.onpointerdown = (e) => {
    if (!e.isPrimary || e.button !== 0 || pending()) return;
    const x = e.clientX,
      original = track.at,
      scale = duration() / lane.clientWidth;
    clip.setPointerCapture(e.pointerId);
    let dragged = false;
    clip.onpointermove = (event) => {
      if (event.pointerId !== e.pointerId) return;
      const shift = event.clientX - x;
      if (!dragged && Math.abs(shift) < 4) return;
      dragged = true;
      stop();
      track.at = Math.max(
        0,
        Math.round((original + shift * scale) * 100) / 100,
      );
      layout();
      time(track.at);
      draw();
    };
    clip.onlostpointercapture = () => {
      clip.onpointermove = null;
      if (!dragged) return;
      active = track;
      pausedAt = track.at;
      refresh();
    };
  };
}
function showTracks() {
  $("hint").hidden = !detailed || !tracks.length;
  $("tracks").className = detailed ? "lanes" : "tiles";
  $("trackTitle").textContent = detailed ? "Hangsávok" : "Hangjaim";
  $("tracks").replaceChildren();
  for (const [index, t] of tracks.entries()) {
    const row = document.createElement("button");
    row.className = "track";
    row.classList.toggle("muted", t.muted);
    row.setAttribute("aria-pressed", active === t);
    row.style.setProperty(
      "--track",
      ["#54edcc", "#b89aff", "#ffb175", "#70caff", "#ff95bc"][index % 5],
    );
    row.innerHTML = '<span class="symbol"></span><span class="caption"></span>';
    row.children[0].textContent = t.symbol;
    row.children[1].textContent = t.name;
    if (detailed) {
      row.insertAdjacentHTML(
        "beforeend",
        '<span class="lane"><span class="clip"><canvas></canvas></span></span><small>' +
          seconds(t.audio.length / rate) +
          "</small>",
      );
      waveform(row.querySelector("canvas"), t.audio);
      draggable(row.querySelector(".lane"), t);
    }
    if (t.muted) row.insertAdjacentHTML("beforeend", icon("volume-x"));
    row.onclick = () => {
      stop();
      active = t;
      pausedAt = t.at;
      refresh();
      if (!detailed) play(true, t.at);
    };
    $("tracks").append(row);
  }
  layout();
}
function trimValues() {
  const t = active;
  for (const [id, value] of [
    ["from", t.from / rate],
    ["to", t.to / rate],
    ["offset", t.at],
  ]) {
    const input = $(id);
    input.value = value;
    input.previousElementSibling.value = seconds(value);
    input.setAttribute("aria-valuetext", seconds(value));
  }
  $("selection").style.left = (100 * t.from) / t.raw.length + "%";
  $("selection").style.right = 100 * (1 - t.to / t.raw.length) + "%";
}
function refresh() {
  $("edit").hidden = !active || !detailed;
  showTracks();
  showEffects();
  if (active) {
    $("voiceLevel").value = Math.round(active.gain * 100);
    $("voiceLevel").previousElementSibling.querySelector("output").value =
      $("voiceLevel").value + "%";
    $("voiceLevel").setAttribute("aria-valuetext", $("voiceLevel").value + "%");
    $("activeName").textContent = active.symbol + " " + active.name;
    $("mute").innerHTML = icon(active.muted ? "volume-x" : "volume-2");
    $("mute").setAttribute("aria-pressed", active.muted);
    $("mute").title = active.muted ? "Némítás feloldása" : "Némítás";
    $("mute").setAttribute("aria-label", $("mute").title);
    if (detailed) {
      $("from").max = $("to").max = active.raw.length / rate;
      $("offset").max = Math.max(1, Math.ceil(duration() * 100) / 100);
      waveform($("trimWave").querySelector("canvas"), active.raw);
      trimValues();
    }
  }
  pausedAt = Math.min(pausedAt, duration());
  cursor.value = pausedAt;
  if (!recording && !running) time(pausedAt || duration());
  draw();
  controls();
}
function mode(value) {
  detailed = value;
  $("simple").setAttribute("aria-pressed", !value);
  $("detailed").setAttribute("aria-pressed", value);
  $("panel").hidden = !value;
  $("advanced").setAttribute("aria-expanded", value);
  refresh();
}
$("simple").onclick = () => mode(false);
$("detailed").onclick = () => mode(true);
$("solo").onclick = () => (running?.solo ? pause() : play(true, active.at));
$("mute").onclick = () => {
  active.muted = !active.muted;
  running?.gains
    .get(active)
    ?.gain.setTargetAtTime(
      active.muted && !running.solo ? 0 : active.gain,
      context.currentTime,
      0.01,
    );
  refresh();
};
$("duplicate").onclick = () => {
  stop();
  const copy = {
    ...active,
    options: { ...active.options },
    name: active.name + " (2)",
    at: active.at + active.audio.length / rate,
  };
  tracks.push(copy);
  active = copy;
  pausedAt = copy.at;
  refresh();
};
$("delete").onclick = () => {
  stop();
  const index = tracks.indexOf(active);
  deleted = { index, track: active, pending: !!active.job };
  cancelJob(active);
  tracks.splice(index, 1);
  active = tracks[index] ?? tracks[index - 1] ?? null;
  pausedAt = active?.at ?? 0;
  refresh();
};
$("undo").onclick = () => {
  stop();
  const { track, index, pending } = deleted;
  deleted = null;
  tracks.splice(index, 0, track);
  active = track;
  pausedAt = track.at;
  refresh();
  if (pending) processTrack(track, false);
};
for (const id of ["from", "to"]) {
  $(id).oninput = () => {
    const t = active;
    const samples = Math.round(+$(id).value * rate);
    const min = Math.min(t.raw.length, Math.round(rate * 0.01));
    if (id === "from") t.from = Math.min(samples, t.to - min);
    else t.to = Math.min(t.raw.length, Math.max(samples, t.from + min));
    trimValues();
    processTrack(t, false, 130);
  };
}
$("uncut").onclick = () => {
  active.from = 0;
  active.to = active.raw.length;
  trimValues();
  processTrack(active, false);
};
$("offset").oninput = () => {
  stop();
  pausedAt = active.at = +$("offset").value;
  layout();
  trimValues();
  cursor.value = pausedAt;
  time(pausedAt);
  draw();
  controls();
};
$("offset").onchange = () => refresh();
refresh();

async function decode(blob) {
  busy = true;
  controls();
  try {
    const buffer = await new OfflineAudioContext(1, 1, rate).decodeAudioData(
      await blob.arrayBuffer(),
    );
    if (buffer.duration > 60.15) throw new RangeError();
    const original = buffer.getChannelData(0).slice(0, rate * 60);
    if (buffer.numberOfChannels > 1) {
      const right = buffer.getChannelData(1);
      for (let i = 0; i < original.length; i++)
        original[i] = (original[i] + right[i]) / 2;
    }
    insert(
      original,
      blob.name || "Felvétel " + ++serial,
      blob.name ? "🎧" : "🎙️",
    );
  } catch (error) {
    $("message").textContent =
      error instanceof RangeError
        ? "Legfeljebb 60 másodperces fájlt válassz."
        : "Nem olvasható a hang. Próbálj hosszabb felvételt vagy másik fájlt.";
    cursor.value = pausedAt;
    time(pausedAt);
    draw();
  } finally {
    busy = false;
    controls();
  }
}
function finish() {
  clearTimeout(timeout);
  if (recorder.state !== "inactive") recorder.stop();
  recorder.stream.getTracks().forEach((track) => track.stop());
  recording = false;
  busy = true;
  stop();
  controls();
}
async function record() {
  busy = true;
  controls();
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    recorder = new MediaRecorder(stream);
    const chunks = [];
    recorder.ondataavailable = (e) => chunks.push(e.data);
    recorder.onstop = () => {
      finish();
      decode(new Blob(chunks, { type: recorder.mimeType }));
    };
    analyser = context.createAnalyser();
    context.createMediaStreamSource(stream).connect(analyser);
    recorder.start();
    start = context.currentTime;
    recording = true;
    busy = false;
    controls();
    tick();
    timeout = setTimeout(finish, 60000);
  } catch {
    stream?.getTracks().forEach((track) => track.stop());
    busy = false;
    controls();
    $("message").textContent =
      "Nem érem el a mikrofont. Engedélyezd a böngészőben, vagy nyiss meg egy hangfájlt.";
  }
}
function unlock() {
  context ??= new AudioContext();
  context.resume();
  $("message").textContent = "";
  return context;
}

function beginRecording() {
  unlock();
  pause();
  record();
}
$("recordMore").onclick = beginRecording;
primary.onclick = () => {
  if (recording) finish();
  else if (running) pause();
  else if (active) play();
  else beginRecording();
};

const restartDialog = $("restartDialog");
$("restart").onclick = () => restartDialog.showModal();
$("keep").onclick = () => restartDialog.close();
$("confirmRestart").onclick = () => {
  restartDialog.close();

  stop();
  for (const track of tracks) cancelJob(track);
  tracks.length = 0;
  active = deleted = null;
  draft = { preset: 0, options: presetOptions(0) };
  pausedAt = serial = 0;
  $("projectName").value = "Hangoló";
  $("masterLevel").value = 100;
  level($("masterLevel"));
  $("message").textContent = "";
  mode(false);
  primary.focus();
};

$("upload").onclick = () => {
  unlock();
  pause();
  $("file").click();
};
$("file").onchange = (e) => {
  const file = e.target.files[0];
  if (!file) return;
  unlock();
  e.target.value = "";
  if (file.size > 32 * 1024 * 1024) {
    $("message").textContent = "Legfeljebb 32 MB-os fájlt válassz.";
    return;
  }
  stop();
  controls();
  decode(file);
};

$("save").onclick = () => {
  const credits = creditsFor(tracks.filter((t) => !t.muted && t.gain > 0));
  const length = totalFrames();
  const metadata = new TextEncoder().encode(credits + "\0");
  const size = metadata.length + (metadata.length % 2);
  const offset = 44 + length * 2;
  const bytes = new ArrayBuffer(offset + (credits ? 20 + size : 0));
  const view = new DataView(bytes);
  const write = (offset, text) =>
    Array.from(text).forEach((c, i) =>
      view.setUint8(offset + i, c.charCodeAt(0)),
    );
  write(0, "RIFF");
  view.setUint32(4, bytes.byteLength - 8, true);
  write(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  write(36, "data");
  view.setUint32(40, length * 2, true);
  // Sávonként csak a ténylegesen kitöltött tartományt keverjük.
  const mix = new Float32Array(length);
  for (const t of tracks) {
    if (t.muted) continue;
    const offset = offsetOf(t);
    for (let i = 0; i < t.audio.length; i++)
      mix[offset + i] += t.audio[i] * t.gain;
  }
  for (let i = 0; i < length; i++) {
    const value = Math.max(-1, Math.min(1, mix[i] * masterLevel));
    view.setInt16(44 + 2 * i, value * 32767, true);
  }
  if (credits) {
    write(offset, "LIST");
    view.setUint32(offset + 4, 12 + size, true);
    write(offset + 8, "INFOICMT");
    view.setUint32(offset + 16, metadata.length, true);
    new Uint8Array(bytes, offset + 20).set(metadata);
  }
  download(new Blob([bytes], { type: "audio/wav" }), "hangolo.wav");
};
function download(blob, name) {
  const link = document.createElement("a");
  link.download = name;
  link.href = URL.createObjectURL(blob);
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}

const projectDialog = $("projectDialog");
let incoming;
function clearIncoming() {
  incoming = null;
  $("replacePrompt").hidden = true;
  $("openProject").hidden = false;
  $("projectStatus").textContent = "";
}
$("projects").onclick = () => {
  pause();
  clearIncoming();
  $("projectForm").hidden = !active;
  $("projectNote").textContent = active
    ? "A .hangolo fájl az eredeti, vágás előtti hangokat és a szerkesztéseidet is tartalmazza."
    : "Válassz egy korábban elmentett .hangolo fájlt a folytatáshoz. Új projektet az első hang hozzáadása után menthetsz.";
  projectDialog.showModal();
};
$("closeProject").onclick = () => projectDialog.close();
projectDialog.onclose = clearIncoming;
$("projectForm").onsubmit = (e) => {
  e.preventDefault();
  if (!active) return;
  const name =
    $("projectName")
      .value.trim()
      .replace(/[\\/:*?"<>|]/g, "-")
      .replace(/\.hangolo$/i, "") || "Hangoló";
  try {
    const blob = saveProject({
      tracks,
      active: tracks.indexOf(active),
      masterLevel,
      serial,
      pausedAt,
      detailed,
      advanced: !$("panel").hidden,
    });
    download(blob, name + ".hangolo");
    $("projectStatus").textContent =
      "Letöltés elindítva · " + name + ".hangolo";
  } catch {
    $("projectStatus").textContent =
      "A mentés nem sikerült. A szerkesztésed megmaradt.";
  }
};
$("openProject").onclick = () => $("projectFile").click();
$("keepProject").onclick = clearIncoming;
$("replaceProject").onclick = () => {
  if (!incoming) return;
  const { data, name } = incoming;
  stop();
  tracks.splice(0, tracks.length, ...data.tracks);
  active = tracks[data.active];
  deleted = null;
  draft = { preset: 0, options: presetOptions(0) };
  serial = data.serial;
  pausedAt = data.pausedAt;
  $("masterLevel").value = Math.round(data.masterLevel * 100);
  level($("masterLevel"));
  mode(data.detailed);
  $("panel").hidden = !data.advanced;
  $("advanced").setAttribute("aria-expanded", data.advanced);
  $("projectName").value = name;
  $("message").textContent = "";
  projectDialog.close();
};
$("projectFile").onchange = async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  e.target.value = "";
  clearIncoming();
  const request = {};
  incoming = request;
  $("openProject").hidden = true;
  $("projectStatus").textContent = "Projekt betöltése…";
  try {
    const data = await readProject(file, { settings, rate, presets });
    if (request !== incoming || !projectDialog.open) return;
    incoming = { data, name: file.name.replace(/\.hangolo$/i, "") };
    $("projectStatus").textContent = "";
    if (!active && !deleted) {
      $("replaceProject").click();
      return;
    }
    $("replaceText").textContent =
      "Megnyitod ezt a projektet? „" +
      file.name +
      "” (" +
      data.tracks.length +
      " sáv). A jelenlegi munka nem mentett részei elvesznek.";
    $("replacePrompt").hidden = false;
    $("keepProject").focus();
  } catch {
    if (request !== incoming) return;
    clearIncoming();
    $("projectStatus").textContent =
      "Nem sikerült megnyitni a projektet. Ellenőrizd, hogy a Hangolóból letöltött .hangolo fájlt választottad-e.";
  }
};
