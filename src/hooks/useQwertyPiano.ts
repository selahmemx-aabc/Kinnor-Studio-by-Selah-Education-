import { useEffect, useRef } from 'react';

// Semitone offsets relative to baseOctave (default C3 = MIDI 48)
// Lower octave (C3–B3): Z S X D C V G B H N J M
// Upper octave (C4–E5): Q 2 W 3 E R 5 T 6 Y 7 U I 9 O 0 P
export const QWERTY_KEY_MAP: Record<string, { offset: number; label: string }> = {
  // Lower octave (0..11)
  KeyZ: { offset: 0, label: 'Z' },
  KeyS: { offset: 1, label: 'S' },
  KeyX: { offset: 2, label: 'X' },
  KeyD: { offset: 3, label: 'D' },
  KeyC: { offset: 4, label: 'C' },
  KeyV: { offset: 5, label: 'V' },
  KeyG: { offset: 6, label: 'G' },
  KeyB: { offset: 7, label: 'B' },
  KeyH: { offset: 8, label: 'H' },
  KeyN: { offset: 9, label: 'N' },
  KeyJ: { offset: 10, label: 'J' },
  KeyM: { offset: 11, label: 'M' },

  // Upper octave (12..28)
  KeyQ: { offset: 12, label: 'Q' },
  Digit2: { offset: 13, label: '2' },
  KeyW: { offset: 14, label: 'W' },
  Digit3: { offset: 15, label: '3' },
  KeyE: { offset: 16, label: 'E' },
  KeyR: { offset: 17, label: 'R' },
  Digit5: { offset: 18, label: '5' },
  KeyT: { offset: 19, label: 'T' },
  Digit6: { offset: 20, label: '6' },
  KeyY: { offset: 21, label: 'Y' },
  Digit7: { offset: 22, label: '7' },
  KeyU: { offset: 23, label: 'U' },
  KeyI: { offset: 24, label: 'I' },
  Digit9: { offset: 25, label: '9' },
  KeyO: { offset: 26, label: 'O' },
  Digit0: { offset: 27, label: '0' },
  KeyP: { offset: 28, label: 'P' },
};

export function getMidiToQwertyLabelMap(baseOctave: number): Record<number, string> {
  const baseMidi = (baseOctave + 1) * 12;
  const map: Record<number, string> = {};
  for (const entry of Object.values(QWERTY_KEY_MAP)) {
    map[baseMidi + entry.offset] = entry.label;
  }
  return map;
}

interface UseQwertyPianoOptions {
  enabled: boolean;
  baseOctave: number;
  onNoteOn: (midi: number, velocity: number) => void;
  onNoteOff: (midi: number) => void;
  onSustainChange: (isPressed: boolean) => void;
}

export function useQwertyPiano({
  enabled,
  baseOctave,
  onNoteOn,
  onNoteOff,
  onSustainChange,
}: UseQwertyPianoOptions) {
  // Store active code -> exact midi played so changing octave while holding doesn't stick notes
  const pressedCodesRef = useRef<Map<string, number>>(new Map());
  const callbacksRef = useRef({ onNoteOn, onNoteOff, onSustainChange });
  callbacksRef.current = { onNoteOn, onNoteOff, onSustainChange };

  const baseOctaveRef = useRef(baseOctave);
  baseOctaveRef.current = baseOctave;

  useEffect(() => {
    const releaseAllQwerty = () => {
      pressedCodesRef.current.forEach((midi) => {
        callbacksRef.current.onNoteOff(midi);
      });
      pressedCodesRef.current.clear();
    };

    if (!enabled) {
      releaseAllQwerty();
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      // Allow Space sustain even if a button was previously focused, preventing accidental button clicks
      if (e.code === 'Space') {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag !== 'INPUT' && tag !== 'TEXTAREA') {
          e.preventDefault();
          e.stopPropagation();
          if (document.activeElement instanceof HTMLElement && tag === 'BUTTON') {
            document.activeElement.blur();
          }
          if (!e.repeat) {
            callbacksRef.current.onSustainChange(true);
          }
        }
        return;
      }

      if (!enabled) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.repeat) return;

      const targetTag = (e.target as HTMLElement | null)?.tagName;
      if (targetTag === 'INPUT' || targetTag === 'TEXTAREA' || targetTag === 'SELECT') {
        return;
      }

      const mapping = QWERTY_KEY_MAP[e.code];
      if (!mapping) return;

      e.preventDefault();
      const baseMidi = (baseOctaveRef.current + 1) * 12;
      const midi = baseMidi + mapping.offset;
      if (midi >= 21 && midi <= 108) {
        pressedCodesRef.current.set(e.code, midi);
        callbacksRef.current.onNoteOn(midi, 0.8);
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag !== 'INPUT' && tag !== 'TEXTAREA') {
          e.preventDefault();
          callbacksRef.current.onSustainChange(false);
        }
        return;
      }

      const playedMidi = pressedCodesRef.current.get(e.code);
      if (playedMidi !== undefined) {
        pressedCodesRef.current.delete(e.code);
        callbacksRef.current.onNoteOff(playedMidi);
      }
    };

    const handleBlur = () => {
      releaseAllQwerty();
      callbacksRef.current.onSustainChange(false);
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleBlur);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleBlur);
      releaseAllQwerty();
    };
  }, [enabled]);
}
