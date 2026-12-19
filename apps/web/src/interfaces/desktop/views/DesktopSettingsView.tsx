import React from 'react';
import { useSettingsViewModel } from '../../../hooks/useSettingsViewModel.js';
import { SettingsMenuContent, SettingsSubviewContent } from '../../shared/SettingsContent.js';
import { DesktopHeader } from '../layout/DesktopHeader.js';

export const DesktopSettingsView: React.FC = () => {
  const vm = useSettingsViewModel();

  if (vm.activeSection) {
    return (
      <div className="flex flex-col min-h-screen font-mono">
        <DesktopHeader
          title={vm.activeSection.label}
          subtitle="Configuración"
          showBack
          onBack={vm.handleBackToMenu}
          backLabel="Volver a Configuración"
          backButtonRef={vm.backButtonRef}
        />
        <SettingsSubviewContent section={vm.activeSection} className="oomfy-settings-subview p-6 max-w-xl w-full" />
      </div>
    );
  }

  return (
    <div className="flex flex-col min-h-screen font-mono">
      <DesktopHeader title="Configuración" />
      <SettingsMenuContent
        itemRefs={vm.itemRefs}
        onSelectSection={vm.handleSelectSection}
        className="p-6 max-w-xl w-full"
      />
    </div>
  );
};
