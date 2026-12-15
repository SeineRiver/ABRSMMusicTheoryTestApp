import { stopListeningPlayback } from './listening-playback.js';
// Synthesised piano-like tones for original melodies and rhythms.
function createPerformancePlayer({ contextFactory = () => new (window.AudioContext || window.webkitAudioContext)() } = {}) {
  let context;
  let generation = 0;
  let nodes = [];
  let timers = [];
  function stop() {
    generation++;
    timers.forEach(clearTimeout);
    timers = [];
    nodes.forEach((node) => { try { node.stop(); } catch { /* already ended */ } });
    nodes = [];
  }
  async function play(events, onNote = () => {}, onEnd = () => {}) {
    stop();
    const current = generation;
    if (!events?.length) throw new Error('No notes to play');
    context ||= contextFactory();
    await context.resume();
    if (current !== generation) return;
    const beat = 0.55;
    const start = context.currentTime + 0.06;
    for (const event of events) {
      const at = start + event.time * beat;
      const duration = event.duration * beat;
      const frequency = 440 * 2 ** ((event.midi - 69) / 12);
      // A fundamental and quiet overtones give a clear, consistent pitched attack.
      for (const [partial, level] of [[1, 0.12], [2, 0.035], [3, 0.012]]) {
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        oscillator.frequency.value = frequency * partial;
        const end = at + Math.max(0.04, duration * 0.92);
        gain.gain.setValueAtTime(0.0001, at);
        gain.gain.exponentialRampToValueAtTime(level, at + 0.008);
        gain.gain.exponentialRampToValueAtTime(0.0001, end);
        oscillator.connect(gain);
        gain.connect(context.destination);
        oscillator.start(at);
        oscillator.stop(end + 0.01);
        nodes.push(oscillator);
      }
      timers.push(setTimeout(() => onNote(event.index), Math.max(0, (at - context.currentTime) * 1000)));
    }
    const last = events.at(-1);
    timers.push(setTimeout(() => { stop(); onEnd(); }, (start - context.currentTime + (last.time + last.duration) * beat) * 1000));
  }
  return { play, stop };
}

const player = createPerformancePlayer();
let resetControls = null;
function stopPerformancePlayback() {
  player.stop();
  resetControls?.();
  resetControls = null;
}
function appendPerformanceControls(parent, item, score = null) {
  if (!item.listeningEvents?.length) return null;
  const controls = document.createElement('div');
  controls.className = 'listening-controls performance-controls';
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'key-mode-button';
  button.textContent = '▶ Play example';
  button.setAttribute('aria-pressed', 'false');
  const status = document.createElement('span');
  status.className = 'listening-status';
  status.setAttribute('role', 'status');
  const clear = () => score?.querySelectorAll('.rhythm-playing').forEach((note) => note.classList.remove('rhythm-playing'));
  const reset = () => {
    clear();
    button.textContent = '▶ Play example';
    button.setAttribute('aria-pressed', 'false');
    status.textContent = '';
  };
  button.addEventListener('click', async () => {
    const wasPlaying = button.getAttribute('aria-pressed') === 'true';
    stopListeningPlayback();
    stopPerformancePlayback();
    if (wasPlaying) return;
    resetControls = reset;
    button.textContent = '■ Stop';
    button.setAttribute('aria-pressed', 'true');
    status.textContent = 'Playing example';
    try {
      await player.play(item.listeningEvents, (index) => {
        clear();
        score?.querySelectorAll('.abcjs-note')[index]?.classList.add('rhythm-playing');
      }, stopPerformancePlayback);
    } catch {
      if (resetControls !== reset) return;
      stopPerformancePlayback();
      status.textContent = 'Audio playback is unavailable in this browser.';
    }
  });
  controls.append(button, status);
  parent.appendChild(controls);
  return controls;
}
export { createPerformancePlayer, appendPerformanceControls, stopPerformancePlayback };
