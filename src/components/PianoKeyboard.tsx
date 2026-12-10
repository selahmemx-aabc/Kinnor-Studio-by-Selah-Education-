import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnalyzedNote } from '../music/chordDetector';
import { KeySignatureOption, SpelledScaleDegree, spellPitchClassFallback } from '../music/theory';

interface PianoKeyboardProps {
  startMidi?: number; // Default 36 (C2)
  endMidi?: number; // Default 84 (C6)
  compactMode?: boolean; // True in "Escalas y Modos": centered max-w-2xl ~2-octave keyboard
  activeMidis: number[];
  analyzedNotes: AnalyzedNote[];
  keySig: KeySignatureOption;
  splitPointMidi: number;
  qwertyEnabled: boolean;
  qwertyOctave?: number;
  qwertyLabels: Record<number, string>;
  // For Escalas y Modos: 1-octave illumination from root midi to root+12
  scaleHighlightRange?: {
    startMidi: number;
    endMidi: number;
    degrees: SpelledScaleDegree[];
  } | null;
  obsMode?: boolean;
  onPressMidi: (midi: number) => void;
  onReleaseMidi: (midi: number) => void;
}

const BLACK_SEMITONES = new Set([1, 3, 6, 8, 10]);
const COMPACT_WHITE_ANCHORS = [36, 41, 48, 53, 60, 65, 72, 77, 84, 89]; // C & F boundaries

interface KeyDef {
  midi: number;
  pc: number;
  isBlack: boolean;
  whiteIndex: number;
}

function snapDownToWhiteC(midi: number): number {
  const octaveBase = Math.floor(midi / 12) * 12;
  return octaveBase;
}

function snapUpToWhiteC(midi: number): number {
  const octaveBase = Math.floor(midi / 12) * 12;
  return midi === octaveBase ? octaveBase : octaveBase + 12;
}

