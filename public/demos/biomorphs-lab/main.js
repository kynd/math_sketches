import * as THREE from 'three';

const PLAY_ICON  = '<svg viewBox="0 0 10 12" fill="currentColor" width="14" height="14"><polygon points="1,0 10,6 1,12"/></svg>';
const PAUSE_ICON = '<svg viewBox="0 0 10 12" fill="currentColor" width="14" height="14"><rect x="0" y="0" width="3.5" height="12"/><rect x="6.5" y="0" width="3.5" height="12"/></svg>';

const REC_DURATION = 16;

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
    u_Lmin:      { value: 0.40 },
    u_Lmax:      { value: 0.88 },
    u_Cmin:      { value: 1.00 },
    u_Cmax:      { value: 1.00 },
  };

  scene.add(new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({ uniforms, vertexShader: vertSrc, fragmentShader: fragSrc })
  ));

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

  playBtn.addEventListener('click', () => {
    if (isPlaying) pause(); else play();
  });

  const aaBtn = document.getElementById('aa-btn');
  aaBtn.addEventListener('click', () => {
    const on = aaBtn.classList.toggle('active');
    uniforms.u_ssaa.value = on ? 1 : 0;
    aaBtn.setAttribute('aria-label', on ? 'Antialiasing on' : 'Antialiasing off');
    if (!isPlaying) renderer.render(scene, cam);
  });

  const resetBtn = document.getElementById('reset-btn');
  resetBtn.addEventListener('click', () => {
    if (isPlaying) pause();
    pausedAt = 0;
    uniforms.iTime.value = 0;
    renderer.render(scene, cam);
  });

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
      a.href     = url;
      a.download = `sketch-${Date.now()}.${ext}`;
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

  function wireSlider(sliderId, valueId, uniformKey, decimals) {
    const slider = document.getElementById(sliderId);
    const display = document.getElementById(valueId);
    slider.addEventListener('input', () => {
      const v = parseFloat(slider.value);
      uniforms[uniformKey].value = v;
      display.textContent = v.toFixed(decimals);
      if (!isPlaying) renderer.render(scene, cam);
    });
  }

  wireSlider('sl-lmin', 'val-lmin', 'u_Lmin', 2);
  wireSlider('sl-lmax', 'val-lmax', 'u_Lmax', 2);
  wireSlider('sl-cmin', 'val-cmin', 'u_Cmin', 2);
  wireSlider('sl-cmax', 'val-cmax', 'u_Cmax', 2);

  function frame(ms) {
    uniforms.iTime.value = pausedAt + (ms - startTs) * 0.001;
    renderer.render(scene, cam);
    rafId = requestAnimationFrame(frame);
  }

  renderer.render(scene, cam);
  updatePlayBtn();
}

init();
