import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  getSettingsSection,
  isSettingsTabId,
  SettingsTabId,
} from '../components/settings/settingsSections.js';
import { useViewActive } from '../contexts/ViewActivityContext.js';
import { useViewSearchParams } from './useViewSearchParams.js';

export function useSettingsViewModel() {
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

  return {
    activeSection,
    itemRefs,
    backButtonRef,
    handleSelectSection,
    handleBackToMenu,
  };
}
