import React from 'react';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { LegalSection } from '@oomfy/shared';

interface Props {
  sections: LegalSection[];
  onChange: (sections: LegalSection[]) => void;
}

export const AdminLegalSectionEditor: React.FC<Props> = ({ sections, onChange }) => {
  const updateHeading = (idx: number, heading: string) => {
    const next = sections.map((s, i) => (i === idx ? { ...s, heading } : s));
    onChange(next);
  };

  const updateParagraphs = (idx: number, raw: string) => {
    const paragraphs = raw.split(/\n{2,}/).map((p) => p.replace(/\n+/g, ' ').trim()).filter(Boolean);
    const next = sections.map((s, i) => (i === idx ? { ...s, paragraphs } : s));
    onChange(next);
  };

  const move = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= sections.length) return;
    const copy = [...sections];
    [copy[idx], copy[target]] = [copy[target], copy[idx]];
    onChange(copy);
  };

  const remove = (idx: number) => {
    if (sections.length <= 1) return;
    onChange(sections.filter((_, i) => i !== idx));
  };

  const addSection = () => {
    onChange([...sections, { heading: `${sections.length + 1}. Nueva sección`, paragraphs: ['Escribe el contenido aquí.'] }]);
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <span className="text-[11px] uppercase font-bold text-dark-muted">Secciones ({sections.length})</span>
        <button type="button" onClick={addSection} className="px-2.5 py-1 border border-brand-500/60 text-brand-400 hover:bg-brand-500/15 text-[11px] font-bold flex items-center gap-1">
          <Plus className="w-3.5 h-3.5" /><span>Agregar sección</span>
        </button>
      </div>
      {sections.map((sec, idx) => (
        <div key={idx} className="p-3 border border-dark-border bg-dark-card/40 flex flex-col gap-2">
          <div className="flex items-center gap-1.5">
            <input
              aria-label={`Título sección ${idx + 1}`}
              value={sec.heading}
              onChange={(e) => updateHeading(idx, e.target.value)}
              required
              className="flex-1 bg-dark-bg border border-dark-border px-2.5 py-1.5 text-white font-bold text-xs focus:outline-none focus:border-brand-500"
            />
            <button type="button" onClick={() => move(idx, -1)} disabled={idx === 0} title="Subir" className="p-1.5 border border-dark-border text-dark-muted hover:text-white disabled:opacity-30"><ArrowUp className="w-3.5 h-3.5" /></button>
            <button type="button" onClick={() => move(idx, 1)} disabled={idx === sections.length - 1} title="Bajar" className="p-1.5 border border-dark-border text-dark-muted hover:text-white disabled:opacity-30"><ArrowDown className="w-3.5 h-3.5" /></button>
            <button type="button" onClick={() => remove(idx)} disabled={sections.length <= 1} title="Eliminar sección" className="p-1.5 border border-red-500/40 text-red-400 hover:bg-red-500 hover:text-black disabled:opacity-30"><Trash2 className="w-3.5 h-3.5" /></button>
          </div>
          <label className="text-[10px] text-dark-muted">Párrafos (separa cada párrafo con una línea en blanco)</label>
          <textarea
            aria-label={`Párrafos sección ${idx + 1}`}
            rows={4}
            defaultValue={sec.paragraphs.join('\n\n')}
            key={`${idx}-${sec.heading}-${sec.paragraphs.length}`}
            onBlur={(e) => updateParagraphs(idx, e.target.value)}
            onChange={(e) => updateParagraphs(idx, e.target.value)}
            className="w-full bg-dark-bg border border-dark-border p-2 text-white font-sans text-xs leading-relaxed focus:outline-none focus:border-brand-500"
          />
        </div>
      ))}
    </div>
  );
};
