const $ = (id) => document.getElementById(id);
const bank = $("bank");
const search = $("search");
const rate = 44100;
let catalog,
  group = "",
  preview,
  active,
  token = 0;
let tracks = [];
const normalize = (text) =>
  text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
const seconds = (number) => number.toFixed(2).replace(".", ",") + " mp";
const licenses = {
  "Attribution 3.0": [
    "CC BY 3.0",
    "https://creativecommons.org/licenses/by/3.0/",
  ],
  "Attribution 4.0": [
    "CC BY 4.0",
    "https://creativecommons.org/licenses/by/4.0/",
  ],
  CC0: ["CC0", "https://creativecommons.org/publicdomain/zero/1.0/"],
  "Public Domain": ["Közkincs", "Public Domain"],
};
const symbol = (sample) => sample.tags.split(" ")[0];
const icon = (name) => '<i style="--icon:url(assets/' + name + '.svg)"></i>';

export function sampler({ unlock, pause, refresh, duration, position, ready }) {
  const buffers = new Map();
  async function load(sample) {
    if (!buffers.has(sample.id)) {
      const response = await fetch("sounds/" + sample.id + ".mp3");
      if (!response.ok) throw Error();
      const buffer = await new OfflineAudioContext(1, 1, rate).decodeAudioData(
        await response.arrayBuffer(),
      );
      buffers.set(sample.id, buffer);
    }
    return buffers.get(sample.id);
  }
  function silence() {
    token++;
    preview?.stop();
    preview = null;
    if (active) active.innerHTML = icon("play");
    active = null;
  }
  bank.onclose = silence;
  $("dismiss").onclick = () => bank.close();
  $("library").onclick = async () => {
    unlock();
    pause();
    group = "";
    search.value = "";
    bank.showModal();
    bank.scrollTop = 0;
    $("tip").textContent = "Hangminták betöltése…";
    try {
      catalog ??= await fetch("sounds/index.json?v=2").then((r) => r.json());
      show();
    } catch {
      $("tip").textContent = "Nem tölthető be a hangtár. Próbáld újra.";
    }
  };
  search.oninput = () => {
    group = "";
    show();
  };
  function show() {
    silence();
    const terms = normalize(search.value).trim().split(/\s+/);
    const matches = catalog.filter(
      (s) =>
        (!group || s.group === group) &&
        terms.every((t) =>
          normalize([s.name, s.group, s.tags, s.title].join(" ")).includes(t),
        ),
    );
    $("tip").textContent =
      matches.length +
      " minta · " +
      (ready()
        ? "Beszúrás ide: " + seconds(position())
        : "Készíts felvételt a hozzáadáshoz.");
    $("groups").replaceChildren();
    const groups = new Map(catalog.map((s) => [s.group, symbol(s)]));
    const choices =
      group || search.value ? [["", "‹ Minden kategória"]] : groups;
    for (const [name, emoji] of choices) {
      const button = document.createElement("button");
      button.innerHTML = "<span>" + emoji + "</span>" + name;
      button.onclick = () => {
        group = name;
        search.value = "";
        show();
        bank.scrollTop = 0;
      };
      $("groups").append(button);
    }
    $("groups").classList.toggle("compact", !!group || !!search.value);
    const list = $("samples");
    list.replaceChildren();
    if (!group && !search.value) return;
    if (!matches.length)
      list.textContent = "Nincs találat. Próbáld rövidebb szóval.";
    for (const sample of matches) {
      const row = document.createElement("div");
      row.className = "sample";
      row.innerHTML =
        '<button class="listen" aria-label="Meghallgatás – ' +
        sample.name +
        '">' +
        icon("play") +
        "</button><div>" +
        symbol(sample) +
        " " +
        sample.name +
        "<small>" +
        sample.duration.toLocaleString("hu") +
        ' mp · <a target="_blank" rel="noopener"></a></small></div><button class="add" aria-label="Hozzáadás – ' +
        sample.name +
        '">' +
        icon("plus") +
        "</button>";
      const link = row.querySelector("a");
      link.href = sample.source;
      link.textContent =
        (sample.author || "SoundBible") + " · " + licenses[sample.license][0];
      const [listen, add] = row.querySelectorAll("button");
      add.disabled = !ready();
      async function choose(adding) {
        const same = active === listen;
        silence();
        if (same && !adding) return;
        const current = token;
        const ctx = unlock();
        active = listen;
        listen.textContent = "…";
        try {
          const buffer = await load(sample);
          if (current !== token || !bank.open) return;
          if (adding) {
            const at = position();
            tracks.push({ sample, at, gain: 0.7, buffer });
            bank.close();
            edit();
            refresh(at, true);
          } else {
            preview = ctx.createBufferSource();
            preview.buffer = buffer;
            preview.connect(ctx.destination);
            preview.onended = () => {
              if (current === token) silence();
            };
            preview.start();
            listen.innerHTML = icon("square");
          }
        } catch {
          silence();
          $("tip").textContent = "Nem sikerült betölteni a hangot.";
        }
      }
      listen.onclick = () => choose(false);
      add.onclick = () => choose(true);
      list.append(row);
    }
  }
  function edit() {
    $("tracks").replaceChildren();
    tracks.forEach((track, index) => {
      const row = document.createElement("div");
      row.className = "track";
      row.innerHTML =
        '<div class="heading"><strong>' +
        symbol(track.sample) +
        " " +
        track.sample.name +
        '</strong><button aria-label="Minta törlése">' +
        icon("x") +
        '</button></div><label>Időpont <output></output><input type="range" min="0" step=".01"></label><label>Hangerő <output></output><input type="range" min="0" max="1.5" step=".01"></label>';
      const [at, gain] = row.querySelectorAll("input");
      const [when, volume] = row.querySelectorAll("output");
      at.max = Math.max(duration(), track.at);
      at.value = track.at;
      gain.value = track.gain;
      function values() {
        when.value = seconds(track.at);
        volume.value = Math.round(track.gain * 100) + "%";
      }
      values();
      at.oninput = gain.oninput = () => {
        track.at = +at.value;
        track.gain = +gain.value;
        values();
        markers();
      };
      at.onchange = gain.onchange = () => {
        unlock();
        refresh(track.at, true);
      };
      row.querySelector("button").onclick = () => {
        tracks.splice(index, 1);
        refresh(0, false);
        edit();
      };
      $("tracks").append(row);
    });
  }
  function markers() {
    $("marks").replaceChildren();
    for (const { at, sample } of tracks) {
      const pin = document.createElement("span");
      pin.textContent = symbol(sample);
      pin.style.left = Math.min(100, (100 * at) / duration()) + "%";
      $("marks").append(pin);
    }
  }
  return {
    credits() {
      return [
        ...new Set(
          tracks.map(
            ({ sample: s }) =>
              s.title +
              " – " +
              (s.author || "SoundBible") +
              " " +
              s.source +
              " " +
              licenses[s.license].join(" ") +
              " (edited, mixed)",
          ),
        ),
      ].join("\n");
    },
    clear() {
      tracks = [];
      edit();
      markers();
    },
    update() {
      edit();
      markers();
    },
    mix(voice) {
      if (!tracks.length) return voice;
      const length = Math.max(
        voice.length,
        ...tracks.map((t) => Math.round(t.at * rate) + t.buffer.length),
      );
      const mix = new Float32Array(length);
      mix.set(voice);
      for (const { at, buffer, gain } of tracks) {
        const offset = Math.round(at * rate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < data.length; i++) mix[offset + i] += data[i] * gain;
      }
      for (let i = 0; i < length; i++)
        mix[i] = Math.max(-1, Math.min(1, mix[i]));
      return mix;
    },
  };
}
