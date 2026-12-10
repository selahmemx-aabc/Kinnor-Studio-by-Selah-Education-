export type LetterName = 'C' | 'D' | 'E' | 'F' | 'G' | 'A' | 'B';
export type AccidentalType = 'bb' | 'b' | '' | '#' | 'x';

export interface NoteSpelling {
  letter: LetterName;
  accidental: AccidentalType;
  pitchClass: number; // 0-11
  text: string; // e.g. 'Bb', 'F#', 'C'
}

export interface KeySignatureOption {
  id: string;
  label: string;
  shortLabel: string;
  isChromatic: boolean;
  fifthIndex: number; // -6..+6, 0 for C or Chromatic
  majorTonicPc: number;
  minorTonicPc: number;
  preferFlats: boolean;
  // Diatonic spellings for all 7 letters in this key signature
  diatonicLetters: Record<LetterName, AccidentalType>;
  // Pitch class -> preferred spelling in this key
  pcMap: Record<number, NoteSpelling>;
}

export const LETTERS: LetterName[] = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
export const LETTER_BASE_PC: Record<LetterName, number> = {
  C: 0,
  D: 2,
  E: 4,
  F: 5,
  G: 7,
  A: 9,
  B: 11,
};

export const ACCIDENTAL_OFFSET: Record<AccidentalType, number> = {
  bb: -2,
  b: -1,
  '': 0,
  '#': 1,
  x: 2,
};

export function offsetToAccidental(offset: number): AccidentalType {
  if (offset === -2) return 'bb';
  if (offset === -1) return 'b';
  if (offset === 0) return '';
  if (offset === 1) return '#';
  if (offset === 2) return 'x';
  return '';
}

export function formatSpelling(letter: LetterName, accidental: AccidentalType): NoteSpelling {
  const pc = (((LETTER_BASE_PC[letter] + ACCIDENTAL_OFFSET[accidental]) % 12) + 12) % 12;
  return {
    letter,
    accidental,
    pitchClass: pc,
    text: `${letter}${accidental}`,
  };
}

export function parseSpelling(name: string): NoteSpelling {
  const letter = name[0].toUpperCase() as LetterName;
  const accRaw = name.slice(1);
  let accidental: AccidentalType = '';
  if (accRaw === 'b' || accRaw === '♭') accidental = 'b';
  else if (accRaw === 'bb' || accRaw === '𝄫') accidental = 'bb';
  else if (accRaw === '#' || accRaw === '♯') accidental = '#';
  else if (accRaw === 'x' || accRaw === '##' || accRaw === '𝄪') accidental = 'x';
  return formatSpelling(letter, accidental);
}

/**
 * Given a desired pitch class (0-11) and a forced letter name (C..B),
 * computes the exact accidental needed (clamped/wrapped cleanly).
 */
export function spellPitchClassWithLetter(targetPc: number, letter: LetterName): NoteSpelling {
  const base = LETTER_BASE_PC[letter];
  let diff = (targetPc - base + 12) % 12;
  if (diff > 6) diff -= 12; // map to [-5..+6]
  if (diff >= -2 && diff <= 2) {
    return formatSpelling(letter, offsetToAccidental(diff));
  }
  // Fallback if extreme enharmonic (>2 semitones away from base letter)
  return spellPitchClassFallback(targetPc, diff < 0);
}

export function spellPitchClassFallback(pc: number, preferFlats = true): NoteSpelling {
  const sharpSpellings: NoteSpelling[] = [
    formatSpelling('C', ''),
    formatSpelling('C', '#'),
    formatSpelling('D', ''),
    formatSpelling('D', '#'),
    formatSpelling('E', ''),
    formatSpelling('F', ''),
    formatSpelling('F', '#'),
    formatSpelling('G', ''),
    formatSpelling('G', '#'),
    formatSpelling('A', ''),
    formatSpelling('A', '#'),
    formatSpelling('B', ''),
  ];
  const flatSpellings: NoteSpelling[] = [
    formatSpelling('C', ''),
    formatSpelling('D', 'b'),
    formatSpelling('D', ''),
    formatSpelling('E', 'b'),
    formatSpelling('E', ''),
    formatSpelling('F', ''),
    formatSpelling('G', 'b'),
    formatSpelling('G', ''),
    formatSpelling('A', 'b'),
    formatSpelling('A', ''),
    formatSpelling('B', 'b'),
    formatSpelling('B', ''),
  ];
  return (preferFlats ? flatSpellings : sharpSpellings)[((pc % 12) + 12) % 12];
}

