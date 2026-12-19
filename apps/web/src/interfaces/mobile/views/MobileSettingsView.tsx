import React from 'react';
import { useSettingsViewModel } from '../../../hooks/useSettingsViewModel.js';
import { SettingsMenuContent, SettingsSubviewContent } from '../../shared/SettingsContent.js';
import { MobileHeader } from '../layout/MobileHeader.js';

export const MobileSettingsView: React.FC = () => {
  const vm = useSettingsViewModel();

  if (vm.activeSection) {
    return (
      <div className="flex flex-col min-h-screen font-mono">
        <MobileHeader
          title={vm.activeSection.label}
          subtitle="Configuración"
          showBack
          onBack={vm.handleBackToMenu}
          backLabel="Volver a Configuración"
          backButtonRef={vm.backButtonRef}
        />
        <SettingsSubviewContent section={vm.activeSection} className="oomfy-settings-subview p-4 w-full" />
      </div>
    );
  }

  return (
    <div className="flex flex-col min-h-screen font-mono">
      <MobileHeader title="Configuración" />
      <SettingsMenuContent
        itemRefs={vm.itemRefs}
        onSelectSection={vm.handleSelectSection}
        className="p-4 w-full"
      />
    </div>
  );
};
