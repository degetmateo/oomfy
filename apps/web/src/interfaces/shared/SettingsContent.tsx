import React from 'react';
import { Link } from 'react-router-dom';
import { LogoutSection } from '../../components/settings/LogoutSection.js';
import { SettingsMenuList } from '../../components/settings/SettingsMenuList.js';
import {
  SETTINGS_SECTIONS,
  SettingsSectionDefinition,
  SettingsTabId,
} from '../../components/settings/settingsSections.js';

interface SettingsMenuContentProps {
  itemRefs: React.MutableRefObject<Partial<Record<SettingsTabId, HTMLAnchorElement | null>>>;
  onSelectSection: (id: SettingsTabId) => void;
  className?: string;
}

export const SettingsMenuContent: React.FC<SettingsMenuContentProps> = ({
  itemRefs,
  onSelectSection,
  className = 'p-4 sm:p-6 max-w-xl w-full',
}) => (
  <div className={className}>
    <SettingsMenuList
      sections={SETTINGS_SECTIONS}
      itemRefs={itemRefs}
      onSelectSection={onSelectSection}
    />
    <LogoutSection />
    <div className="mt-6 pt-4 border-t border-dark-border flex flex-wrap gap-4 text-[11px] text-dark-muted">
      <Link to="/terms" className="hover:text-brand-400 hover:underline">Términos y Condiciones</Link>
      <Link to="/privacy" className="hover:text-brand-400 hover:underline">Política de Privacidad</Link>
    </div>
  </div>
);

interface SettingsSubviewContentProps {
  section: SettingsSectionDefinition;
  className?: string;
}

export const SettingsSubviewContent: React.FC<SettingsSubviewContentProps> = ({
  section,
  className = 'oomfy-settings-subview p-4 sm:p-6 max-w-xl w-full',
}) => (
  <div key={section.id} className={className}>
    {section.render()}
  </div>
);
