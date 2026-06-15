# Math Sketches — Project Documentation

A collection of interactive mathematical visualizations built with Astro and WebGL fragment shaders. Each demo is a full-screen GLSL shader rendered via Three.js, presented on a site with prose explanations and embedded previews.

---

## Tech Stack

| Layer | Choice |
|---|---|
| Site framework | Astro 4.x, `output: 'static'` |
| Demos | Plain HTML + ES module JS — no Astro processing |
| 3D / shaders | Three.js `0.169.0` via CDN importmap |
| Color space | OKLCH (Oklab polar form) — all shaders |
| Typography | `Sora` (UI labels), `Google Sans Code` (function signatures) via Google Fonts |
| Math rendering | KaTeX via CDN (inline `\(...\)`, block `\[...\]`) |

---

## Directory Layout

```
/
├── src/
│   ├── pages/             ← Astro page routes (.astro or .mdx)
│   ├── content/pages/     ← MDX content files (color-fields.mdx, etc.)
│   └── layouts/
│       └── PageLayout.astro  ← shared layout + sidebar nav
├── public/
│   └── demos/             ← standalone demo pages, served as static files
│       └── <name>/
│           ├── index.html ← canvas + overlay UI
│           ├── main.js    ← Three.js init, animation loop, UI controls
│           └── shaders/
│               ├── vertex.glsl    ← pass-through (sets gl_Position)
│               └── fragment.glsl  ← all visual logic lives here
├── CLAUDE.md              ← AI agent rules
└── documentation.md       ← this file
```

---

## Demo Anatomy

### Canvas

Every demo uses a **1280×1280** canvas element. When embedded via `?embedded` query parameter the inline script in `index.html` resizes it to **960×960** before `main.js` loads, so the shader sees the correct `iResolution`.

```html
<script>
  if (new URLSearchParams(location.search).has('embedded')) {
    const canvas = document.getElementById('canvas');
    const wrap   = canvas.closest('.canvas-wrap');
    canvas.width = 960; canvas.height = 960;
    canvas.style.width = '960px'; canvas.style.height = '960px';
    wrap.style.width   = '960px'; wrap.style.height   = '960px';
  }
</script>
```

### Three.js Setup

Each `main.js` follows this structure:

1. Fetch `fragment.glsl` and `vertex.glsl` with `Promise.all`
2. Create `WebGLRenderer` with `outputColorSpace = THREE.LinearSRGBColorSpace` (gamma applied manually in the shader)
3. Create `OrthographicCamera(-1, 1, 1, -1, 0, 1)` and `Scene`
4. Declare uniforms (`iResolution`, `iTime`, `u_ssaa`, and any demo-specific ones)
5. Add a single `Mesh(PlaneGeometry(2, 2), ShaderMaterial({uniforms, ...}))`
6. Wire up UI controls (reset, record, antialias, play/pause)
7. Render one initial frame with `renderer.render(scene, cam)` — **no rAF loop started**

### Vertex Shader

Identical across all demos — just passes position through:

```glsl
void main() {
  gl_Position = vec4(position, 1.0);
}
```

---

## GLSL Coordinate System

All fragment shaders convert `gl_FragCoord` to aspect-correct normalized UV:

```glsl
vec2 toUV(vec2 fc) {
  return (fc * 2.0 - iResolution.xy) / iResolution.y;
}
```

Since the canvas is square (1:1), both axes span **−1.0 to 1.0**. The formula is invariant to canvas resolution — 960×960 and 1280×1280 produce identical normalized values.

### 4-Sample SSAA

When `u_ssaa == 1`, the shader evaluates the fill function at four sub-pixel offsets and averages:

