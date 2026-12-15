// ABCJS durations are whole-note fractions. Triplets occupy two ordinary notes.
function rhythmEvents(abc, parseOnly) {
  const parsed = parseOnly(abc);
  const events = [];
  let time = 0;
  let tripletRemaining = 0;
  let tripletMultiplier = 1;
  let unit = -1;
  for (const line of parsed[0]?.lines || []) {
    for (const staff of line.staff || []) {
      for (const note of staff.voices[0] || []) {
        if (note.el_type !== 'note') continue;
        if (note.startTriplet) {
          tripletRemaining = note.startTriplet;
          tripletMultiplier = (note.tripletMultiplier || (tripletRemaining - 1) / tripletRemaining);
        }
        if (!tripletRemaining || note.startTriplet) unit += 1;
        const duration = note.duration * (tripletRemaining ? tripletMultiplier : 1);
        events.push({ time, duration, unit, rest: Boolean(note.rest), markedAccent: note.decoration?.includes('accent') || false, index: events.length });
        time += duration;
        if (tripletRemaining) tripletRemaining -= 1;
      }
    }
  }
  return events;
}

function rhythmAccents(events, gaps, useWrittenAccents = true) {
  const positions = new Set(Array.isArray(gaps) ? gaps : []);
  return events.map((event, index) => ({
    ...event,
    accent: index === 0 || (useWrittenAccents && event.markedAccent) || (event.unit !== events[index - 1]?.unit && positions.has(event.unit)),
  }));
}

function createRhythmPlayer() {
  let context;
  let nodes = [];
  let timers = [];
  let generation = 0;
  const stop = () => {
    generation += 1;
    timers.forEach(clearTimeout);
    timers = [];
    nodes.forEach((node) => { try { node.stop(); } catch { /* already ended */ } });
    nodes = [];
  };
  const play = async (events, onNote, onEnd) => {
    stop();
    const current = generation;
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass || !events.length) throw new Error('Audio playback is unavailable.');
    context ||= new AudioContextClass();
    await context.resume();
    if (current !== generation) return;
    const secondsPerWhole = 2.4; // 100 crotchet beats per minute
    const start = context.currentTime + 0.06;
    for (const event of events) {
      const at = start + event.time * secondsPerWhole;
      if (!event.rest) {
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        oscillator.type = 'sine';
        oscillator.frequency.value = event.accent ? 880 : 660;
        gain.gain.setValueAtTime(0.0001, at);
        gain.gain.exponentialRampToValueAtTime(event.accent ? 0.18 : 0.09, at + 0.008);
        gain.gain.exponentialRampToValueAtTime(0.0001, at + Math.min(0.10, event.duration * secondsPerWhole * 0.8));
        oscillator.connect(gain);
        gain.connect(context.destination);
        oscillator.start(at);
        oscillator.stop(at + Math.min(0.11, event.duration * secondsPerWhole));
        nodes.push(oscillator);
      }
      timers.push(setTimeout(() => onNote(event.index), (at - context.currentTime) * 1000));
    }
    const last = events.at(-1);
    timers.push(setTimeout(() => { stop(); onEnd(); }, (start - context.currentTime + (last.time + last.duration) * secondsPerWhole) * 1000));
  };
  return { play, stop };
}

export { rhythmEvents, rhythmAccents, createRhythmPlayer };
