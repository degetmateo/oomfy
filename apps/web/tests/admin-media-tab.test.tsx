import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MediaMigrationStatsResponse } from '@oomfy/shared';
import { AdminMediaTab } from '../src/components/admin/AdminMediaTab.js';
import { ApiClient } from '../src/services/api.js';
import { useDialogStore } from '../src/stores/dialogStore.js';

const MOCK_STATS: MediaMigrationStatsResponse = {
  providers: {
    cloudinary_configured: true,
    cloudinary_cloud_name: 'oomfy-cloud',
    imgbb_configured: true,
    active_upload_provider: 'cloudinary',
    migration_ready: true,
  },
  worker: {
    enabled: true,
    running: true,
    circuit_open_until: null,
    interval_ms: 30000,
    min_age_minutes: 5,
    grace_hours: 24,
    max_attempts: 8,
    last_cycle_at: '2026-12-04T20:00:00.000Z',
    last_cycle_result: null,
  },
  counts: {
    pending_migration: 3,
    migrating: 0,
    migrated_grace: 2,
    completed: 10,
    failed: 1,
    cancelled: 0,
    total_jobs: 16,
  },
  by_kind: {
    publication_image: { total: 8, pending: 2, grace: 1, completed: 5, failed: 0 },
    member_icon: { total: 3, pending: 1, grace: 0, completed: 2, failed: 0 },
    member_banner: { total: 2, pending: 0, grace: 1, completed: 1, failed: 0 },
    chat_media: { total: 2, pending: 0, grace: 0, completed: 1, failed: 1 },
    emote: { total: 1, pending: 0, grace: 0, completed: 1, failed: 0 },
  },
  storage: {
    cloudinary_active_bytes: 2 * 1024 * 1024,
    cloudinary_grace_bytes: 512 * 1024,
    cloudinary_freed_bytes: 5 * 1024 * 1024,
    total_tracked_bytes: 7680 * 1024,
  },
};

const MOCK_JOBS = [
  {
    id: 'job-failed-1',
    kind: 'chat_media' as const,
    entity_id: '019e6d84-f119-7088-8e10-5d287b359999',
    status: 'failed' as const,
    cloudinary_public_id: 'oomfy/chats/sample1',
    cloudinary_url: 'https://res.cloudinary.com/oomfy/image/upload/v1/sample1.png',
    imgbb_url: null,
    size_bytes: 204800,
    attempts: 8,
    max_attempts: 8,
    last_error: 'Timeout al conectar con ImgBB',
    created_at: '2026-12-04T19:00:00.000Z',
    updated_at: '2026-12-04T19:30:00.000Z',
    next_attempt_at: null,
    migrated_at: null,
    cloudinary_delete_after: null,
    completed_at: null,
  },
];

describe('AdminMediaTab', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(useDialogStore.getState(), 'alert').mockImplementation(() => {});
  });

  it('renders provider status, byte metrics, failed job details, and triggers retry/run-now endpoints', async () => {
    const getSpy = vi.spyOn(ApiClient, 'get').mockImplementation(async (url: string) => {
      if (url === '/admin/media-migration/stats') return { success: true, data: MOCK_STATS } as any;
      if (url.startsWith('/admin/media-migration/jobs')) {
        return { success: true, data: { items: MOCK_JOBS, total: MOCK_JOBS.length } } as any;
      }
      return { success: true, data: {} } as any;
    });
    const postSpy = vi.spyOn(ApiClient, 'post').mockResolvedValue({
      success: true,
      data: { migrated_job_id: 'job-failed-1', cleaned_job_id: null, retried: 1 },
    } as any);

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <AdminMediaTab />
      </QueryClientProvider>
    );

    await screen.findByText(/Cloudinary \(oomfy-cloud\) -> ImgBB/i);
    expect(screen.getByText('2.00 MB')).toBeInTheDocument();
    expect(screen.getByText('5.00 MB')).toBeInTheDocument();
    expect(screen.getByText(/Timeout al conectar con ImgBB/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Reintentar fallidos \(1\)/i }));
    await waitFor(() => expect(postSpy).toHaveBeenCalledWith('/admin/media-migration/retry-failed'));

    fireEvent.click(screen.getByRole('button', { name: /Ejecutar ciclo ahora/i }));
    await waitFor(() => expect(postSpy).toHaveBeenCalledWith('/admin/media-migration/run-now'));

    fireEvent.click(screen.getByRole('button', { name: /^Reintentar$/i }));
    await waitFor(() => expect(postSpy).toHaveBeenCalledWith('/admin/media-migration/jobs/job-failed-1/retry'));

    fireEvent.change(screen.getByLabelText('Filtrar estado de migración'), { target: { value: 'failed' } });
    await waitFor(() => expect(getSpy).toHaveBeenCalledWith(expect.stringContaining('status=failed')));
  });
});