export function midiToOctaveForSpelling(midi: number, spelling: NoteSpelling): number {
  const pc = ((midi % 12) + 12) % 12;
  const base = LETTER_BASE_PC[spelling.letter];
  const acc = ACCIDENTAL_OFFSET[spelling.accidental];
  // MIDI 60 = C4 => floor(60/12) - 1 = 4
  const nominalOctave = Math.floor(midi / 12) - 1;
  // Handle enharmonic octave boundary crossings:
  // e.g. B#3 (midi 60 -> letter B, base 11, acc +1 => nominal is 4, actual octave is 3)
  // e.g. Cb4 (midi 59 -> letter C, base 0, acc -1 => nominal is 3, actual octave is 4)
  if (base + acc >= 12 && pc < 6) {
    return nominalOctave - 1;
  }
  if (base + acc < 0 && pc >= 6) {
    return nominalOctave + 1;
  }
  return nominalOctave;
}

export function getDiatonicStepFromC0(letter: LetterName, octave: number): number {
  const letterIdx = LETTERS.indexOf(letter);
  return octave * 7 + letterIdx;
}

// Order of sharps and flats for key signatures
export const SHARP_ORDER: LetterName[] = ['F', 'C', 'G', 'D', 'A', 'E', 'B'];
export const FLAT_ORDER: LetterName[] = ['B', 'E', 'A', 'D', 'G', 'C', 'F'];

function buildKeySignature(
  id: string,
  label: string,
  shortLabel: string,
  fifthIndex: number,
  majorTonicPc: number,
  minorTonicPc: number
): KeySignatureOption {
  const isChromatic = id === 'chromatic';
  const preferFlats = fifthIndex < 0;
  const diatonicLetters: Record<LetterName, AccidentalType> = {
    C: '',
    D: '',
    E: '',
    F: '',
    G: '',
    A: '',
    B: '',
  };

  if (fifthIndex > 0) {
    for (let i = 0; i < fifthIndex; i++) {
      diatonicLetters[SHARP_ORDER[i]] = '#';
    }
  } else if (fifthIndex < 0) {
    for (let i = 0; i < Math.abs(fifthIndex); i++) {
      diatonicLetters[FLAT_ORDER[i]] = 'b';
    }
  }

  const pcMap: Record<number, NoteSpelling> = {};
  // Fill 7 diatonic notes first
  for (const letter of LETTERS) {
    const sp = formatSpelling(letter, diatonicLetters[letter]);
    pcMap[sp.pitchClass] = sp;
  }

  // Fill remaining 5 chromatic pitch classes cleanly according to key direction
  for (let pc = 0; pc < 12; pc++) {
    if (!pcMap[pc]) {
      // In flat keys, prefer flats; in sharp keys, prefer sharps (and harmonic minor raised 7th!)
      if (id === 'chromatic') {
        pcMap[pc] = spellPitchClassFallback(pc, true);
      } else if (fifthIndex === 0) {
        // C / Am: F#, C#, G# (or Eb, Bb) -> standard mixed chromatic: C#, Eb, F#, Ab, Bb
        const cMajorChromatics: Record<number, NoteSpelling> = {
          1: formatSpelling('C', '#'),
          3: formatSpelling('E', 'b'),
          6: formatSpelling('F', '#'),
          8: formatSpelling('G', '#'),
          10: formatSpelling('B', 'b'),
        };
        pcMap[pc] = cMajorChromatics[pc] ?? spellPitchClassFallback(pc, true);
      } else {
        pcMap[pc] = spellPitchClassFallback(pc, preferFlats);
      }
    }
  }

  return {
    id,
    label,
    shortLabel,
    isChromatic,
    fifthIndex,
    majorTonicPc,
    minorTonicPc,
    preferFlats,
    diatonicLetters,
    pcMap,
  };
}