export const PianoKeyboard: React.FC<PianoKeyboardProps> = ({
  startMidi = 36, // C2
  endMidi = 84, // C6
  compactMode = false,
  activeMidis,
  analyzedNotes,
  keySig,
  splitPointMidi,
  qwertyEnabled,
  qwertyOctave = 3,
  qwertyLabels,
  scaleHighlightRange,
  obsMode = false,
  onPressMidi,
  onReleaseMidi,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const pointerPressedMidiRef = useRef<Map<number, number>>(new Map());
  const [containerWidth, setContainerWidth] = useState<number>(compactMode ? 672 : 1160);

  // Track real-time container width with ResizeObserver
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateWidth = () => {
      const w = el.clientWidth;
      if (w > 0) {
        setContainerWidth(w);
      }
    };

    updateWidth();

    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver((entries) => {
        for (const entry of entries) {
          const w = entry.contentRect.width;
          if (w > 0) {
            setContainerWidth(w);
          }
        }
      });
      observer.observe(el);
      return () => observer.disconnect();
    }

    window.addEventListener('resize', updateWidth);
    return () => window.removeEventListener('resize', updateWidth);
  }, []);

  // Determine adaptive visible octave range based on available width & mode
  const { visibleStartMidi, visibleEndMidi, whiteKeyWidth } = useMemo(() => {
    let vStart = startMidi;
    let vEnd = endMidi;

    if (compactMode && scaleHighlightRange) {
      const sStart = scaleHighlightRange.startMidi;
      const sEnd = scaleHighlightRange.endMidi;
      const center = (sStart + sEnd) / 2;

      if (containerWidth < 360) {
        // Ultra-narrow fallback: frame the exact 1-octave scale on white-key boundaries
        let s = sStart;
        let e = sEnd;
        if (BLACK_SEMITONES.has(((s % 12) + 12) % 12)) s -= 1;
        if (BLACK_SEMITONES.has(((e % 12) + 12) % 12)) e += 1;
        vStart = s;
        vEnd = e;
      } else {
        // Compact ~2-octave range (24 semitones) centered cleanly around the active scale
        const idealStart = center - 12;
        const validAnchors = COMPACT_WHITE_ANCHORS.filter(
          (a) => a <= sStart && a + 24 >= sEnd
        );
        const bestAnchor =
          validAnchors.length > 0
            ? validAnchors.reduce((best, curr) =>
                Math.abs(curr - idealStart) < Math.abs(best - idealStart) ? curr : best
              )
            : snapDownToWhiteC(sStart);
        vStart = bestAnchor;
        vEnd = bestAnchor + 24;
      }
    } else {
      // Extended chord/progression mode: responsive octave range
      let targetOctaves = 4;
      if (containerWidth < 380) {
        targetOctaves = 1;
      } else if (containerWidth < 620) {
        targetOctaves = 2;
      } else if (containerWidth < 900) {
        targetOctaves = 3;
      } else {
        targetOctaves = 4;
      }

      let centerMidi = 60;
      if (activeMidis.length > 0) {
        const minA = Math.min(...activeMidis);
        const maxA = Math.max(...activeMidis);
        centerMidi = Math.round((minA + maxA) / 2);
      } else if (qwertyEnabled) {
        centerMidi = (qwertyOctave + 2) * 12;
      }

      if (targetOctaves === 4) {
        vStart = startMidi;
        vEnd = endMidi;
      } else {
        const spanSemitones = targetOctaves * 12;
        const halfSpan = Math.floor(spanSemitones / 2);
        let candidateStart = snapDownToWhiteC(centerMidi - halfSpan);
        let candidateEnd = candidateStart + spanSemitones;

        if (candidateStart < startMidi) {
          candidateStart = startMidi;
          candidateEnd = Math.min(endMidi, candidateStart + spanSemitones);
        }
        if (candidateEnd > endMidi) {
          candidateEnd = endMidi;
          candidateStart = Math.max(startMidi, candidateEnd - spanSemitones);
        }

        vStart = candidateStart;
        vEnd = candidateEnd;
      }
    }

    let whites = 0;
    for (let m = vStart; m <= vEnd; m++) {
      if (!BLACK_SEMITONES.has(((m % 12) + 12) % 12)) whites++;
    }

    return {
      visibleStartMidi: vStart,
      visibleEndMidi: vEnd,
      whiteKeyWidth: whites > 0 ? containerWidth / whites : 36,
    };
  }, [
    compactMode,
    containerWidth,
    startMidi,
    endMidi,
    activeMidis,
    scaleHighlightRange,
    qwertyEnabled,
    qwertyOctave,
  ]);

  const { whiteKeys, blackKeys, totalWhite } = useMemo(() => {
    const whites: KeyDef[] = [];
    const blacks: KeyDef[] = [];
    let whiteCounter = 0;

    for (let m = visibleStartMidi; m <= visibleEndMidi; m++) {
      const pc = ((m % 12) + 12) % 12;
      const isBlack = BLACK_SEMITONES.has(pc);
      if (!isBlack) {
        whites.push({ midi: m, pc, isBlack: false, whiteIndex: whiteCounter });
        whiteCounter++;
      } else {
        blacks.push({ midi: m, pc, isBlack: true, whiteIndex: whiteCounter - 1 });
      }
    }
    return { whiteKeys: whites, blackKeys: blacks, totalWhite: whiteCounter };
  }, [visibleStartMidi, visibleEndMidi]);

  const activeSet = useMemo(() => new Set(activeMidis), [activeMidis]);

  const analyzedByMidi = useMemo(() => {
    const map = new Map<number, AnalyzedNote>();
    for (const n of analyzedNotes) {
      map.set(n.midi, n);
    }
    return map;
  }, [analyzedNotes]);

  const scaleInfoByMidi = useMemo(() => {
    const map = new Map<number, { isRoot: boolean; formula: string; noteName: string }>();
    if (!scaleHighlightRange) return map;

    const { startMidi: sMin, endMidi: sMax, degrees } = scaleHighlightRange;
    for (let m = sMin; m <= sMax; m++) {
      const pc = ((m % 12) + 12) % 12;
      const match = degrees.find((d) => d.spelling.pitchClass === pc);
      if (match) {
        const isOctaveTop = m === sMax;
        map.set(m, {
          isRoot: match.isRoot || isOctaveTop,
          formula: isOctaveTop ? '8' : match.formulaLabel,
          noteName: match.spelling.text,
        });
      }
    }
    return map;
  }, [scaleHighlightRange]);

  const getNoteDisplayName = (midi: number): string => {
    const analyzed = analyzedByMidi.get(midi);
    if (analyzed) return analyzed.spelling.text;
    const scaled = scaleInfoByMidi.get(midi);
    if (scaled) return scaled.noteName;
    if (!keySig.isChromatic) {
      return keySig.pcMap[((midi % 12) + 12) % 12].text;
    }
    return spellPitchClassFallback(((midi % 12) + 12) % 12, true).text;
  };

  // Split point line position only if splitPointMidi falls inside visible range and not in compactMode
  const showSplitLine =
    !compactMode &&
    splitPointMidi >= visibleStartMidi &&
    splitPointMidi <= visibleEndMidi;
  const splitWhiteKey = showSplitLine
    ? whiteKeys.find((k) => k.midi >= splitPointMidi)
    : undefined;
  const splitPercent = splitWhiteKey ? (splitWhiteKey.whiteIndex / totalWhite) * 100 : null;

  const handlePointerDown = (e: React.PointerEvent, midi: number) => {
    e.preventDefault();
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    pointerPressedMidiRef.current.set(e.pointerId, midi);
    onPressMidi(midi);
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    const midi = pointerPressedMidiRef.current.get(e.pointerId);
    if (midi !== undefined) {
      pointerPressedMidiRef.current.delete(e.pointerId);
      onReleaseMidi(midi);
    }
  };

  const splitNoteLabel = (() => {
    const oct = Math.floor(splitPointMidi / 12) - 1;
    const pc = ((splitPointMidi % 12) + 12) % 12;
    return `${spellPitchClassFallback(pc, true).text}${oct}`;
  })();

  // Proportional height from container width
  const isCompactKey = whiteKeyWidth < 26;
  const keyboardHeightPx = compactMode
    ? Math.round(Math.max(122, Math.min(168, whiteKeyWidth * 3.8)))
    : Math.round(Math.max(114, Math.min(176, whiteKeyWidth * 4.4)));

  const compactCardClass = compactMode
    ? obsMode
      ? 'w-full max-w-2xl mx-auto rounded-xl p-3 sm:p-4 bg-transparent border border-white/15 backdrop-blur-[2px] drop-shadow-[0_4px_16px_rgba(0,0,0,0.95)]'
      : 'w-full max-w-2xl mx-auto rounded-xl p-3 sm:p-4 bg-[#0F1212] border border-[#1E2424]'
    : 'w-full max-w-[1160px] mx-auto';

  return (
    <div className="w-full min-w-0 flex flex-col items-center select-none">
      <div className={compactCardClass}>
        {/* Compact Mode Legend Header */}
        {compactMode && (
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3 text-xs text-slate-400">
            <span className="font-medium text-slate-200">
              Teclado de Escala (1 Octava)
            </span>
            <div className="flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#22C55E]" />
                <span>Tónica (R)</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#38BDF8]" />
                <span>Grados</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#22C55E] ring-2 ring-white/90" />
                <span>En vivo</span>
              </span>
            </div>
          </div>
        )}

        {/* Centered Responsive Keyboard Container */}
        <div
          ref={containerRef}
          className={`relative w-full mx-auto overflow-hidden ${
            compactMode ? '' : 'pt-4'
          } ${obsMode && !compactMode ? 'drop-shadow-[0_6px_18px_rgba(0,0,0,0.95)]' : ''}`}
        >
          {/* Split Point Indicator Marker (Chord/Harmony mode only) */}
          {splitPercent !== null && (
            <div
              className="pointer-events-none absolute top-0 bottom-0 z-30 flex flex-col items-center"
              style={{ left: `${splitPercent}%`, transform: 'translateX(-50%)' }}
            >
              <span className="px-1.5 py-0.5 text-[10px] font-mono font-semibold text-[#38BDF8] bg-[#050606]/90 border border-[#1E2424] rounded whitespace-nowrap">
                Corte {splitNoteLabel}
              </span>
              <div className="w-[1.5px] flex-1 bg-[#38BDF8]/65" />
            </div>
          )}

          {/* White Keys Row */}
          <div
            style={{ height: `${keyboardHeightPx}px` }}
            className={`relative flex w-full overflow-hidden ${
              compactMode ? 'rounded-lg' : 'rounded-b-xl'
            } ${
              obsMode
                ? 'border border-white/25 bg-transparent'
                : 'border border-[#1E2424] bg-[#0B0D0D] shadow-2xl'
            }`}
          >
            {whiteKeys.map((wk) => {
              const isActive = activeSet.has(wk.midi);
              const scaleInfo = scaleInfoByMidi.get(wk.midi);
              const qwertyChar = qwertyEnabled ? qwertyLabels[wk.midi] : undefined;
              const noteText = getNoteDisplayName(wk.midi);
              const octaveNum = Math.floor(wk.midi / 12) - 1;

              let bgStyle = 'bg-[#E2E8F0] hover:bg-[#F1F5F9] text-slate-900';
              if (isActive) {
                bgStyle =
                  'bg-[#22C55E] text-[#041208] ring-2 ring-inset ring-white/90 shadow-[inset_0_0_14px_rgba(0,0,0,0.2)]';
              } else if (scaleInfo) {
                bgStyle = scaleInfo.isRoot
                  ? 'bg-[#22C55E]/85 text-[#041208]'
                  : 'bg-[#38BDF8]/80 text-[#04131D]';
              }

              return (
                <button
                  key={wk.midi}
                  type="button"
                  aria-label={`Tecla ${noteText}${octaveNum}`}
                  onPointerDown={(e) => handlePointerDown(e, wk.midi)}
                  onPointerUp={handlePointerUp}
                  onPointerCancel={handlePointerUp}
                  className={`relative flex-1 min-w-0 h-full border-r border-slate-400/70 last:border-r-0 flex flex-col justify-end items-center pb-1.5 sm:pb-2 transition-colors duration-75 cursor-pointer touch-none focus:outline-none ${bgStyle}`}
                >
                  {/* C octave marker when idle */}
                  {wk.pc === 0 && !isActive && !scaleInfo && (
                    <span
                      className={`font-mono font-medium text-slate-500 mb-0.5 leading-none ${
                        isCompactKey ? 'text-[8px]' : 'text-[10px]'
                      }`}
                    >
                      C{octaveNum}
                    </span>
                  )}

                  {/* Scale degree label */}
                  {!isActive && scaleInfo && (
                    <>
                      <span
                        className={`font-mono font-bold leading-tight ${
                          isCompactKey ? 'text-[9px]' : 'text-[11px]'
                        }`}
                      >
                        {scaleInfo.noteName}
                      </span>
                      {!isCompactKey && (
                        <span className="text-[9px] font-mono opacity-85 leading-none mt-0.5">
                          {scaleInfo.formula}
                        </span>
                      )}
                    </>
                  )}

                  {/* Active pressed note exact spelling */}
                  {isActive && (
                    <span
                      className={`font-mono font-bold leading-tight ${
                        isCompactKey ? 'text-[9px]' : 'text-[11px]'
                      }`}
                    >
                      {noteText}
                    </span>
                  )}

                  {/* Discrete QWERTY key hint at bottom */}
                  {qwertyChar && !isCompactKey && (
                    <span
                      className={`mt-1 text-[10px] font-mono font-semibold leading-none ${
                        isActive || scaleInfo ? 'text-black/75' : 'text-slate-500'
                      }`}
                    >
                      {qwertyChar}
                    </span>
                  )}
                </button>
              );
            })}

            {/* Black Keys Overlay */}
            {blackKeys.map((bk) => {
              const isActive = activeSet.has(bk.midi);
              const scaleInfo = scaleInfoByMidi.get(bk.midi);
              const qwertyChar = qwertyEnabled ? qwertyLabels[bk.midi] : undefined;
              const noteText = getNoteDisplayName(bk.midi);

              const whiteWidthPct = 100 / totalWhite;
              const blackWidthPct = whiteWidthPct * 0.64;
              const leftPct = (bk.whiteIndex + 1) * whiteWidthPct - blackWidthPct / 2;

              let bgStyle =
                'bg-[#111313] hover:bg-[#1C2121] text-slate-200 border border-[#2A3232]';
              if (isActive) {
                bgStyle =
                  'bg-[#22C55E] text-[#041208] border border-white ring-1 ring-inset ring-white/90 shadow-[0_0_14px_rgba(34,197,94,0.6)]';
              } else if (scaleInfo) {
                bgStyle = scaleInfo.isRoot
                  ? 'bg-[#22C55E] text-[#041208] border border-[#4ADE80]'
                  : 'bg-[#38BDF8] text-[#04131D] border border-[#7DD3FC]';
              }

              return (
                <button
                  key={bk.midi}
                  type="button"
                  aria-label={`Tecla ${noteText}`}
                  onPointerDown={(e) => handlePointerDown(e, bk.midi)}
                  onPointerUp={handlePointerUp}
                  onPointerCancel={handlePointerUp}
                  style={{
                    left: `${leftPct}%`,
                    width: `${blackWidthPct}%`,
                  }}
                  className={`absolute top-0 z-20 h-[62%] rounded-b-lg flex flex-col justify-end items-center pb-1 sm:pb-1.5 transition-colors duration-75 cursor-pointer touch-none shadow-lg focus:outline-none ${bgStyle}`}
                >
                  {isActive && (
                    <span
                      className={`font-mono font-bold leading-none mb-0.5 ${
                        isCompactKey ? 'text-[8px]' : 'text-[10px]'
                      }`}
                    >
                      {noteText}
                    </span>
                  )}
                  {!isActive && scaleInfo && (
                    <>
                      <span
                        className={`font-mono font-bold leading-none ${
                          isCompactKey ? 'text-[7px]' : 'text-[9px]'
                        }`}
                      >
                        {scaleInfo.noteName}
                      </span>
                      {!isCompactKey && (
                        <span className="text-[8px] font-mono opacity-85 leading-none mt-0.5">
                          {scaleInfo.formula}
                        </span>
                      )}
                    </>
                  )}
                  {qwertyChar && !isCompactKey && (
                    <span
                      className={`mt-1 text-[9px] font-mono font-semibold leading-none ${
                        isActive || scaleInfo ? 'text-black/75' : 'text-slate-400'
                      }`}
                    >
                      {qwertyChar}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
