/**
 * Local safety primitives for the multi-center rollout.
 *
 * These helpers do not authorize a user or prove membership. The caller must
 * obtain center_id from an authenticated server response (never from a form,
 * local setting, or user metadata) before selecting a center database.
 */

export const LEGACY_DATABASE_NAME = 'hesab-ketab-rn.db';
export const LEGACY_SYNC_NAMESPACE = 'legacy';

export type VerifiedCenterProfile = {
  user_id: string;
  center_id: string;
  is_active: boolean;
};

export type LocalSyncNamespace =
  | { kind: 'legacy'; key: typeof LEGACY_SYNC_NAMESPACE }
  | { kind: 'center'; key: string; centerId: string };

export type OutboxNamespaceDecision =
  | { allowed: true; namespaceKey: string }
  | { allowed: false; reason: 'missing_center_context' | 'center_mismatch' | 'legacy_row_in_center' | 'center_row_in_legacy' };

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isValidCenterNamespace(namespace: LocalSyncNamespace): namespace is Extract<LocalSyncNamespace, { kind: 'center' }> {
  return namespace.kind === 'center' &&
    typeof namespace.centerId === 'string' &&
    UUID_PATTERN.test(namespace.centerId) &&
    namespace.key === `center:${namespace.centerId.toLowerCase()}`;
}

/**
 * Accept only a profile returned by the authenticated server for the active
 * user. This is a client-side consistency check, not a security boundary.
 */
export function createVerifiedCenterNamespace(
  profile: VerifiedCenterProfile | null | undefined,
  authenticatedUserId: string | null | undefined,
): LocalSyncNamespace | null {
  if (!profile || typeof authenticatedUserId !== 'string' || !authenticatedUserId.trim()) return null;
  if (profile.is_active !== true || typeof profile.user_id !== 'string' ||
      typeof profile.center_id !== 'string') return null;
  if (profile.user_id !== authenticatedUserId || !UUID_PATTERN.test(profile.center_id)) return null;

  const centerId = profile.center_id.toLowerCase();
  return {
    kind: 'center',
    key: `center:${centerId}`,
    centerId,
  };
}

/** The original SQLite filename remains permanently assigned to legacy data. */
export function getLocalDatabaseName(namespace: LocalSyncNamespace): string {
  if (namespace.kind === 'legacy') {
    if (namespace.key !== LEGACY_SYNC_NAMESPACE) throw new Error('Invalid legacy namespace');
    return LEGACY_DATABASE_NAME;
  }
  if (!isValidCenterNamespace(namespace)) throw new Error('Invalid verified center namespace');
  return `hesab-ketab-center-${namespace.centerId.toLowerCase()}.db`;
}

/**
 * Fail-closed upload guard. Rows without a center marker are legacy-only;
 * they can never be replayed using a newly created center's session.
 */
export function decideOutboxUploadNamespace(
  rowCenterId: string | null | undefined,
  namespace: LocalSyncNamespace | null | undefined,
): OutboxNamespaceDecision {
  if (!namespace) return { allowed: false, reason: 'missing_center_context' };

  if (namespace.kind === 'legacy') {
    if (namespace.key !== LEGACY_SYNC_NAMESPACE) {
      return { allowed: false, reason: 'missing_center_context' };
    }
    if (rowCenterId === null || rowCenterId === undefined || rowCenterId === '') {
      return { allowed: true, namespaceKey: LEGACY_SYNC_NAMESPACE };
    }
    return { allowed: false, reason: 'center_row_in_legacy' };
  }

  if (!isValidCenterNamespace(namespace)) {
    return { allowed: false, reason: 'missing_center_context' };
  }
  if (rowCenterId === null || rowCenterId === undefined || rowCenterId === '') {
    return { allowed: false, reason: 'legacy_row_in_center' };
  }
  if (typeof rowCenterId !== 'string' ||
      rowCenterId.toLowerCase() !== namespace.centerId.toLowerCase()) {
    return { allowed: false, reason: 'center_mismatch' };
  }
  return { allowed: true, namespaceKey: namespace.key };
}

/**
 * Keep legacy SecureStore identifiers byte-for-byte stable. New centers get
 * per-user/per-center keys so cached profiles, sessions and device approvals
 * cannot be mistaken for another center's values.
 */
export function getAccountScopedSecureKey(
  baseKey: string,
  userId: string,
  namespace: LocalSyncNamespace,
): string {
  if (typeof baseKey !== 'string' || !baseKey.trim() ||
      typeof userId !== 'string' || !userId.trim()) {
    throw new Error('Missing secure storage key context');
  }
  if (namespace.kind === 'legacy') {
    if (namespace.key !== LEGACY_SYNC_NAMESPACE) throw new Error('Invalid legacy namespace');
    return baseKey;
  }
  if (!isValidCenterNamespace(namespace)) throw new Error('Invalid center namespace');
  return `${baseKey}:center:${namespace.centerId.toLowerCase()}:user:${encodeURIComponent(userId)}`;
}
