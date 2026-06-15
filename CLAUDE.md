# Math Sketches — Project Rules

> Full project specification and code patterns: **[documentation.md](documentation.md)**

## Git
- **Never run `git push` unless the user explicitly asks.**

## Dev Server
- **Astro site:** `npm run dev -- --port 4327` → `http://localhost:4327/`

## Stack
- **Framework:** Astro 4.x, static output (`output: 'static'`)
- **Demos:** Plain HTML + ES module JS in `public/demos/` — no Astro processing, served as static files
- **3D/Shaders:** Three.js via CDN importmap (`three@0.169.0`)
- **Typography:** `Sora` (body/labels) + `Google Sans Code` (code/function signatures) via Google Fonts

## Directory Layout
```
/                          ← Astro project root
├── src/pages/             ← Astro pages
├── public/demos/          ← standalone demo pages
│   └── name/
│       ├── index.html     ← 1280×1280 canvas + HTML overlay
│       ├── main.js        ← Three.js setup, animation loop
│       └── shaders/
│           ├── vertex.glsl
│           └── fragment.glsl
└── CLAUDE.md
```

## Demo Architecture
- Canvas: **1280×1280** full-screen, **960×960** when embedded (same 1:1 aspect, set before `main.js` runs)
- Three.js uses `PlaneGeometry(2, 2)` + `ShaderMaterial` for a full-screen shader quad
- `renderer.outputColorSpace = THREE.LinearSRGBColorSpace` (gamma applied manually in shader)

## GLSL Coordinate System
All shaders use **aspect-correct normalised coordinates** based on the `iResolution` uniform:
- **Formula:** `(gl_FragCoord.xy * 2.0 - iResolution.xy) / iResolution.y`
- Canvas is square (1:1), so both x and y span **−1.0 to 1.0**
- Invariant to canvas resolution — 640×640 and 1280×1280 produce the same normalised value
- **4-sample SSAA** (±0.25 px offsets): `((gl_FragCoord.xy + offset) * 2.0 - iResolution.xy) / iResolution.y`

## GLSL Rules
- `half` is a reserved word — use `hsize`, `hw`, etc.
- Always add a **forward declaration** `float sceneSDF(vec3 p);` before `calcNormal` in the fragment shader

## Embedding
- The Astro layout (`PageLayout.astro`) embeds demos in a 640×640 `<iframe>`:
  ```css
  .demo-embed { width: 960px; height: 960px; }
  .demo-embed iframe { width: 960px; height: 960px; border: none; }
  ```
- Link to full-screen demo uses explicit path: `/demos/name/index.html`

## Navigation
Every new page **must** be added to the sidebar in `src/layouts/PageLayout.astro`:
```ts
const navItems = [
  { label: 'Page name', href: `${base}/page-slug`, slug: 'page-slug' },
  // ← add new entries here
];
```

## UI Controls Layout
Every demo has a `#controls` flexbox row positioned top-right. Buttons appear left-to-right: **Reset → Record → Antialias → Play/Pause**.

```html
<div id="controls">
  <button id="reset-btn" class="pill" aria-label="Reset">…</button>
  <button id="rec-btn"   class="pill" aria-label="Export video">…</button>
  <button id="aa-btn"    class="pill active" aria-label="Antialiasing on">Antialias</button>
  <button id="play-btn"  class="pill" aria-label="Play"></button>
</div>
```

```css
#controls { position: absolute; top: 28px; right: 32px; display: flex; align-items: center; gap: 10px; pointer-events: all; }
.pill { height: 48px; border-radius: 24px; background: rgba(255,255,255,0.08); border: 1px solid rgba(255,255,255,0.16); cursor: pointer; font-family: 'Sora', sans-serif; font-size: 11px; font-weight: 300; color: rgba(255,255,255,0.30); transition: all 0.15s; }
.pill.active { background: rgba(255,255,255,0.18); border-color: rgba(255,255,255,0.38); color: rgba(255,255,255,0.90); }
.pill:hover:not(.active) { background: rgba(255,255,255,0.14); color: rgba(255,255,255,0.55); }
#reset-btn, #rec-btn, #play-btn { width: 48px; border-radius: 50%; display: flex; align-items: center; justify-content: center; }
#rec-btn.recording { background: rgba(220,50,50,0.25); border-color: rgba(220,50,50,0.6); color: rgba(220,80,80,1); }
#play-btn { background: rgba(255,255,255,0.14); border: 1px solid rgba(255,255,255,0.26); color: #fff; }
#play-btn:hover { background: rgba(255,255,255,0.26); }
#aa-btn { padding: 0 14px; display: flex; align-items: center; justify-content: center; }
```

## Play/Pause Control
**All demos start paused.** One frame is rendered on load; the rAF loop only runs while playing.

