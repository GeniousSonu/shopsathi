import type { SupabaseClient } from '@supabase/supabase-js';
import type { WaLang, WaOutboxKind, WaSessionStatus, WaTemplateKey } from '@shopsathi/shared';
import { maskPhone } from '@shopsathi/shared';
import { hmacSha256Hex } from './crypto.js';

export interface WaSessionRow {
  id: string;
  scope: 'org' | 'platform';
  org_id: string | null;
  status: WaSessionStatus;
  phone_masked: string | null;
  pairing_phone: string | null;
  pairing_code: string | null;
  qr_data: string | null;
  last_connected_at: string | null;
  last_error: string | null;
  hourly_cap: number;
  daily_cap: number;
  consecutive_failures: number;
  kill_switch: boolean;
  settings: {
    auto_bill?: boolean;
    coin_updates?: boolean;
    due_reminders?: boolean;
    owner_daily_summary?: boolean;
    marketing?: boolean;
  };
  created_at: string;
  updated_at: string;
}

export interface WaOutboxRow {
  id: string;
  org_id: string | null;
  business_id: string | null;
  scope: 'org' | 'platform';
  to_phone: string;
  kind: WaOutboxKind;
  priority: number;
  template_key: WaTemplateKey;
  params: Record<string, string | number>;
  lang: WaLang;
  status: string;
  attempts: number;
  next_attempt_at: string;
  provider_message_id: string | null;
  error_code: string | null;
  dedupe_key: string;
  created_at: string;
}

export interface CachedJid {
  phone_e164: string;
  exists_on_wa: boolean;
  jid: string | null;
  lid: string | null;
  checked_at: string;
}

export interface GatewayStore {
  listActiveSessions(includePlatform: boolean, limit: number): Promise<WaSessionRow[]>;
  getSessionById(sessionId: string): Promise<WaSessionRow | null>;
  updateSession(sessionId: string, patch: Partial<WaSessionRow>): Promise<void>;
  clearAuthState(sessionId: string): Promise<void>;
  claimOutbox(gatewayId: string, limit: number): Promise<WaOutboxRow[]>;
  updateOutbox(outboxId: string, patch: Record<string, unknown>): Promise<void>;
  updateOutboxByProviderMessageId(
    providerMessageId: string,
    status: 'sent' | 'delivered' | 'read',
  ): Promise<void>;
  isOptedOut(orgId: string, e164: string): Promise<boolean>;
  recordOptOut(orgId: string, e164: string): Promise<void>;
  hasCustomerConsent(orgId: string, e164: string): Promise<boolean>;
  countSentSince(
    orgId: string | null,
    scope: 'org' | 'platform',
    sinceIso: string,
  ): Promise<{
    total: number;
    campaigns: number;
  }>;
  getCachedJid(e164: string): Promise<CachedJid | null>;
  upsertCachedJid(entry: CachedJid): Promise<void>;
  insertMessageLog(entry: {
    outbox_id: string;
    org_id: string | null;
    kind: string;
    masked_phone: string;
    status: string;
    error_code?: string | null;
    sent_at?: string | null;
  }): Promise<void>;
  enqueueOwnerAlert(orgId: string, summary: string): Promise<void>;
  upsertHeartbeat(gatewayId: string, version: string, sessionCount: number): Promise<void>;
}

export class SupabaseGatewayStore implements GatewayStore {
  constructor(
    private readonly supabase: SupabaseClient,
    private readonly otpHmacSecret: string,
  ) {}

  async listActiveSessions(includePlatform: boolean, limit: number): Promise<WaSessionRow[]> {
    let q = this.supabase
      .from('wa_sessions')
      .select('*')
      .in('status', ['pairing', 'connected', 'paused'])
      .limit(limit);
    if (!includePlatform) {
      q = q.eq('scope', 'org');
    }
    const { data, error } = await q;
    if (error) throw new Error(error.message);
    return (data ?? []) as WaSessionRow[];
  }

