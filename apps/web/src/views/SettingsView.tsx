import React, { useEffect, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Header } from '../components/layout/Header.js';
import { LogoutSection } from '../components/settings/LogoutSection.js';
import { SettingsMenuList } from '../components/settings/SettingsMenuList.js';
import { getSettingsSection, isSettingsTabId, SETTINGS_SECTIONS, SettingsTabId } from '../components/settings/settingsSections.js';
import { useViewActive } from '../contexts/ViewActivityContext.js';
import { useViewSearchParams } from '../hooks/useViewSearchParams.js';

export const SettingsView: React.FC = () => {
  const isViewActive = useViewActive();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useViewSearchParams();
  const rawTab = searchParams.get('tab');
  const activeTab: SettingsTabId | null = isSettingsTabId(rawTab) ? rawTab : null;
  const activeSection = activeTab ? getSettingsSection(activeTab) : null;

  const itemRefs = useRef<Partial<Record<SettingsTabId, HTMLAnchorElement | null>>>({});
  const backButtonRef = useRef<HTMLButtonElement>(null);
  const lastOpenedTabRef = useRef<SettingsTabId | null>(null);
  const enteredFromMenuRef = useRef(false);
  const prevTabRef = useRef<SettingsTabId | null>(activeTab);

  useEffect(() => {
    if (!isViewActive || typeof document === 'undefined') return;
    const prevTitle = document.title;
    document.title = activeSection ? `${activeSection.label} | Configuración — oomfy` : 'Configuración — oomfy';
    return () => {
      document.title = prevTitle;
    };
  }, [isViewActive, activeSection]);

  useEffect(() => {
    const prevTab = prevTabRef.current;
    prevTabRef.current = activeTab;
    if (!isViewActive) return;
    if (activeTab && prevTab !== activeTab) {
      lastOpenedTabRef.current = activeTab;
      backButtonRef.current?.focus({ preventScroll: true });
    } else if (!activeTab && prevTab) {
      enteredFromMenuRef.current = false;
      const restoreTarget = lastOpenedTabRef.current ? itemRefs.current[lastOpenedTabRef.current] : null;
      restoreTarget?.focus({ preventScroll: true });
    }
  }, [activeTab, isViewActive]);

  const handleSelectSection = (id: SettingsTabId) => {
    lastOpenedTabRef.current = id;
    enteredFromMenuRef.current = true;
  };

  const handleBackToMenu = () => {
    if (enteredFromMenuRef.current) {
      enteredFromMenuRef.current = false;
      navigate(-1);
      return;
    }
    setSearchParams({}, { replace: true });
  };

  if (activeSection) {
    return (
      <div className="flex flex-col min-h-screen font-mono">
        <Header
          title={activeSection.label}
          subtitle="Configuración"
          showBack
          onBack={handleBackToMenu}
          backLabel="Volver a Configuración"
          backButtonRef={backButtonRef}
        />
        <div key={activeSection.id} className="oomfy-settings-subview p-4 sm:p-6 max-w-xl w-full">
          {activeSection.render()}
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col min-h-screen font-mono">
      <Header title="Configuración" />

      <div className="p-4 sm:p-6 max-w-xl w-full">
        <SettingsMenuList
          sections={SETTINGS_SECTIONS}
          itemRefs={itemRefs}
          onSelectSection={handleSelectSection}
        />

        <LogoutSection />

        <div className="mt-6 pt-4 border-t border-dark-border flex flex-wrap gap-4 text-[11px] text-dark-muted">
          <Link to="/terms" className="hover:text-brand-400 hover:underline">Términos y Condiciones</Link>
          <Link to="/privacy" className="hover:text-brand-400 hover:underline">Política de Privacidad</Link>
        </div>
      </div>
    </div>
  );
};
