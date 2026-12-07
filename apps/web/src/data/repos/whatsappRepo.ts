import {
  isGatewayOnline,
  maskPhone,
  normalizeIndianPhone,
  type OtpPurpose,
  type WaLang,
  type WaOutboxKind,
  type WaSessionStatus,
  type WaTemplateKey,
} from '@shopsathi/shared';
import { isSupabaseConfigured, supabase } from '../../lib/supabase';

export interface WaSessionView {
  status: WaSessionStatus;
  gatewayOnline: boolean;
  phoneMasked: string | null;
  pairingCode: string | null;
  qrData: string | null;
  lastConnectedAt: string | null;
  lastError: string | null;
  hourlyCap: number;
  dailyCap: number;
  consecutiveFailures: number;
  killSwitch: boolean;
  settings: {
    auto_bill: boolean;
    coin_updates: boolean;
    due_reminders: boolean;
    owner_daily_summary: boolean;
    marketing: boolean;
  };
}

export interface WaMessageLogItem {
  id: string;
  outboxId: string | null;
  kind: string;
  maskedPhone: string;
  status: string;
  errorCode: string | null;
  createdAt: string;
}

const DEFAULT_VIEW: WaSessionView = {
  status: 'unlinked',
  gatewayOnline: false,
  phoneMasked: null,
  pairingCode: null,
  qrData: null,
  lastConnectedAt: null,
  lastError: null,
  hourlyCap: 60,
  dailyCap: 300,
  consecutiveFailures: 0,
  killSwitch: false,
  settings: {
    auto_bill: true,
    coin_updates: true,
    due_reminders: true,
    owner_daily_summary: false,
    marketing: false,
  },
};

