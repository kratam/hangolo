import { sampler } from "./sampler.js?v=4";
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
let context,
  recorder,
  analyser,
  source,
  original,
  result,
  worker,
  start,
  frame,
  timeout,
  delay;
let voice, overlay, sampleSource, voiceGain, masterGain;
let voiceLevel = 1,
  masterLevel = 1;

function updateMix() {
  overlay = mixer.mixSamples(voice.length);
  result = overlay || voice;
}
function mixedValue(i) {
  return ((voice[i] ?? 0) * voiceLevel + (overlay?.[i] ?? 0)) * masterLevel;
}
function updateLevel(input) {
  const value = input.valueAsNumber / 100;
  input.previousElementSibling.querySelector("output").value =
    input.value + "%";
  input.setAttribute("aria-valuetext", input.value + "%");
  const isVoice = input.id === "voiceLevel";
  if (isVoice) voiceLevel = value;
  else masterLevel = value;
  const node = isVoice ? voiceGain : masterGain;
  if (source) node.gain.setTargetAtTime(value, context.currentTime, 0.01);
  else if (result) draw(pausedAt / resultDuration());
}
for (const input of document.querySelectorAll("#levels input")) {
  input.oninput = () => updateLevel(input);
  updateLevel(input);
}
let selected = 0,
  options,
  busy = false,
  recording = false,
  pausedAt = 0;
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
  pausedAt = Math.max(0, Math.min(at, resultDuration()));
  cursor.value = pausedAt;
  time(pausedAt);
  draw(pausedAt / resultDuration());
  controls();
}
cursor.oninput = () => seek(+cursor.value);
const mixer = sampler({
  unlock,
  ready: () => !!result,
  position: () => pausedAt,
  duration: () => resultDuration(),
  pause() {
    if (source) seek(context.currentTime - start);
  },
  refresh(at, listen) {
    updateMix();
    cursor.max = resultDuration();
    seek(at);
    mixer.update();
    if (listen) play();
  },
});
function draw(progress = 0) {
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
  const live = recording && new Uint8Array(analyser.fftSize);
  if (live) analyser.getByteTimeDomainData(live);
  for (let i = 0; i < count; i++) {
    const x = (i + 0.5) / count;
    let a = 0;
    if (live) a = Math.abs(live[Math.floor(x * live.length)] - 128) / 65;
    else if (result) {
      const stride = result.length / count;
      for (let j = 0; j < stride; j += Math.max(1, Math.floor(stride / 150)))
        a = Math.max(a, Math.abs(mixedValue(Math.floor(i * stride + j))) * 1.5);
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
  if (source) cursor.value = elapsed;
  draw(source ? elapsed / resultDuration() : 0);
  frame = requestAnimationFrame(tick);
}
const resultDuration = () => (result ? result.length / rate : 0);
function controls() {
  cursor.hidden = !result;
  $("levels").hidden = !original;
  $("library").disabled =
    busy || recording || !!worker || (!!original && !result);
  primary.disabled = busy || !!worker || (!!original && !result);
  primary.classList.toggle("live", recording);
  primary.innerHTML = recording
    ? icon("square") + "Leállítás"
    : source
      ? icon("pause") + "Szünet"
      : original
        ? icon("play") + (pausedAt ? "Folytatás" : "Lejátszás")
        : icon("mic") + "Felvétel indítása";
  $("save").disabled = busy || !result;
  $("upload").disabled = busy || recording;
  $("restart").hidden = !original;
  $("restart").disabled = busy;
  $("tracks").inert = busy || !result;
}
function stop() {
  cancelAnimationFrame(frame);
  if (source) {
    source.onended = null;
    source.stop();
    source = null;
  }
  sampleSource?.stop();
  sampleSource = null;
  masterGain?.disconnect();
  pausedAt = 0;
}
function play() {
  if (pausedAt >= resultDuration()) pausedAt = 0;
  source = context.createBufferSource();
  source.buffer = context.createBuffer(1, result.length, rate);
  source.buffer.copyToChannel(voice, 0);
  voiceGain = context.createGain();
  masterGain = context.createGain();
  voiceGain.gain.value = voiceLevel;
  masterGain.gain.value = masterLevel;
  source.connect(voiceGain).connect(masterGain).connect(context.destination);
  if (overlay) {
    sampleSource = context.createBufferSource();
    sampleSource.buffer = context.createBuffer(1, overlay.length, rate);
    sampleSource.buffer.copyToChannel(overlay, 0);
    sampleSource.connect(masterGain);
  }
  source.onended = () => {
    source = null;
    stop();
    controls();
    cursor.value = 0;
    time(resultDuration());
    draw();
  };
  const when = context.currentTime + 0.005;
  start = when - pausedAt;
  source.start(when, pausedAt);
  sampleSource?.start(when, pausedAt);
  controls();
  tick();
}
function cancel() {
  clearTimeout(delay);
  worker?.terminate();
  worker = null;
  stop();
}
function render(autoplay, wait = 0) {
  if (!original) return;
  cancel();
  result = null;
  controls();
  delay = setTimeout(() => {
    worker = new Worker("./process.js", { type: "module" });
    worker.onmessage = ({ data }) => {
      worker.terminate();
      worker = null;
      voice = data;
      updateMix();
      mixer.update();
      cursor.max = resultDuration();
      cursor.value = 0;
      controls();
      time(resultDuration());
      draw();
      if (autoplay) play();
    };
    worker.onerror = () => {
      cancel();
      $("message").textContent =
        "Nem sikerült az átalakítás. Próbálj másik effektet.";
      controls();
    };
    worker.postMessage({ samples: original, options });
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
    options[key] = +$(key).value;
    updateSlider(key);
    context?.resume();
    render(true, 200);
  };
}
function updateSlider(key) {
  $(key).value = options[key];
  $(key).previousElementSibling.querySelector("output").value =
    options[key].toLocaleString("hu-HU") + settings[key][5];
}
function select(index, autoplay = true) {
  selected = index;
  const [name, , preset] = presets[index];
  $("name").textContent = name;
  options = { ...preset };
  for (const key in settings) {
    options[key] ??= settings[key][4];
    updateSlider(key);
  }
  Array.from($("effects").children).forEach((button, i) =>
    button.setAttribute("aria-pressed", i === index),
  );
  context?.resume();
  render(autoplay);
}
presets.forEach(([name, id], i) => {
  const button = document.createElement("button");
  button.innerHTML =
    '<img src="assets/' + id + '.webp" alt="">' + name + icon("check");
  button.onclick = () => select(i);
  $("effects").append(button);
});
$("reset").onclick = () => select(selected);
select(0, false);

function resetLevels() {
  for (const input of document.querySelectorAll("#levels input")) {
    input.value = 100;
    updateLevel(input);
  }
}
async function decode(blob) {
  busy = true;
  controls();
  try {
    const buffer = await new OfflineAudioContext(1, 1, rate).decodeAudioData(
      await blob.arrayBuffer(),
    );
    if (buffer.duration > 60.15) throw new RangeError();
    original = buffer.getChannelData(0).slice(0, rate * 60);
    if (buffer.numberOfChannels > 1) {
      const right = buffer.getChannelData(1);
      for (let i = 0; i < original.length; i++)
        original[i] = (original[i] + right[i]) / 2;
    }
    mixer.clear();
    resetLevels();
    render(false);
  } catch (error) {
    $("message").textContent =
      error instanceof RangeError
        ? "Legfeljebb 60 másodperces fájlt válassz."
        : "Nem olvasható a hang. Próbálj hosszabb felvételt vagy másik fájlt.";
    cursor.value = 0;
    time(resultDuration());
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
primary.onclick = () => {
  unlock();
  if (recording) finish();
  else if (source) {
    const position = Math.max(0, context.currentTime - start);
    stop();
    pausedAt = position < resultDuration() ? position : 0;
    controls();
  } else if (result) play();
  else record();
};
const restartDialog = $("restartDialog");
$("restart").onclick = () => restartDialog.showModal();
$("keep").onclick = () => restartDialog.close();
$("confirmRestart").onclick = () => {
  restartDialog.close();
  cancel();
  original = result = voice = overlay = null;
  mixer.clear();
  select(0, false);
  $("panel").hidden = true;
  $("advanced").setAttribute("aria-expanded", "false");
  cursor.value = cursor.max = 0;
  resetLevels();
  $("message").textContent = "";
  primary.focus();
  controls();
  time(0);
  draw();
};
$("upload").onclick = () => {
  unlock();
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
  const credits = mixer.credits();
  const metadata = new TextEncoder().encode(credits + "\0");
  const size = metadata.length + (metadata.length % 2);
  const offset = 44 + result.length * 2;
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
  view.setUint32(40, result.length * 2, true);
  for (let i = 0; i < result.length; i++) {
    const value = Math.max(-1, Math.min(1, mixedValue(i)));
    view.setInt16(44 + 2 * i, value * 32767, true);
  }
  if (credits) {
    write(offset, "LIST");
    view.setUint32(offset + 4, 12 + size, true);
    write(offset + 8, "INFOICMT");
    view.setUint32(offset + 16, metadata.length, true);
    new Uint8Array(bytes, offset + 20).set(metadata);
  }
  const link = document.createElement("a");
  link.download = "hangolo-" + presets[selected][0] + ".wav";
  link.href = URL.createObjectURL(new Blob([bytes], { type: "audio/wav" }));
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
};
