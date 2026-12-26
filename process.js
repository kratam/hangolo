import { SoundTouch, SimpleFilter } from "./assets/soundtouch.js";

const rate = 44100;
function stretch(samples, speed, pitch) {
  if (speed === 1 && !pitch) return samples;
  const processor = new SoundTouch();
  processor.tempo = speed;
  processor.pitchSemitones = pitch;
  // A feldolgozó sztereó blokkokat kér. A végét csenddel egészítjük ki.
  const filter = new SimpleFilter(
    {
      extract(target, count, start) {
        for (let i = 0; i < count; i++)
          target[2 * i] = target[2 * i + 1] = samples[start + i] || 0;
        return count;
      },
    },
    processor,
  );
  const result = new Float32Array(Math.ceil(samples.length / speed));
  const block = new Float32Array(8192);
  for (let start = 0; start < result.length; start += 4096) {
    filter.extract(block, 4096);
    for (let i = 0; i < Math.min(4096, result.length - start); i++)
      result[start + i] = block[2 * i];
  }
  return result;
}

onmessage = ({ data: { samples, options } }) => {
  const { speed, pitch, echo, wobble, robot, drive, tone, reverse } = options;
  const input = stretch(reverse ? samples.reverse() : samples, speed, pitch);
  const output = new Float32Array(input.length + (echo ? rate : 0));
  const mix = echo / 100;
  let low = 0,
    bass = 0,
    peak = 1;
  const cutoff = 1 - Math.exp((-2 * Math.PI * 1800) / rate);
  for (let i = 0; i < output.length; i++) {
    const t = (i / rate) * 2 * Math.PI;
    const index = wobble
      ? Math.round(
          i +
            rate *
              wobble *
              0.00016 *
              (Math.sin(t * 1.6) + 0.25 * Math.sin(t * 3.1)),
        )
      : i;
    let x = input[index] || 0;
    low += cutoff * (x - low);
    bass += 0.08 * (x - bass);
    if (tone < 0) x += (bass - x) * (-tone / 100);
    if (tone > 0) x += ((low - 2 * bass) * tone) / 60 - (bass * tone) / 100;
    if (robot) x *= 1 + ((1.5 * Math.sin(t * 54) - 1) * robot) / 100;
    if (drive) x = Math.tanh(x * (1 + drive * 0.17)) * 0.65;
    if (echo)
      x +=
        mix *
        (0.66 * (output[i - 11466] || 0) + 0.29 * (output[i - 6836] || 0));
    output[i] = x;
    peak = Math.max(peak, Math.abs(x));
  }
  if (peak > 1) for (let i = 0; i < output.length; i++) output[i] /= peak;
  postMessage(output, [output.buffer]);
};
