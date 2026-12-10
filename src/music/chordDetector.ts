import {
  KeySignatureOption,
  LETTERS,
  LetterName,
  NoteSpelling,
  formatSpelling,
  midiToOctaveForSpelling,
  spellPitchClassFallback,
  spellPitchClassWithLetter,
} from './theory';

export interface AnalyzedNote {
  midi: number;
  pitchClass: number;
  spelling: NoteSpelling;
  octave: number;
  isBass: boolean;
  isRoot: boolean;
  intervalLabel: string;
}

export interface ChordAnalysis {
  symbol: string;
  romanNumeral: string;
  qualityLabel: string;
  rootSpelling: NoteSpelling | null;
  bassSpelling: NoteSpelling | null;
  intervals: string[];
  notes: AnalyzedNote[];
  isSingleNote: boolean;
  isEmpty: boolean;
}

interface ChordTemplate {
  suffix: string;
  quality: string;
  // Required core intervals (pitch classes relative to root)
  core: number[];
  // Optional extensions that fit this template cleanly
  optional: number[];
  // Priority weight (higher wins ties)
  priority: number;
  // Interval label map for relative semitones 0..11
  intervalNames: Record<number, { label: string; letterOffset: number }>;
}

const DEFAULT_INTERVAL_NAMES: Record<number, { label: string; letterOffset: number }> = {
  0: { label: '1', letterOffset: 0 },
  1: { label: 'b9', letterOffset: 1 },
  2: { label: '9', letterOffset: 1 },
  3: { label: 'b3', letterOffset: 2 },
  4: { label: '3', letterOffset: 2 },
  5: { label: '11', letterOffset: 3 },
  6: { label: '#11', letterOffset: 3 },
  7: { label: '5', letterOffset: 4 },
  8: { label: 'b13', letterOffset: 5 },
  9: { label: '13', letterOffset: 5 },
  10: { label: 'b7', letterOffset: 6 },
  11: { label: '7', letterOffset: 6 },
};