export const KEY_SIGNATURES: KeySignatureOption[] = [
  buildKeySignature('chromatic', 'Cromático (Sin tonalidad fija)', 'Cromático', 0, 0, 9),
  buildKeySignature('C', 'C Mayor / Am (0 alteraciones)', 'C / Am', 0, 0, 9),
  buildKeySignature('G', 'G Mayor / Em (1♯)', 'G / Em', 1, 7, 4),
  buildKeySignature('D', 'D Mayor / Bm (2♯)', 'D / Bm', 2, 2, 11),
  buildKeySignature('A', 'A Mayor / F#m (3♯)', 'A / F#m', 3, 9, 6),
  buildKeySignature('E', 'E Mayor / C#m (4♯)', 'E / C#m', 4, 4, 1),
  buildKeySignature('B', 'B Mayor / G#m (5♯)', 'B / G#m', 5, 11, 8),
  buildKeySignature('F#', 'F# Mayor / D#m (6♯)', 'F# / D#m', 6, 6, 3),
  buildKeySignature('F', 'F Mayor / Dm (1♭)', 'F / Dm', -1, 5, 2),
  buildKeySignature('Bb', 'Bb Mayor / Gm (2♭)', 'Bb / Gm', -2, 10, 7),
  buildKeySignature('Eb', 'Eb Mayor / Cm (3♭)', 'Eb / Cm', -3, 3, 0),
  buildKeySignature('Ab', 'Ab Mayor / Fm (4♭)', 'Ab / Fm', -4, 8, 5),
  buildKeySignature('Db', 'Db Mayor / Bbm (5♭)', 'Db / Bbm', -5, 1, 10),
  buildKeySignature('Gb', 'Gb Mayor / Ebm (6♭)', 'Gb / Ebm', -6, 6, 3),
];

export const TONIC_OPTIONS: { label: string; spelling: string; pc: number }[] = [
  { label: 'C', spelling: 'C', pc: 0 },
  { label: 'Db', spelling: 'Db', pc: 1 },
  { label: 'D', spelling: 'D', pc: 2 },
  { label: 'Eb', spelling: 'Eb', pc: 3 },
  { label: 'E', spelling: 'E', pc: 4 },
  { label: 'F', spelling: 'F', pc: 5 },
  { label: 'Gb', spelling: 'Gb', pc: 6 },
  { label: 'G', spelling: 'G', pc: 7 },
  { label: 'Ab', spelling: 'Ab', pc: 8 },
  { label: 'A', spelling: 'A', pc: 9 },
  { label: 'Bb', spelling: 'Bb', pc: 10 },
  { label: 'B', spelling: 'B', pc: 11 },
];

export type ScaleCategory =
  | 'Modos de la Escala Mayor'
  | 'Menor Melódica y Jazz / Alteradas'
  | 'Menor Armónica y Derivadas'
  | 'Simétricas, Bebop y Populares';

export interface ScaleDefinition {
  id: string;
  name: string;
  category: ScaleCategory;
  intervals: number[]; // semitones from root (0..11)
  formula: string[]; // e.g. ['1', '2', 'b3', ...]
  letterOffsets: number[]; // 0..6 relative to root letter
  suggestedChordSuffix: string;
  characterNote: string;
}

export const SCALE_CATEGORIES: ScaleCategory[] = [
  'Modos de la Escala Mayor',
  'Menor Melódica y Jazz / Alteradas',
  'Menor Armónica y Derivadas',
  'Simétricas, Bebop y Populares',
];

