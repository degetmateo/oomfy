import React from 'react';
import { Plus } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { RadioWorkspace } from '../../../components/radio/RadioWorkspace.js';
import { useViewActivity } from '../../../contexts/ViewActivityContext.js';
import { useRadioStore } from '../../../stores/radioStore.js';
import { MobileHeader } from '../layout/MobileHeader.js';

export const MobileRadioView: React.FC = () => {
  const { isActive } = useViewActivity();
  const queryClient = useQueryClient();
  const currentRoom = useRadioStore((s) => s.currentRoom);
  const activeRoomsCount = useRadioStore((s) => s.activeRooms.length);
  const setCreateModalOpen = useRadioStore((s) => s.setCreateModalOpen);

  const subtitle = currentRoom
    ? `${currentRoom.title} · @${currentRoom.hostUsername}`
    : `${activeRoomsCount} ${activeRoomsCount === 1 ? 'sala en vivo' : 'salas en vivo'}`;

  return (
    <div className="flex flex-col min-h-full">
      <MobileHeader
        title="Radio Oomfy"
        subtitle={subtitle}
        onRefresh={() => queryClient.invalidateQueries({ queryKey: ['active-radios'] })}
        hideRefreshOnMobile
      >
        {!currentRoom && (
          <button
            type="button"
            onClick={() => setCreateModalOpen(true)}
            className="flex items-center gap-1 px-3 py-1.5 min-h-[36px] text-[11px] font-bold uppercase bg-brand-500 text-black hover:bg-brand-400 pixel-button touch-manipulation"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Crear</span>
          </button>
        )}
      </MobileHeader>

      <div className="p-3">
        <RadioWorkspace variant="page" isActive={isActive} />
      </div>
    </div>
  );
};
