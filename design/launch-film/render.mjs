// Renders index.html frame by frame with headless Firefox and encodes the result with ffmpeg.
//
//   PUPPETEER_DIR=/path/with/node_modules/puppeteer-core node render.mjs [options]
//
// Options:
//   --out FILE          output video (default lexipdf-1.0-launch.mp4)
//   --fps N             frames per second (default 60)
//   --stills t1,t2,...  write PNG stills at these seconds into ./stills instead of a video
//   --firefox PATH      Firefox binary (default /usr/bin/firefox)
//   --subframes N       most motion-blur sub-frames per frame, 180° shutter (default 32; 1 turns blur off)
//   --blur-step PX      largest on-screen step between sub-frames (default 1.5)
//   --audio FILE        soundtrack to mux in (default ./score.wav when it exists; make it with score.py)
//
// puppeteer-core is not a project dependency: install it anywhere (npm i puppeteer-core) and point PUPPETEER_DIR there.
import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { inflateSync } from "node:zlib";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(join(resolve(process.env.PUPPETEER_DIR ?? here), "noop.js"));
const puppeteer = require("puppeteer-core");

const args = process.argv.slice(2);
const opt = (name, fallback) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : fallback; };
const out = resolve(opt("out", join(here, "lexipdf-1.0-launch.mp4")));
const fps = Number(opt("fps", 60));
const stills = opt("stills", null);

const browser = await puppeteer.launch({
  browser: "firefox",
  executablePath: opt("firefox", "/usr/bin/firefox"),
  headless: true,
  args: ["--width=1920", "--height=1080"],
  extraPrefsFirefox: { "layout.css.devPixelsPerPx": "1.0", "gfx.font_rendering.opentype_svg.enabled": true },
});
const page = await browser.newPage();
await page.setViewport({ width: 1920, height: 1080, deviceScaleFactor: 1 });
page.on("console", m => console.log("[page]", m.text()));
page.on("pageerror", e => console.error("[page error]", e.message));
await page.goto(pathToFileURL(join(here, "index.html")).href + "?render", { waitUntil: "load" });
const { duration } = await page.evaluate(() => window.filmReady);
const stageClip = { x: 0, y: 0, width: 1920, height: 1080 };

// the film's stage sits centered in the body; move it to the top-left corner for capture
await page.addStyleTag({ content: "body{display:block!important;min-height:0!important} #viewport{transform:none!important}" });

if (stills) {
  const dir = join(here, "stills");
  mkdirSync(dir, { recursive: true });
  for (const s of stills.split(",").map(Number)) {
    await page.evaluate(t => window.renderFrame(t), s);
    const buf = await page.screenshot({ type: "png", clip: stageClip });
    const file = join(dir, `t${s.toFixed(2).padStart(5, "0")}.png`);
    writeFileSync(file, buf);
    console.log(file);
  }
  await browser.close();
  process.exit(0);
}

// Adaptive motion blur: every output frame averages sub-frames spread across a 180° shutter (half the frame
// interval), in linear light. The page reports its fastest on-screen motion (window.motionAt), and we take enough
// sub-frames that consecutive ones are at most `step` px apart, so fast moves streak instead of strobing.
const maxSub = Math.max(1, Number(opt("subframes", 32)));
const step = Number(opt("blur-step", 1.5));
const shutter = 0.5;
const audio = opt("audio", existsSync(join(here, "score.wav")) ? join(here, "score.wav") : null);
const frames = Math.round(duration * fps);
const W = 1920, H = 1080;
const ff = spawn("ffmpeg", [
  "-y", "-loglevel", "error",
  "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", `${W}x${H}`, "-framerate", String(fps), "-i", "-",
  ...(audio ? ["-i", audio] : []),
  "-c:v", "libx264", "-preset", "slow", "-crf", "14", "-tune", "film",
  "-pix_fmt", "yuv420p", "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709",
  ...(audio ? ["-map", "0:v", "-map", "1:a", "-c:a", "aac", "-b:a", "256k", "-shortest"] : []),
  "-movflags", "+faststart", out,
], { stdio: ["pipe", "inherit", "inherit"] });
const done = new Promise((ok, fail) => ff.on("close", code => code === 0 ? ok() : fail(new Error(`ffmpeg exited ${code}`))));

