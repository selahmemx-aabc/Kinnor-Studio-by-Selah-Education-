import React from 'react';
import { AnalyzedNote } from '../music/chordDetector';
import {
  AccidentalType,
  FLAT_ORDER,
  KeySignatureOption,
  LetterName,
  SHARP_ORDER,
  SpelledScaleDegree,
  getDiatonicStepFromC0,
} from '../music/theory';

export interface ScaleStaffData {
  degrees: SpelledScaleDegree[];
  tonicOctaveEnd: {
    spelling: SpelledScaleDegree['spelling'];
    octave: number;
    midi: number;
  };
}

interface GrandStaffProps {
  notes: AnalyzedNote[];
  keySig: KeySignatureOption;
  splitPointMidi: number;
  mode: 'chord' | 'scale';
  scaleData?: ScaleStaffData | null;
  activeMidis?: number[];
  obsMode?: boolean;
}

// Vertical geometry constants
const STEP_PX = 6; // Half of 12px staff line spacing
const TREBLE_BOTTOM_Y = 102; // E4 (step 30)
const TREBLE_BOTTOM_STEP = 30;
const BASS_TOP_Y = 156; // A3 (step 26)
const BASS_TOP_STEP = 26;

function getTrebleY(step: number): number {
  return TREBLE_BOTTOM_Y - (step - TREBLE_BOTTOM_STEP) * STEP_PX;
}

function getBassY(step: number): number {
  return BASS_TOP_Y + (BASS_TOP_STEP - step) * STEP_PX;
}

// Key signature diatonic step positions
const TREBLE_SHARP_STEPS = [38, 35, 39, 36, 33, 37, 34]; // F5 C5 G5 D5 A4 E5 B4
const BASS_SHARP_STEPS = [24, 21, 25, 22, 19, 23, 20]; // F3 C3 G3 D3 A2 E3 B2
const TREBLE_FLAT_STEPS = [34, 37, 33, 36, 32, 35, 31]; // B4 E5 A4 D5 G4 C5 F4
const BASS_FLAT_STEPS = [20, 23, 19, 22, 18, 21, 17]; // B2 E3 A2 D3 G2 C3 F2

function SharpSymbol({ x, y, color = '#E2E8F0', scale = 1 }: { x: number; y: number; color?: string; scale?: number }) {
  return (
    <g transform={`translate(${x}, ${y}) scale(${scale})`} fill="none" stroke={color} strokeLinecap="round">
      <line x1="-2.2" y1="-8.5" x2="-2.2" y2="9.5" strokeWidth="1.3" />
      <line x1="2.2" y1="-9.5" x2="2.2" y2="8.5" strokeWidth="1.3" />
      <line x1="-5" y1="-2.5" x2="5" y2="-4.2" strokeWidth="2.3" />
      <line x1="-5" y1="4.2" x2="5" y2="2.5" strokeWidth="2.3" />
    </g>
  );
}

function FlatSymbol({ x, y, color = '#E2E8F0', scale = 1 }: { x: number; y: number; color?: string; scale?: number }) {
  return (
    <g transform={`translate(${x}, ${y}) scale(${scale})`} fill="none" stroke={color} strokeLinecap="round" strokeLinejoin="round">
      <line x1="-2.8" y1="-12.5" x2="-2.8" y2="5.5" strokeWidth="1.45" />
      <path d="M -2.8 0.2 C 2.2 -3.4, 5.2 -0.5, 2.5 3.3 C 0.8 5.4, -1.6 5.8, -2.8 5.5" strokeWidth="1.65" />
    </g>
  );
}

function NaturalSymbol({ x, y, color = '#E2E8F0', scale = 1 }: { x: number; y: number; color?: string; scale?: number }) {
  return (
    <g transform={`translate(${x}, ${y}) scale(${scale})`} fill="none" stroke={color} strokeLinecap="round">
      <line x1="-2.3" y1="-10" x2="-2.3" y2="4.5" strokeWidth="1.35" />
      <line x1="2.3" y1="-4.5" x2="2.3" y2="10" strokeWidth="1.35" />
      <line x1="-2.3" y1="-3.2" x2="2.3" y2="-4.6" strokeWidth="2.2" />
      <line x1="-2.3" y1="4.6" x2="2.3" y2="3.2" strokeWidth="2.2" />
    </g>
  );
}

