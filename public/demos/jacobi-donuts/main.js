import * as THREE from 'three';

const PLAY_ICON  = '<svg viewBox="0 0 10 12" fill="currentColor" width="14" height="14"><polygon points="1,0 10,6 1,12"/></svg>';
const PAUSE_ICON = '<svg viewBox="0 0 10 12" fill="currentColor" width="14" height="14"><rect x="0" y="0" width="3.5" height="12"/><rect x="6.5" y="0" width="3.5" height="12"/></svg>';

const REC_DURATION = 16;

const PRESETS = [
  { name: 'Auto',        freq: null },                                   // sentinel for auto-cycle
  { name: 'Ripple',      freq: 1.2, alpha: 1.0,  beta: 1.0,  nesting: 1 },
  { name: 'Dense',       freq: 2.8, alpha: 1.5,  beta: 1.5,  nesting: 1 },
  { name: 'Stretched',   freq: 1.5, alpha: 4.5,  beta: 0.5,  nesting: 1 },
  { name: 'Double',      freq: 2.0, alpha: 1.2,  beta: 1.2,  nesting: 2 },
  { name: 'Coupled',     freq: 0.8, alpha: 7.0,  beta: 7.0,  nesting: 1 },
];

const CYCLE = 6.0;  // seconds per auto-preset step

const lerp = (a, b, t) => a + (b - a) * t;

// Presets used for auto-cycling (excludes the 'Auto' sentinel at index 0)
const AUTO_PRESETS = PRESETS.slice(1);

async function init() {
  const canvas = document.getElementById('canvas');
  const W = canvas.width, H = canvas.height;

  const [fragSrc, vertSrc] = await Promise.all([
    fetch('./shaders/fragment.glsl').then(r => r.text()),
    fetch('./shaders/vertex.glsl').then(r => r.text()),
  ]);

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false });
  renderer.setSize(W, H, false);
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;

  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const scene = new THREE.Scene();

  const uniforms = {
    iResolution: { value: new THREE.Vector2(W, H) },
    iTime:       { value: 0 },
    u_ssaa:      { value: 1 },
    u_render:    { value: 0 },   // 0 = Rim (default, matches height-fields)
    u_freq:      { value: AUTO_PRESETS[0].freq },
    u_alpha:     { value: AUTO_PRESETS[0].alpha },
    u_beta:      { value: AUTO_PRESETS[0].beta },
    u_nesting:   { value: AUTO_PRESETS[0].nesting },
  };

  scene.add(new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({ uniforms, vertexShader: vertSrc, fragmentShader: fragSrc })
  ));

  // ── Preset uniform update ──────────────────────────────────────────────────

  let lockedPreset = -1;  // -1 = auto-cycle

  function applyPresetUniforms(t) {
    if (lockedPreset >= 0) {
      const p = AUTO_PRESETS[lockedPreset];
      uniforms.u_freq.value    = p.freq;
      uniforms.u_alpha.value   = p.alpha;
      uniforms.u_beta.value    = p.beta;
      uniforms.u_nesting.value = p.nesting;
    } else {
      const n      = AUTO_PRESETS.length;
      const raw    = (t / CYCLE) % n;
      const cycle  = ((raw % n) + n) % n;   // always in [0, n) regardless of sign
      const iA     = Math.floor(cycle);
      const iB     = (iA + 1) % n;
      const mix    = cycle - iA;
      const pA = AUTO_PRESETS[iA], pB = AUTO_PRESETS[iB];
      uniforms.u_freq.value    = lerp(pA.freq,    pB.freq,    mix);
      uniforms.u_alpha.value   = lerp(pA.alpha,   pB.alpha,   mix) * (1.0 + 0.3 * Math.sin(t * 1.1));
      uniforms.u_beta.value    = lerp(pA.beta,    pB.beta,    mix) * (1.0 + 0.3 * Math.cos(t * 0.9));
      uniforms.u_nesting.value = Math.round(lerp(pA.nesting, pB.nesting, mix));
    }
  }

  // ── Playback ───────────────────────────────────────────────────────────────

  const playBtn = document.getElementById('play-btn');
  let isPlaying = false;
  let startTs   = null;
  let pausedAt  = 0;
  let rafId     = null;

  function updatePlayBtn() {
    playBtn.innerHTML = isPlaying ? PAUSE_ICON : PLAY_ICON;
    playBtn.setAttribute('aria-label', isPlaying ? 'Pause' : 'Play');
  }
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
  playBtn.addEventListener('click', () => { if (isPlaying) pause(); else play(); });

  function frame(ms) {
    const t = pausedAt + (ms - startTs) * 0.001;
    uniforms.iTime.value = t;
    applyPresetUniforms(t);
    renderer.render(scene, cam);
    rafId = requestAnimationFrame(frame);
  }

  // ── Render toggle (Rim / Color) ───────────────────────────────────────────

  let currentRender = 0;
  const renderBtn = document.getElementById('render-btn');
  renderBtn.addEventListener('click', () => {
    currentRender = currentRender === 0 ? 1 : 0;
    uniforms.u_render.value = currentRender;
    renderBtn.textContent = currentRender === 0 ? 'Rim' : 'Color';
    renderBtn.setAttribute('aria-label', currentRender === 0 ? 'Rim light' : 'Color');
    renderBtn.classList.toggle('active', currentRender === 0);
    if (!isPlaying) renderer.render(scene, cam);
  });

  // ── Preset select ──────────────────────────────────────────────────────────

  const modeSelect = document.getElementById('mode-select');
  PRESETS.forEach((p, idx) => {
    const opt = document.createElement('option');
    opt.value = String(idx);
    opt.textContent = idx === 0 ? 'Auto' : `${idx}. ${p.name}`;
    modeSelect.appendChild(opt);
  });
  modeSelect.addEventListener('change', () => {
    const idx = parseInt(modeSelect.value, 10);
    lockedPreset = idx === 0 ? -1 : idx - 1;  // -1 = auto; otherwise index into AUTO_PRESETS
    if (!isPlaying) {
      applyPresetUniforms(pausedAt);
      renderer.render(scene, cam);
    }
  });

  // ── Reset ─────────────────────────────────────────────────────────────────

  const resetBtn = document.getElementById('reset-btn');
  resetBtn.addEventListener('click', () => {
    if (isPlaying) pause();
    pausedAt = 0;
    uniforms.iTime.value = 0;
    applyPresetUniforms(0);
    renderer.render(scene, cam);
  });

  // ── Record ────────────────────────────────────────────────────────────────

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
    const ext      = mimeType.startsWith('video/mp4') ? 'mp4' : 'webm';
    const stream   = renderer.domElement.captureStream(60);
    const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 25000000 });
    const chunks   = [];
    recorder.ondataavailable = e => { if (e.data.size > 0) chunks.push(e.data); };
    recorder.onstop = () => {
      const blob = new Blob(chunks, { type: mimeType.split(';')[0] });
      const url  = URL.createObjectURL(blob);
      const a    = document.createElement('a');
      a.href = url; a.download = `jacobi-donuts-${Date.now()}.${ext}`; a.click();
      URL.revokeObjectURL(url);
      isRecording = false;
      recBtn.classList.remove('recording');
      recBtn.setAttribute('aria-label', 'Export video');
      if (!wasPlaying) pause();
    };
    recorder.start();
    setTimeout(() => recorder.stop(), REC_DURATION * 1000);
  });

  // ── Initial render ────────────────────────────────────────────────────────

  applyPresetUniforms(0);
  renderer.render(scene, cam);
  updatePlayBtn();
}

init();
