import React from 'react';
import { Key, Laptop, MessageSquare, Shield, Smartphone, Sparkles, Volume2, type LucideIcon } from 'lucide-react';
import { AccountSettingsTab } from './AccountSettingsTab.js';
import { ChatsPrivacySettingsTab } from './ChatsPrivacySettingsTab.js';
import { SoundsSettingsTab } from './SoundsSettingsTab.js';
import { CustomizationSettingsTab } from './CustomizationSettingsTab.js';
import { SecuritySettingsTab } from './SecuritySettingsTab.js';
import { SessionsSettingsTab } from './SessionsSettingsTab.js';
import { AppPwaSettingsTab } from './AppPwaSettingsTab.js';

export type SettingsTabId =
  | 'account'
  | 'chats'
  | 'sounds'
  | 'customization'
  | 'security'
  | 'sessions'
  | 'app';

export interface SettingsSectionDefinition {
  id: SettingsTabId;
  label: string;
  description: string;
  icon: LucideIcon;
  badge?: string;
  render: () => React.ReactNode;
}

export const SETTINGS_SECTIONS: readonly SettingsSectionDefinition[] = [
  {
    id: 'account',
    label: 'Cuenta',
    description: 'Nombre de usuario, correo electrónico y ciclo de vida de la cuenta',
    icon: Shield,
    render: () => <AccountSettingsTab />,
  },
  {
    id: 'chats',
    label: 'Chats y privacidad',
    description: 'Privacidad de mensajes privados y avisos de conexión a seguidores',
    icon: MessageSquare,
    render: () => <ChatsPrivacySettingsTab />,
  },
  {
    id: 'sounds',
    label: 'Sonidos',
    description: 'Sonidos de chats, zumbidos, conexiones e interacción',
    icon: Volume2,
    badge: 'BETA',
    render: () => <SoundsSettingsTab />,
  },
  {
    id: 'customization',
    label: 'Personalización',
    description: 'Tema visual, color de acento y emotes personalizados',
    icon: Sparkles,
    render: () => <CustomizationSettingsTab />,
  },
  {
    id: 'security',
    label: 'Seguridad',
    description: 'Cambiar contraseña de acceso',
    icon: Key,
    render: () => <SecuritySettingsTab />,
  },
  {
    id: 'sessions',
    label: 'Sesiones',
    description: 'Dispositivos conectados y cierre de sesiones remotas',
    icon: Laptop,
    render: () => <SessionsSettingsTab />,
  },
  {
    id: 'app',
    label: 'App',
    description: 'Instalación PWA y notificaciones push del dispositivo',
    icon: Smartphone,
    render: () => <AppPwaSettingsTab />,
  },
];

export function isSettingsTabId(value: string | null): value is SettingsTabId {
  return Boolean(value && SETTINGS_SECTIONS.some((s) => s.id === value));
}

export function getSettingsSection(id: SettingsTabId): SettingsSectionDefinition {
  return SETTINGS_SECTIONS.find((s) => s.id === id) || SETTINGS_SECTIONS[0];
}