function AccidentalGlyph({
  acc,
  x,
  y,
  color,
}: {
  acc: AccidentalType | 'nat';
  x: number;
  y: number;
  color: string;
}) {
  if (acc === '#') return <SharpSymbol x={x} y={y} color={color} />;
  if (acc === 'b') return <FlatSymbol x={x} y={y} color={color} />;
  if (acc === 'nat') return <NaturalSymbol x={x} y={y} color={color} />;
  if (acc === 'bb') {
    return (
      <g>
        <FlatSymbol x={x - 5.5} y={y} color={color} scale={0.92} />
        <FlatSymbol x={x + 1.5} y={y} color={color} scale={0.92} />
      </g>
    );
  }
  if (acc === 'x') {
    return (
      <g transform={`translate(${x}, ${y})`} stroke={color} strokeWidth="1.7" strokeLinecap="round">
        <line x1="-4" y1="-4" x2="4" y2="4" />
        <line x1="4" y1="-4" x2="-4" y2="4" />
        <circle cx="-4" cy="-4" r="1.2" fill={color} stroke="none" />
        <circle cx="4" cy="-4" r="1.2" fill={color} stroke="none" />
        <circle cx="-4" cy="4" r="1.2" fill={color} stroke="none" />
        <circle cx="4" cy="4" r="1.2" fill={color} stroke="none" />
      </g>
    );
  }
  return null;
}

function TrebleClef({ x, color }: { x: number; color: string }) {
  // Crisp vector Treble Clef anchored around G4 line (y=90)
  return (
    <g transform={`translate(${x}, 78)`} fill="none" stroke={color} strokeLinecap="round" strokeLinejoin="round">
      {/* Main vertical stem and bottom hook */}
      <path
        d="M 2 45 C -3 47, -7 44, -6.5 39 C -6 35, -1.5 34.5, -0.5 38 C 0 40.5, -2.2 42, -3.5 41"
        strokeWidth="2.1"
      />
      <path
        d="M 2 45 L 2 -27 C 2 -36, 9 -37, 10 -29 C 11 -22, 4 -15, -3 -9 C -10 -3, -11 7, -4 14 C 2 20, 12 17, 12 8 C 12 1, 5 -3, -1 1 C -6 4, -5 11, 1 12"
        strokeWidth="2.4"
      />
      <circle cx="-4.5" cy="39.5" r="2.1" fill={color} stroke="none" />
    </g>
  );
}

function BassClef({ x, color }: { x: number; color: string }) {
  // Crisp vector Bass Clef anchored on F3 line (y=168)
  return (
    <g transform={`translate(${x}, 168)`}>
      <circle cx="-8" cy="-3" r="3.4" fill={color} />
      <path
        d="M -9 -3 C -9 -13, 5 -15, 7 -3 C 9 9, -2 19, -12 24"
        fill="none"
        stroke={color}
        strokeWidth="2.8"
        strokeLinecap="round"
      />
      <circle cx="13.5" cy="-6" r="2.2" fill={color} />
      <circle cx="13.5" cy="6" r="2.2" fill={color} />
    </g>
  );
}

function renderLedgerLines(
  step: number,
  clef: 'treble' | 'bass',
  cx: number,
  strokeColor: string
): React.ReactNode[] {
  const lines: React.ReactNode[] = [];
  if (clef === 'treble') {
    // Treble lines: 30 (E4) .. 38 (F5)
    if (step <= 28) {
      for (let s = 28; s >= step; s -= 2) {
        const y = getTrebleY(s);
        lines.push(
          <line key={`tl-${s}`} x1={cx - 12} y1={y} x2={cx + 12} y2={y} stroke={strokeColor} strokeWidth="1.25" />
        );
      }
    }
    if (step >= 40) {
      for (let s = 40; s <= step; s += 2) {
        const y = getTrebleY(s);
        lines.push(
          <line key={`th-${s}`} x1={cx - 12} y1={y} x2={cx + 12} y2={y} stroke={strokeColor} strokeWidth="1.25" />
        );
      }
    }
  } else {
    // Bass lines: 18 (G2) .. 26 (A3)
    if (step >= 28) {
      for (let s = 28; s <= step; s += 2) {
        const y = getBassY(s);
        lines.push(
          <line key={`bh-${s}`} x1={cx - 12} y1={y} x2={cx + 12} y2={y} stroke={strokeColor} strokeWidth="1.25" />
        );
      }
    }
    if (step <= 16) {
      for (let s = 16; s >= step; s -= 2) {
        const y = getBassY(s);
        lines.push(
          <line key={`bl-${s}`} x1={cx - 12} y1={y} x2={cx + 12} y2={y} stroke={strokeColor} strokeWidth="1.25" />
        );
      }
    }
  }
  return lines;
}

