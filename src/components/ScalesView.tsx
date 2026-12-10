import React from 'react';
import { Volume2 } from 'lucide-react';
import {
  SCALE_CATEGORIES,
  SCALES,
  ScaleDefinition,
  SpelledScaleDegree,
  TONIC_OPTIONS,
} from '../music/theory';

interface ScalesViewProps {
  selectedTonic: string;
  onSelectTonic: (tonic: string) => void;
  selectedScaleId: string;
  onSelectScaleId: (scaleId: string) => void;
  scaleObj: ScaleDefinition;
  degrees: SpelledScaleDegree[];
  suggestedChord: string;
  orthographicString: string;
  onPlayScale: () => void;
  obsMode: boolean;
}

export const ScalesView: React.FC<ScalesViewProps> = ({
  selectedTonic,
  onSelectTonic,
  selectedScaleId,
  onSelectScaleId,
  scaleObj,
  degrees,
  suggestedChord,
  orthographicString,
  onPlayScale,
  obsMode,
}) => {
  const cardClass = obsMode
    ? 'rounded-xl p-4 bg-transparent border border-white/15 backdrop-blur-[2px] drop-shadow-[0_2px_10px_rgba(0,0,0,0.95)]'
    : 'rounded-xl p-4 bg-[#0F1212] border border-[#1E2424]';

  return (
    <div className="flex flex-col gap-3">
      {/* Selectors Card */}
      <div className={cardClass}>
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-100">
              Selector Modal y Escalas
            </h2>
            <button
              type="button"
              onClick={onPlayScale}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#38BDF8]/15 text-[#38BDF8] border border-[#38BDF8]/30 hover:bg-[#38BDF8]/25 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Volume2 className="w-3.5 h-3.5" />
              <span>Escuchar escala</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <div className="sm:col-span-4 flex flex-col gap-1">
              <label
                htmlFor="scale-tonic-select"
                className="text-xs font-medium text-slate-400"
              >
                Tónica
              </label>
              <select
                id="scale-tonic-select"
                value={selectedTonic}
                onChange={(e) => onSelectTonic(e.target.value)}
                className="w-full h-10 px-3 rounded-lg bg-[#050606] border border-[#1E2424] text-slate-100 font-mono text-sm focus:outline-none focus:border-[#22C55E] cursor-pointer"
              >
                {TONIC_OPTIONS.map((t) => (
                  <option key={t.label} value={t.spelling}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-8 flex flex-col gap-1">
              <label
                htmlFor="scale-mode-select"
                className="text-xs font-medium text-slate-400"
              >
                Escala / Modo
              </label>
              <select
                id="scale-mode-select"
                value={selectedScaleId}
                onChange={(e) => onSelectScaleId(e.target.value)}
                className="w-full h-10 px-3 rounded-lg bg-[#050606] border border-[#1E2424] text-slate-100 text-sm focus:outline-none focus:border-[#38BDF8] cursor-pointer"
              >
                {SCALE_CATEGORIES.map((category) => (
                  <optgroup key={category} label={category}>
                    {SCALES.filter((s) => s.category === category).map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </div>
          </div>

          <p className="text-xs text-slate-400 leading-relaxed">
            {scaleObj.characterNote}
          </p>
        </div>
      </div>

      {/* Synchronized Educational Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 min-w-0">
        {/* Card 1: Acorde Sugerido */}
        <div className={`${cardClass} min-w-0`}>
          <div className="text-xs text-slate-400 mb-1">Acorde Sugerido</div>
          <div className="text-[clamp(1.25rem,2.4vw,1.75rem)] font-bold font-mono text-[#22C55E] tracking-tight tabular-nums break-words">
            {suggestedChord}
          </div>
        </div>

        {/* Card 2: Fórmula Tonal */}
        <div className={`${cardClass} min-w-0`}>
          <div className="text-xs text-slate-400 mb-1.5">Fórmula Tonal</div>
          <div className="flex flex-wrap items-center gap-1.5 font-mono text-sm">
            {degrees.map((d) => (
              <span
                key={`f-${d.degreeIndex}`}
                className={`px-2 py-0.5 rounded-md border ${
                  d.isRoot
                    ? 'bg-[#22C55E]/15 text-[#22C55E] border-[#22C55E]/35 font-semibold'
                    : 'bg-[#38BDF8]/10 text-[#38BDF8] border-[#38BDF8]/25'
                }`}
              >
                {d.formulaLabel}
              </span>
            ))}
          </div>
        </div>

        {/* Card 3: Notas Ortográficas */}
        <div className={`${cardClass} min-w-0`}>
          <div className="text-xs text-slate-400 mb-1.5">
            Notas Ortográficas (1 letra por grado)
          </div>
          <div className="font-mono text-[clamp(0.9rem,1.4vw,1rem)] font-semibold text-slate-100 tracking-wide break-words">
            {orthographicString}
          </div>
        </div>
      </div>
    </div>
  );
};
