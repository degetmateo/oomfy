import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Save, RotateCcw } from 'lucide-react';
import { LegalDocKey, LegalDocument, LegalSection } from '@oomfy/shared';
import { TERMS_CONTENT } from '../../data/termsContent.js';
import { PRIVACY_CONTENT } from '../../data/privacyContent.js';
import { ApiClient } from '../../services/api.js';
import { useDialogStore } from '../../stores/dialogStore.js';
import { invalidateLegalDocCache } from '../../hooks/useLegalDocument.js';
import { AdminLegalSectionEditor } from './AdminLegalSectionEditor.js';

const getBase = (k: LegalDocKey) => (k === 'privacy' ? PRIVACY_CONTENT : TERMS_CONTENT);

export const AdminLegalTab: React.FC = () => {
  const [searchParams] = useSearchParams();
  const initialKey: LegalDocKey = searchParams.get('doc') === 'privacy' ? 'privacy' : 'terms';
  const [docKey, setDocKey] = useState<LegalDocKey>(initialKey);
  const [title, setTitle] = useState(getBase(initialKey).title);
  const [updatedAtLabel, setUpdatedAtLabel] = useState(getBase(initialKey).updatedAt);
  const [description, setDescription] = useState(getBase(initialKey).description);
  const [sections, setSections] = useState<LegalSection[]>(getBase(initialKey).sections);
  const [requireReacceptance, setRequireReacceptance] = useState(false);
  const [preview, setPreview] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const base = getBase(docKey);
    setTitle(base.title); setUpdatedAtLabel(base.updatedAt); setDescription(base.description); setSections(base.sections); setRequireReacceptance(false);
    let active = true;
    ApiClient.get<{ success: boolean; data: LegalDocument | null }>(`/legal/${docKey}`).then((res) => {
      if (!active || !res?.data) return;
      setTitle(res.data.title); setUpdatedAtLabel(res.data.updated_at_label); setDescription(res.data.description); setSections(res.data.sections);
    }).catch(() => {});
    return () => { active = false; };
  }, [docKey]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const dialog = useDialogStore.getState();
    const cleanSections = sections.map((s) => ({ heading: s.heading.trim(), paragraphs: s.paragraphs.filter((p) => p.trim()) })).filter((s) => s.heading && s.paragraphs.length > 0);
    if (cleanSections.length === 0) { await dialog.alert('Cada documento requiere al menos una sección con texto.', 'Error'); return; }
    setSaving(true);
    try {
      await ApiClient.put(`/admin/legal/${docKey}`, { title: title.trim(), updated_at_label: updatedAtLabel.trim() || undefined, description: description.trim(), sections: cleanSections, require_reacceptance: requireReacceptance });
      invalidateLegalDocCache(docKey);
      setRequireReacceptance(false);
      await dialog.alert('Documento legal guardado correctamente.', 'Legales');
    } catch (err: any) { await dialog.alert(err.message || 'Error al guardar documento.', 'Error'); }
    finally { setSaving(false); }
  };

  return (
    <div className="p-4 flex flex-col gap-4 font-mono text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-2">
          {(['terms', 'privacy'] as const).map((k) => (
            <button key={k} type="button" onClick={() => setDocKey(k)} className={`px-3 py-1.5 border font-bold ${docKey === k ? 'border-brand-500 bg-brand-500 text-black' : 'border-dark-border text-dark-muted hover:text-white'}`}>
              {k === 'terms' ? 'Términos y Condiciones' : 'Política de Privacidad'}
            </button>
          ))}
        </div>
        <button type="button" onClick={() => setPreview((p) => !p)} className="px-3 py-1.5 border border-dark-border text-brand-400 hover:border-brand-500">{preview ? 'Volver a editar' : 'Vista previa'}</button>
      </div>

      {preview ? (
        <article className="p-4 border border-dark-border bg-dark-card/30 flex flex-col gap-3">
          <h2 className="text-base font-bold text-white">{title}</h2>
          <p className="text-xs text-brand-400">{updatedAtLabel}</p>
          <p className="text-xs text-dark-muted font-sans">{description}</p>
          {sections.map((s, i) => (<section key={i} className="flex flex-col gap-1"><h3 className="text-sm font-bold text-brand-400">{s.heading}</h3>{s.paragraphs.map((p, j) => <p key={j} className="text-xs font-sans text-dark-text leading-relaxed">{p}</p>)}</section>))}
        </article>
      ) : (
        <form onSubmit={handleSave} className="flex flex-col gap-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div><label htmlFor="admin-legal-title" className="block text-[10px] uppercase text-dark-muted mb-1">Título</label><input id="admin-legal-title" value={title} onChange={(e) => setTitle(e.target.value)} required className="w-full bg-dark-card border border-dark-border p-2 text-white" /></div>
            <div><label htmlFor="admin-legal-updated" className="block text-[10px] uppercase text-dark-muted mb-1">Etiqueta de actualización</label><input id="admin-legal-updated" value={updatedAtLabel} onChange={(e) => setUpdatedAtLabel(e.target.value)} className="w-full bg-dark-card border border-dark-border p-2 text-white" /></div>
          </div>
          <div><label htmlFor="admin-legal-desc" className="block text-[10px] uppercase text-dark-muted mb-1">Descripción</label><textarea id="admin-legal-desc" rows={2} value={description} onChange={(e) => setDescription(e.target.value)} required className="w-full bg-dark-card border border-dark-border p-2 text-white font-sans" /></div>
          <AdminLegalSectionEditor sections={sections} onChange={setSections} />
          <label className="flex items-center gap-2 text-xs text-dark-text cursor-pointer select-none pt-1">
            <input type="checkbox" checked={requireReacceptance} onChange={(e) => setRequireReacceptance(e.target.checked)} className="accent-brand-500 w-4 h-4" />
            <span>Solicitar nueva aceptación a todos los miembros al entrar</span>
          </label>
          <div className="flex flex-wrap justify-between gap-2 pt-2 border-t border-dark-border">
            <button type="button" onClick={() => { const b = getBase(docKey); setTitle(b.title); setUpdatedAtLabel(b.updatedAt); setDescription(b.description); setSections(b.sections); }} className="px-3 py-1.5 border border-dark-border text-dark-muted hover:text-white flex items-center gap-1"><RotateCcw className="w-3.5 h-3.5" /><span>Cargar texto base</span></button>
            <button type="submit" disabled={saving} className="px-4 py-1.5 bg-brand-500 hover:bg-brand-400 text-black font-bold flex items-center gap-1.5 pixel-button disabled:opacity-50"><Save className="w-3.5 h-3.5" /><span>{saving ? 'Guardando...' : 'Guardar cambios'}</span></button>
          </div>
        </form>
      )}
    </div>
  );
};
