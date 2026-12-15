import { stopPerformancePlayback } from './performance-playback.js';
import { listeningCache } from './listening-cache.js';
import { listeningClipPath } from './listening-context.js';

let activeAudio = null;
let activeReset = null;
let activeUrl = null;
let generation = 0;

function stopListeningPlayback() {
  generation += 1;
  if (activeAudio) {
    activeAudio.pause();
    activeAudio.onended = null;
    activeAudio.onerror = null;
    activeAudio = null;
  }
  if (activeUrl) { URL.revokeObjectURL(activeUrl); activeUrl = null; }
  activeReset?.();
  activeReset = null;
}

// Controls use neutral labels so filenames and accessible names never disclose the answer.
function appendListeningControls(parent, clips) {
  if (!Array.isArray(clips) || !clips.length || clips.some((id) => !listeningClipPath(id))) return null;
  const controls = document.createElement('div');
  controls.className = 'listening-controls';
  controls.setAttribute('aria-label', 'Instrument recordings');
  const status = document.createElement('span');
  status.className = 'listening-status';
  status.setAttribute('role', 'status');
  const buttons = [];
  clips.forEach((id, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'key-mode-button';
    const label = clips.length === 1 ? '▶ Play recording' : `▶ Play clip ${index + 1}`;
    button.textContent = label;
    button.setAttribute('aria-pressed', 'false');
    buttons.push(button);
    button.addEventListener('click', async () => {
      const wasPlaying = button.getAttribute('aria-pressed') === 'true';
      stopPerformancePlayback();
      stopListeningPlayback();
      if (wasPlaying) return;
      const current = generation;
      activeReset = () => {
        button.textContent = label;
        button.setAttribute('aria-pressed', 'false');
        status.textContent = '';
      };
      button.textContent = '■ Stop';
      button.setAttribute('aria-pressed', 'true');
      status.textContent = 'Loading recording';
      try {
        const blob = await listeningCache.load(listeningClipPath(id));
        if (current !== generation) return;
        activeUrl = URL.createObjectURL(blob);
        const audio = new Audio(activeUrl);
        activeAudio = audio;
        audio.onended = () => { if (current === generation) stopListeningPlayback(); };
        audio.onerror = () => {
          if (current !== generation) return;
          stopListeningPlayback();
          status.textContent = 'Recording unavailable. Please try again.';
        };
        await audio.play();
        if (current === generation) status.textContent = 'Playing recording';
      } catch {
        if (current !== generation) return;
        stopListeningPlayback();
        status.textContent = 'Recording unavailable. Please try again.';
      }
    });
    controls.appendChild(button);
  });
  controls.appendChild(status);
  parent.appendChild(controls);
  return controls;
}

export { appendListeningControls, stopListeningPlayback };
