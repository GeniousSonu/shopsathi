import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import QRCode from 'qrcode';
import { MessageCircle, PauseCircle, PlayCircle, QrCode, RefreshCw, Unlink } from 'lucide-react';
import { formatINR } from '@tillivo/shared';
import { useAuth } from '../auth/AuthContext';
import { businessRepo } from '../../data/repos/businessRepo';
import { whatsappRepo, type WaSessionView } from '../../data/repos/whatsappRepo';

export function WhatsAppSettingsCard() {
  const { t, i18n } = useTranslation();
  const { session, business, refreshSession } = useAuth();

  const [wa, setWa] = useState<WaSessionView | null>(null);
  const [phoneInput, setPhoneInput] = useState('');
  const [showQr, setShowQr] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [testSent, setTestSent] = useState(false);

  const load = useCallback(async () => {
    if (!session) return;
    const view = await whatsappRepo.getSessionStatus(session.orgId, session.role === 'owner');
    setWa(view);
  }, [session]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!wa || wa.status !== 'pairing') return;
    const timer = setInterval(() => void load(), 3000);
    return () => clearInterval(timer);
  }, [wa, load]);

  useEffect(() => {
    if (!wa?.qrData || !showQr) {
      setQrDataUrl(null);
      return;
    }
    void QRCode.toDataURL(wa.qrData, { width: 220, margin: 1 })
      .then(setQrDataUrl)
      .catch(() => {});
  }, [wa?.qrData, showQr]);

  if (!session || session.role !== 'owner' || !wa) return null;

  const statusBadge = () => {
    if (!wa.gatewayOnline)
      return { label: t('wa.status.gatewayOffline'), cls: 'bg-surface-2 text-ink-2' };
    switch (wa.status) {
      case 'connected':
        return { label: t('wa.status.connected'), cls: 'bg-success-soft text-success' };
      case 'pairing':
        return { label: t('wa.status.pairing'), cls: 'bg-accent-soft text-accent' };
      case 'needs_relink':
        return { label: t('wa.status.needsRelink'), cls: 'bg-danger-soft text-danger' };
      case 'paused':
      case 'suspected_banned':
        return { label: t('wa.status.paused'), cls: 'bg-danger-soft text-danger' };
      default:
        return { label: t('wa.status.unlinked'), cls: 'bg-surface-2 text-ink-2' };
    }
  };

  const badge = statusBadge();

  const handleLink = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await whatsappRepo.requestLink(session.orgId, phoneInput);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('wa.linkError'));
    } finally {
      setBusy(false);
    }
  };

  const handleUnlink = async () => {
    setBusy(true);
    setError(null);
    try {
      await whatsappRepo.unlink(session.orgId);
      await load();
    } finally {
      setBusy(false);
    }
  };

  const handleTogglePause = async () => {
    setBusy(true);
    try {
      await whatsappRepo.toggleKillSwitch(session.orgId, !wa.killSwitch && wa.status !== 'paused');
      await load();
    } finally {
      setBusy(false);
    }
  };

  const handleToggleSetting = async (key: keyof WaSessionView['settings'], value: boolean) => {
    await whatsappRepo.updateSettings(session.orgId, { [key]: value });
    await load();
  };

  const handleSendTest = async () => {
    if (!business?.phone) {
      setError(t('wa.noBusinessPhone'));
      return;
    }
    setError(null);
    const lang = (['en', 'hi', 'bn', 'or'].includes(i18n.language) ? i18n.language : 'en') as
      'en' | 'hi' | 'bn' | 'or';
    const res = await whatsappRepo.queueOutboxMessage({
      orgId: session.orgId,
      businessId: business.id,
      toPhone: business.phone,
      kind: 'bill',
      templateKey: 'bill',
      params: {
        shopName: business.name,
        billNo: 'TEST-001',
        total: formatINR(10000, { locale: lang }),
        coinsLine: '',
        billUrl: window.location.origin,
      },
      lang,
      dedupeKey: `test-${session.orgId}-${Date.now()}`,
    });
    if (res.ok) {
      setTestSent(true);
      setTimeout(() => setTestSent(false), 3000);
    } else {
      setError(res.reason ?? t('wa.testFailed'));
    }
  };

  const handleRedeemModeChange = async (mode: 'off' | 'manager_pin' | 'whatsapp_otp') => {
    if (!business) return;
    await businessRepo.updateBusinessSettings(business.id, {
      redeemVerification: mode,
      requirePinForRedeem: mode !== 'off',
    });
    await refreshSession();
  };

  return (
    <div className="rounded-md border border-border bg-surface p-4 space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <MessageCircle className="h-5 w-5 text-success" strokeWidth={1.75} aria-hidden="true" />
          <h2 className="text-heading text-ink">{t('wa.title')}</h2>
        </div>
        <div className="flex items-center gap-2">
          <span className={`rounded-sm px-2.5 py-1 text-caption font-medium ${badge.cls}`}>
            {badge.label}
          </span>
          <button
            type="button"
            onClick={() => void load()}
            aria-label={t('wa.refresh')}
            className="inline-flex h-10 w-10 items-center justify-center rounded-md border border-border text-ink-2"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      <p className="rounded-sm bg-surface-2 px-3 py-2 text-caption text-ink-2">
        {t('wa.unofficialNotice')}
      </p>

      {error && (
        <div role="alert" className="rounded-sm bg-danger-soft px-3 py-2 text-label text-danger">
          {error}
        </div>
      )}

      {wa.phoneMasked && (
        <div className="flex items-center justify-between text-label">
          <span className="text-ink-2">{t('wa.linkedNumber')}</span>
          <span className="font-mono text-ink">{wa.phoneMasked}</span>
        </div>
      )}

      <div className="text-caption text-ink-2">
        {t('wa.capsLabel', { hourly: wa.hourlyCap, daily: wa.dailyCap })}
      </div>

      {wa.status === 'pairing' && (
        <div className="rounded-md border border-accent bg-accent-soft p-4 space-y-3">
          {wa.pairingCode ? (
            <div className="text-center space-y-1">
              <p className="text-caption text-ink-2">{t('wa.pairingCodeLabel')}</p>
              <p
                className="text-display font-mono tracking-widest text-ink"
                data-testid="wa-pairing-code"
              >
                {wa.pairingCode}
              </p>
            </div>
          ) : (
            <p className="text-label text-ink-2">{t('wa.waitingForCode')}</p>
          )}
          <p className="text-caption text-ink">{t('wa.pairingSteps')}</p>
          <button
            type="button"
            onClick={() => setShowQr((v) => !v)}
            className="inline-flex items-center gap-1.5 text-label text-accent min-h-touch"
          >
            <QrCode className="h-4 w-4" aria-hidden="true" />
            <span>{showQr ? t('wa.hideQr') : t('wa.showQr')}</span>
          </button>
          {showQr && qrDataUrl && (
            <img
              src={qrDataUrl}
              alt="WhatsApp QR"
              className="mx-auto rounded-sm border border-border"
            />
          )}
        </div>
      )}

      {(wa.status === 'unlinked' || wa.status === 'needs_relink') && (
        <form onSubmit={(e) => void handleLink(e)} className="space-y-2">
          <label htmlFor="wa-link-phone" className="block text-label text-ink">
            {t('wa.enterShopNumber')}
          </label>
          <div className="flex gap-2">
            <input
              id="wa-link-phone"
              type="tel"
              placeholder="9876543210"
              value={phoneInput}
              onChange={(e) => setPhoneInput(e.target.value)}
              className="flex-1 h-12 rounded-md border border-border bg-surface px-3 text-body text-ink tabular-nums"
            />
            <button
              type="submit"
              disabled={busy}
              className="rounded-md bg-accent hover:bg-accent-hover px-4 min-h-touch text-label font-semibold text-on-accent"
            >
              {t('wa.linkButton')}
            </button>
          </div>
        </form>
      )}

      {wa.status !== 'unlinked' && (
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleTogglePause()}
            className="inline-flex items-center justify-center gap-2 rounded-md border border-border bg-surface min-h-touch px-3 text-label text-ink"
          >
            {wa.killSwitch || wa.status === 'paused' ? (
              <>
                <PlayCircle className="h-4 w-4 text-success" aria-hidden="true" />
                <span>{t('wa.resume')}</span>
              </>
            ) : (
              <>
                <PauseCircle className="h-4 w-4 text-danger" aria-hidden="true" />
                <span>{t('wa.pause')}</span>
              </>
            )}
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => void handleUnlink()}
            className="inline-flex items-center justify-center gap-2 rounded-md border border-danger bg-surface min-h-touch px-3 text-label text-danger"
          >
            <Unlink className="h-4 w-4" aria-hidden="true" />
            <span>{t('wa.unlink')}</span>
          </button>
        </div>
      )}

      {wa.status === 'connected' && (
        <button
          type="button"
          onClick={() => void handleSendTest()}
          className="inline-flex w-full items-center justify-center rounded-md border border-border bg-surface min-h-touch px-3 text-label text-ink"
        >
          {testSent ? t('wa.testQueued') : t('wa.sendTest')}
        </button>
      )}

      <div className="border-t border-border pt-3 space-y-2">
        <p className="text-label text-ink">{t('wa.notificationsTitle')}</p>
        {(
          [
            ['auto_bill', t('wa.toggleAutoBill')],
            ['coin_updates', t('wa.toggleCoinUpdates')],
            ['due_reminders', t('wa.toggleDueReminders')],
            ['owner_daily_summary', t('wa.toggleDailySummary')],
            ['marketing', t('wa.toggleMarketing')],
          ] as const
        ).map(([key, label]) => (
          <label
            key={key}
            className="flex items-center justify-between min-h-touch text-label text-ink"
          >
            <span>{label}</span>
            <input
              type="checkbox"
              checked={wa.settings[key]}
              onChange={(e) => void handleToggleSetting(key, e.target.checked)}
              className="h-5 w-5"
            />
          </label>
        ))}
      </div>

      {business && (
        <div className="border-t border-border pt-3 space-y-2">
          <label htmlFor="redeem-verify-mode" className="block text-label text-ink">
            {t('wa.redeemVerificationLabel')}
          </label>
          <select
            id="redeem-verify-mode"
            value={
              business.redeemVerification ?? (business.requirePinForRedeem ? 'manager_pin' : 'off')
            }
            onChange={(e) =>
              void handleRedeemModeChange(e.target.value as 'off' | 'manager_pin' | 'whatsapp_otp')
            }
            className="w-full h-12 rounded-md border border-border bg-surface px-3 text-body text-ink"
          >
            <option value="off">{t('wa.redeemModeOff')}</option>
            <option value="manager_pin">{t('wa.redeemModePin')}</option>
            <option value="whatsapp_otp">{t('wa.redeemModeOtp')}</option>
          </select>
        </div>
      )}
    </div>
  );
}