export const whatsappRepo = {
  async getSessionStatus(orgId: string, isOwner = false): Promise<WaSessionView> {
    if (!isSupabaseConfigured || !supabase) return DEFAULT_VIEW;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return DEFAULT_VIEW;

    try {
      const [{ data: statusData }, { data: beats }] = await Promise.all([
        supabase.rpc('get_wa_session_status', { p_org_id: orgId }),
        supabase
          .from('wa_gateway_heartbeat')
          .select('beat_at')
          .order('beat_at', { ascending: false })
          .limit(1),
      ]);

      const latestBeat = beats?.[0]?.beat_at as string | undefined;
      const gatewayOnline = isGatewayOnline(latestBeat);

      let pairingCode: string | null = null;
      let qrData: string | null = null;
      if (isOwner && statusData?.status === 'pairing') {
        const { data: priv } = await supabase
          .from('wa_sessions')
          .select('pairing_code, qr_data')
          .eq('org_id', orgId)
          .eq('scope', 'org')
          .maybeSingle();
        pairingCode = (priv?.pairing_code as string | null) ?? null;
        qrData = (priv?.qr_data as string | null) ?? null;
      }

      if (!statusData) return { ...DEFAULT_VIEW, gatewayOnline };

      return {
        status: (statusData.status as WaSessionStatus) ?? 'unlinked',
        gatewayOnline,
        phoneMasked: (statusData.phone_masked as string | null) ?? null,
        pairingCode,
        qrData,
        lastConnectedAt: (statusData.last_connected_at as string | null) ?? null,
        lastError: (statusData.last_error as string | null) ?? null,
        hourlyCap: Number(statusData.hourly_cap ?? 60),
        dailyCap: Number(statusData.daily_cap ?? 300),
        consecutiveFailures: Number(statusData.consecutive_failures ?? 0),
        killSwitch: Boolean(statusData.kill_switch),
        settings: {
          auto_bill: Boolean(statusData.settings?.auto_bill ?? true),
          coin_updates: Boolean(statusData.settings?.coin_updates ?? true),
          due_reminders: Boolean(statusData.settings?.due_reminders ?? true),
          owner_daily_summary: Boolean(statusData.settings?.owner_daily_summary ?? false),
          marketing: Boolean(statusData.settings?.marketing ?? false),
        },
      };
    } catch {
      return DEFAULT_VIEW;
    }
  },

  async requestLink(orgId: string, phoneInput: string): Promise<void> {
    const e164 = normalizeIndianPhone(phoneInput);
    if (!e164) throw new Error('Invalid Indian mobile number');
    if (!supabase) throw new Error('Supabase not configured');
    const { error } = await supabase.rpc('request_wa_link', {
      p_org_id: orgId,
      p_pairing_phone: e164,
    });
    if (error) throw new Error(error.message);
  },

  async unlink(orgId: string): Promise<void> {
    if (!supabase) throw new Error('Supabase not configured');
    const { error } = await supabase.rpc('unlink_wa_session', { p_org_id: orgId });
    if (error) throw new Error(error.message);
  },

  async toggleKillSwitch(orgId: string, paused: boolean): Promise<void> {
    if (!supabase) throw new Error('Supabase not configured');
    const { error } = await supabase.rpc('toggle_wa_kill_switch', {
      p_org_id: orgId,
      p_paused: paused,
    });
    if (error) throw new Error(error.message);
  },

  async updateSettings(orgId: string, settings: Partial<WaSessionView['settings']>): Promise<void> {
    if (!supabase) throw new Error('Supabase not configured');
    const { error } = await supabase.rpc('update_wa_session_settings', {
      p_org_id: orgId,
      p_settings: settings,
    });
    if (error) throw new Error(error.message);
  },

  async queueOutboxMessage(input: {
    orgId: string;
    businessId: string;
    toPhone: string;
    kind: Extract<WaOutboxKind, 'bill' | 'coin_update' | 'due_reminder'>;
    templateKey: WaTemplateKey;
    params: Record<string, string | number>;
    lang: WaLang;
    dedupeKey: string;
  }): Promise<{ ok: boolean; outboxId?: string; reason?: string }> {
    const e164 = normalizeIndianPhone(input.toPhone);
    if (!e164) return { ok: false, reason: 'invalid_phone' };
    if (
      !isSupabaseConfigured ||
      !supabase ||
      (typeof navigator !== 'undefined' && !navigator.onLine)
    ) {
      return { ok: false, reason: 'offline' };
    }

    const { data, error } = await supabase
      .from('wa_outbox')
      .insert({
        org_id: input.orgId,
        business_id: input.businessId,
        scope: 'org',
        to_phone: e164,
        kind: input.kind,
        priority: input.kind === 'bill' ? 1 : 2,
        template_key: input.templateKey,
        params: input.params,
        lang: input.lang,
        dedupe_key: input.dedupeKey,
      })
      .select('id')
      .single();

    if (error) {
      return { ok: false, reason: error.message };
    }
    return { ok: true, outboxId: data?.id as string };
  },

  async getOutboxStatus(
    outboxId: string,
  ): Promise<{ status: string; errorCode: string | null } | null> {
    if (!isSupabaseConfigured || !supabase) return null;
    const { data } = await supabase
      .from('wa_outbox')
      .select('status, error_code')
      .eq('id', outboxId)
      .maybeSingle();
    if (!data) return null;
    return { status: data.status as string, errorCode: (data.error_code as string | null) ?? null };
  },

  async listMessageLogs(orgId: string, phoneFilter?: string): Promise<WaMessageLogItem[]> {
    if (!isSupabaseConfigured || !supabase) return [];
    try {
      let q = supabase
        .from('wa_message_log')
        .select('id, outbox_id, kind, masked_phone, status, error_code, created_at')
        .eq('org_id', orgId)
        .order('created_at', { ascending: false })
        .limit(20);

      if (phoneFilter) {
        q = q.eq('masked_phone', maskPhone(phoneFilter));
      }

      const { data } = await q;
      return (data ?? []).map((r: Record<string, unknown>) => ({
        id: r.id as string,
        outboxId: (r.outbox_id as string | null) ?? null,
        kind: r.kind as string,
        maskedPhone: r.masked_phone as string,
        status: r.status as string,
        errorCode: (r.error_code as string | null) ?? null,
        createdAt: r.created_at as string,
      }));
    } catch {
      return [];
    }
  },

  async getDashboardStats(
    orgId: string,
  ): Promise<{ failedLast24h: number; isOptedOut: (phone: string) => Promise<boolean> }> {
    if (!isSupabaseConfigured || !supabase) {
      return { failedLast24h: 0, isOptedOut: async () => false };
    }
    try {
      const dayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
      const { count } = await supabase
        .from('wa_message_log')
        .select('id', { count: 'exact', head: true })
        .eq('org_id', orgId)
        .eq('status', 'failed')
        .gte('created_at', dayAgo);

      return {
        failedLast24h: count ?? 0,
        isOptedOut: async () => false,
      };
    } catch {
      return { failedLast24h: 0, isOptedOut: async () => false };
    }
  },

  async requestOtp(input: {
    orgId: string;
    businessId: string;
    purpose: Extract<OtpPurpose, 'coin_redeem' | 'customer_verify'>;
    phone: string;
    lang: WaLang;
  }): Promise<{
    sent: boolean;
    fallback?: 'manager_pin';
    reason?: string;
    error?: string;
    waitSeconds?: number;
  }> {
    if (
      !isSupabaseConfigured ||
      !supabase ||
      (typeof navigator !== 'undefined' && !navigator.onLine)
    ) {
      return { sent: false, fallback: 'manager_pin', reason: 'offline' };
    }
    try {
      const { data, error } = await supabase.functions.invoke('wa-otp-request', { body: input });
      if (error) return { sent: false, error: error.message };
      return data as {
        sent: boolean;
        fallback?: 'manager_pin';
        reason?: string;
        error?: string;
        waitSeconds?: number;
      };
    } catch {
      return { sent: false, fallback: 'manager_pin', reason: 'network_error' };
    }
  },

  async verifyOtp(input: {
    orgId: string;
    purpose: Extract<OtpPurpose, 'coin_redeem' | 'customer_verify'>;
    phone: string;
    code: string;
    customerId?: string;
    billDraftId?: string;
  }): Promise<{ verified: boolean; reason?: string; redemptionToken?: string }> {
    if (!supabase) return { verified: false, reason: 'invalid' };
    const { data, error } = await supabase.functions.invoke('wa-otp-verify', { body: input });
    if (error) return { verified: false, reason: 'invalid' };
    return data as { verified: boolean; reason?: string; redemptionToken?: string };
  },

  async requestOwnerRecoveryOtp(
    username: string,
    lang: WaLang,
  ): Promise<{ ok: boolean; message: string }> {
    if (!supabase) throw new Error('Supabase not configured');
    const { data, error } = await supabase.functions.invoke('owner-recovery-otp', {
      body: { action: 'request', username, lang },
    });
    if (error) throw new Error(error.message);
    return data as { ok: boolean; message: string };
  },

  async resetOwnerPasswordWithOtp(
    username: string,
    code: string,
    newPassword: string,
  ): Promise<{ ok: boolean; error?: string }> {
    if (!supabase) return { ok: false, error: 'Supabase not configured' };
    const { data, error } = await supabase.functions.invoke('owner-recovery-otp', {
      body: { action: 'reset', username, code, newPassword },
    });
    if (error) return { ok: false, error: error.message };
    return data as { ok: boolean; error?: string };
  },
};