const CHORD_TEMPLATES: ChordTemplate[] = [
  // Triads
  {
    suffix: '',
    quality: 'Tríada Mayor',
    core: [0, 4, 7],
    optional: [],
    priority: 100,
    intervalNames: { ...DEFAULT_INTERVAL_NAMES },
  },
  {
    suffix: 'm',
    quality: 'Tríada Menor',
    core: [0, 3, 7],
    optional: [],
    priority: 100,
    intervalNames: { ...DEFAULT_INTERVAL_NAMES },
  },
  {
    suffix: 'dim',
    quality: 'Tríada Disminuida',
    core: [0, 3, 6],
    optional: [],
    priority: 94,
    intervalNames: { ...DEFAULT_INTERVAL_NAMES, 6: { label: 'b5', letterOffset: 4 } },
  },
  {
    suffix: 'aug',
    quality: 'Tríada Aumentada',
    core: [0, 4, 8],
    optional: [],
    priority: 90,
    intervalNames: { ...DEFAULT_INTERVAL_NAMES, 8: { label: '#5', letterOffset: 4 } },
  },
  {
    suffix: 'sus4',
    quality: 'Suspendido 4ta',
    core: [0, 5, 7],
    optional: [],
    priority: 92,
    intervalNames: { ...DEFAULT_INTERVAL_NAMES, 5: { label: '4', letterOffset: 3 } },
  },
  {
    suffix: 'sus2',
    quality: 'Suspendido 2da',
    core: [0, 2, 7],
    optional: [],
    priority: 91,
    intervalNames: { ...DEFAULT_INTERVAL_NAMES, 2: { label: '2', letterOffset: 1 } },
  },
  {
    suffix: '5',
    quality: 'Power Chord (Quinta)',
    core: [0, 7],
    optional: [],
    priority: 65,
    intervalNames: { ...DEFAULT_INTERVAL_NAMES },
  },

  // 6th & Add9
  {
    suffix: '6',
    quality: 'Mayor Sexta',
    core: [0, 4, 7, 9],
    optional: [],
    priority: 95,
    intervalNames: { ...DEFAULT_INTERVAL_NAMES, 9: { label: '6', letterOffset: 5 } },
  },
  {
    suffix: 'm6',
    quality: 'Menor Sexta',
    core: [0, 3, 7, 9],
    optional: [],
    priority: 95,
    intervalNames: { ...DEFAULT_INTERVAL_NAMES, 9: { label: '6', letterOffset: 5 } },
  },
  {
    suffix: '6/9',
    quality: 'Sexta con Novena',
    core: [0, 4, 7, 9, 2],
    optional: [],
    priority: 98,
    intervalNames: { ...DEFAULT_INTERVAL_NAMES, 9: { label: '6', letterOffset: 5 } },
  },
  {
    suffix: 'm6/9',
    quality: 'Menor Sexta / Novena',
    core: [0, 3, 7, 9, 2],
    optional: [],
    priority: 97,
    intervalNames: { ...DEFAULT_INTERVAL_NAMES, 9: { label: '6', letterOffset: 5 } },
  },
  {
    suffix: 'add9',
    quality: 'Mayor add9',
    core: [0, 4, 7, 2],
    optional: [],
    priority: 96,
    intervalNames: { ...DEFAULT_INTERVAL_NAMES },
  },
  {
    suffix: 'm(add9)',
    quality: 'Menor add9',
    core: [0, 3, 7, 2],
    optional: [],
    priority: 96,
    intervalNames: { ...DEFAULT_INTERVAL_NAMES },
  },

  // 7th Chords
  {
    suffix: 'maj7',
    quality: 'Séptima Mayor',
    core: [0, 4, 11],
    optional: [7],
    priority: 102,
    intervalNames: { ...DEFAULT_INTERVAL_NAMES },
  },
  {
    suffix: 'm7',
    quality: 'Menor Séptima',
    core: [0, 3, 10],
    optional: [7],
    priority: 102,
    intervalNames: { ...DEFAULT_INTERVAL_NAMES },
  },
  {
    suffix: '7',
    quality: 'Dominante Séptima',
    core: [0, 4, 10],
    optional: [7],
    priority: 101,
    intervalNames: { ...DEFAULT_INTERVAL_NAMES },
  },
  {
    suffix: 'm(maj7)',
    quality: 'Menor con Séptima Mayor',
    core: [0, 3, 11],
    optional: [7],
    priority: 99,
    intervalNames: { ...DEFAULT_INTERVAL_NAMES },
  },
  {
    suffix: 'm7b5',
    quality: 'Semidisminuido (ø7)',
    core: [0, 3, 6, 10],
    optional: [],
    priority: 103,
    intervalNames: { ...DEFAULT_INTERVAL_NAMES, 6: { label: 'b5', letterOffset: 4 } },
  },
  {
    suffix: 'dim7',
    quality: 'Disminuido Séptima',
    core: [0, 3, 6, 9],
    optional: [],
    priority: 103,
    intervalNames: {
      ...DEFAULT_INTERVAL_NAMES,
      6: { label: 'b5', letterOffset: 4 },
      9: { label: 'bb7', letterOffset: 6 },
    },
  },
  {
    suffix: '7sus4',
    quality: 'Dominante Suspendido',
    core: [0, 5, 10],
    optional: [7],
    priority: 98,
    intervalNames: { ...DEFAULT_INTERVAL_NAMES, 5: { label: '4', letterOffset: 3 } },
  },
  {
    suffix: 'maj7(#5)',
    quality: 'Séptima Mayor Aumentada',
    core: [0, 4, 8, 11],
    optional: [],
    priority: 96,
    intervalNames: { ...DEFAULT_INTERVAL_NAMES, 8: { label: '#5', letterOffset: 4 } },
  },
  {
    suffix: '7(#5)',
    quality: 'Dominante Aumentado',
    core: [0, 4, 8, 10],
    optional: [],
    priority: 96,
    intervalNames: { ...DEFAULT_INTERVAL_NAMES, 8: { label: '#5', letterOffset: 4 } },
  },

  // Extended 9th / 11th / 13th
  {
    suffix: 'maj9',
    quality: 'Novena Mayor',
    core: [0, 4, 11, 2],
    optional: [7],
    priority: 106,
    intervalNames: { ...DEFAULT_INTERVAL_NAMES },
  },
  {
    suffix: 'm9',
    quality: 'Menor Novena',
    core: [0, 3, 10, 2],
    optional: [7],
    priority: 106,
    intervalNames: { ...DEFAULT_INTERVAL_NAMES },
  },
  {
    suffix: '9',
    quality: 'Dominante Novena',
    core: [0, 4, 10, 2],
    optional: [7],
    priority: 105,
    intervalNames: { ...DEFAULT_INTERVAL_NAMES },
  },
  {
    suffix: '9sus4',
    quality: 'Dominante 9sus4',
    core: [0, 5, 10, 2],
    optional: [7],
    priority: 102,
    intervalNames: { ...DEFAULT_INTERVAL_NAMES, 5: { label: '4', letterOffset: 3 } },
  },
  {
    suffix: 'm11',
    quality: 'Menor Oncena',
    core: [0, 3, 10, 5],
    optional: [7, 2],
    priority: 104,
    intervalNames: { ...DEFAULT_INTERVAL_NAMES },
  },
  {
    suffix: 'maj7(#11)',
    quality: 'Mayor Lidio (#11)',
    core: [0, 4, 11, 6],
    optional: [7, 2],
    priority: 104,
    intervalNames: { ...DEFAULT_INTERVAL_NAMES },
  },
  {
    suffix: '13',
    quality: 'Dominante Trecena',
    core: [0, 4, 10, 9],
    optional: [7, 2],
    priority: 107,
    intervalNames: { ...DEFAULT_INTERVAL_NAMES },
  },
  {
    suffix: 'm13',
    quality: 'Menor Trecena',
    core: [0, 3, 10, 9],
    optional: [7, 2, 5],
    priority: 105,
    intervalNames: { ...DEFAULT_INTERVAL_NAMES },
  },
  {
    suffix: 'maj13',
    quality: 'Mayor Trecena',
    core: [0, 4, 11, 9],
    optional: [7, 2],
    priority: 105,
    intervalNames: { ...DEFAULT_INTERVAL_NAMES },
  },

  // Altered Dominants
  {
    suffix: '7(b9)',
    quality: 'Dominante b9',
    core: [0, 4, 10, 1],
    optional: [7],
    priority: 103,
    intervalNames: { ...DEFAULT_INTERVAL_NAMES },
  },
  {
    suffix: '7(#9)',
    quality: 'Dominante #9',
    core: [0, 4, 10, 3],
    optional: [7],
    priority: 102,
    intervalNames: { ...DEFAULT_INTERVAL_NAMES, 3: { label: '#9', letterOffset: 1 } },
  },
  {
    suffix: '7(#11)',
    quality: 'Dominante Lidio (#11)',
    core: [0, 4, 10, 6],
    optional: [7, 2],
    priority: 103,
    intervalNames: { ...DEFAULT_INTERVAL_NAMES },
  },
  {
    suffix: '7(b13)',
    quality: 'Dominante b13',
    core: [0, 4, 10, 8],
    optional: [7, 2],
    priority: 103,
    intervalNames: { ...DEFAULT_INTERVAL_NAMES },
  },
  {
    suffix: '7alt',
    quality: 'Dominante Alterado',
    core: [0, 4, 10],
    optional: [1, 3, 6, 8],
    priority: 99,
    intervalNames: {
      ...DEFAULT_INTERVAL_NAMES,
      1: { label: 'b9', letterOffset: 1 },
      3: { label: '#9', letterOffset: 1 },
      6: { label: 'b5', letterOffset: 4 },
      8: { label: '#5', letterOffset: 4 },
    },
  },
];