  async getSessionById(sessionId: string): Promise<WaSessionRow | null> {
    const { data, error } = await this.supabase
      .from('wa_sessions')
      .select('*')
      .eq('id', sessionId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return (data as WaSessionRow | null) ?? null;
  }

  async updateSession(sessionId: string, patch: Partial<WaSessionRow>): Promise<void> {
    const { error } = await this.supabase
      .from('wa_sessions')
      .update({ ...patch, updated_at: new Date().toISOString() })
      .eq('id', sessionId);
    if (error) throw new Error(error.message);
  }

  async clearAuthState(sessionId: string): Promise<void> {
    await this.supabase.from('wa_auth_state').delete().eq('session_id', sessionId);
  }

  async claimOutbox(gatewayId: string, limit: number): Promise<WaOutboxRow[]> {
    const { data, error } = await this.supabase.rpc('claim_wa_outbox', {
      p_gateway_id: gatewayId,
      p_limit: limit,
    });
    if (error) throw new Error(error.message);
    return (data ?? []) as WaOutboxRow[];
  }

  async updateOutbox(outboxId: string, patch: Record<string, unknown>): Promise<void> {
    const { error } = await this.supabase
      .from('wa_outbox')
      .update({ ...patch, updated_at: new Date().toISOString() })
      .eq('id', outboxId);
    if (error) throw new Error(error.message);
  }

  async updateOutboxByProviderMessageId(
    providerMessageId: string,
    status: 'sent' | 'delivered' | 'read',
  ): Promise<void> {
    const now = new Date().toISOString();
    const { data: outbox } = await this.supabase
      .from('wa_outbox')
      .update({ status, updated_at: now })
      .eq('provider_message_id', providerMessageId)
      .select('id')
      .maybeSingle();

    if (outbox?.id) {
      const logPatch: Record<string, unknown> = { status };
      if (status === 'delivered') logPatch.delivered_at = now;
      if (status === 'read') logPatch.read_at = now;
      await this.supabase.from('wa_message_log').update(logPatch).eq('outbox_id', outbox.id);
    }
  }

  async isOptedOut(orgId: string, e164: string): Promise<boolean> {
    const phoneHash = hmacSha256Hex(this.otpHmacSecret, e164);
    const { data } = await this.supabase
      .from('wa_optouts')
      .select('phone_hash')
      .eq('org_id', orgId)
      .eq('phone_hash', phoneHash)
      .maybeSingle();
    return Boolean(data);
  }

  async recordOptOut(orgId: string, e164: string): Promise<void> {
    const phoneHash = hmacSha256Hex(this.otpHmacSecret, e164);
    await this.supabase
      .from('wa_optouts')
      .upsert(
        { org_id: orgId, phone_hash: phoneHash, opted_out_at: new Date().toISOString() },
        { onConflict: 'org_id,phone_hash' },
      );
  }

  async hasCustomerConsent(orgId: string, e164: string): Promise<boolean> {
    const { data } = await this.supabase
      .from('customers')
      .select('whatsapp_ok, anonymized_at')
      .eq('org_id', orgId)
      .eq('phone', e164)
      .maybeSingle();
    return Boolean(data && data.whatsapp_ok && !data.anonymized_at);
  }

  async countSentSince(
    orgId: string | null,
    scope: 'org' | 'platform',
    sinceIso: string,
  ): Promise<{ total: number; campaigns: number }> {
    let q = this.supabase
      .from('wa_outbox')
      .select('kind')
      .eq('scope', scope)
      .in('status', ['sent', 'delivered', 'read'])
      .gte('sent_at', sinceIso);
    if (orgId) q = q.eq('org_id', orgId);

    const { data } = await q;
    const rows = data ?? [];
    return {
      total: rows.length,
      campaigns: rows.filter((r) => r.kind === 'campaign').length,
    };
  }

  async getCachedJid(e164: string): Promise<CachedJid | null> {
    const { data } = await this.supabase
      .from('wa_jid_cache')
      .select('*')
      .eq('phone_e164', e164)
      .maybeSingle();
    return (data as CachedJid | null) ?? null;
  }

  async upsertCachedJid(entry: CachedJid): Promise<void> {
    await this.supabase.from('wa_jid_cache').upsert(entry, { onConflict: 'phone_e164' });
  }

  async insertMessageLog(entry: {
    outbox_id: string;
    org_id: string | null;
    kind: string;
    masked_phone: string;
    status: string;
    error_code?: string | null;
    sent_at?: string | null;
  }): Promise<void> {
    await this.supabase.from('wa_message_log').insert({
      outbox_id: entry.outbox_id,
      org_id: entry.org_id,
      kind: entry.kind,
      masked_phone: entry.masked_phone || maskPhone('0000'),
      status: entry.status,
      error_code: entry.error_code ?? null,
      sent_at: entry.sent_at ?? null,
    });
  }

  async enqueueOwnerAlert(orgId: string, summary: string): Promise<void> {
    const { data: biz } = await this.supabase
      .from('businesses')
      .select('name, phone')
      .eq('org_id', orgId)
      .limit(1)
      .maybeSingle();
    if (!biz?.phone) return;
    await this.supabase.from('wa_outbox').insert({
      org_id: orgId,
      scope: 'org',
      to_phone: biz.phone,
      kind: 'owner_alert',
      priority: 2,
      template_key: 'owner_alert',
      params: { shopName: biz.name, summary },
      lang: 'en',
      dedupe_key: `owner-alert-${orgId}-${Date.now()}`,
    });
  }

  async upsertHeartbeat(gatewayId: string, version: string, sessionCount: number): Promise<void> {
    await this.supabase.from('wa_gateway_heartbeat').upsert(
      {
        gateway_id: gatewayId,
        beat_at: new Date().toISOString(),
        version,
        session_count: sessionCount,
      },
      { onConflict: 'gateway_id' },
    );
  }
}