function getDisplayedAccidental(
  letter: LetterName,
  acc: AccidentalType,
  keySig: KeySignatureOption
): AccidentalType | 'nat' | null {
  if (keySig.isChromatic) {
    return acc === '' ? null : acc;
  }
  const keyAcc = keySig.diatonicLetters[letter];
  if (acc === keyAcc) return null;
  if (acc === '' && keyAcc !== '') return 'nat';
  return acc;
}

interface PositionedStaffNote {
  key: string;
  clef: 'treble' | 'bass';
  step: number;
  y: number;
  cx: number;
  acc: AccidentalType | 'nat' | null;
  accXOffset: number;
  fill: string;
  stroke?: string;
  labelTop?: string;
  labelBottom?: string;
  isHighlighted?: boolean;
}

export const GrandStaff: React.FC<GrandStaffProps> = ({
  notes,
  keySig,
  splitPointMidi,
  mode,
  scaleData,
  activeMidis = [],
  obsMode = false,
}) => {
  const width = 760;
  const height = mode === 'scale' ? 276 : 254;
  const staffLeft = 36;
  const staffRight = width - 24;
  const lineStroke = obsMode ? '#CBD5E1' : '#334141';
  const clefColor = obsMode ? '#F8FAFC' : '#CBD5E1';

  // Key signature width calculation
  const absFifths = keySig.isChromatic ? 0 : Math.abs(keySig.fifthIndex);
  const keySigStartX = 88;
  const keySigSpacing = 11;
  const contentStartX = keySigStartX + absFifths * keySigSpacing + 22;

  const trebleLines = [30, 32, 34, 36, 38].map((s) => getTrebleY(s));
  const bassLines = [18, 20, 22, 24, 26].map((s) => getBassY(s));

  // Build key signature glyphs
  const keySigGlyphs: React.ReactNode[] = [];
  if (!keySig.isChromatic && keySig.fifthIndex !== 0) {
    const isSharps = keySig.fifthIndex > 0;
    const count = Math.abs(keySig.fifthIndex);
    const tSteps = isSharps ? TREBLE_SHARP_STEPS : TREBLE_FLAT_STEPS;
    const bSteps = isSharps ? BASS_SHARP_STEPS : BASS_FLAT_STEPS;
    const sym: AccidentalType = isSharps ? '#' : 'b';
    const names = isSharps ? SHARP_ORDER : FLAT_ORDER;

    for (let i = 0; i < count; i++) {
      const gx = keySigStartX + i * keySigSpacing;
      keySigGlyphs.push(
        <React.Fragment key={`ks-${names[i]}`}>
          <AccidentalGlyph acc={sym} x={gx} y={getTrebleY(tSteps[i])} color={clefColor} />
          <AccidentalGlyph acc={sym} x={gx} y={getBassY(bSteps[i])} color={clefColor} />
        </React.Fragment>
      );
    }
  }

  // Compute positioned notes
  const positionedNotes: PositionedStaffNote[] = [];

  if (mode === 'chord') {
    const chordCenterX = Math.max(contentStartX + 120, (contentStartX + staffRight) / 2 - 12);

    const buildClefCluster = (clef: 'treble' | 'bass', clusterNotes: AnalyzedNote[]) => {
      if (clusterNotes.length === 0) return;

      const sorted = [...clusterNotes].sort((a, b) => a.midi - b.midi);
      let prevStep: number | null = null;
      let prevShifted = false;

      // First pass: notehead x-offsets for 2nds
      const items = sorted.map((n, idx) => {
        const step = getDiatonicStepFromC0(n.spelling.letter, n.octave);
        const y = clef === 'treble' ? getTrebleY(step) : getBassY(step);
        let shifted = false;
        if (prevStep !== null && step - prevStep <= 1 && !prevShifted) {
          shifted = true;
        }
        prevStep = step;
        prevShifted = shifted;

        const acc = getDisplayedAccidental(n.spelling.letter, n.spelling.accidental, keySig);
        const fill = n.isRoot ? '#22C55E' : '#F8FAFC';

        return {
          key: `chord-${clef}-${n.midi}-${idx}`,
          clef,
          step,
          y,
          cx: chordCenterX + (shifted ? 14 : 0),
          acc,
          accXOffset: -17,
          fill,
          noteText: `${n.spelling.text}${n.octave}`,
          isRoot: n.isRoot,
        };
      });

      // Second pass: pack accidentals cleanly from top to bottom so they never overlap
      const withAcc = items
        .filter((it) => it.acc !== null)
        .sort((a, b) => a.y - b.y);

      const placedAccs: { y: number; col: number }[] = [];
      for (const item of withAcc) {
        let col = 0;
        while (
          placedAccs.some(
            (p) => p.col === col && Math.abs(p.y - item.y) < 19
          )
        ) {
          col++;
        }
        placedAccs.push({ y: item.y, col });
        item.accXOffset = -(17 + col * 13);
      }

      for (const it of items) {
        positionedNotes.push({
          key: it.key,
          clef: it.clef,
          step: it.step,
          y: it.y,
          cx: it.cx,
          acc: it.acc,
          accXOffset: it.accXOffset,
          fill: it.fill,
          stroke: it.isRoot ? '#15803D' : '#0F172A',
        });
      }
    };

    const bassCluster = notes.filter((n) => n.midi < splitPointMidi);
    const trebleCluster = notes.filter((n) => n.midi >= splitPointMidi);
    buildClefCluster('bass', bassCluster);
    buildClefCluster('treble', trebleCluster);
  } else if (mode === 'scale' && scaleData) {
    // Ascending scale layout across the staff
    const allSteps = [
      ...scaleData.degrees.map((d) => ({
        spelling: d.spelling,
        octave: d.octave,
        midi: d.midi,
        formula: d.formulaLabel,
        isRoot: d.isRoot,
      })),
      {
        spelling: scaleData.tonicOctaveEnd.spelling,
        octave: scaleData.tonicOctaveEnd.octave,
        midi: scaleData.tonicOctaveEnd.midi,
        formula: '8',
        isRoot: true,
      },
    ];

    const usableStart = contentStartX + 26;
    const usableEnd = staffRight - 28;
    const count = allSteps.length;
    const stepX = count > 1 ? (usableEnd - usableStart) / (count - 1) : 0;

    // Place all scale notes cleanly on Treble staff (or Bass if low, using splitPoint or middle register)
    // Using Treble staff for ascending scale from C4..C5+ looks cleanest and easiest to read!
    allSteps.forEach((item, idx) => {
      const cx = usableStart + idx * stepX;
      const step = getDiatonicStepFromC0(item.spelling.letter, item.octave);
      // Put in treble if step >= 27 (B3+), else bass
      const clef: 'treble' | 'bass' = item.midi >= 59 ? 'treble' : 'bass';
      const y = clef === 'treble' ? getTrebleY(step) : getBassY(step);
      const acc = item.spelling.accidental === '' ? null : item.spelling.accidental;
      const isLivePlayed = activeMidis.some((m) => ((m % 12) + 12) % 12 === item.spelling.pitchClass);

      positionedNotes.push({
        key: `scale-${idx}-${item.midi}`,
        clef,
        step,
        y,
        cx,
        acc,
        accXOffset: -16,
        fill: item.isRoot ? '#22C55E' : '#38BDF8',
        stroke: isLivePlayed ? '#FFFFFF' : '#050606',
        labelBottom: item.spelling.text,
        labelTop: item.formula,
        isHighlighted: isLivePlayed,
      });
    });
  }

  const activeNoteSummary =
    mode === 'chord' && notes.length > 0
      ? notes.map((n) => `${n.spelling.text}${n.octave}`)
      : [];

  return (
    <div className="w-full min-w-0 select-none overflow-hidden">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        preserveAspectRatio="xMidYMid meet"
        className={`w-full h-auto max-h-[38vh] min-h-[140px] block mx-auto ${
          obsMode ? 'drop-shadow-[0_2px_8px_rgba(0,0,0,0.95)]' : ''
        }`}
        role="img"
        aria-label="Pentagrama doble en tiempo real"
      >
        {/* Left Grand Staff Brace */}
        <path
          d={`M ${staffLeft - 4} 54 C ${staffLeft - 15} 58, ${staffLeft - 11} 120, ${staffLeft - 20} 129 C ${staffLeft - 11} 138, ${staffLeft - 15} 200, ${staffLeft - 4} 204`}
          fill="none"
          stroke={obsMode ? '#F1F5F9' : '#94A3B8'}
          strokeWidth="2.4"
          strokeLinecap="round"
        />

        {/* Vertical connecting barlines */}
        <line
          x1={staffLeft}
          y1={trebleLines[4]}
          x2={staffLeft}
          y2={bassLines[4]}
          stroke={obsMode ? '#E2E8F0' : '#475569'}
          strokeWidth="1.6"
        />
        <line
          x1={staffRight}
          y1={trebleLines[4]}
          x2={staffRight}
          y2={bassLines[4]}
          stroke={obsMode ? '#E2E8F0' : '#475569'}
          strokeWidth="1.6"
        />

        {/* Treble Staff Lines */}
        {trebleLines.map((y, idx) => (
          <line
            key={`tline-${idx}`}
            x1={staffLeft}
            y1={y}
            x2={staffRight}
            y2={y}
            stroke={lineStroke}
            strokeWidth="1.2"
          />
        ))}

        {/* Bass Staff Lines */}
        {bassLines.map((y, idx) => (
          <line
            key={`bline-${idx}`}
            x1={staffLeft}
            y1={y}
            x2={staffRight}
            y2={y}
            stroke={lineStroke}
            strokeWidth="1.2"
          />
        ))}

        {/* Clefs */}
        <TrebleClef x={56} color={clefColor} />
        <BassClef x={58} color={clefColor} />

        {/* Dynamic Key Signature */}
        {keySigGlyphs}

        {/* Ledger Lines */}
        {positionedNotes.map((pn) => (
          <React.Fragment key={`led-${pn.key}`}>
            {renderLedgerLines(pn.step, pn.clef, pn.cx, obsMode ? '#E2E8F0' : '#64748B')}
          </React.Fragment>
        ))}

        {/* Notes & Accidentals */}
        {positionedNotes.map((pn) => (
          <g key={pn.key}>
            {pn.acc && (
              <AccidentalGlyph
                acc={pn.acc}
                x={pn.cx + pn.accXOffset}
                y={pn.y}
                color={pn.fill === '#22C55E' ? '#4ADE80' : pn.fill === '#38BDF8' ? '#7DD3FC' : '#F8FAFC'}
              />
            )}

            {/* Highlight halo when played live in scale view */}
            {pn.isHighlighted && (
              <ellipse
                cx={pn.cx}
                cy={pn.y}
                rx="10.5"
                ry="8"
                transform={`rotate(-18 ${pn.cx} ${pn.y})`}
                fill="none"
                stroke="#FFFFFF"
                strokeWidth="2"
                opacity="0.9"
              />
            )}

            {/* Notehead */}
            <ellipse
              cx={pn.cx}
              cy={pn.y}
              rx="7.4"
              ry="5.2"
              transform={`rotate(-18 ${pn.cx} ${pn.y})`}
              fill={pn.fill}
              stroke={pn.stroke || '#050606'}
              strokeWidth="1.2"
            />

            {/* Scale Labels below staff */}
            {mode === 'scale' && pn.labelBottom && (
              <g>
                <text
                  x={pn.cx}
                  y={236}
                  textAnchor="middle"
                  fill={pn.fill}
                  fontSize="13"
                  fontWeight="600"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {pn.labelBottom}
                </text>
                {pn.labelTop && (
                  <text
                    x={pn.cx}
                    y={255}
                    textAnchor="middle"
                    fill={pn.fill === '#22C55E' ? '#4ADE80' : '#94A3B8'}
                    fontSize="11"
                    fontWeight="500"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {pn.labelTop}
                  </text>
                )}
              </g>
            )}
          </g>
        ))}

        {/* Empty prompt inside staff when no chord is active */}
        {mode === 'chord' && notes.length === 0 && (
          <text
            x={(contentStartX + staffRight) / 2}
            y={132}
            textAnchor="middle"
            fill={obsMode ? '#94A3B8' : '#475569'}
            fontSize="12"
            fontFamily="Inter, sans-serif"
          >
            Toca en tu controlador MIDI, teclado QWERTY o piano inferior
          </text>
        )}
      </svg>

      {/* Clean voiced note readout strip below staff in chord mode */}
      {mode === 'chord' && activeNoteSummary.length > 0 && (
        <div className="mt-1 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs font-mono text-slate-400">
          <span className="text-slate-500">Voces:</span>
          {notes.map((n, idx) => (
            <span
              key={`voice-${n.midi}-${idx}`}
              className={n.isRoot ? 'text-[#22C55E] font-semibold' : 'text-slate-200'}
            >
              {n.spelling.text}
              <sub className="text-[10px] text-slate-500 ml-0.5">{n.octave}</sub>
            </span>
          ))}
        </div>
      )}
    </div>
  );
};