function chooseRootSpellingInChromatic(pc: number, suffix: string): NoteSpelling {
  const isMinorish =
    suffix.startsWith('m') && !suffix.startsWith('maj');
  const sharpPreferred: Record<number, NoteSpelling> = {
    0: formatSpelling('C', ''),
    1: formatSpelling('C', '#'),
    2: formatSpelling('D', ''),
    3: formatSpelling('E', 'b'),
    4: formatSpelling('E', ''),
    5: formatSpelling('F', ''),
    6: formatSpelling('F', '#'),
    7: formatSpelling('G', ''),
    8: formatSpelling('G', '#'),
    9: formatSpelling('A', ''),
    10: formatSpelling('B', 'b'),
    11: formatSpelling('B', ''),
  };
  const flatPreferred: Record<number, NoteSpelling> = {
    0: formatSpelling('C', ''),
    1: formatSpelling('D', 'b'),
    2: formatSpelling('D', ''),
    3: formatSpelling('E', 'b'),
    4: formatSpelling('E', ''),
    5: formatSpelling('F', ''),
    6: formatSpelling('G', 'b'),
    7: formatSpelling('G', ''),
    8: formatSpelling('A', 'b'),
    9: formatSpelling('A', ''),
    10: formatSpelling('B', 'b'),
    11: formatSpelling('B', ''),
  };
  if (isMinorish) {
    return sharpPreferred[pc];
  }
  if (suffix.includes('dim')) {
    return sharpPreferred[pc];
  }
  return flatPreferred[pc];
}