export const SCALES: ScaleDefinition[] = [
  // Modos de la Escala Mayor
  {
    id: 'ionian',
    name: 'Jónico (Mayor)',
    category: 'Modos de la Escala Mayor',
    intervals: [0, 2, 4, 5, 7, 9, 11],
    formula: ['1', '2', '3', '4', '5', '6', '7'],
    letterOffsets: [0, 1, 2, 3, 4, 5, 6],
    suggestedChordSuffix: 'maj7',
    characterNote: 'Modo I · Sonoridad diatónica brillante y estable.',
  },
  {
    id: 'dorian',
    name: 'Dórico',
    category: 'Modos de la Escala Mayor',
    intervals: [0, 2, 3, 5, 7, 9, 10],
    formula: ['1', '2', 'b3', '4', '5', '6', 'b7'],
    letterOffsets: [0, 1, 2, 3, 4, 5, 6],
    suggestedChordSuffix: 'm7',
    characterNote: 'Modo II · Menor con 6ta mayor característica (IIm7 en jazz/fusion).',
  },
  {
    id: 'phrygian',
    name: 'Frigio',
    category: 'Modos de la Escala Mayor',
    intervals: [0, 1, 3, 5, 7, 8, 10],
    formula: ['1', 'b2', 'b3', '4', '5', 'b6', 'b7'],
    letterOffsets: [0, 1, 2, 3, 4, 5, 6],
    suggestedChordSuffix: 'm7(b9)',
    characterNote: 'Modo III · Tensión oscura gracias a su 2da menor (b2).',
  },
  {
    id: 'lydian',
    name: 'Lidio',
    category: 'Modos de la Escala Mayor',
    intervals: [0, 2, 4, 6, 7, 9, 11],
    formula: ['1', '2', '3', '#4', '5', '6', '7'],
    letterOffsets: [0, 1, 2, 3, 4, 5, 6],
    suggestedChordSuffix: 'maj7(#11)',
    characterNote: 'Modo IV · Luminoso y expansivo por la #4 (#11).',
  },
  {
    id: 'mixolydian',
    name: 'Mixolidio',
    category: 'Modos de la Escala Mayor',
    intervals: [0, 2, 4, 5, 7, 9, 10],
    formula: ['1', '2', '3', '4', '5', '6', 'b7'],
    letterOffsets: [0, 1, 2, 3, 4, 5, 6],
    suggestedChordSuffix: '7',
    characterNote: 'Modo V · Escala dominante natural con 7ma menor (b7).',
  },
  {
    id: 'aeolian',
    name: 'Eólico (Menor Natural)',
    category: 'Modos de la Escala Mayor',
    intervals: [0, 2, 3, 5, 7, 8, 10],
    formula: ['1', '2', 'b3', '4', '5', 'b6', 'b7'],
    letterOffsets: [0, 1, 2, 3, 4, 5, 6],
    suggestedChordSuffix: 'm7(b13)',
    characterNote: 'Modo VI · Menor natural clásica con b6 melancólica.',
  },
  {
    id: 'locrian',
    name: 'Locrio',
    category: 'Modos de la Escala Mayor',
    intervals: [0, 1, 3, 5, 6, 8, 10],
    formula: ['1', 'b2', 'b3', '4', 'b5', 'b6', 'b7'],
    letterOffsets: [0, 1, 2, 3, 4, 5, 6],
    suggestedChordSuffix: 'm7b5',
    characterNote: 'Modo VII · Inestable y tenso, usado sobre acordes semidisminuidos.',
  },

  // Menor Melódica y Jazz / Alteradas
  {
    id: 'melodic_minor',
    name: 'Menor Melódica (Jazz Minor)',
    category: 'Menor Melódica y Jazz / Alteradas',
    intervals: [0, 2, 3, 5, 7, 9, 11],
    formula: ['1', '2', 'b3', '4', '5', '6', '7'],
    letterOffsets: [0, 1, 2, 3, 4, 5, 6],
    suggestedChordSuffix: 'm(maj7)',
    characterNote: 'Tónica menor en jazz moderno con 6ta y 7ma mayor.',
  },
  {
    id: 'dorian_b2',
    name: 'Dórico b2 (Frigio #6)',
    category: 'Menor Melódica y Jazz / Alteradas',
    intervals: [0, 1, 3, 5, 7, 9, 10],
    formula: ['1', 'b2', 'b3', '4', '5', '6', 'b7'],
    letterOffsets: [0, 1, 2, 3, 4, 5, 6],
    suggestedChordSuffix: '7sus4(b9)',
    characterNote: 'Modo II de Menor Melódica · Ideal sobre acordes susb9.',
  },
  {
    id: 'lydian_augmented',
    name: 'Lidio Aumentado (Lidio #5)',
    category: 'Menor Melódica y Jazz / Alteradas',
    intervals: [0, 2, 4, 6, 8, 9, 11],
    formula: ['1', '2', '3', '#4', '#5', '6', '7'],
    letterOffsets: [0, 1, 2, 3, 4, 5, 6],
    suggestedChordSuffix: 'maj7(#5,#11)',
    characterNote: 'Modo III de Menor Melódica · Colorido moderno con #4 y #5.',
  },
  {
    id: 'lydian_dominant',
    name: 'Lidio Dominante (Lidio b7)',
    category: 'Menor Melódica y Jazz / Alteradas',
    intervals: [0, 2, 4, 6, 7, 9, 10],
    formula: ['1', '2', '3', '#4', '5', '6', 'b7'],
    letterOffsets: [0, 1, 2, 3, 4, 5, 6],
    suggestedChordSuffix: '7(#11)',
    characterNote: 'Modo IV de Menor Melódica · Dominante no resolutivo o sustituto tritonal.',
  },
  {
    id: 'mixolydian_b6',
    name: 'Mixolidio b6',
    category: 'Menor Melódica y Jazz / Alteradas',
    intervals: [0, 2, 4, 5, 7, 8, 10],
    formula: ['1', '2', '3', '4', '5', 'b6', 'b7'],
    letterOffsets: [0, 1, 2, 3, 4, 5, 6],
    suggestedChordSuffix: '7(b13)',
    characterNote: 'Modo V de Menor Melódica · Dominante melancólico con 9na natural y b13.',
  },
  {
    id: 'locrian_sharp2',
    name: 'Locrio #2 (Semidisminuida)',
    category: 'Menor Melódica y Jazz / Alteradas',
    intervals: [0, 2, 3, 5, 6, 8, 10],
    formula: ['1', '2', 'b3', '4', 'b5', 'b6', 'b7'],
    letterOffsets: [0, 1, 2, 3, 4, 5, 6],
    suggestedChordSuffix: 'm7b5(9)',
    characterNote: 'Modo VI de Menor Melódica · Preferida sobre IIø7 en cadencias menores.',
  },
  {
    id: 'altered',
    name: 'Alterada (Super Locria)',
    category: 'Menor Melódica y Jazz / Alteradas',
    intervals: [0, 1, 3, 4, 6, 8, 10],
    formula: ['1', 'b9', '#9', '3', 'b5', '#5', 'b7'],
    letterOffsets: [0, 1, 1, 2, 4, 5, 6],
    suggestedChordSuffix: '7alt',
    characterNote: 'Modo VII de Menor Melódica · Máxima tensión dominante (b9, #9, b5, #5).',
  },

  // Menor Armónica y Derivadas
  {
    id: 'harmonic_minor',
    name: 'Menor Armónica',
    category: 'Menor Armónica y Derivadas',
    intervals: [0, 2, 3, 5, 7, 8, 11],
    formula: ['1', '2', 'b3', '4', '5', 'b6', '7'],
    letterOffsets: [0, 1, 2, 3, 4, 5, 6],
    suggestedChordSuffix: 'm(maj7)',
    characterNote: 'Segunda aumentada entre b6 y 7ma mayor sensible.',
  },
  {
    id: 'phrygian_dominant',
    name: 'Frigio Dominante (Mixolidio b9 b13)',
    category: 'Menor Armónica y Derivadas',
    intervals: [0, 1, 4, 5, 7, 8, 10],
    formula: ['1', 'b2', '3', '4', '5', 'b6', 'b7'],
    letterOffsets: [0, 1, 2, 3, 4, 5, 6],
    suggestedChordSuffix: '7(b9,b13)',
    characterNote: 'Modo V de Menor Armónica · Clásica sobre V7 hacia tónica menor.',
  },
  {
    id: 'lydian_sharp2',
    name: 'Lidio #2',
    category: 'Menor Armónica y Derivadas',
    intervals: [0, 3, 4, 6, 7, 9, 11],
    formula: ['1', '#2', '3', '#4', '5', '6', '7'],
    letterOffsets: [0, 1, 2, 3, 4, 5, 6],
    suggestedChordSuffix: 'maj7(#9,#11)',
    characterNote: 'Modo VI de Menor Armónica · Color exótico sobre acordes maj7.',
  },

  // Simétricas, Bebop y Populares
  {
    id: 'dim_half_whole',
    name: 'Disminuida Semitono-Tono',
    category: 'Simétricas, Bebop y Populares',
    intervals: [0, 1, 3, 4, 6, 7, 9, 10],
    formula: ['1', 'b9', '#9', '3', '#11', '5', '13', 'b7'],
    letterOffsets: [0, 1, 1, 2, 3, 4, 5, 6],
    suggestedChordSuffix: '13(b9,#11)',
    characterNote: 'Escala simétrica octatónica ideal para dominantes con 13va y b9/#9/#11.',
  },
  {
    id: 'dim_whole_half',
    name: 'Disminuida Tono-Semitono',
    category: 'Simétricas, Bebop y Populares',
    intervals: [0, 2, 3, 5, 6, 8, 9, 11],
    formula: ['1', '2', 'b3', '4', 'b5', 'b6', '6', '7'],
    letterOffsets: [0, 1, 2, 3, 4, 5, 5, 6],
    suggestedChordSuffix: 'dim7',
    characterNote: 'Escala octatónica simétrica para acordes disminuidos con séptima.',
  },
  {
    id: 'whole_tone',
    name: 'Tonos Enteros',
    category: 'Simétricas, Bebop y Populares',
    intervals: [0, 2, 4, 6, 8, 10],
    formula: ['1', '2', '3', '#4', '#5', 'b7'],
    letterOffsets: [0, 1, 2, 3, 4, 6],
    suggestedChordSuffix: '7(#5,#11)',
    characterNote: 'Escala hexatónica simétrica sin semitonos, sonido onírico y suspendido.',
  },
  {
    id: 'bebop_dominant',
    name: 'Bebop Dominante',
    category: 'Simétricas, Bebop y Populares',
    intervals: [0, 2, 4, 5, 7, 9, 10, 11],
    formula: ['1', '2', '3', '4', '5', '6', 'b7', '7'],
    letterOffsets: [0, 1, 2, 3, 4, 5, 6, 6],
    suggestedChordSuffix: '9',
    characterNote: 'Mixolidia con nota de paso cromática (7ma mayor) para frases en corcheas.',
  },
  {
    id: 'bebop_major',
    name: 'Bebop Mayor',
    category: 'Simétricas, Bebop y Populares',
    intervals: [0, 2, 4, 5, 7, 8, 9, 11],
    formula: ['1', '2', '3', '4', '5', '#5', '6', '7'],
    letterOffsets: [0, 1, 2, 3, 4, 4, 5, 6],
    suggestedChordSuffix: 'maj6',
    characterNote: 'Escala mayor con #5 (b6) de paso entre el 5to y 6to grado.',
  },
  {
    id: 'pentatonic_major',
    name: 'Pentatónica Mayor',
    category: 'Simétricas, Bebop y Populares',
    intervals: [0, 2, 4, 7, 9],
    formula: ['1', '2', '3', '5', '6'],
    letterOffsets: [0, 1, 2, 4, 5],
    suggestedChordSuffix: '6/9',
    characterNote: 'Cinco notas libres de semitonos, versátil en pop, gospel y jazz.',
  },
  {
    id: 'pentatonic_minor',
    name: 'Pentatónica Menor',
    category: 'Simétricas, Bebop y Populares',
    intervals: [0, 3, 5, 7, 10],
    formula: ['1', 'b3', '4', '5', 'b7'],
    letterOffsets: [0, 2, 3, 4, 6],
    suggestedChordSuffix: 'm7(11)',
    characterNote: 'Cinco notas fundamentales para improvisación rock, soul y modal.',
  },
  {
    id: 'blues',
    name: 'Escala de Blues',
    category: 'Simétricas, Bebop y Populares',
    intervals: [0, 3, 5, 6, 7, 10],
    formula: ['1', 'b3', '4', 'b5', '5', 'b7'],
    letterOffsets: [0, 2, 3, 4, 4, 6],
    suggestedChordSuffix: '7(#9)',
    characterNote: 'Pentatónica menor con la "blue note" (b5) agregada.',
  },
];

