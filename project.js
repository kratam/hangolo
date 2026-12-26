// A négy bájtos fejléc a JSON hosszát adja meg. Utána igazított, veszteségmentes
// Float32 hangadatok következnek. A másolatok közös hangját csak egyszer írjuk ki.
const version = 1;
// A WAV adatmezőjének 32 bites hosszából adódó felső határ, helyet hagyva a metaadatoknak.
const maxSeconds = 48000;
const maxHeader = 4 * 1024 * 1024;
const align = (length) => Math.ceil(length / 4) * 4;
function check(condition) {
  if (!condition) throw new Error("Hibás Hangoló-projekt");
}
function number(value, min, max) {
  check(Number.isFinite(value) && value >= min && value <= max);
  return value;
}
function integer(value, min, max) {
  check(Number.isInteger(value));
  return number(value, min, max);
}
function label(value, max = 1024) {
  check(typeof value === "string" && value.length <= max);
  return value;
}
function flag(value) {
  check(typeof value === "boolean");
  return value;
}
export function saveProject({ tracks, ...state }) {
  const buffers = [];
  function store(data) {
    const index = buffers.indexOf(data);
    return index < 0 ? buffers.push(data) - 1 : index;
  }
  for (const t of tracks) {
    number(t.at, 0, maxSeconds);
    label(t.name);
  }
  const rows = tracks.map(({ raw, audio, job, ...fields }) => ({
    ...fields,
    raw: store(raw),
    audio: store(audio),
  }));
  const header = new TextEncoder().encode(
    JSON.stringify({
      format: "hangolo",
      version,
      ...state,
      tracks: rows,
      lengths: buffers.map((b) => b.length),
    }),
  );
  check(header.length <= maxHeader);
  const bytes = new Uint8Array(4 + align(header.length));
  new DataView(bytes.buffer).setUint32(0, header.length, true);
  bytes.set(header, 4);
  return new Blob([bytes, ...buffers], { type: "application/octet-stream" });
}

export async function readProject(file, { settings, rate, presets }) {
  const head = await file.slice(0, 4).arrayBuffer();
  const length = new DataView(head).getUint32(0, true);
  check(length <= maxHeader && 4 + align(length) < file.size);
  const data = JSON.parse(await file.slice(4, 4 + length).text());
  check(data.format === "hangolo" && data.version === version);
  check(
    Array.isArray(data.tracks) &&
      data.tracks.length > 0 &&
      Array.isArray(data.lengths),
  );
  let offset = 4 + align(length);
  const buffers = [];
  for (const size of data.lengths) {
    integer(size, 1, 121 * rate);
    const end = offset + size * 4;
    check(end <= file.size);
    const samples = new Float32Array(
      await file.slice(offset, end).arrayBuffer(),
    );
    check(samples.length === size && samples.every(Number.isFinite));
    buffers.push(samples);
    offset = end;
  }
  check(offset === file.size);
  const buffer = (index) => buffers[integer(index, 0, buffers.length - 1)];
  const tracks = data.tracks.map((row) => {
    const raw = buffer(row.raw);
    check(raw.length <= 60 * rate);
    const from = integer(row.from, 0, raw.length - 1);
    const to = integer(row.to, from + 1, raw.length);
    const options = {};
    for (const [key, [, min, max]] of Object.entries(settings)) {
      options[key] = number(row.options[key], min, max);
    }
    if (row.options.reverse !== undefined)
      options.reverse = flag(row.options.reverse);
    const audio = buffer(row.audio);
    check(
      audio.length ===
        Math.ceil((to - from) / options.speed) + (options.echo ? rate : 0),
    );
    const sample = row.sample;
    if (sample !== null) {
      check(
        ["CC0", "Public Domain", "Attribution 3.0", "Attribution 4.0"].includes(
          sample.license,
        ),
      );
      label(sample.title);
      label(sample.source);
      label(sample.author);
    }
    return {
      raw,
      audio,
      from,
      to,
      options,
      sample,
      name: label(row.name),
      symbol: label(row.symbol, 40),
      preset: integer(row.preset, 0, presets.length - 1),
      muted: flag(row.muted),
      gain: number(row.gain, 0, 2),
      at: number(row.at, 0, maxSeconds),
    };
  });
  return {
    tracks,
    active: integer(data.active, 0, tracks.length - 1),
    masterLevel: number(data.masterLevel, 0, 2),
    detailed: flag(data.detailed),
    advanced: flag(data.advanced),
    serial: integer(data.serial, 0, Number.MAX_SAFE_INTEGER),
    pausedAt: number(data.pausedAt, 0, maxSeconds + 121),
  };
}
