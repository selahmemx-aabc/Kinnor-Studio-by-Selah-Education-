import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Eye,
  EyeOff,
  Keyboard,
  Maximize2,
  Minimize2,
  Music2,
  Pause,
  Play,
  Trash2,
  Usb,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { AudioOutputDevice, synthEngine } from './audio/synthEngine';
import { GrandStaff } from './components/GrandStaff';
import { PianoKeyboard } from './components/PianoKeyboard';
import { ScalesView } from './components/ScalesView';
import { getMidiToQwertyLabelMap, useQwertyPiano } from './hooks/useQwertyPiano';
import { useMidi } from './midi/useMidi';
import { analyzePlayedNotes } from './music/chordDetector';
import {
  KEY_SIGNATURES,
  SCALES,
  buildSpelledScale,
  midiToOctaveForSpelling,
} from './music/theory';

type AppTab = 'harmony' | 'scales';

interface HistoryChord {
  id: string;
  symbol: string;
  romanNumeral: string;
  midis: number[];
}

const SPLIT_POINT_OPTIONS = [
  { midi: 48, label: 'C3' },
  { midi: 53, label: 'F3' },
  { midi: 55, label: 'G3' },
  { midi: 60, label: 'C4 (Central)' },
  { midi: 65, label: 'F4' },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>('harmony');

  // Music theory state
  const [selectedKeyId, setSelectedKeyId] = useState<string>('chromatic');
  const [splitPointMidi, setSplitPointMidi] = useState<number>(60); // C4

  // Scales & Modes state
  const [scaleTonic, setScaleTonic] = useState<string>('F');
  const [scaleId, setScaleId] = useState<string>('lydian');

  // Modular visibility & OBS / Zen modes
  const [showStaff, setShowStaff] = useState<boolean>(true);
  const [showChordPanel, setShowChordPanel] = useState<boolean>(true);
  const [showKeyboard, setShowKeyboard] = useState<boolean>(true);
  const [obsMode, setObsMode] = useState<boolean>(false);
  const [zenMode, setZenMode] = useState<boolean>(false);

  // Input / Audio controls
  const [qwertyEnabled, setQwertyEnabled] = useState<boolean>(true);
  const [qwertyOctave, setQwertyOctave] = useState<number>(3); // C3..E5
  const [audioMuted, setAudioMuted] = useState<boolean>(false);
  const [outputDevices, setOutputDevices] = useState<AudioOutputDevice[]>([
    { deviceId: '', label: 'Predeterminado del sistema (Baja latencia)' },
  ]);
  const [selectedOutputId, setSelectedOutputId] = useState<string>('');
  const supportsSink = useMemo(() => synthEngine.supportsSinkSelection(), []);

  // Real-time note & sustain state
  const physicalActiveRef = useRef<Set<number>>(new Set());
  const sustainedRef = useRef<Set<number>>(new Set());
  const [heldMidis, setHeldMidis] = useState<number[]>([]);
  const [holdLatched, setHoldLatched] = useState<boolean>(false);
  const [pedalPressed, setPedalPressed] = useState<boolean>(false);

  const holdLatchedRef = useRef(holdLatched);
  holdLatchedRef.current = holdLatched;
  const pedalPressedRef = useRef(pedalPressed);
  pedalPressedRef.current = pedalPressed;

  // Progression history (max 8)
  const [history, setHistory] = useState<HistoryChord[]>([]);
  const [copiedProgression, setCopiedProgression] = useState<boolean>(false);
  const lastRecordedKeyRef = useRef<string>('');

  // Sync OBS transparent class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (obsMode) {
      root.classList.add('obs-transparent');
    } else {
      root.classList.remove('obs-transparent');
    }
    return () => {
      root.classList.remove('obs-transparent');
    };
  }, [obsMode]);

  // Enumerate audio output devices
  const refreshAudioOutputs = useCallback(async () => {
    const list = await synthEngine.getOutputDevices();
    setOutputDevices(list);
  }, []);

  useEffect(() => {
    refreshAudioOutputs();
    if (navigator.mediaDevices?.addEventListener) {
      navigator.mediaDevices.addEventListener('devicechange', refreshAudioOutputs);
      return () => {
        navigator.mediaDevices.removeEventListener('devicechange', refreshAudioOutputs);
      };
    }
  }, [refreshAudioOutputs]);

  const syncDisplayedMidis = useCallback(() => {
    const combined = new Set<number>([
      ...physicalActiveRef.current,
      ...sustainedRef.current,
    ]);
    setHeldMidis(Array.from(combined).sort((a, b) => a - b));
  }, []);

  const handleNoteOn = useCallback(
    (midi: number, velocity = 0.8) => {
      physicalActiveRef.current.add(midi);
      sustainedRef.current.add(midi);
      synthEngine.noteOn(midi, velocity);
      syncDisplayedMidis();
    },
    [syncDisplayedMidis]
  );

  const handleNoteOff = useCallback(
    (midi: number) => {
      physicalActiveRef.current.delete(midi);
      const keepSustained = holdLatchedRef.current || pedalPressedRef.current;
      if (!keepSustained) {
        sustainedRef.current.delete(midi);
        synthEngine.noteOff(midi);
      }
      syncDisplayedMidis();
    },
    [syncDisplayedMidis]
  );

  const releaseUnsustainedNotes = useCallback(() => {
    for (const midi of Array.from(sustainedRef.current)) {
      if (!physicalActiveRef.current.has(midi)) {
        sustainedRef.current.delete(midi);
        synthEngine.noteOff(midi);
      }
    }
    syncDisplayedMidis();
  }, [syncDisplayedMidis]);

  const handleSustainChange = useCallback(
    (isDown: boolean) => {
      pedalPressedRef.current = isDown;
      setPedalPressed(isDown);
      if (!isDown && !holdLatchedRef.current) {
        releaseUnsustainedNotes();
      }
    },
    [releaseUnsustainedNotes]
  );

  const toggleHoldLatched = useCallback(() => {
    setHoldLatched((prev) => {
      const next = !prev;
      holdLatchedRef.current = next;
      if (!next && !pedalPressedRef.current) {
        releaseUnsustainedNotes();
      }
      return next;
    });
  }, [releaseUnsustainedNotes]);

  const clearHeldNotes = useCallback(() => {
    holdLatchedRef.current = false;
    setHoldLatched(false);
    physicalActiveRef.current.clear();
    sustainedRef.current.clear();
    synthEngine.allNotesOff();
    setHeldMidis([]);
  }, []);

  // MIDI & QWERTY Hooks
  const midi = useMidi({
    onNoteOn: handleNoteOn,
    onNoteOff: handleNoteOff,
    onSustainChange: handleSustainChange,
  });

  useQwertyPiano({
    enabled: qwertyEnabled,
    baseOctave: qwertyOctave,
    onNoteOn: handleNoteOn,
    onNoteOff: handleNoteOff,
    onSustainChange: handleSustainChange,
  });

  const qwertyLabels = useMemo(
    () => getMidiToQwertyLabelMap(qwertyOctave),
    [qwertyOctave]
  );

  const activeKeySig = useMemo(
    () => KEY_SIGNATURES.find((k) => k.id === selectedKeyId) ?? KEY_SIGNATURES[0],
    [selectedKeyId]
  );

  // Harmonic analysis
  const analysis = useMemo(
    () => analyzePlayedNotes(heldMidis, activeKeySig),
    [heldMidis, activeKeySig]
  );

  // Record detected chords (2+ distinct notes / real chords) into progression history
  useEffect(() => {
    if (activeTab !== 'harmony') return;
    if (analysis.isEmpty || analysis.isSingleNote || heldMidis.length < 3) return;
    const signature = `${analysis.symbol}|${heldMidis.join(',')}`;
    if (lastRecordedKeyRef.current === signature) return;

    // Small debounce so arpeggiated chord hits settle cleanly on the full voicing
    const timer = window.setTimeout(() => {
      lastRecordedKeyRef.current = signature;
      setHistory((prev) => {
        if (prev.length > 0 && prev[prev.length - 1].symbol === analysis.symbol) {
          // Update voicing of same chord in place
          const updated = [...prev];
          updated[updated.length - 1] = {
            ...updated[updated.length - 1],
            midis: [...heldMidis],
            romanNumeral: analysis.romanNumeral,
          };
          return updated;
        }
        const entry: HistoryChord = {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          symbol: analysis.symbol,
          romanNumeral: analysis.romanNumeral,
          midis: [...heldMidis],
        };
        return [...prev.slice(-7), entry];
      });
    }, 140);

    return () => window.clearTimeout(timer);
  }, [activeTab, analysis.isEmpty, analysis.isSingleNote, analysis.symbol, analysis.romanNumeral, heldMidis]);

  // Scale calculations for Escalas y Modos tab
  const selectedScaleObj = useMemo(
    () => SCALES.find((s) => s.id === scaleId) ?? SCALES[0],
    [scaleId]
  );

  const builtScale = useMemo(
    () => buildSpelledScale(scaleTonic, selectedScaleObj, 4),
    [scaleTonic, selectedScaleObj]
  );

  // For piano 1-octave scale highlight, anchor starting in octave 3 or 4 cleanly centered on keyboard (C3..B3 or C4..B4)
  // Using C4 (MIDI 60) upward so root..octave sits right in the middle of the 49-key C2..C6 piano!
  const scalePianoStartMidi = useMemo(() => {
    const pc = builtScale.tonic.pitchClass;
    return 60 + pc; // C4 (60) .. B4 (71) -> octave ends at C5..B5 (72..83), completely inside C2..C6!
  }, [builtScale.tonic.pitchClass]);

  const scaleStaffData = useMemo(() => {
    const endMidi = builtScale.degrees[0].midi + 12;
    const endSpelling = builtScale.tonic;
    const endOctave = midiToOctaveForSpelling(endMidi, endSpelling);
    return {
      degrees: builtScale.degrees,
      tonicOctaveEnd: {
        spelling: endSpelling,
        octave: endOctave,
        midi: endMidi,
      },
    };
  }, [builtScale]);

  const handleRecallHistoryChord = (item: HistoryChord) => {
    // Freeze & display clicked chord on Grand Staff + Keyboard
    synthEngine.allNotesOff();
    physicalActiveRef.current.clear();
    sustainedRef.current = new Set(item.midis);
    holdLatchedRef.current = true;
    setHoldLatched(true);
    setHeldMidis([...item.midis]);
    if (!audioMuted) {
      item.midis.forEach((m) => {
        synthEngine.noteOn(m, 0.65);
        window.setTimeout(() => synthEngine.noteOff(m), 520);
      });
    }
  };

  const handleCopyProgression = async () => {
    if (history.length === 0) return;
    const text = history.map((h) => h.symbol).join(' → ');
    try {
      await navigator.clipboard.writeText(text);
      setCopiedProgression(true);
      window.setTimeout(() => setCopiedProgression(false), 1800);
    } catch {
      // Fallback ignored if clipboard blocked
    }
  };

  const handleToggleAudioMute = () => {
    const next = !audioMuted;
    setAudioMuted(next);
    synthEngine.setMuted(next);
  };

  const handleSelectAudioOutput = async (deviceId: string) => {
    setSelectedOutputId(deviceId);
    await synthEngine.setOutputDevice(deviceId);
  };

  const handlePlayScalePreview = () => {
    const notes = [
      ...builtScale.degrees.map((d) => d.midi),
      builtScale.degrees[0].midi + 12,
    ];
    if (audioMuted) {
      setAudioMuted(false);
      synthEngine.setMuted(false);
    }
    synthEngine.playScalePreview(notes);
  };

  const isHoldActive = holdLatched || pedalPressed;

  // Card styling switches smoothly between Selah Studio Dark and OBS Transparent
  const panelSurfaceClass = obsMode
    ? 'bg-transparent border border-white/15 backdrop-blur-[2px] drop-shadow-[0_2px_10px_rgba(0,0,0,0.95)] rounded-xl'
    : 'bg-[#0F1212] border border-[#1E2424] rounded-xl';

  return (
    <div
      className={`min-h-[100dvh] w-full max-w-[100vw] overflow-x-hidden flex flex-col transition-colors duration-200 ${
        obsMode ? 'bg-transparent text-white' : 'bg-[#050606] text-slate-100'
      }`}
    >
      {/* Floating Restore Button in Zen Mode */}
      {zenMode && (
        <button
          type="button"
          onClick={() => setZenMode(false)}
          className="fixed top-3 right-3 z-50 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#0F1212]/90 border border-[#1E2424] text-slate-200 hover:border-[#22C55E] hover:text-white shadow-lg transition-colors cursor-pointer"
        >
          <Maximize2 className="w-3.5 h-3.5 text-[#22C55E]" />
          <span>Restaurar barra</span>
        </button>
      )}

      {/* Top Studio Header & Control Toolbar */}
      {!zenMode && (
        <header
          className={`w-full border-b transition-colors ${
            obsMode
              ? 'bg-[#050606]/75 border-white/15 backdrop-blur-md'
              : 'bg-[#0A0C0C] border-[#1E2424]'
          }`}
        >
          <div className="max-w-[1400px] mx-auto px-4 py-2.5 flex flex-col gap-2.5">
            {/* Row 1: Brand Lockup, Main Mode Tabs, OBS & Zen Mode */}
            <div className="flex flex-wrap items-center justify-between gap-4">
              {/* Brand Identity */}
              <div className="flex items-center gap-3 shrink-0">
                <img
                  src="/assets/aistudio/kinnor-logo-512_055e5bce.png"
                  alt="Kinnor Studio"
                  className="h-10 w-10 object-contain shrink-0"
                />
                <div className="flex items-baseline gap-2 whitespace-nowrap">
                  <h1 className="text-lg font-bold tracking-tight text-slate-50">
                    Kinnor Studio
                  </h1>
                  <span className="text-xs font-medium text-slate-400">
                    by Selah Education
                  </span>
                </div>
              </div>

              {/* Navigation Tabs */}
              <nav
                className="flex items-center gap-1 p-1 rounded-lg bg-[#050606] border border-[#1E2424]"
                aria-label="Vistas principales"
              >
                <button
                  type="button"
                  onClick={() => setActiveTab('harmony')}
                  className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    activeTab === 'harmony'
                      ? 'bg-[#22C55E] text-[#041208]'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  Análisis Armónico
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('scales')}
                  className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    activeTab === 'scales'
                      ? 'bg-[#38BDF8] text-[#04131D]'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  Escalas y Modos
                </button>
              </nav>

              {/* Modular Visibility + OBS + Zen Controls */}
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setShowStaff((v) => !v)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap cursor-pointer ${
                    showStaff
                      ? 'bg-[#0F1212] border-[#2A3333] text-slate-100'
                      : 'bg-transparent border-[#1E2424] text-slate-500 hover:text-slate-300'
                  }`}
                  title="Mostrar u ocultar pentagrama"
                >
                  {showStaff ? <Eye className="w-3.5 h-3.5 text-[#38BDF8]" /> : <EyeOff className="w-3.5 h-3.5" />}
                  <span>Pentagrama</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowChordPanel((v) => !v)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap cursor-pointer ${
                    showChordPanel
                      ? 'bg-[#0F1212] border-[#2A3333] text-slate-100'
                      : 'bg-transparent border-[#1E2424] text-slate-500 hover:text-slate-300'
                  }`}
                  title="Mostrar u ocultar cifrado y análisis"
                >
                  {showChordPanel ? <Eye className="w-3.5 h-3.5 text-[#38BDF8]" /> : <EyeOff className="w-3.5 h-3.5" />}
                  <span>Cifrado</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowKeyboard((v) => !v)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap cursor-pointer ${
                    showKeyboard
                      ? 'bg-[#0F1212] border-[#2A3333] text-slate-100'
                      : 'bg-transparent border-[#1E2424] text-slate-500 hover:text-slate-300'
                  }`}
                  title="Mostrar u ocultar teclado virtual"
                >
                  {showKeyboard ? <Eye className="w-3.5 h-3.5 text-[#38BDF8]" /> : <EyeOff className="w-3.5 h-3.5" />}
                  <span>Teclado</span>
                </button>

                <button
                  type="button"
                  onClick={() => setObsMode((v) => !v)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap cursor-pointer ${
                    obsMode
                      ? 'bg-[#38BDF8]/20 border-[#38BDF8] text-[#38BDF8]'
                      : 'bg-[#0F1212] border-[#1E2424] text-slate-300 hover:text-white'
                  }`}
                  title="Fondo transparente optimizado para captura en OBS Studio"
                >
                  <span>Modo OBS</span>
                </button>

                <button
                  type="button"
                  onClick={() => setZenMode(true)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-[#0F1212] border border-[#1E2424] text-slate-300 hover:text-white hover:border-[#2A3333] transition-colors whitespace-nowrap cursor-pointer"
                  title="Ocultar barra superior (Modo Zen)"
                >
                  <Minimize2 className="w-3.5 h-3.5" />
                  <span>Modo Zen</span>
                </button>
              </div>
            </div>

            {/* Row 2: Key Signature, Split Point, MIDI USB, QWERTY, Audio Driver */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#1E2424]/80 text-xs min-w-0">
              {/* Left cluster: Key Signature & Split Point */}
              <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
                <div className="flex items-center gap-1.5 min-w-0 max-w-full">
                  <Music2 className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" />
                  <label htmlFor="key-sig-select" className="text-slate-400 whitespace-nowrap shrink-0">
                    Tonalidad:
                  </label>
                  <select
                    id="key-sig-select"
                    value={selectedKeyId}
                    onChange={(e) => setSelectedKeyId(e.target.value)}
                    className="h-8 px-2.5 rounded-lg bg-[#050606] border border-[#1E2424] text-slate-100 font-mono text-xs min-w-0 max-w-[200px] sm:max-w-none truncate focus:outline-none focus:border-[#22C55E] cursor-pointer"
                  >
                    {KEY_SIGNATURES.map((ks) => (
                      <option key={ks.id} value={ks.id}>
                        {ks.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center gap-1.5">
                  <label htmlFor="split-point-select" className="text-slate-400 whitespace-nowrap">
                    Corte:
                  </label>
                  <select
                    id="split-point-select"
                    value={splitPointMidi}
                    onChange={(e) => setSplitPointMidi(Number(e.target.value))}
                    className="h-8 px-2 rounded-lg bg-[#050606] border border-[#1E2424] text-slate-100 font-mono text-xs focus:outline-none focus:border-[#38BDF8] cursor-pointer"
                  >
                    {SPLIT_POINT_OPTIONS.map((sp) => (
                      <option key={sp.midi} value={sp.midi}>
                        {sp.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Center cluster: USB MIDI + QWERTY */}
              <div className="flex flex-wrap items-center gap-2">
                {/* MIDI Selector with real live status dot */}
                <div className="flex items-center gap-1.5 px-2.5 h-8 rounded-lg bg-[#050606] border border-[#1E2424]">
                  <span
                    className={`w-2 h-2 rounded-full shrink-0 ${
                      midi.isConnected ? 'bg-[#22C55E]' : 'bg-slate-600'
                    }`}
                    aria-label={midi.isConnected ? 'MIDI conectado' : 'Sin controlador MIDI'}
                  />
                  <Usb className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <select
                    aria-label="Dispositivo MIDI USB"
                    value={midi.selectedInputId}
                    onChange={(e) => midi.setSelectedInputId(e.target.value)}
                    className="bg-transparent text-slate-200 text-xs focus:outline-none max-w-[175px] truncate cursor-pointer"
                  >
                    {!midi.isSupported && (
                      <option value="all" className="bg-[#0F1212]">
                        Web MIDI no soportado
                      </option>
                    )}
                    {midi.isSupported && midi.inputs.length === 0 && (
                      <option value="all" className="bg-[#0F1212]">
                        MIDI: Esperando USB...
                      </option>
                    )}
                    {midi.inputs.length > 0 && (
                      <>
                        <option value="all" className="bg-[#0F1212]">
                          Todos los MIDI ({midi.inputs.length})
                        </option>
                        {midi.inputs.map((inp) => (
                          <option key={inp.id} value={inp.id} className="bg-[#0F1212]">
                            {inp.name}
                          </option>
                        ))}
                      </>
                    )}
                  </select>
                </div>

                {/* QWERTY Toggle + Octave */}
                <div className="flex items-center gap-1 px-1.5 h-8 rounded-lg bg-[#050606] border border-[#1E2424]">
                  <button
                    type="button"
                    onClick={() => setQwertyEnabled((v) => !v)}
                    className={`inline-flex items-center gap-1.5 px-2 py-1 rounded text-xs font-mono font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                      qwertyEnabled
                        ? 'bg-[#22C55E]/15 text-[#22C55E]'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <Keyboard className="w-3.5 h-3.5" />
                    <span>QWERTY: {qwertyEnabled ? 'ON' : 'OFF'}</span>
                  </button>
                  <div className="h-4 w-[1px] bg-[#1E2424] mx-0.5" />
                  <button
                    type="button"
                    onClick={() => setQwertyOctave((o) => Math.max(1, o - 1))}
                    aria-label="Bajar octava QWERTY"
                    className="px-1.5 py-0.5 rounded text-slate-300 hover:bg-[#1E2424] font-mono cursor-pointer"
                  >
                    -
                  </button>
                  <span className="font-mono text-[11px] text-slate-300 tabular-nums px-1 whitespace-nowrap">
                    C{qwertyOctave}–E{qwertyOctave + 2}
                  </span>
                  <button
                    type="button"
                    onClick={() => setQwertyOctave((o) => Math.min(5, o + 1))}
                    aria-label="Subir octava QWERTY"
                    className="px-1.5 py-0.5 rounded text-slate-300 hover:bg-[#1E2424] font-mono cursor-pointer"
                  >
                    +
                  </button>
                </div>
              </div>

              {/* Right cluster: Audio Engine + Output Device + Test */}
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleToggleAudioMute}
                  className={`inline-flex items-center gap-1.5 px-2.5 h-8 rounded-lg font-mono text-xs font-semibold border transition-colors whitespace-nowrap cursor-pointer ${
                    !audioMuted
                      ? 'bg-[#22C55E]/15 border-[#22C55E]/35 text-[#22C55E]'
                      : 'bg-[#050606] border-[#1E2424] text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {audioMuted ? (
                    <VolumeX className="w-3.5 h-3.5" />
                  ) : (
                    <Volume2 className="w-3.5 h-3.5" />
                  )}
                  <span>Audio: {audioMuted ? 'MUTE' : 'ON'}</span>
                </button>

                <select
                  aria-label="Salida de audio o driver"
                  value={selectedOutputId}
                  onChange={(e) => handleSelectAudioOutput(e.target.value)}
                  disabled={!supportsSink}
                  title={
                    supportsSink
                      ? 'Seleccionar salida de audio / driver (Baja latencia)'
                      : 'Tu navegador usa la salida de audio predeterminada del sistema'
                  }
                  className="h-8 px-2 rounded-lg bg-[#050606] border border-[#1E2424] text-slate-200 text-xs max-w-[180px] truncate focus:outline-none focus:border-[#38BDF8] disabled:opacity-60 cursor-pointer"
                >
                  {outputDevices.map((dev) => (
                    <option key={dev.deviceId || 'default'} value={dev.deviceId}>
                      {dev.label}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  onClick={() => synthEngine.playTestChord()}
                  className="inline-flex items-center gap-1 px-2.5 h-8 rounded-lg bg-[#050606] border border-[#1E2424] text-slate-200 hover:border-[#38BDF8] hover:text-white text-xs font-medium transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Play className="w-3 h-3 text-[#38BDF8]" />
                  <span>Test</span>
                </button>
              </div>
            </div>
          </div>
        </header>
      )}

      {/* Main Workspace Stage */}
      <main className="flex-1 w-full max-w-[1400px] mx-auto px-3 sm:px-4 py-3 sm:py-4 flex flex-col justify-between gap-3 sm:gap-4 min-w-0">
        {activeTab === 'harmony' ? (
          <>
            {/* Top Analytical Stage: Grand Staff + Chord Analysis */}
            {(showStaff || showChordPanel) && (
              <div
                className={`grid gap-3 sm:gap-4 items-stretch min-w-0 ${
                  showStaff && showChordPanel
                    ? 'grid-cols-1 lg:grid-cols-12'
                    : 'grid-cols-1'
                }`}
              >
                {/* Grand Staff Card */}
                {showStaff && (
                  <section
                    className={`${
                      showChordPanel ? 'lg:col-span-7 xl:col-span-8' : 'w-full'
                    } ${panelSurfaceClass} p-3 sm:p-4 flex flex-col justify-center min-w-0`}
                    aria-label="Pentagrama doble en tiempo real"
                  >
                    <GrandStaff
                      notes={analysis.notes}
                      keySig={activeKeySig}
                      splitPointMidi={splitPointMidi}
                      mode="chord"
                      obsMode={obsMode}
                    />
                  </section>
                )}

                {/* Right Harmonic Analysis Panel */}
                {showChordPanel && (
                  <section
                    className={`${
                      showStaff ? 'lg:col-span-5 xl:col-span-4' : 'w-full max-w-2xl mx-auto'
                    } ${panelSurfaceClass} p-4 sm:p-5 flex flex-col justify-between gap-4 min-w-0`}
                    aria-label="Análisis armónico del acorde"
                  >
                    <div className="flex flex-col gap-3 min-w-0">
                      {/* Header row: Roman Numeral & Key context */}
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="inline-flex items-center px-2.5 py-1 rounded-md text-xs font-mono font-semibold bg-[#38BDF8]/15 text-[#38BDF8] border border-[#38BDF8]/30">
                          {analysis.romanNumeral}
                        </span>
                        <span className="text-xs text-slate-400 truncate">
                          {activeKeySig.isChromatic
                            ? 'Lectura cromática libre'
                            : `Tonalidad: ${activeKeySig.shortLabel}`}
                        </span>
                      </div>

                      {/* Giant Chord Symbol with fluid clamp() sizing */}
                      <div className="py-1 min-w-0">
                        <div
                          className={`text-[clamp(2rem,4.5vw,3.5rem)] font-bold font-mono tracking-tight tabular-nums leading-none break-words ${
                            analysis.isEmpty
                              ? 'text-slate-600'
                              : 'text-slate-50'
                          } ${obsMode ? 'drop-shadow-[0_2px_12px_rgba(0,0,0,0.95)]' : ''}`}
                        >
                          {analysis.symbol}
                        </div>
                        <p className="mt-2 text-sm text-slate-400">
                          {analysis.qualityLabel}
                        </p>
                      </div>

                      {/* Interval Formula Capsules */}
                      <div className="flex flex-col gap-1.5">
                        <span className="text-xs font-medium text-slate-400">
                          Fórmula Interválica
                        </span>
                        {analysis.intervals.length > 0 ? (
                          <div className="flex flex-wrap gap-1.5">
                            {analysis.intervals.map((iv, idx) => (
                              <span
                                key={`${iv}-${idx}`}
                                className={`px-2.5 py-1 rounded-md text-xs font-mono font-semibold border ${
                                  iv === '1'
                                    ? 'bg-[#22C55E]/15 text-[#22C55E] border-[#22C55E]/40'
                                    : 'bg-[#38BDF8]/12 text-[#38BDF8] border-[#38BDF8]/30'
                                }`}
                              >
                                {iv}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-xs font-mono text-slate-500">
                            Esperando notas...
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Sustain / HOLD Action Bar */}
                    <div className="pt-3 border-t border-[#1E2424]/70 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={toggleHoldLatched}
                        className={`flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-sm font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                          isHoldActive
                            ? 'bg-[#22C55E] text-[#041208] border-[#4ADE80]'
                            : 'bg-[#050606] text-slate-200 border-[#1E2424] hover:border-[#22C55E]/60'
                        }`}
                      >
                        <Pause className="w-4 h-4" />
                        <span>
                          Sostener (HOLD){pedalPressed && !holdLatched ? ' · Pedal' : ''}
                        </span>
                      </button>

                      {heldMidis.length > 0 && (
                        <button
                          type="button"
                          onClick={clearHeldNotes}
                          className="px-3 py-2.5 rounded-lg text-xs font-medium bg-[#050606] border border-[#1E2424] text-slate-300 hover:text-white hover:border-slate-500 transition-colors cursor-pointer whitespace-nowrap"
                          title="Soltar todas las notas sostenidas"
                        >
                          Soltar
                        </button>
                      )}
                    </div>
                  </section>
                )}
              </div>
            )}

            {/* Progression History Ribbon */}
            {showChordPanel && (
              <section
                className={`${panelSurfaceClass} px-4 py-2.5 flex flex-wrap items-center justify-between gap-3`}
                aria-label="Historial de progresión"
              >
                <div className="flex items-center gap-2 flex-wrap flex-1 min-w-0">
                  <span className="text-xs font-medium text-slate-400 whitespace-nowrap mr-1">
                    Progresión:
                  </span>
                  {history.length === 0 ? (
                    <span className="text-xs text-slate-500">
                      Toca acordes de 3 o más notas para registrar la secuencia (máx. 8).
                    </span>
                  ) : (
                    history.map((item, idx) => (
                      <React.Fragment key={item.id}>
                        {idx > 0 && (
                          <span className="text-slate-600 text-xs select-none" aria-hidden="true">
                            →
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => handleRecallHistoryChord(item)}
                          className="px-2.5 py-1 rounded-md bg-[#050606] border border-[#1E2424] hover:border-[#22C55E] text-xs font-mono font-semibold text-slate-100 hover:text-[#22C55E] transition-colors cursor-pointer whitespace-nowrap"
                          title={`${item.symbol} (${item.romanNumeral}) — Clic para visualizar`}
                        >
                          {item.symbol}
                        </button>
                      </React.Fragment>
                    ))
                  )}
                </div>

                {history.length > 0 && (
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={handleCopyProgression}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium bg-[#050606] border border-[#1E2424] text-slate-300 hover:text-white hover:border-[#38BDF8] transition-colors cursor-pointer whitespace-nowrap"
                    >
                      {copiedProgression ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-[#22C55E]" />
                          <span className="text-[#22C55E]">Copiado</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Copiar</span>
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setHistory([]);
                        lastRecordedKeyRef.current = '';
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium bg-[#050606] border border-[#1E2424] text-slate-400 hover:text-rose-400 hover:border-rose-500/40 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Limpiar</span>
                    </button>
                  </div>
                )}
              </section>
            )}
          </>
        ) : (
          /* Escalas y Modos View */
          <div className="flex flex-col gap-4">
            {showChordPanel && (
              <ScalesView
                selectedTonic={scaleTonic}
                onSelectTonic={setScaleTonic}
                selectedScaleId={scaleId}
                onSelectScaleId={setScaleId}
                scaleObj={selectedScaleObj}
                degrees={builtScale.degrees}
                suggestedChord={builtScale.suggestedChord}
                orthographicString={builtScale.orthographicString}
                onPlayScale={handlePlayScalePreview}
                obsMode={obsMode}
              />
            )}

            {showStaff && (
              <section
                className={`${panelSurfaceClass} p-4`}
                aria-label="Escala ascendente en pentagrama"
              >
                <GrandStaff
                  notes={[]}
                  keySig={KEY_SIGNATURES[0]}
                  splitPointMidi={splitPointMidi}
                  mode="scale"
                  scaleData={scaleStaffData}
                  activeMidis={heldMidis}
                  obsMode={obsMode}
                />
              </section>
            )}
          </div>
        )}

        {/* Centered Virtual Piano Keyboard (Bottom) */}
        {showKeyboard && (
          <section className="w-full min-w-0 pt-1 pb-2" aria-label="Teclado piano virtual">
            <PianoKeyboard
              startMidi={36} // C2
              endMidi={activeTab === 'scales' ? 96 : 84} // C6 in harmony, up to F6 anchor for scales
              compactMode={activeTab === 'scales'}
              activeMidis={heldMidis}
              analyzedNotes={activeTab === 'harmony' ? analysis.notes : []}
              keySig={activeTab === 'harmony' ? activeKeySig : KEY_SIGNATURES[0]}
              splitPointMidi={splitPointMidi}
              qwertyEnabled={qwertyEnabled}
              qwertyOctave={qwertyOctave}
              qwertyLabels={qwertyLabels}
              scaleHighlightRange={
                activeTab === 'scales'
                  ? {
                      startMidi: scalePianoStartMidi,
                      endMidi: scalePianoStartMidi + 12,
                      degrees: builtScale.degrees,
                    }
                  : null
              }
              obsMode={obsMode}
              onPressMidi={(m) => handleNoteOn(m, 0.8)}
              onReleaseMidi={handleNoteOff}
            />
          </section>
        )}
      </main>
    </div>
  );
}