// sRGB <-> linear tables
const toLin = new Float32Array(256).map((_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
const LUT = 4096;
const toSrgb = new Uint8Array(LUT + 1).map((_, i) => { const c = i / LUT; const s = c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055; return Math.round(Math.min(1, Math.max(0, s)) * 255); });

const acc = new Float32Array(W * H * 3);
const outBuf = Buffer.alloc(W * H * 3);
let shots = 0;
const started = Date.now();
for (let i = 0; i < frames; i++) {
  const t0 = i / fps;
  const v = await page.evaluate(t => window.motionAt(t), t0);
  const n = Math.min(maxSub, Math.max(1, Math.ceil((v * shutter / fps) / step)));
  acc.fill(0);
  for (let j = 0; j < n; j++) {
    const off = n > 1 ? ((j + 0.5) / n - 0.5) * shutter / fps : 0;
    await page.evaluate(t => window.renderFrame(t), Math.max(0, Math.min(duration, t0 + off)));
    const png = decodePng(await page.screenshot({ type: "png", clip: stageClip }));
    const { data, channels } = png;
    for (let p = 0, q = 0; p < W * H; p++, q += channels) {
      acc[p * 3] += toLin[data[q]]; acc[p * 3 + 1] += toLin[data[q + 1]]; acc[p * 3 + 2] += toLin[data[q + 2]];
    }
    shots++;
  }
  const k = LUT / n;
  for (let p = 0; p < acc.length; p++) outBuf[p] = toSrgb[Math.min(LUT, Math.round(acc[p] * k))];
  if (!ff.stdin.write(outBuf)) await new Promise(r => ff.stdin.once("drain", r));
  if (i % 60 === 0) {
    const el = (Date.now() - started) / 1000;
    console.log(`frame ${i}/${frames}  ${n} sub-frames  ${el.toFixed(0)}s elapsed, ~${((el / (i + 1)) * (frames - i - 1)).toFixed(0)}s left`);
  }
}
ff.stdin.end();
await done;
await browser.close();
console.log(`wrote ${out}  (${shots} captures for ${frames} frames)`);

// Minimal PNG decoder for the 8-bit, non-interlaced RGB/RGBA screenshots the browser returns.
function decodePng(bytes) {
  const buf = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let pos = 8, width = 0, height = 0, ctype = 0;
  const idat = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos), type = buf.toString("ascii", pos + 4, pos + 8);
    const body = buf.subarray(pos + 8, pos + 8 + len);
    if (type === "IHDR") {
      width = body.readUInt32BE(0); height = body.readUInt32BE(4); ctype = body[9];
      if (body[8] !== 8 || body[12] !== 0 || (ctype !== 2 && ctype !== 6)) throw new Error("unsupported PNG");
    } else if (type === "IDAT") idat.push(body);
    else if (type === "IEND") break;
    pos += 12 + len;
  }
  const channels = ctype === 6 ? 4 : 3, stride = width * channels;
  const raw = inflateSync(Buffer.concat(idat));
  const data = new Uint8Array(height * stride);
  for (let y = 0; y < height; y++) {
    const f = raw[y * (stride + 1)], src = y * (stride + 1) + 1, dst = y * stride, prev = dst - stride;
    for (let x = 0; x < stride; x++) {
      const r = raw[src + x], a = x >= channels ? data[dst + x - channels] : 0, b = y > 0 ? data[prev + x] : 0, c = x >= channels && y > 0 ? data[prev + x - channels] : 0;
      let val;
      switch (f) {
        case 0: val = r; break;
        case 1: val = r + a; break;
        case 2: val = r + b; break;
        case 3: val = r + ((a + b) >> 1); break;
        case 4: { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); val = r + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c); break; }
        default: throw new Error("bad PNG filter");
      }
      data[dst + x] = val & 255;
    }
  }
  if (width !== W || height !== H) throw new Error(`unexpected size ${width}x${height}`);
  return { data, channels };
}
