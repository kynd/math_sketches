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
  };

  scene.add(new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({ uniforms, vertexShader: vertSrc, fragmentShader: fragSrc })
  ));

  const playBtn = document.getElementById('play-btn');
  let isPlaying = true;
  let startTs   = performance.now();
  let pausedAt  = 0;

  function updatePlayBtn() {
    playBtn.innerHTML = isPlaying ? PAUSE_ICON : PLAY_ICON;
    playBtn.setAttribute('aria-label', isPlaying ? 'Pause' : 'Play');
  }
  updatePlayBtn();

  playBtn.addEventListener('click', () => {
    if (isPlaying) {
      pausedAt += (performance.now() - startTs) * 0.001;
      isPlaying = false;
    } else {
      startTs = performance.now();
      isPlaying = true;
    }
    updatePlayBtn();
  });

  const aaBtn = document.getElementById('aa-btn');
  aaBtn.addEventListener('click', () => {
    const on = aaBtn.classList.toggle('active');
    uniforms.u_ssaa.value = on ? 1 : 0;
    aaBtn.setAttribute('aria-label', on ? 'Antialiasing on' : 'Antialiasing off');
  });

  const recBtn = document.getElementById('rec-btn');
  let isRecording = false;

  recBtn.addEventListener('click', () => {
    if (isRecording) return;
    isRecording = true;
    recBtn.classList.add('recording');
    recBtn.setAttribute('aria-label', 'Recording…');

    const wasPlaying = isPlaying;
    pausedAt  = 0;
    startTs   = performance.now();
    isPlaying = true;
    updatePlayBtn();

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
      if (!wasPlaying) {
        pausedAt += (performance.now() - startTs) * 0.001;
        isPlaying = false;
        updatePlayBtn();
      }
    };
    recorder.start();
    setTimeout(() => recorder.stop(), REC_DURATION * 1000);
  });

  function frame(ms) {
    requestAnimationFrame(frame);
    if (isPlaying) uniforms.iTime.value = pausedAt + (ms - startTs) * 0.001;
    renderer.render(scene, cam);
  }
  requestAnimationFrame(frame);
}

init();
