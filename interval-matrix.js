// Ascending interval qualities. `steps` preserves diatonic spelling while
// `semitones` gives the chromatic distance used to derive the upper note.
const INTERVALS = Object.freeze([
  Object.freeze({ id: 'P1', name: 'Perfect Unison', number: 1, steps: 0, semitones: 0, grade: 3 }),
  Object.freeze({ id: 'aug1', name: 'Augmented Unison', number: 1, steps: 0, semitones: 1, grade: 4 }),
  Object.freeze({ id: 'dim2', name: 'Diminished 2nd', number: 2, steps: 1, semitones: 0, grade: 4 }),
  Object.freeze({ id: 'm2', name: 'Minor 2nd', number: 2, steps: 1, semitones: 1, grade: 3 }),
  Object.freeze({ id: 'M2', name: 'Major 2nd', number: 2, steps: 1, semitones: 2, grade: 3 }),
  Object.freeze({ id: 'aug2', name: 'Augmented 2nd', number: 2, steps: 1, semitones: 3, grade: 4 }),
  Object.freeze({ id: 'dim3', name: 'Diminished 3rd', number: 3, steps: 2, semitones: 2, grade: 4 }),
  Object.freeze({ id: 'm3', name: 'Minor 3rd', number: 3, steps: 2, semitones: 3, grade: 3 }),
  Object.freeze({ id: 'M3', name: 'Major 3rd', number: 3, steps: 2, semitones: 4, grade: 3 }),
  Object.freeze({ id: 'aug3', name: 'Augmented 3rd', number: 3, steps: 2, semitones: 5, grade: 4 }),
  Object.freeze({ id: 'dim4', name: 'Diminished 4th', number: 4, steps: 3, semitones: 4, grade: 4 }),
  Object.freeze({ id: 'P4', name: 'Perfect 4th', number: 4, steps: 3, semitones: 5, grade: 3 }),
  Object.freeze({ id: 'aug4', name: 'Augmented 4th', number: 4, steps: 3, semitones: 6, grade: 4 }),
  Object.freeze({ id: 'dim5', name: 'Diminished 5th', number: 5, steps: 4, semitones: 6, grade: 4 }),
  Object.freeze({ id: 'P5', name: 'Perfect 5th', number: 5, steps: 4, semitones: 7, grade: 3 }),
  Object.freeze({ id: 'aug5', name: 'Augmented 5th', number: 5, steps: 4, semitones: 8, grade: 4 }),
  Object.freeze({ id: 'dim6', name: 'Diminished 6th', number: 6, steps: 5, semitones: 7, grade: 4 }),
  Object.freeze({ id: 'm6', name: 'Minor 6th', number: 6, steps: 5, semitones: 8, grade: 3 }),
  Object.freeze({ id: 'M6', name: 'Major 6th', number: 6, steps: 5, semitones: 9, grade: 3 }),
  Object.freeze({ id: 'aug6', name: 'Augmented 6th', number: 6, steps: 5, semitones: 10, grade: 4 }),
  Object.freeze({ id: 'dim7', name: 'Diminished 7th', number: 7, steps: 6, semitones: 9, grade: 4 }),
  Object.freeze({ id: 'm7', name: 'Minor 7th', number: 7, steps: 6, semitones: 10, grade: 3 }),
  Object.freeze({ id: 'M7', name: 'Major 7th', number: 7, steps: 6, semitones: 11, grade: 3 }),
  Object.freeze({ id: 'aug7', name: 'Augmented 7th', number: 7, steps: 6, semitones: 12, grade: 4 }),
  Object.freeze({ id: 'dim8', name: 'Diminished Octave', number: 8, steps: 7, semitones: 11, grade: 4 }),
  Object.freeze({ id: 'P8', name: 'Perfect 8th', number: 8, steps: 7, semitones: 12, grade: 3 }),
  Object.freeze({ id: 'aug8', name: 'Augmented Octave', number: 8, steps: 7, semitones: 13, grade: 4 }),
]);

const INTERVAL_MATRIX = Object.freeze({
  C: Object.freeze({ m2: 'Db', M2: 'D', m3: 'Eb', M3: 'E', P4: 'F', P5: 'G', m6: 'Ab', M6: 'A', m7: 'Bb', M7: 'B', P8: 'C' }),
  G: Object.freeze({ m2: 'Ab', M2: 'A', m3: 'Bb', M3: 'B', P4: 'C', P5: 'D', m6: 'Eb', M6: 'E', m7: 'F', M7: 'F#', P8: 'G' }),
  D: Object.freeze({ m2: 'Eb', M2: 'E', m3: 'F', M3: 'F#', P4: 'G', P5: 'A', m6: 'Bb', M6: 'B', m7: 'C', M7: 'C#', P8: 'D' }),
  A: Object.freeze({ m2: 'Bb', M2: 'B', m3: 'C', M3: 'C#', P4: 'D', P5: 'E', m6: 'F', M6: 'F#', m7: 'G', M7: 'G#', P8: 'A' }),
  E: Object.freeze({ m2: 'F', M2: 'F#', m3: 'G', M3: 'G#', P4: 'A', P5: 'B', m6: 'C', M6: 'C#', m7: 'D', M7: 'D#', P8: 'E' }),
  F: Object.freeze({ m2: 'Gb', M2: 'G', m3: 'Ab', M3: 'A', P4: 'Bb', P5: 'C', m6: 'Db', M6: 'D', m7: 'Eb', M7: 'E', P8: 'F' }),
  Bb: Object.freeze({ m2: 'Cb', M2: 'C', m3: 'Db', M3: 'D', P4: 'Eb', P5: 'F', m6: 'Gb', M6: 'G', m7: 'Ab', M7: 'A', P8: 'Bb' }),
  Eb: Object.freeze({ m2: 'Fb', M2: 'F', m3: 'Gb', M3: 'G', P4: 'Ab', P5: 'Bb', m6: 'Cb', M6: 'C', m7: 'Db', M7: 'D', P8: 'Eb' }),
  Ab: Object.freeze({ m2: 'Bbb', M2: 'Bb', m3: 'Cb', M3: 'C', P4: 'Db', P5: 'Eb', m6: 'Fb', M6: 'F', m7: 'Gb', M7: 'G', P8: 'Ab' }),
});

// Global exports keep the matrix available to future non-module quiz scripts.
window.ABRSM_INTERVALS = INTERVALS;
window.ABRSM_INTERVAL_MATRIX = INTERVAL_MATRIX;
