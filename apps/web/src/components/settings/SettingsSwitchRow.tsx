import React, { useId } from 'react';

const supportsNativeSwitch =
  typeof HTMLInputElement !== 'undefined' && 'switch' in HTMLInputElement.prototype;

interface SettingsSwitchRowProps {
  label: string;
  description: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}

export const SettingsSwitchRow: React.FC<SettingsSwitchRowProps> = ({
  label,
  description,
  checked,
  disabled = false,
  onChange,
}) => {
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
