import React, { useId } from 'react';
import { BellRing, MousePointerClick, UserCheck, Volume2, VolumeX, Zap } from 'lucide-react';
import { useSoundStore } from '../../stores/soundStore.js';
import { SoundEngine } from '../../utils/soundEngine.js';
import { triggerNudgeShake } from '../../utils/nudgeEffect.js';
import { SettingsSwitchRow } from './SettingsSwitchRow.js';

export const SoundsSettingsTab: React.FC = () => {
  const volumeId = useId();
  const {
    enabled,
    chatMessageSound,
    nudgeSound,
    nudgeShake,
    onlineAlertSound,
    uiSelectSound,
    uiHoverSound,
    typingSound,
    volume,
    setEnabled,
    setChatMessageSound,
    setNudgeSound,
    setNudgeShake,
    setOnlineAlertSound,
    setUiSelectSound,
    setUiHoverSound,
    setTypingSound,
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
          <h2 className="text-sm font-bold text-white mb-1">Sonidos de la aplicación</h2>
          <p className="text-xs text-dark-muted font-sans leading-relaxed">
            Activados por defecto en este dispositivo. Puedes silenciar todo o elegir exactamente qué sonidos deseas escuchar.
          </p>
        </div>
        {enabled ? (
          <Volume2 className="w-5 h-5 text-brand-400 flex-shrink-0 mt-0.5" aria-hidden="true" />
        ) : (
          <VolumeX className="w-5 h-5 text-dark-muted flex-shrink-0 mt-0.5" aria-hidden="true" />
        )}
      </div>

      <div className="border border-dark-border bg-dark-card/50 p-4">
        <SettingsSwitchRow
          label="Activar todos los sonidos"
          description="Interruptor global. Si lo desactivas, se silencian todos los sonidos y zumbidos."
          checked={enabled}
          onChange={handleToggleMaster}
        />
      </div>

      <div className="border border-dark-border bg-dark-card/40 p-4">
        <h3 className="text-[11px] font-bold uppercase tracking-wider text-dark-muted mb-3">
          Avisos y comunicación
        </h3>
        <div className="divide-y divide-dark-border/70">
          <SettingsSwitchRow
            label="Sonido al recibir mensajes de chat"
            description="Suena solo cuando recibes un mensaje nuevo y no estás viendo ese chat."
            checked={chatMessageSound}
            disabled={!enabled}
            onChange={setChatMessageSound}
          />
          <SettingsSwitchRow
            label="Sonido de conexión de usuarios que sigues"
            description="Suena suavemente cuando alguien a quien sigues se conecta o regresa tras estar ausente."
            checked={onlineAlertSound}
            disabled={!enabled}
            onChange={setOnlineAlertSound}
          />
          <SettingsSwitchRow
            label="Sonido de zumbidos"
            description="Reproduce los zumbidos que recibas de otros usuarios."
            checked={nudgeSound}
            disabled={!enabled}
            onChange={setNudgeSound}
          />
          <SettingsSwitchRow
            label="Vibración visual en zumbidos"
            description="Sacude suavemente la vista al recibir un zumbido."
            checked={nudgeShake}
            disabled={!enabled}
            onChange={setNudgeShake}
          />
        </div>
      </div>

      <div className="border border-dark-border bg-dark-card/40 p-4">
        <h3 className="text-[11px] font-bold uppercase tracking-wider text-dark-muted mb-3">
          Interacción en segundo plano
        </h3>
        <div className="divide-y divide-dark-border/70">
          <SettingsSwitchRow
            label="Sonido al seleccionar opciones"
            description="Toque sutil al presionar botones, pestañas, enlaces o controles."
            checked={uiSelectSound}
            disabled={!enabled}
            onChange={setUiSelectSound}
          />
          <SettingsSwitchRow
            label="Sonido al pasar el mouse sobre opciones"
            description="Micro-señal discreta en escritorio cuando el cursor pasa sobre elementos interactivos."
            checked={uiHoverSound}
            disabled={!enabled}
            onChange={setUiHoverSound}
          />
          <SettingsSwitchRow
            label="Sonido al escribir con el teclado"
            description="Pulsación suave y amortiguada mientras escribes publicaciones, búsquedas o mensajes."
            checked={typingSound}
            disabled={!enabled}
            onChange={setTypingSound}
          />
        </div>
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
          data-no-ui-sound="true"
          disabled={!enabled}
          onClick={() => SoundEngine.playChatMessage(volume, true)}
          className="px-3 py-2 border border-dark-border bg-dark-card hover:border-brand-500 hover:text-brand-400 disabled:opacity-50 text-xs font-bold text-white pixel-button flex items-center gap-1.5 transition-colors"
        >
          <BellRing className="w-3.5 h-3.5 text-brand-400" aria-hidden="true" />
          <span>Probar mensaje</span>
        </button>
        <button
          type="button"
          data-no-ui-sound="true"
          disabled={!enabled}
          onClick={() => {
            SoundEngine.playNudge(volume, true);
            if (nudgeShake) triggerNudgeShake();
          }}
          className="px-3 py-2 border border-dark-border bg-dark-card hover:border-brand-500 hover:text-brand-400 disabled:opacity-50 text-xs font-bold text-white pixel-button flex items-center gap-1.5 transition-colors"
        >
          <Zap className="w-3.5 h-3.5 text-brand-400" aria-hidden="true" />
          <span>Probar zumbido</span>
        </button>
        <button
          type="button"
          data-no-ui-sound="true"
          disabled={!enabled}
          onClick={() => SoundEngine.playUserOnline(volume, true)}
          className="px-3 py-2 border border-dark-border bg-dark-card hover:border-brand-500 hover:text-brand-400 disabled:opacity-50 text-xs font-bold text-white pixel-button flex items-center gap-1.5 transition-colors"
        >
          <UserCheck className="w-3.5 h-3.5 text-brand-400" aria-hidden="true" />
          <span>Probar conexión</span>
        </button>
        <button
          type="button"
          data-no-ui-sound="true"
          disabled={!enabled}
          onClick={() => SoundEngine.playUiSelect(volume, true)}
          className="px-3 py-2 border border-dark-border bg-dark-card hover:border-brand-500 hover:text-brand-400 disabled:opacity-50 text-xs font-bold text-white pixel-button flex items-center gap-1.5 transition-colors"
        >
          <MousePointerClick className="w-3.5 h-3.5 text-brand-400" aria-hidden="true" />
          <span>Probar clic</span>
        </button>
      </div>
    </div>
  );
};
