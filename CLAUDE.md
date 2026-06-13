# Math Sketches — Project Rules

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
- Canvas: **1280×1280** full-screen, **640×640** when embedded (same 1:1 aspect, set before `main.js` runs)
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
  .demo-embed { width: 640px; height: 640px; }
  .demo-embed iframe { width: 640px; height: 640px; border: none; }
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

## Play/Pause Control
Every demo must include a play/pause button using this standard pattern:

**HTML** — sibling of `#overlay`, inside `.canvas-wrap`:
```html
<button id="play-btn" aria-label="Play"></button>
```

**CSS** — top-right corner of the canvas:
```css
#play-btn {
  position: absolute;
  top: 32px; right: 32px;
  width: 48px; height: 48px;
  border-radius: 50%;
  background: rgba(255,255,255,0.14);
  border: 1px solid rgba(255,255,255,0.26);
  cursor: pointer;
  display: flex; align-items: center; justify-content: center;
  color: #ffffff;
  transition: background 0.15s;
  z-index: 10;
}
#play-btn:hover { background: rgba(255,255,255,0.26); }
```

**JS icons and state pattern:**
```js
const PLAY_ICON  = '<svg viewBox="0 0 10 12" fill="currentColor" width="14" height="14"><polygon points="1,0 10,6 1,12"/></svg>';
const PAUSE_ICON = '<svg viewBox="0 0 10 12" fill="currentColor" width="14" height="14"><rect x="0" y="0" width="3.5" height="12"/><rect x="6.5" y="0" width="3.5" height="12"/></svg>';

let isPlaying = false;
let startTime = null;
let pausedAt  = 0;
let rafId     = null;

function updateBtn() {
  playBtn.innerHTML = isPlaying ? PAUSE_ICON : PLAY_ICON;
  playBtn.setAttribute('aria-label', isPlaying ? 'Pause' : 'Play');
}
// play() sets startTime = performance.now(), launches rAF loop
// pause() accumulates pausedAt += (now - startTime) * 0.001, cancels rAF
// elapsed time = pausedAt + (ms - startTime) * 0.001 inside the frame function
```

- **Catalog demos** (shape browsers): start paused, show play icon initially
- **Animation demos** (continuous, passive): autoplay, show pause icon initially

## SSAA Toggle
Every demo must include an SSAA toggle button. **Default: on.** Button label is "Antialias".

**HTML:**
```html
<button id="aa-btn" class="active" aria-label="Antialiasing on">Antialias</button>
```

**CSS** (positioned left of play-btn):
```css
#aa-btn {
  position: absolute; top: 32px; right: 96px;
  height: 48px; padding: 0 14px; border-radius: 24px;
  background: rgba(255,255,255,0.08); border: 1px solid rgba(255,255,255,0.16);
  cursor: pointer; display: flex; align-items: center; justify-content: center;
  font-family: 'Sora', sans-serif; font-size: 11px; font-weight: 300;
  color: rgba(255,255,255,0.30);
  transition: all 0.15s; z-index: 10;
}
#aa-btn.active { background: rgba(255,255,255,0.18); border-color: rgba(255,255,255,0.38); color: rgba(255,255,255,0.90); }
#aa-btn:hover:not(.active) { background: rgba(255,255,255,0.14); color: rgba(255,255,255,0.55); }
```

**JS:**
```js
const aaBtn = document.getElementById('aa-btn');
aaBtn.addEventListener('click', () => {
  const on = aaBtn.classList.toggle('active');
  uniforms.u_ssaa.value = on ? 1 : 0;
  aaBtn.setAttribute('aria-label', on ? 'Antialiasing on' : 'Antialiasing off');
});
```

## Export Video Button
Every demo must include an export video button. **Default duration: 16 seconds.**
The button records from `t = 0` regardless of current playback position, then triggers a `.webm` download.

**HTML** — sibling of play-btn, inside `.canvas-wrap`:
```html
<button id="rec-btn" aria-label="Export video">
  <svg viewBox="0 0 14 12" fill="currentColor" width="14" height="12">
    <rect x="0" y="1" width="9" height="10" rx="1"/>
    <polygon points="10,3 14,1 14,11 10,9"/>
  </svg>
</button>
```

**CSS** — positioned left of aa-btn:
```css
#rec-btn {
  position: absolute; top: 32px; right: 160px;
  width: 48px; height: 48px; border-radius: 50%;
  background: rgba(255,255,255,0.08); border: 1px solid rgba(255,255,255,0.16);
  cursor: pointer; display: flex; align-items: center; justify-content: center;
  color: rgba(255,255,255,0.55);
  transition: all 0.15s; z-index: 10;
}
#rec-btn:hover { background: rgba(255,255,255,0.18); color: #ffffff; }
#rec-btn.recording { background: rgba(220,50,50,0.25); border-color: rgba(220,50,50,0.6); color: rgba(220,80,80,1); }
```

**JS** — reset animation time to 0 at start, restore afterwards:
```js
const REC_DURATION = 16; // seconds
const recBtn = document.getElementById('rec-btn');
let isRecording = false;

recBtn.addEventListener('click', () => {
  if (isRecording) return;
  isRecording = true;
  recBtn.classList.add('recording');
  recBtn.setAttribute('aria-label', 'Recording…');

  // Rewind to t = 0
  const wasPlaying = isPlaying;
  if (isPlaying) pause();
  pausedAt = 0;
  play();

  const stream   = renderer.domElement.captureStream(60);
  const recorder = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp9' });
  const chunks   = [];
  recorder.ondataavailable = e => { if (e.data.size > 0) chunks.push(e.data); };
  recorder.onstop = () => {
    const blob = new Blob(chunks, { type: 'video/webm' });
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement('a');
    a.href     = url;
    a.download = `sketch-${Date.now()}.webm`;
    a.click();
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