export interface SpelledScaleDegree {
  degreeIndex: number;
  formulaLabel: string;
  spelling: NoteSpelling;
  midi: number;
  octave: number;
  isRoot: boolean;
}

export function buildSpelledScale(
  tonicSpellingStr: string,
  scale: ScaleDefinition,
  baseOctave = 4
): {
  tonic: NoteSpelling;
  degrees: SpelledScaleDegree[];
  suggestedChord: string;
  orthographicString: string;
} {
  const tonic = parseSpelling(tonicSpellingStr);
  const rootLetterIndex = LETTERS.indexOf(tonic.letter);

  // Pick a clean middle-register base MIDI so scale fits naturally on Grand Staff
  const rootMidi = (baseOctave + 1) * 12 + tonic.pitchClass;

  const degrees: SpelledScaleDegree[] = scale.intervals.map((semitones, i) => {
    const targetPc = (tonic.pitchClass + semitones) % 12;
    const letter = LETTERS[(rootLetterIndex + scale.letterOffsets[i]) % 7];
    const spelling = spellPitchClassWithLetter(targetPc, letter);
    const midi = rootMidi + semitones;
    const octave = midiToOctaveForSpelling(midi, spelling);
    return {
      degreeIndex: i,
      formulaLabel: scale.formula[i],
      spelling,
      midi,
      octave,
      isRoot: i === 0,
    };
  });

  // Add octave root at the end for staff display if desired (we handle octave endpoint separately)
  return {
    tonic,
    degrees,
    suggestedChord: `${tonic.text}${scale.suggestedChordSuffix}`,
    orthographicString: degrees.map((d) => d.spelling.text).join(' - '),
  };
}
