// Original concert scenarios. Grades describe practice difficulty, not official exam items.
// Instrument reference: https://philharmonia.co.uk/resources/instruments/
const scenarios = [
  [1, 'At a school concert, the orchestra is warming up.', [
    ['Which instrument has four strings and is normally held under the chin?', 'Violin', ['Cello', 'Flute', 'Trumpet'], 'The violin rests at the shoulder and is usually played with a bow.'],
    ['Which instrument is played by striking two large metal plates together?', 'Cymbals', ['Timpani', 'Harp', 'Bass drum'], 'A pair of crash cymbals can be struck together.'],
    ['Which instrument has a row of strings that the player plucks with the fingers?', 'Harp', ['Trombone', 'Oboe', 'Violin'], 'The harp produces sound when its strings are plucked.'],
  ]],
  [1, 'A class is sorting instruments into orchestral families.', [
    ['Which instrument belongs to the brass family?', 'Trumpet', ['Flute', 'Viola', 'Bassoon'], 'The trumpet is a lip-vibrated brass instrument.'],
    ['Which instrument belongs to the woodwind family?', 'Flute', ['Harp', 'Tuba', 'Cello'], 'The flute is woodwind even though most modern concert flutes are metal.'],
    ['Which instrument belongs to the bowed string section?', 'Cello', ['Timpani', 'Clarinet', 'Horn'], 'The cello has strings usually sounded with a bow.'],
  ]],
  [2, 'A woodwind player is introducing the section.', [
    ['Which instrument uses a double reed?', 'Oboe', ['Clarinet', 'Flute', 'Trumpet'], 'The oboe uses two vibrating blades of cane; the clarinet uses a single reed.'],
    ['Which instrument uses a single reed against a mouthpiece?', 'Clarinet', ['Bassoon', 'Oboe', 'Flute'], 'The clarinet uses a single reed. The oboe and bassoon use double reeds.'],
    ['Which instrument is held sideways and sounded by blowing across an opening?', 'Flute', ['Oboe', 'Bassoon', 'Clarinet'], 'The concert flute is held transversely and blown across the embouchure hole.'],
  ]],
  [2, 'The brass section demonstrates how it changes pitch.', [
    ['Which instrument normally uses a long moving slide to change pitch?', 'Trombone', ['Trumpet', 'Tuba', 'Horn'], 'The tenor trombone changes tube length with its slide.'],
    ['Which instrument normally has three piston valves and a bright high brass sound?', 'Trumpet', ['Trombone', 'Tuba', 'Viola'], 'The standard orchestral trumpet uses valves to change tube length.'],
    ['Which instrument usually supplies the lowest brass register?', 'Tuba', ['Trumpet', 'Horn', 'Flute'], 'The tuba is the bass member of the orchestral brass section.'],
  ]],
  [3, 'The conductor asks the orchestra to compare related instruments.', [
    ['Which string instrument normally sounds an octave below its written bass-clef part?', 'Double bass', ['Cello', 'Viola', 'Violin'], 'The double bass conventionally sounds an octave lower than written.'],
    ['Which instrument sounds an octave above the written notes?', 'Piccolo', ['Concert flute', 'Oboe', 'Bassoon'], 'The piccolo sounds an octave higher than written.'],
    ['Which instrument is the lower double-reed relative of the oboe, commonly called the English horn?', 'Cor anglais', ['Bass clarinet', 'Flute', 'Bassoon'], 'The cor anglais is a lower-pitched double-reed relative of the oboe.'],
  ]],
  [3, 'A percussionist demonstrates pitched and unpitched sounds.', [
    ['Which instrument can be tuned to specific pitches using a pedal?', 'Timpani', ['Triangle', 'Snare drum', 'Cymbals'], 'A pedal changes the tension of the timpani head and therefore its pitch.'],
    ['Which instrument has wires stretched against its lower drumhead?', 'Snare drum', ['Bass drum', 'Timpani', 'Triangle'], 'The snares vibrate against the lower head to create a rattling sound.'],
    ['Which instrument has wooden bars struck with mallets?', 'Xylophone', ['Triangle', 'Timpani', 'Tambourine'], 'The xylophone has tuned wooden bars.'],
  ]],
  [4, 'A string section is rehearsing a passage with contrasting sounds.', [
    ['The score says pizzicato. How should the strings sound?', 'Pluck the strings', ['Bow the strings', 'Strike the instrument body', 'Use a mute'], 'Pizzicato asks string players to pluck.'],
    ['After a pizzicato passage the score says arco. What changes?', 'Use the bow', ['Continue plucking', 'Play an octave higher', 'Stop playing'], 'Arco tells the player to return to the bow.'],
    ['Which clef is particularly associated with the viola?', 'Alto clef', ['Treble clef only', 'Percussion clef', 'Soprano clef'], 'The viola commonly reads alto clef, with middle C on the middle line.'],
  ]],
  [4, 'A composer is choosing a woodwind colour for a low melody.', [
    ['Which instrument uses a double reed and has a low woodwind register?', 'Bassoon', ['Flute', 'Clarinet', 'Trumpet'], 'The bassoon is a low woodwind instrument with a double reed.'],
    ['Which instrument is the bassoon’s lower relative, sounding an octave below it?', 'Contrabassoon', ['Cor anglais', 'Piccolo', 'Oboe'], 'The contrabassoon sounds an octave below the bassoon.'],
    ['Which instrument has a much wider range than a single octave and can play both melody and accompaniment by plucking strings?', 'Harp', ['Triangle', 'Trombone', 'Snare drum'], 'The harp has many strings covering several octaves.'],
  ]],
  [5, 'A composer is preparing parts for an orchestral rehearsal.', [
    ['A B♭ clarinet reads written C. What concert pitch class sounds?', 'B♭', ['C', 'D', 'B'], 'The standard B♭ clarinet sounds a major second below written pitch.'],
    ['A horn in F reads written C. What concert pitch class sounds?', 'F', ['C', 'G', 'B♭'], 'The F horn sounds a perfect fifth below written pitch.'],
    ['A piccolo reads written G. How does its sounding pitch compare?', 'One octave higher', ['One octave lower', 'A fifth lower', 'The same octave'], 'Piccolo notation sounds one octave above written pitch.'],
  ]],
  [5, 'An arranger checks orchestral notation and playing techniques.', [
    ['Which instrument commonly uses tenor clef for higher passages in addition to bass clef?', 'Trombone', ['Flute', 'Violin', 'Piccolo'], 'Tenor clef can reduce ledger lines in higher trombone passages.'],
    ['Which technique lets a slide trombone move continuously between pitches?', 'Glissando', ['Pizzicato', 'Tremolo on one pitch', 'Col legno'], 'Moving the slide while sustaining can produce a glissando.'],
    ['Which pair consists of two double-reed woodwind instruments?', 'Oboe and bassoon', ['Flute and clarinet', 'Clarinet and trumpet', 'Flute and oboe'], 'Both oboe and bassoon use double reeds.'],
  ]],
];

function orchestraContextSets() {
  return scenarios.map(([grade, context, items]) => items.map(([question, correct, wrong, explanation]) => ({
    category: 'music-in-context', grade, questionForm: 'orchestra-instruments',
    question: `${context} ${question}`, correct, answer: correct, options: [correct, ...wrong], explanation,
    optionExplanations: Object.fromEntries(wrong.map((option) => [option, `“${option}” does not fit. ${explanation}`])),
  })));
}

export { orchestraContextSets };
