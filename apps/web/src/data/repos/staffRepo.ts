import { generateUuidV7, type PermissionSet, type RoleName } from '@shopsathi/shared';
import { db, type LocalAuditLog, type LocalAuthAccount } from '../../lib/db';
import { hashSaltedSecret, randomHex } from '../../lib/crypto';
import { enqueueOutbox } from '../sync/syncEngine';
import { authRepo, type CreateStaffInput } from './authRepo';

export const staffRepo = {
  async listStaff(orgId: string): Promise<LocalAuthAccount[]> {
    const accounts = await db.authAccounts.where('orgId').equals(orgId).toArray();
    return accounts.filter((a) => a.role !== 'owner');
  },

  async createStaff(input: CreateStaffInput, actorId: string): Promise<LocalAuthAccount> {
    const acc = await authRepo.createLocalStaff(input);
    const now = new Date().toISOString();
    const audit: LocalAuditLog = {
      id: generateUuidV7(),
      orgId: input.orgId,
      businessId: input.businessId,
      actor: actorId,
      action: 'staff_created',
      entity: 'memberships',
      entityId: acc.id,
      meta: { username: acc.username, role: acc.role },
      createdAt: now,
      updatedAt: now,
    };
    await db.transaction('rw', [db.auditLog, db.outbox], async () => {
      await db.auditLog.put(audit);
      await enqueueOutbox(
        db,
        'audit_log',
        'insert',
        audit.id,
        audit as unknown as Record<string, unknown>,
      );
    });
    return acc;
  },

  async setStaffActive(
    orgId: string,
    userId: string,
    active: boolean,
    actorId: string,
  ): Promise<void> {
    const now = new Date().toISOString();
    const audit: LocalAuditLog = {
      id: generateUuidV7(),
      orgId,
      businessId: null,
      actor: actorId,
      action: active ? 'staff_enabled' : 'staff_disabled',
      entity: 'memberships',
      entityId: userId,
      meta: {},
      createdAt: now,
      updatedAt: now,
    };
    await db.transaction('rw', [db.authAccounts, db.auditLog, db.outbox], async () => {
      await db.authAccounts.update(userId, { active, updatedAt: now });
      await db.auditLog.put(audit);
      await enqueueOutbox(
        db,
        'audit_log',
        'insert',
        audit.id,
        audit as unknown as Record<string, unknown>,
      );
    });
  },

  async updatePermissions(params: {
    orgId: string;
    userId: string;
    role: RoleName;
    permissions: Partial<PermissionSet>;
    maxDiscountPercent: number;
    actorId: string;
  }): Promise<void> {
    const now = new Date().toISOString();
    const audit: LocalAuditLog = {
      id: generateUuidV7(),
      orgId: params.orgId,
      businessId: null,
      actor: params.actorId,
      action: 'permissions_updated',
      entity: 'memberships',
      entityId: params.userId,
      meta: { role: params.role, maxDiscountPercent: params.maxDiscountPercent },
      createdAt: now,
      updatedAt: now,
    };
    await db.transaction('rw', [db.authAccounts, db.auditLog, db.outbox], async () => {
      await db.authAccounts.update(params.userId, {
        role: params.role,
        permissions: params.permissions,
        maxDiscountPercent: params.maxDiscountPercent,
        updatedAt: now,
      });
      await db.auditLog.put(audit);
      await enqueueOutbox(
        db,
        'audit_log',
        'insert',
        audit.id,
        audit as unknown as Record<string, unknown>,
      );
    });
  },

  async resetStaffPin(userId: string, newPin: string): Promise<void> {
    const salt = randomHex(16);
    const secretHash = await hashSaltedSecret(newPin, salt);
    await db.authAccounts.update(userId, {
      salt,
      secretHash,
      failedAttempts: 0,
      lockedUntil: null,
      updatedAt: new Date().toISOString(),
    });
  },

  async listAuditLog(orgId: string): Promise<LocalAuditLog[]> {
    const rows = await db.auditLog.where('orgId').equals(orgId).reverse().sortBy('createdAt');
    return rows.slice(0, 30);
  },
};
