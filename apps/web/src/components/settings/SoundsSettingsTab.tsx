import React, { useId } from 'react';
import { BellRing, Volume2, VolumeX, Zap } from 'lucide-react';
import { useSoundStore } from '../../stores/soundStore.js';
import { SoundEngine } from '../../utils/soundEngine.js';
import { triggerNudgeShake } from '../../utils/nudgeEffect.js';

const supportsNativeSwitch =
  typeof HTMLInputElement !== 'undefined' && 'switch' in HTMLInputElement.prototype;

interface SwitchRowProps {
  label: string;
  description: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}

const SoundSwitchRow: React.FC<SwitchRowProps> = ({ label, description, checked, disabled = false, onChange }) => {
  const inputId = useId();
  const switchAttrs = supportsNativeSwitch
    ? ({ switch: '' } as Record<string, string>)
    : ({ role: 'switch', 'data-switch-fallback': 'true' } as Record<string, string>);

  return (
    <div className={`flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0 ${disabled ? 'opacity-50' : ''}`}>
      <div className="min-w-0 flex-1">
        <label htmlFor={inputId} className="block text-xs font-bold text-white cursor-pointer">
          {label}
        </label>
        <p className="text-[11px] text-dark-muted font-sans leading-relaxed mt-0.5">{description}</p>
      </div>
      <input
        id={inputId}
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        aria-checked={checked}
        className="oomfy-switch flex-shrink-0"
        {...switchAttrs}
      />
    </div>
  );
};

export const SoundsSettingsTab: React.FC = () => {
  const volumeId = useId();
  const {
    enabled,
    chatMessageSound,
    nudgeSound,
    nudgeShake,
    volume,
    setEnabled,
    setChatMessageSound,
    setNudgeSound,
    setNudgeShake,
    setVolume,
  } = useSoundStore();

  const handleToggleMaster = (next: boolean) => {
    setEnabled(next);
    if (next) {
      SoundEngine.playChatMessage(volume, true);
    }
  };

  return (
    <div className="flex flex-col gap-5 font-mono">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <h2 className="text-sm font-bold text-white">Sonidos de la aplicación</h2>
            <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 border border-brand-500/60 bg-brand-500/15 text-brand-400">
              BETA
            </span>
          </div>
          <p className="text-xs text-dark-muted font-sans leading-relaxed">
            Función experimental y 100% opcional inspirada en los avisos y zumbidos del Messenger clásico. Se guarda solo en este dispositivo.
          </p>
        </div>
        {enabled ? (
          <Volume2 className="w-5 h-5 text-brand-400 flex-shrink-0 mt-0.5" aria-hidden="true" />
        ) : (
          <VolumeX className="w-5 h-5 text-dark-muted flex-shrink-0 mt-0.5" aria-hidden="true" />
        )}
      </div>

      <div className="border border-dark-border bg-dark-card/50 p-4">
        <SoundSwitchRow
          label="Activar sonidos en oomfy"
          description="Interruptor general. Si lo desactivas, no se reproducirá ningún sonido ni vibración de zumbidos."
          checked={enabled}
          onChange={handleToggleMaster}
        />
      </div>

      <div className="border border-dark-border bg-dark-card/40 p-4 divide-y divide-dark-border/70">
        <SoundSwitchRow
          label="Sonido al recibir mensajes de chat"
          description="Suena solo cuando recibes un mensaje nuevo y no estás viendo esa bandeja de chat."
          checked={chatMessageSound}
          disabled={!enabled}
          onChange={setChatMessageSound}
        />
        <SoundSwitchRow
          label="Sonido de zumbidos"
          description="Reproduce el zumbido clásico cuando otro usuario te envía un zumbido desde el chat."
          checked={nudgeSound}
          disabled={!enabled}
          onChange={setNudgeSound}
        />
        <SoundSwitchRow
          label="Vibración visual en zumbidos"
          description="Sacude suavemente la vista al recibir un zumbido (respeta la preferencia de movimiento reducido del sistema)."
          checked={nudgeShake}
          disabled={!enabled}
          onChange={setNudgeShake}
        />
      </div>

      <div className={`border border-dark-border bg-dark-card/40 p-4 flex flex-col gap-2.5 ${!enabled ? 'opacity-50' : ''}`}>
        <div className="flex items-center justify-between text-xs">
          <label htmlFor={volumeId} className="font-bold text-white">
            Volumen general
          </label>
          <span className="text-brand-400 font-bold">{Math.round(volume * 100)}%</span>
        </div>
        <input
          id={volumeId}
          type="range"
          min={0.1}
          max={1}
          step={0.1}
          disabled={!enabled}
          value={volume}
          onChange={(e) => setVolume(Number(e.target.value))}
          className="w-full accent-brand-500 cursor-pointer disabled:cursor-not-allowed"
        />
      </div>

      <div className="flex flex-wrap gap-2.5">
        <button
          type="button"
          disabled={!enabled}
          onClick={() => SoundEngine.playChatMessage(volume, true)}
          className="px-3.5 py-2 border border-dark-border bg-dark-card hover:border-brand-500 hover:text-brand-400 disabled:opacity-50 text-xs font-bold text-white pixel-button flex items-center gap-1.5 transition-colors"
        >
          <BellRing className="w-3.5 h-3.5 text-brand-400" aria-hidden="true" />
          <span>Probar mensaje</span>
        </button>
        <button
          type="button"
          disabled={!enabled}
          onClick={() => {
            SoundEngine.playNudge(volume, true);
            if (nudgeShake) triggerNudgeShake();
          }}
          className="px-3.5 py-2 border border-dark-border bg-dark-card hover:border-brand-500 hover:text-brand-400 disabled:opacity-50 text-xs font-bold text-white pixel-button flex items-center gap-1.5 transition-colors"
        >
          <Zap className="w-3.5 h-3.5 text-brand-400" aria-hidden="true" />
          <span>Probar zumbido</span>
        </button>
      </div>
    </div>
  );
};