```glsl
if (u_ssaa == 1) {
  col  = fill(toUV(gl_FragCoord.xy + vec2(-0.25,-0.25)), iTime);
  col += fill(toUV(gl_FragCoord.xy + vec2( 0.25,-0.25)), iTime);
  col += fill(toUV(gl_FragCoord.xy + vec2(-0.25, 0.25)), iTime);
  col += fill(toUV(gl_FragCoord.xy + vec2( 0.25, 0.25)), iTime);
  col *= 0.25;
} else {
  col = fill(toUV(gl_FragCoord.xy), iTime);
}
```

### Gamma

The final line of every fragment shader applies sRGB gamma manually (since `LinearSRGBColorSpace` bypasses Three.js's automatic conversion):

```glsl
gl_FragColor = vec4(pow(max(col, 0.0), vec3(0.4545)), 1.0);
```

---

## Color Pipeline — OKLCH

All demos use **OKLCH** (Oklab in polar form) for perceptually uniform hue rotation and gamut-safe chroma. The boilerplate lives at the top of every `fragment.glsl`:

```glsl
vec3 oklabToLinear(float L, float a, float b) {
  float l_ = L + 0.3963377774*a + 0.2158037573*b;
  float m_ = L - 0.1055613458*a - 0.0638541728*b;
  float s_ = L - 0.0894841775*a - 1.2914855480*b;
  float l = l_*l_*l_, m = m_*m_*m_, s = s_*s_*s_;
  return vec3(
     4.0767416621*l - 3.3077115913*m + 0.2309699292*s,
    -1.2684380046*l + 2.6097574011*m - 0.3413193965*s,
    -0.0041960863*l - 0.7034186147*m + 1.7076147010*s
  );
}

bool inGamut(vec3 rgb) {
  return all(greaterThanEqual(rgb, vec3(-0.001))) &&
         all(lessThanEqual(rgb,    vec3( 1.001)));
}

float maxChroma(float L, float H) {
  float lo = 0.0, hi = 0.4;
  for (int i = 0; i < 16; i++) {
    float mid = (lo + hi) * 0.5;
    if (inGamut(oklabToLinear(L, mid*cos(H), mid*sin(H)))) lo = mid; else hi = mid;
  }
  return lo;
}

vec3 oklch(float L, float C, float H) {
  return clamp(oklabToLinear(L, C*cos(H), C*sin(H)), 0.0, 1.0);
}
```

**Parameter ranges:**
- `L` — lightness, `0.0` (black) to `1.0` (white)
- `C` — chroma, `0.0` (grey) up to `~0.4` maximum (gamut boundary varies by hue)
- `H` — hue angle in radians, `0` to `2π`

`maxChroma(L, H)` binary-searches the gamut boundary at 16 iterations. Multiply by `0.85`–`0.95` to stay safely in-gamut.

---

## Animation Lifecycle

All demos share the same play/pause/reset pattern:

```js
let isPlaying = false;   // always start paused
let startTs   = null;
let pausedAt  = 0;
let rafId     = null;

function play() {
  startTs = performance.now();
  isPlaying = true;
  updatePlayBtn();
  rafId = requestAnimationFrame(frame);
}

function pause() {
  pausedAt += (performance.now() - startTs) * 0.001;
  isPlaying = false;
  cancelAnimationFrame(rafId);
  rafId = null;
  updatePlayBtn();
}

function frame(ms) {
  uniforms.iTime.value = pausedAt + (ms - startTs) * 0.001;
  renderer.render(scene, cam);
  rafId = requestAnimationFrame(frame);
}

// One initial frame at t = 0, no rAF loop
renderer.render(scene, cam);
updatePlayBtn();
```

Key invariants:
- **rAF only runs while playing.** `cancelAnimationFrame(rafId)` stops it on pause — zero GPU work when idle.
- **Elapsed time** accumulates in `pausedAt` across pauses. `startTs` is reset each time `play()` is called.
- **SSAA toggle** and mode changes call `renderer.render(scene, cam)` directly while paused to show the updated frame.

---

## UI Controls

Every demo has four controls in a `#controls` flexbox row positioned top-right (`position: absolute; top: 28px; right: 32px`). From left to right:

```
[ Reset ] [ Record ] [ Antialias ] [ Play/Pause ]
```

All buttons share the `.pill` base class:

```css
.pill {
  height: 48px; border-radius: 24px;
  background: rgba(255,255,255,0.08); border: 1px solid rgba(255,255,255,0.16);
  cursor: pointer; font-family: 'Sora', sans-serif; font-size: 11px; font-weight: 300;
  color: rgba(255,255,255,0.30); transition: all 0.15s;
}
.pill.active { background: rgba(255,255,255,0.18); border-color: rgba(255,255,255,0.38); color: rgba(255,255,255,0.90); }
.pill:hover:not(.active) { background: rgba(255,255,255,0.14); color: rgba(255,255,255,0.55); }
```

### Reset Button

Rewinds to `t = 0`, pauses, renders the first frame.

```html
<button id="reset-btn" class="pill" aria-label="Reset">
  <svg viewBox="0 0 12 12" fill="currentColor" width="12" height="12">
    <rect x="0" y="0" width="2" height="12"/>
    <polygon points="11,0 3,6 11,12"/>
  </svg>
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

### Record Button

Records 16 seconds to `.webm` (VP9). Always rewinds to `t = 0` and auto-starts playback when clicked. After recording, restores the prior pause/play state.

```html
<button id="rec-btn" class="pill" aria-label="Export video">
  <svg viewBox="0 0 14 12" fill="currentColor" width="14" height="12">
    <rect x="0" y="1" width="9" height="10" rx="1"/>
    <polygon points="10,3 14,1 14,11 10,9"/>
  </svg>
</button>
```

```css
#rec-btn.recording { background: rgba(220,50,50,0.25); border-color: rgba(220,50,50,0.6); color: rgba(220,80,80,1); }
```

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
  play();   // always auto-starts, rewinds to t = 0

  const stream   = renderer.domElement.captureStream(60);
  const recorder = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp9' });
  const chunks   = [];
  recorder.ondataavailable = e => { if (e.data.size > 0) chunks.push(e.data); };
  recorder.onstop = () => {
    const blob = new Blob(chunks, { type: 'video/webm' });
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement('a');
    a.href = url; a.download = `sketch-${Date.now()}.webm`; a.click();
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

### Antialias Button

Toggles 4-sample SSAA via the `u_ssaa` uniform. Default: **on** (`.active` class). Triggers a re-render while paused.

```html
<button id="aa-btn" class="pill active" aria-label="Antialiasing on">Antialias</button>
```

```js
const aaBtn = document.getElementById('aa-btn');
aaBtn.addEventListener('click', () => {
  const on = aaBtn.classList.toggle('active');
  uniforms.u_ssaa.value = on ? 1 : 0;
  aaBtn.setAttribute('aria-label', on ? 'Antialiasing on' : 'Antialiasing off');
  if (!isPlaying) renderer.render(scene, cam);
});
```

### Play/Pause Button

Circular icon button. Shows play triangle when paused, two bars when playing. All demos **start paused**.

```html
<button id="play-btn" class="pill" aria-label="Play"></button>
```

```css
#play-btn { background: rgba(255,255,255,0.14); border: 1px solid rgba(255,255,255,0.26); color: #fff; }
#play-btn:hover { background: rgba(255,255,255,0.26); }
```

```js
const PLAY_ICON  = '<svg viewBox="0 0 10 12" fill="currentColor" width="14" height="14"><polygon points="1,0 10,6 1,12"/></svg>';
const PAUSE_ICON = '<svg viewBox="0 0 10 12" fill="currentColor" width="14" height="14"><rect x="0" y="0" width="3.5" height="12"/><rect x="6.5" y="0" width="3.5" height="12"/></svg>';

const playBtn = document.getElementById('play-btn');
function updatePlayBtn() {
  playBtn.innerHTML = isPlaying ? PAUSE_ICON : PLAY_ICON;
  playBtn.setAttribute('aria-label', isPlaying ? 'Pause' : 'Play');
}
playBtn.addEventListener('click', () => {
  if (isPlaying) pause(); else play();
});
```

The icon button CSS rule (shared with reset and record):

```css
#reset-btn, #rec-btn, #play-btn { width: 48px; border-radius: 50%; display: flex; align-items: center; justify-content: center; }
```

---

## Bottom Label

Each demo shows the function name at bottom-left with a gradient scrim:

```html
<div id="bottom-info">
  <div id="info-name">Function Name</div>
</div>
```

```css
#bottom-info {
  position: absolute; bottom: 0; left: 0; right: 0;
  padding: 80px 56px 40px;
  background: linear-gradient(to top, rgba(0,0,0,0.65) 0%, transparent 100%);
  pointer-events: none;
}
#info-name {
  font-family: 'Sora', sans-serif; font-size: 11px; font-weight: 400;
  color: rgba(255,255,255,0.92); letter-spacing: 0.06em; text-transform: uppercase;
  text-shadow: 0 1px 4px rgba(0,0,0,0.9);
}
```

---

## Embedding in Astro Pages

The Astro layout (`PageLayout.astro`) embeds demos inside a 960×960 iframe using the `?embedded` query parameter:

```html
<div class="demo-embed">
  <iframe src="/demos/name/index.html?embedded" loading="lazy"></iframe>
