import React, { useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { BADGE_CATALOG, GRANTABLE_BADGE_IDS, GrantableBadgeId } from '@oomfy/shared';
import { BadgeGlyph } from '../icons/BadgeSvgIcons.js';
import { ApiClient } from '../../services/api.js';
import { useDialogStore } from '../../stores/dialogStore.js';

interface Props {
  userId: string;
  username: string;
  selected: GrantableBadgeId[];
  onChange: (badges: GrantableBadgeId[]) => void;
}

export const AdminUserBadgesPicker: React.FC<Props> = ({ userId, username, selected, onChange }) => {
  const dialog = useDialogStore();
  const [resetting, setResetting] = useState(false);

  const toggle = (badgeId: GrantableBadgeId) => {
    if (selected.includes(badgeId)) onChange(selected.filter((b) => b !== badgeId));
    else onChange([...selected, badgeId]);
  };

  const handleResetCooldown = async () => {
    setResetting(true);
    try {
      await ApiClient.post('/admin/invites/cooldown/reset', { user_id: userId });
      dialog.alert(`Cooldown de invitaciones reseteado para @${username}.`, 'Éxito');
    } catch (err: any) {
      dialog.alert(err.message || 'No se pudo resetear el cooldown.', 'Error');
    } finally {
      setResetting(false);
    }
  };

  return (
    <div className="border-t border-dark-border pt-3 flex flex-col gap-2">
      <div className="text-[10px] uppercase text-dark-muted">Insignias especiales</div>
      <div className="flex flex-wrap gap-2">
        {GRANTABLE_BADGE_IDS.map((id) => {
          const def = BADGE_CATALOG[id];
          const active = selected.includes(id);
          return (
            <label
              key={id}
              className={`flex items-center gap-1.5 px-2 py-1.5 border cursor-pointer text-[11px] transition-colors ${
                active ? 'border-brand-500 bg-brand-500/15 text-brand-300' : 'border-dark-border bg-dark-card text-dark-muted hover:text-white'
              }`}
            >
              <input type="checkbox" checked={active} onChange={() => toggle(id)} className="accent-brand-500" />
              <BadgeGlyph id={id} className="w-3.5 h-3.5" />
              <span className="font-bold uppercase oomfy-badge-label">{def.label}</span>
            </label>
          );
        })}
      </div>
      <div className="pt-1 flex justify-between items-center gap-2">
        <span className="text-[10px] text-dark-muted">Invitaciones del miembro</span>
        <button
          type="button"
          onClick={handleResetCooldown}
          disabled={resetting}
          className="px-2.5 py-1 border border-dark-border hover:border-brand-500 text-[10px] text-brand-400 flex items-center gap-1.5"
        >
          <RefreshCw className={`w-3 h-3 ${resetting ? 'animate-spin' : ''}`} />
          <span>{resetting ? 'Reseteando...' : 'Resetear cooldown'}</span>
        </button>
      </div>
    </div>
  );
};
