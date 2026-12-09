import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowDown, ArrowLeft, ArrowUp, Copy, Pencil, Plus, Trash2 } from 'lucide-react';
import { MAX_CATEGORY_NAME_LENGTH, hasPermission } from '@tillivo/shared';
import { useAuth } from '../auth/AuthContext';
import { categoryRepo, type CategoryWithCount } from '../../data/repos/categoryRepo';
import { businessRepo } from '../../data/repos/businessRepo';
import type { LocalBusiness } from '../../lib/db';
import { useAction } from '../../hooks/useAction';
import { ActionButton } from '../../components/ActionButton';

export function CategoriesPage() {
  const { t } = useTranslation();
  const { session, accessEvaluation } = useAuth();
  const isReadOnly = accessEvaluation.state === 'read_only';

  const membership = session
    ? {
        role: session.role,
        active: true,
        permissions: session.permissions,
        maxDiscountPercent: session.maxDiscountPercent,
      }
    : null;
  const canManage = !isReadOnly && hasPermission(membership, 'can_edit_products');

  const [categories, setCategories] = useState<CategoryWithCount[]>([]);
  const [otherBusinesses, setOtherBusinesses] = useState<LocalBusiness[]>([]);
  const [copySourceId, setCopySourceId] = useState('');
  const [newName, setNewName] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<CategoryWithCount | null>(null);
  const [moveToId, setMoveToId] = useState<string>('');

  const load = useCallback(async () => {
    if (!session) return;
    const [cats, businesses] = await Promise.all([
      categoryRepo.listCategories(session.activeBusinessId),
      session.role === 'owner' ? businessRepo.listBusinesses(session.orgId) : Promise.resolve([]),
    ]);
    setCategories(cats);
    const others = businesses.filter((b) => b.id !== session.activeBusinessId);
    setOtherBusinesses(others);
    if (others.length > 0 && !copySourceId) {
      setCopySourceId(others[0]!.id);
    }
  }, [session, copySourceId]);

  useEffect(() => {
    void load();
  }, [load]);

  const addAction = useAction(
    async (e: React.FormEvent) => {
      e.preventDefault();
      if (!session) return;
      await categoryRepo.createCategory(session.activeBusinessId, newName);
      setNewName('');
      await load();
    },
    { successMessageKey: 'categories.added' },
  );

  const renameAction = useAction(async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingId) return;
    await categoryRepo.renameCategory(editingId, editingName);
    setEditingId(null);
    setEditingName('');
    await load();
  });

  const reorderAction = useAction(async (id: string, dir: 'up' | 'down') => {
    if (!session) return;
    await categoryRepo.reorderCategory(session.activeBusinessId, id, dir);
    await load();
  });

  const deleteAction = useAction(
    async (cat: CategoryWithCount, targetCategoryId: string | null) => {
      await categoryRepo.deleteCategory(cat.id, targetCategoryId);
      setDeleteTarget(null);
      setMoveToId('');
      await load();
    },
    { successMessageKey: 'categories.deleted' },
  );

  const copyAction = useAction(
    async () => {
      if (!session || !copySourceId) return;
      await categoryRepo.copyCategoriesFromBusiness(copySourceId, session.activeBusinessId);
      await load();
    },
    { successMessageKey: 'categories.copied' },
  );

  const activeError =
    addAction.error ??
    renameAction.error ??
    reorderAction.error ??
    deleteAction.error ??
    copyAction.error;
  const activeSuccess =
    addAction.successMessage ?? deleteAction.successMessage ?? copyAction.successMessage;

  return (
    <section className="mx-auto max-w-[760px] space-y-4">
      <div className="flex items-center gap-2">
        <Link
          to="/items"
          className="inline-flex items-center justify-center rounded-md border border-border bg-surface min-h-touch min-w-touch px-3 text-ink"
          aria-label={t('onboarding.back')}
        >
          <ArrowLeft className="h-5 w-5" aria-hidden="true" />
        </Link>
        <h1 className="text-title text-ink">{t('categories.title')}</h1>
      </div>

      {activeError && (
        <div role="alert" className="rounded-md bg-danger-soft px-3 py-2 text-label text-danger">
          {activeError.message}
        </div>
      )}
      {activeSuccess && !activeError && (
        <div role="status" className="rounded-md bg-success-soft px-3 py-2 text-label text-success">
          {activeSuccess}
        </div>
      )}

      {canManage && (
        <form
          onSubmit={(e) => void addAction.run(e)}
          className="rounded-md border border-border bg-surface p-4 flex flex-col sm:flex-row gap-2"
        >
          <input
            type="text"
            aria-label={t('categories.newPlaceholder')}
            placeholder={t('categories.newPlaceholder')}
            maxLength={MAX_CATEGORY_NAME_LENGTH}
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            className="flex-1 h-12 rounded-md border border-border bg-surface px-3 text-body text-ink"
          />
          <ActionButton type="submit" pending={addAction.pending}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>{t('categories.add')}</span>
          </ActionButton>
        </form>
      )}

      {canManage && otherBusinesses.length > 0 && (
        <div className="rounded-md border border-border bg-surface p-4 flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
          <select
            aria-label={t('categories.copyFrom')}
            value={copySourceId}
            onChange={(e) => setCopySourceId(e.target.value)}
            className="flex-1 h-12 rounded-md border border-border bg-surface px-3 text-body text-ink"
          >
            {otherBusinesses.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
          <ActionButton
            variant="secondary"
            pending={copyAction.pending}
            onClick={() => void copyAction.run()}
          >
            <Copy className="h-4 w-4" aria-hidden="true" />
            <span>{t('categories.copyButton')}</span>
          </ActionButton>
        </div>
      )}

      {categories.length === 0 ? (
        <div className="rounded-md border border-border bg-surface p-6 text-center text-body text-ink-2">
          {t('categories.empty')}
        </div>
      ) : (
        <ul className="divide-y divide-border rounded-md border border-border bg-surface">
          {categories.map((cat, idx) => (
            <li key={cat.id} className="p-3 flex items-center justify-between gap-2">
              {editingId === cat.id ? (
                <form
                  onSubmit={(e) => void renameAction.run(e)}
                  className="flex-1 flex items-center gap-2"
                >
                  <input
                    type="text"
                    maxLength={MAX_CATEGORY_NAME_LENGTH}
                    value={editingName}
                    onChange={(e) => setEditingName(e.target.value)}
                    className="flex-1 h-10 rounded-md border border-border bg-surface px-3 text-body text-ink"
                    autoFocus
                  />
                  <ActionButton type="submit" pending={renameAction.pending}>
                    {t('common.save')}
                  </ActionButton>
                  <button
                    type="button"
                    onClick={() => setEditingId(null)}
                    className="rounded-md border border-border px-3 min-h-touch text-label text-ink"
                  >
                    {t('stock.cancel')}
                  </button>
                </form>
              ) : (
                <>
                  <div className="min-w-0">
                    <p className="text-body font-medium text-ink truncate">{cat.name}</p>
                    <p className="text-caption text-ink-2 tabular-nums">
                      {t('categories.productCount', { count: cat.productCount })}
                    </p>
                  </div>
                  {canManage && (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        disabled={idx === 0 || reorderAction.pending}
                        onClick={() => void reorderAction.run(cat.id, 'up')}
                        aria-label={t('categories.moveUp')}
                        className="inline-flex items-center justify-center rounded-md border border-border min-h-touch min-w-touch text-ink disabled:opacity-40"
                      >
                        <ArrowUp className="h-4 w-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === categories.length - 1 || reorderAction.pending}
                        onClick={() => void reorderAction.run(cat.id, 'down')}
                        aria-label={t('categories.moveDown')}
                        className="inline-flex items-center justify-center rounded-md border border-border min-h-touch min-w-touch text-ink disabled:opacity-40"
                      >
                        <ArrowDown className="h-4 w-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(cat.id);
                          setEditingName(cat.name);
                        }}
                        aria-label={t('categories.rename')}
                        className="inline-flex items-center justify-center rounded-md border border-border min-h-touch min-w-touch text-ink"
                      >
                        <Pencil className="h-4 w-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (cat.productCount === 0) {
                            void deleteAction.run(cat, null);
                          } else {
                            setDeleteTarget(cat);
                            setMoveToId('');
                          }
                        }}
                        aria-label={t('categories.delete')}
                        className="inline-flex items-center justify-center rounded-md border border-border min-h-touch min-w-touch text-danger"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  )}
                </>
              )}
            </li>
          ))}
        </ul>
      )}

      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 bg-ink/40 flex items-end sm:items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm rounded-lg bg-surface p-5 space-y-4 shadow-sheet">
            <h2 className="text-heading text-ink">
              {t('categories.deleteConfirmTitle', { name: deleteTarget.name })}
            </h2>
            <p className="text-label text-ink-2">
              {t('categories.moveProductsHint', { count: deleteTarget.productCount })}
            </p>
            <select
              aria-label={t('categories.moveToLabel')}
              value={moveToId}
              onChange={(e) => setMoveToId(e.target.value)}
              className="w-full h-12 rounded-md border border-border bg-surface px-3 text-body text-ink"
            >
              <option value="">{t('categories.leaveUncategorized')}</option>
              {categories
                .filter((c) => c.id !== deleteTarget.id)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
            </select>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="flex-1 rounded-md border border-border min-h-touch text-label font-medium text-ink"
              >
                {t('stock.cancel')}
              </button>
              <ActionButton
                variant="danger"
                pending={deleteAction.pending}
                onClick={() => void deleteAction.run(deleteTarget, moveToId || null)}
                className="flex-1"
              >
                {t('categories.delete')}
              </ActionButton>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