</div>
```

```css
.demo-embed { width: 960px; height: 960px; }
.demo-embed iframe { width: 960px; height: 960px; border: none; }
```

The full-screen link always uses an explicit path: `/demos/name/index.html` (no `?embedded`).

---

## Navigation

Every new Astro page must be added to the sidebar array in `src/layouts/PageLayout.astro`:

```ts
const navItems = [
  { label: 'Page name', href: `${base}/page-slug`, slug: 'page-slug' },
];
```

---

## GLSL Rules

- `half` is a reserved keyword in GLSL ES — use `hsize`, `hw`, etc.
- Always add a forward declaration `float sceneSDF(vec3 p);` before `calcNormal` in any SDF-based fragment shader.
- Loop bounds must be compile-time constants in GLSL ES 1.0. To drive a loop with a uniform, use a fixed bound with an early-exit: `for (int i = 0; i < 32; i++) { if (i >= u_iters) break; ... }`

---

## Writing Style (MDX Pages)

- Clean, minimal technical prose. English only.
- Math rendered with KaTeX (CDN). Inline: `\( ... \)`, block: `\[ ... \]`.
- **Critical**: Remark strips backslash-punctuation sequences. In `.mdx` files, always write math delimiters as JSX string expressions:
  ```jsx
  {"\\("} x^2 {"\\)"}    // inline
  {"\\["} x^2 {"\\]"}    // block
  ```
- Collapsible sections use the `geom shape-desc` style:
  ```html
  <details>
    <summary>Function index</summary>
    <div class="shape-desc">
      <strong>Topic.</strong>
      <p>Explanation text.</p>
    </div>
  </details>
  ```
- Tweet/share descriptions use pseudo-JS math notation (e.g., `L = 0.35 + 0.42*clamp(v, 0, 1)`), not LaTeX.

---

## Adding a New Demo

1. Create `public/demos/<name>/index.html`, `main.js`, `shaders/vertex.glsl`, `shaders/fragment.glsl`
2. Copy the HTML structure from an existing demo — controls div order: reset → record → antialias → play
3. In `main.js`, follow the animation lifecycle pattern (start paused, initial `renderer.render` call)
4. Copy the OKLCH boilerplate into `fragment.glsl`
5. Add the page to `src/layouts/PageLayout.astro` `navItems`
6. Add an Astro/MDX page in `src/pages/` or `src/content/pages/`
7. Add the demo embed with `<iframe src="/demos/<name>/index.html?embedded">`
