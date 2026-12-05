import React, { useState, useEffect, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQueryClient, useIsFetching } from '@tanstack/react-query';
import { BarChart3, Settings, Users, ShieldAlert, Bell, Ticket, FileText, HardDrive } from 'lucide-react';
import { Header } from '../components/layout/Header.js';
import { PullToRefresh } from '../components/common/PullToRefresh.js';
import { CachedTabPanel } from '../components/common/CachedTabPanel.js';
import { AdminStatsTab } from '../components/admin/AdminStatsTab.js';
import { AdminSettingsTab } from '../components/admin/AdminSettingsTab.js';
import { AdminUsersTab } from '../components/admin/AdminUsersTab.js';
import { AdminModerationTab } from '../components/admin/AdminModerationTab.js';
import { AdminPushTab } from '../components/admin/AdminPushTab.js';
import { AdminInvitesTab } from '../components/admin/AdminInvitesTab.js';
import { AdminLegalTab } from '../components/admin/AdminLegalTab.js';
import { AdminMediaTab } from '../components/admin/AdminMediaTab.js';
import { useTabSwipe } from '../hooks/useTabSwipe.js';
import { useViewActive } from '../contexts/ViewActivityContext.js';

type Tab = 'stats' | 'settings' | 'users' | 'invites' | 'media' | 'legal' | 'moderation' | 'push';

const ADMIN_TABS: readonly Tab[] = ['stats', 'settings', 'users', 'invites', 'media', 'legal', 'moderation', 'push'];

const ADMIN_KEYS = new Set(['admin-stats', 'admin-settings', 'admin-users', 'admin-invites', 'admin-media-stats', 'admin-media-jobs', 'staff-reports']);

export const AdminView: React.FC = () => {
  const [searchParams] = useSearchParams();
  const initialTabParam = searchParams.get('tab') as Tab | null;
  const queryClient = useQueryClient();
  const isViewActive = useViewActive();
  const [activeTab, setActiveTab] = useState<Tab>(
    initialTabParam && ADMIN_TABS.includes(initialTabParam) ? initialTabParam : 'stats'
  );
  const { touchHandlers } = useTabSwipe({ tabs: ADMIN_TABS, activeTab, onTabChange: setActiveTab });
  const isFetching = useIsFetching({ predicate: (q) => ADMIN_KEYS.has(String(q.queryKey[0])) }) > 0;

  const handleRefresh = useCallback(() => {
    return queryClient.refetchQueries({ predicate: (q) => ADMIN_KEYS.has(String(q.queryKey[0])) });
  }, [queryClient]);

  useEffect(() => {
    if (!isViewActive) return;
    const onVisible = () => { if (document.visibilityState === 'visible') void handleRefresh(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [isViewActive, handleRefresh]);

  const tabs: { key: Tab; label: string; icon: any }[] = [
    { key: 'stats', label: 'Métricas', icon: BarChart3 },
    { key: 'settings', label: 'Ajustes', icon: Settings },
    { key: 'users', label: 'Usuarios', icon: Users },
    { key: 'invites', label: 'Invitaciones', icon: Ticket },
    { key: 'media', label: 'Medios', icon: HardDrive },
    { key: 'legal', label: 'Legales', icon: FileText },
    { key: 'moderation', label: 'Moderación', icon: ShieldAlert },
    { key: 'push', label: 'Notificaciones', icon: Bell },
  ];

  return (
    <PullToRefresh onRefresh={handleRefresh}>
      <div {...touchHandlers} className="flex flex-col font-mono">
        <Header title="Administración" subtitle="Gestión y moderación global" onRefresh={handleRefresh} isRefreshing={isFetching} />
        <div className="flex border-b border-dark-border bg-dark-bg text-xs overflow-x-auto">
          {tabs.map((t) => (
            <button
              key={t.key}
              onClick={() => setActiveTab(t.key)}
              className={`flex-1 py-3 px-2 font-bold transition-colors border-b-2 flex items-center justify-center gap-1.5 whitespace-nowrap ${
                activeTab === t.key ? 'border-brand-500 text-brand-400' : 'border-transparent text-dark-muted hover:text-white'
              }`}
            >
              <t.icon className="w-3.5 h-3.5" /><span>{t.label}</span>
            </button>
          ))}
        </div>
        <div className="flex-1 relative">
          <CachedTabPanel active={activeTab === 'stats'}><AdminStatsTab /></CachedTabPanel>
          <CachedTabPanel active={activeTab === 'settings'}><AdminSettingsTab /></CachedTabPanel>
          <CachedTabPanel active={activeTab === 'users'}><AdminUsersTab /></CachedTabPanel>
          <CachedTabPanel active={activeTab === 'invites'}><AdminInvitesTab /></CachedTabPanel>
          <CachedTabPanel active={activeTab === 'media'}><AdminMediaTab /></CachedTabPanel>
          <CachedTabPanel active={activeTab === 'legal'}><AdminLegalTab /></CachedTabPanel>
          <CachedTabPanel active={activeTab === 'moderation'}><AdminModerationTab /></CachedTabPanel>
          <CachedTabPanel active={activeTab === 'push'}><AdminPushTab /></CachedTabPanel>
        </div>
      </div>
    </PullToRefresh>
  );
};