function getRomanNumeral(
  rootPc: number,
  suffix: string,
  keySig: KeySignatureOption
): string {
  if (keySig.isChromatic) {
    return 'Modo Cromático';
  }
  const rel = ((rootPc - keySig.majorTonicPc) % 12 + 12) % 12;
  const degreeNames: Record<number, string> = {
    0: 'I',
    1: 'bII',
    2: 'II',
    3: 'bIII',
    4: 'III',
    5: 'IV',
    6: '#IV',
    7: 'V',
    8: 'bVI',
    9: 'VI',
    10: 'bVII',
    11: 'VII',
  };
  let rn = degreeNames[rel];
  // Check if minor quality uses lowercase or uppercase with m suffix
  // Standard contemporary / jazz Roman numeral notation: Imaj7, IIm7, V7, VIIm7b5
  return `${rn}${suffix}`;
}

export function analyzePlayedNotes(
  rawMidiNotes: number[],
  keySig: KeySignatureOption
): ChordAnalysis {
  const uniqueSorted = Array.from(new Set(rawMidiNotes)).sort((a, b) => a - b);

  if (uniqueSorted.length === 0) {
    return {
      symbol: '—',
      romanNumeral: keySig.isChromatic ? 'Modo Cromático' : keySig.shortLabel,
      qualityLabel: 'Toca un acorde o una nota',
      rootSpelling: null,
      bassSpelling: null,
      intervals: [],
      notes: [],
      isSingleNote: false,
      isEmpty: true,
    };
  }

  const bassMidi = uniqueSorted[0];
  const bassPc = ((bassMidi % 12) + 12) % 12;
  const uniquePcs = Array.from(new Set(uniqueSorted.map((m) => ((m % 12) + 12) % 12)));

  // Single note (or octaves of the same pitch class)
  if (uniquePcs.length === 1) {
    const pc = uniquePcs[0];
    const sp = keySig.isChromatic
      ? spellPitchClassFallback(pc, true)
      : keySig.pcMap[pc];
    const notes: AnalyzedNote[] = uniqueSorted.map((midi, idx) => ({
      midi,
      pitchClass: pc,
      spelling: sp,
      octave: midiToOctaveForSpelling(midi, sp),
      isBass: idx === 0,
      isRoot: true,
      intervalLabel: '1',
    }));

    return {
      symbol: sp.text,
      romanNumeral: keySig.isChromatic
        ? 'Modo Cromático'
        : getRomanNumeral(pc, '', keySig),
      qualityLabel: uniqueSorted.length > 1 ? 'Unísono / Octavas' : 'Nota individual',
      rootSpelling: sp,
      bassSpelling: sp,
      intervals: ['1'],
      notes,
      isSingleNote: true,
      isEmpty: false,
    };
  }

  // Dyad (2 pitch classes)
  if (uniquePcs.length === 2) {
    const rootPc = bassPc;
    const otherPc = uniquePcs.find((p) => p !== rootPc)!;
    const intervalSemi = (otherPc - rootPc + 12) % 12;

    const dyadNames: Record<number, { label: string; suffix: string; interval: string; offset: number }> = {
      1: { label: 'Segunda Menor', suffix: '(b2)', interval: 'b2', offset: 1 },
      2: { label: 'Segunda Mayor', suffix: '(2)', interval: '2', offset: 1 },
      3: { label: 'Tercera Menor', suffix: 'm (sin 5ta)', interval: 'b3', offset: 2 },
      4: { label: 'Tercera Mayor', suffix: ' (sin 5ta)', interval: '3', offset: 2 },
      5: { label: 'Cuarta Justa', suffix: '(4)', interval: '4', offset: 3 },
      6: { label: 'Tritono', suffix: '(b5)', interval: 'b5', offset: 4 },
      7: { label: 'Power Chord (Quinta)', suffix: '5', interval: '5', offset: 4 },
      8: { label: 'Sexta Menor', suffix: '(b6)', interval: 'b6', offset: 5 },
      9: { label: 'Sexta Mayor', suffix: '(6)', interval: '6', offset: 5 },
      10: { label: 'Séptima Menor', suffix: '7 (sin 3ra)', interval: 'b7', offset: 6 },
      11: { label: 'Séptima Mayor', suffix: 'maj7 (sin 3ra)', interval: '7', offset: 6 },
    };

    const info = dyadNames[intervalSemi];
    const rootSp = keySig.isChromatic
      ? spellPitchClassFallback(rootPc, true)
      : keySig.pcMap[rootPc];
    const rootLetterIdx = LETTERS.indexOf(rootSp.letter);
    const otherSp = keySig.isChromatic
      ? spellPitchClassWithLetter(otherPc, LETTERS[(rootLetterIdx + info.offset) % 7])
      : keySig.pcMap[otherPc];

    const notes: AnalyzedNote[] = uniqueSorted.map((midi, idx) => {
      const pc = ((midi % 12) + 12) % 12;
      const isRoot = pc === rootPc;
      const sp = isRoot ? rootSp : otherSp;
      return {
        midi,
        pitchClass: pc,
        spelling: sp,
        octave: midiToOctaveForSpelling(midi, sp),
        isBass: idx === 0,
        isRoot,
        intervalLabel: isRoot ? '1' : info.interval,
      };
    });

    return {
      symbol: `${rootSp.text}${info.suffix.trim().startsWith('(') || info.suffix === '5' || info.suffix.startsWith('m') || info.suffix.startsWith('7') ? info.suffix : info.suffix}`,
      romanNumeral: keySig.isChromatic
        ? 'Modo Cromático'
        : getRomanNumeral(rootPc, info.suffix === '5' ? '5' : '', keySig),
      qualityLabel: info.label,
      rootSpelling: rootSp,
      bassSpelling: rootSp,
      intervals: ['1', info.interval],
      notes,
      isSingleNote: false,
      isEmpty: false,
    };
  }

  // 3+ pitch classes: score every candidate root x template
  let bestScore = -Infinity;
  let bestRootPc = bassPc;
  let bestTemplate: ChordTemplate = CHORD_TEMPLATES[0];
  let bestTensions: number[] = [];

  for (const candidateRoot of uniquePcs) {
    const relSet = new Set(uniquePcs.map((pc) => (pc - candidateRoot + 12) % 12));

    for (const tpl of CHORD_TEMPLATES) {
      // Every core interval must be present
      let hasAllCore = true;
      for (const c of tpl.core) {
        if (!relSet.has(c)) {
          hasAllCore = false;
          break;
        }
      }
      if (!hasAllCore) continue;

      // Special check for 7alt: needs at least one altered tension (1, 3, 6, 8)
      if (tpl.suffix === '7alt') {
        const hasAlt = [1, 3, 6, 8].some((t) => relSet.has(t));
        if (!hasAlt) continue;
      }

      // Compute extra notes not in core or optional
      const covered = new Set([...tpl.core, ...tpl.optional]);
      const extra: number[] = [];
      for (const rel of relSet) {
        if (!covered.has(rel)) {
          extra.push(rel);
        }
      }

      // Count how many played pitch classes are accounted for cleanly
      let score = tpl.priority;
      // Bonus for root in bass!
      if (candidateRoot === bassPc) score += 18;
      // Bonus for matching key signature tonic or diatonic chord
      if (!keySig.isChromatic) {
        const rootLetter = keySig.pcMap[candidateRoot];
        if (keySig.diatonicLetters[rootLetter.letter] === rootLetter.accidental) {
          score += 3;
        }
      }
      // Bonus for having 5th present when optional
      if (tpl.optional.includes(7) && relSet.has(7)) score += 2;
      // Penalty for unexplained extra pitch classes
      score -= extra.length * 14;
      // Slight bonus for templates that directly explain more core notes
      score += tpl.core.length * 4;

      // Prefer exact-match templates over 7alt if a simpler altered template fits
      if (tpl.suffix !== '7alt' && extra.length === 0) {
        score += 4;
      }

      if (score > bestScore) {
        bestScore = score;
        bestRootPc = candidateRoot;
        bestTemplate = tpl;
        bestTensions = extra;
      }
    }
  }

  // Fallback if no template matched (cluster / quartal / complex voicing)
  if (bestScore === -Infinity) {
    const rootSp = keySig.isChromatic
      ? spellPitchClassFallback(bassPc, true)
      : keySig.pcMap[bassPc];
    const relSet = Array.from(
      new Set(uniqueSorted.map((m) => ((m - bassMidi) % 12 + 12) % 12))
    );
    const intervals = relSet.map((r) => DEFAULT_INTERVAL_NAMES[r]?.label ?? `${r}`);
    const notes: AnalyzedNote[] = uniqueSorted.map((midi, idx) => {
      const pc = ((midi % 12) + 12) % 12;
      const rel = (pc - bassPc + 12) % 12;
      const info = DEFAULT_INTERVAL_NAMES[rel];
      const rootLetterIdx = LETTERS.indexOf(rootSp.letter);
      const sp = keySig.isChromatic
        ? spellPitchClassWithLetter(pc, LETTERS[(rootLetterIdx + info.letterOffset) % 7])
        : keySig.pcMap[pc];
      return {
        midi,
        pitchClass: pc,
        spelling: sp,
        octave: midiToOctaveForSpelling(midi, sp),
        isBass: idx === 0,
        isRoot: pc === bassPc,
        intervalLabel: info.label,
      };
    });
    return {
      symbol: `${rootSp.text} (Poliacorde / Cuartal)`,
      romanNumeral: keySig.isChromatic ? 'Modo Cromático' : getRomanNumeral(bassPc, '', keySig),
      qualityLabel: 'Voicing Libre / Cuartal',
      rootSpelling: rootSp,
      bassSpelling: rootSp,
      intervals,
      notes,
      isSingleNote: false,
      isEmpty: false,
    };
  }

  // Build clean chord symbol including extra tensions if any
  let finalSuffix = bestTemplate.suffix;
  if (bestTensions.length > 0) {
    const tensionLabels = bestTensions.map(
      (t) => bestTemplate.intervalNames[t]?.label ?? DEFAULT_INTERVAL_NAMES[t].label
    );
    // Upgrade suffix cleanly if needed (e.g. 7 + b9 + b13 -> 7(b9,b13))
    finalSuffix = `${bestTemplate.suffix}(${tensionLabels.join(',')})`;
  }

  const rootSp = keySig.isChromatic
    ? chooseRootSpellingInChromatic(bestRootPc, finalSuffix)
    : keySig.pcMap[bestRootPc];

  const rootLetterIdx = LETTERS.indexOf(rootSp.letter);

  // Spell each note strictly relative to chord intervals when Chromatic,
  // or using Key Signature when diatonic + chord-consistent when chromatic alteration
  const getSpellingForPc = (pc: number): { sp: NoteSpelling; intervalLabel: string } => {
    const rel = (pc - bestRootPc + 12) % 12;
    const info = bestTemplate.intervalNames[rel] ?? DEFAULT_INTERVAL_NAMES[rel];
    const targetLetter: LetterName = LETTERS[(rootLetterIdx + info.letterOffset) % 7];
    const chordSpelled = spellPitchClassWithLetter(pc, targetLetter);

    if (keySig.isChromatic) {
      return { sp: chordSpelled, intervalLabel: info.label };
    }

    // In a fixed key signature: if the note matches the key signature's diatonic spelling AND
    // doesn't clash awkwardly with the chord's own spelling, prefer key signature, otherwise chord spelling
    const keySp = keySig.pcMap[pc];
    const isDiatonicToKey = keySig.diatonicLetters[keySp.letter] === keySp.accidental;
    if (isDiatonicToKey) {
      // Wait: if root itself is diatonic, chordSpelled usually agrees with keySp!
      // If chord is e.g. F#m7 in C major, F# isn't diatonic, A is diatonic, C# isn't diatonic, E is diatonic.
      return { sp: keySp, intervalLabel: info.label };
    }
    return { sp: chordSpelled, intervalLabel: info.label };
  };

  const bassInfo = getSpellingForPc(bassPc);
  const isSlash = bassPc !== bestRootPc;
  const fullSymbol = isSlash
    ? `${rootSp.text}${finalSuffix}/${bassInfo.sp.text}`
    : `${rootSp.text}${finalSuffix}`;

  const relOrder = Array.from(
    new Set(uniqueSorted.map((m) => ((m % 12) - bestRootPc + 12) % 12))
  ).sort((a, b) => a - b);

  const intervals = relOrder.map(
    (rel) => (bestTemplate.intervalNames[rel] ?? DEFAULT_INTERVAL_NAMES[rel]).label
  );

  const notes: AnalyzedNote[] = uniqueSorted.map((midi, idx) => {
    const pc = ((midi % 12) + 12) % 12;
    const { sp, intervalLabel } = getSpellingForPc(pc);
    return {
      midi,
      pitchClass: pc,
      spelling: sp,
      octave: midiToOctaveForSpelling(midi, sp),
      isBass: idx === 0,
      isRoot: pc === bestRootPc,
      intervalLabel,
    };
  });

  return {
    symbol: fullSymbol,
    romanNumeral: keySig.isChromatic
      ? 'Modo Cromático'
      : `${getRomanNumeral(bestRootPc, finalSuffix, keySig)}${isSlash ? `/${bassInfo.sp.text}` : ''}`,
    qualityLabel: isSlash ? `${bestTemplate.quality} (Inversión / Bajo en ${bassInfo.sp.text})` : bestTemplate.quality,
    rootSpelling: rootSp,
    bassSpelling: bassInfo.sp,
    intervals,
    notes,
    isSingleNote: false,
    isEmpty: false,
  };
}
