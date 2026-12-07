import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import VaultApp from '@/components/VaultApp';
import { useVaultStore, resetWriteQueueForTests } from '@/store/vaultStore';
import { createVault } from '@/lib/vaultService';

describe('Finding 1 Regression — Cloud Auth Fail-Closed Behavior', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    localStorage.clear();
    resetWriteQueueForTests();
    useVaultStore.getState().lock({ broadcast: false });
    vi.restoreAllMocks();
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it('fails closed (never falls back to local-only) when /api/auth/session throws a network error', async () => {
    // Even if a local encrypted vault exists in localStorage, a failed session check MUST NOT bypass auth!
    await createVault('ExistingLocalVault!2026');

    const fetchMock = vi.fn().mockRejectedValueOnce(new Error('Network offline'));
    vi.stubGlobal('fetch', fetchMock);

    render(<VaultApp />);

    await waitFor(() => {
      expect(screen.getByText(/Authentication Check Failed/i)).toBeInTheDocument();
    });
    expect(screen.getByText(/Retry Authentication Check/i)).toBeInTheDocument();
    expect(screen.queryByText(/Unlock Vault/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Create Encrypted Vault/i)).not.toBeInTheDocument();

    // Clicking Retry recovers once /api/auth/session responds with cloud sign_in
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          mode: 'cloud',
          step: 'sign_in',
          userEmail: null,
          userId: null,
          aal: null,
          hasTotpFactor: false,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    fireEvent.click(screen.getByText(/Retry Authentication Check/i));
    await waitFor(() => {
      expect(screen.getByText(/Continue to MFA Verification/i)).toBeInTheDocument();
    });
  });

  it('fails closed when /api/auth/session returns HTTP 503 or 500', async () => {
    await createVault('ExistingLocalVault!2026');

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            error: 'Authentication service unavailable.',
          }),
          { status: 503, headers: { 'Content-Type': 'application/json' } }
        )
      )
    );

    render(<VaultApp />);

    await waitFor(() => {
      expect(screen.getByText(/Authentication Check Failed/i)).toBeInTheDocument();
      expect(screen.getByText(/Authentication service unavailable/i)).toBeInTheDocument();
    });
    expect(screen.queryByText(/Unlock Vault/i)).not.toBeInTheDocument();
  });

  it('rejects a local-only response even when a cached vault exists', async () => {
    await createVault('ExplicitLocalVault!2026');

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            mode: 'local',
            step: 'local_only',
            userEmail: null,
            userId: null,
            aal: null,
            hasTotpFactor: false,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      )
    );

    render(<VaultApp />);

    await waitFor(() => {
      expect(screen.getByText(/Authentication Check Failed/i)).toBeInTheDocument();
      expect(screen.queryByText(/Unlock Vault/i)).not.toBeInTheDocument();
    });
  });

  it('never treats an aal1 response as an authenticated session', async () => {
    await createVault('PendingAdministrator!2026');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({
      mode: 'cloud', step: 'authenticated', aal: 'aal1', hasTotpFactor: true,
    }))));
    render(<VaultApp />);
    expect(await screen.findByText(/Authentication Check Failed/i)).toBeInTheDocument();
    expect(screen.queryByText(/Unlock Vault/i)).not.toBeInTheDocument();
  });
});
