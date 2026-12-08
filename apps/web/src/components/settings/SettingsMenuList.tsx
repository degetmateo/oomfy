import React from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { SettingsSectionDefinition, SettingsTabId } from './settingsSections.js';

interface Props {
  sections: readonly SettingsSectionDefinition[];
  itemRefs: React.MutableRefObject<Partial<Record<SettingsTabId, HTMLAnchorElement | null>>>;
  onSelectSection: (id: SettingsTabId) => void;
}

export const SettingsMenuList: React.FC<Props> = ({ sections, itemRefs, onSelectSection }) => (
  <nav
    aria-label="Secciones de configuración"
    className="border border-dark-border bg-dark-card/40 divide-y divide-dark-border"
  >
    {sections.map((section) => {
      const Icon = section.icon;
      return (
        <Link
          key={section.id}
          ref={(el) => {
            itemRefs.current[section.id] = el;
          }}
          to={`/settings?tab=${section.id}`}
          onClick={() => onSelectSection(section.id)}
          className="flex items-center justify-between gap-3 px-4 py-3.5 hover:bg-dark-card transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
        >
          <div className="flex items-center gap-3 min-w-0">
            <Icon className="w-4 h-4 text-brand-400 flex-shrink-0" aria-hidden={true} />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold text-white truncate">{section.label}</span>
                {section.badge && (
                  <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 border border-brand-500/60 bg-brand-500/15 text-brand-400 flex-shrink-0">
                    {section.badge}
                  </span>
                )}
              </div>
              <p className="text-xs text-dark-muted font-sans truncate mt-0.5">{section.description}</p>
            </div>
          </div>
          <ChevronRight className="w-4 h-4 text-dark-muted flex-shrink-0" aria-hidden={true} />
        </Link>
      );
    })}
  </nav>
);
