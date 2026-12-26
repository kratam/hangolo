const $ = (id) => document.getElementById(id);
const bank = $("bank");
const search = $("search");
const rate = 44100;
let catalog,
  group = "",
  preview,
  active,
  token = 0;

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

export function sampler({ unlock, pause, insert, position }) {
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
    if (!catalog) return;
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
      matches.length + " minta · " + "Beszúrás ide: " + seconds(position());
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
            bank.close();
            insert(
              buffer.getChannelData(0),
              sample.name,
              symbol(sample),
              sample,
            );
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
  return (tracks) => {
    return [
      ...new Set(
        tracks
          .filter((t) => t.sample)
          .map(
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
  };
}