**JS icons and state pattern:**
```js
const PLAY_ICON  = '<svg viewBox="0 0 10 12" fill="currentColor" width="14" height="14"><polygon points="1,0 10,6 1,12"/></svg>';
const PAUSE_ICON = '<svg viewBox="0 0 10 12" fill="currentColor" width="14" height="14"><rect x="0" y="0" width="3.5" height="12"/><rect x="6.5" y="0" width="3.5" height="12"/></svg>';

let isPlaying = false;
let startTs   = null;
let pausedAt  = 0;
let rafId     = null;

function updatePlayBtn() {
  playBtn.innerHTML = isPlaying ? PAUSE_ICON : PLAY_ICON;
  playBtn.setAttribute('aria-label', isPlaying ? 'Pause' : 'Play');
}
function play()  { startTs = performance.now(); isPlaying = true;  updatePlayBtn(); rafId = requestAnimationFrame(frame); }
function pause() { pausedAt += (performance.now() - startTs) * 0.001; isPlaying = false; cancelAnimationFrame(rafId); rafId = null; updatePlayBtn(); }

playBtn.addEventListener('click', () => { if (isPlaying) pause(); else play(); });

// Frame function self-schedules at the END (not beginning)
function frame(ms) {
  uniforms.iTime.value = pausedAt + (ms - startTs) * 0.001;
  renderer.render(scene, cam);
  rafId = requestAnimationFrame(frame);
}

// Initial render — no rAF loop
renderer.render(scene, cam);
updatePlayBtn();
```

## Reset Button
Rewinds to `t = 0`, pauses, renders the first frame. Icon: skip-to-start (vertical bar + left triangle).

```html
<button id="reset-btn" class="pill" aria-label="Reset">
  <svg viewBox="0 0 12 12" fill="currentColor" width="12" height="12"><rect x="0" y="0" width="2" height="12"/><polygon points="11,0 3,6 11,12"/></svg>
</button>
```

```js
const resetBtn = document.getElementById('reset-btn');
resetBtn.addEventListener('click', () => {
  if (isPlaying) pause();
  pausedAt = 0;
  uniforms.iTime.value = 0;
  renderer.render(scene, cam);
});
```

## SSAA Toggle
Every demo must include an SSAA toggle button. **Default: on.** Toggles `u_ssaa` uniform. Always call `renderer.render(scene, cam)` after toggling while paused.

```js
const aaBtn = document.getElementById('aa-btn');
aaBtn.addEventListener('click', () => {
  const on = aaBtn.classList.toggle('active');
  uniforms.u_ssaa.value = on ? 1 : 0;
  aaBtn.setAttribute('aria-label', on ? 'Antialiasing on' : 'Antialiasing off');
  if (!isPlaying) renderer.render(scene, cam);
});
```

## Export Video Button
Records 16 seconds from `t = 0`. **Always rewinds and auto-starts playback** when clicked. Restores prior pause state after recording. Uses MP4/H264 on Safari, WebM/VP9 on Chrome, 25 Mbps.

```js
const REC_DURATION = 16;
const recBtn = document.getElementById('rec-btn');
let isRecording = false;

recBtn.addEventListener('click', () => {
  if (isRecording) return;
  isRecording = true;
  recBtn.classList.add('recording');
  recBtn.setAttribute('aria-label', 'Recording…');
  const wasPlaying = isPlaying;
  if (isPlaying) pause();
  pausedAt = 0;
  play();
  const mimeType = MediaRecorder.isTypeSupported('video/mp4;codecs=h264') ? 'video/mp4;codecs=h264'
                 : MediaRecorder.isTypeSupported('video/mp4')              ? 'video/mp4'
                 : 'video/webm;codecs=vp9';
  const ext = mimeType.startsWith('video/mp4') ? 'mp4' : 'webm';
  const stream = renderer.domElement.captureStream(60);
  const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 25000000 });
  const chunks = [];
  recorder.ondataavailable = e => { if (e.data.size > 0) chunks.push(e.data); };
  recorder.onstop = () => {
    const blob = new Blob(chunks, { type: mimeType.split(';')[0] });
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement('a');
    a.href = url; a.download = `sketch-${Date.now()}.${ext}`; a.click();
    URL.revokeObjectURL(url);
    isRecording = false;
    recBtn.classList.remove('recording');
    recBtn.setAttribute('aria-label', 'Export video');
    if (!wasPlaying) pause();
  };
  recorder.start();
  setTimeout(() => recorder.stop(), REC_DURATION * 1000);
});
```

## UI Style (demos)
- Background: black (`#000`)
- Text labels: 12px, white (`#ffffff`), `Sora` for name, `Google Sans Code` for function signature
- Label positioned bottom-left inside `#overlay` (`left: 56px; bottom: 56px`)

## Rendering Style (shaders)
Unless explicitly told otherwise, all demos use the **standard white/grey studio look**:
- Background: `vec3(0.0)` (black)
- **Three.js renderer must set** `renderer.outputColorSpace = THREE.LinearSRGBColorSpace`

## Writing
- All prose follows a clean, minimal technical style.
- Language: English only.
- Math is rendered with KaTeX (loaded from CDN). Inline: `\( ... \)`, block: `\[ ... \]`.
- KaTeX auto-render config: `delimiters: [{ left: '\\(', right: '\\)', display: false }, { left: '\\[', right: '\\]', display: true }]`
- **Critical**: remark strips backslash-punctuation sequences. Always write math delimiters as JSX expressions — `{"\\("}`, `{"\\)"}`, `{"\\["}`, `{"\\]"}` — inside JSX elements in `.mdx` files.
