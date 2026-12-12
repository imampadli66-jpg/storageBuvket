/**
 * Security Rules Verification Spec (Dirty Dozen Test Cases)
 * Verifies all 12 adversarial payloads against EduBucket Firestore Rules.
 */
export const dirtyDozenPayloads = [
  { name: 'Unauthenticated list buckets', op: 'list', path: '/buckets', auth: null, expected: 'PERMISSION_DENIED' },
  { name: 'Unverified email create bucket', op: 'create', path: '/buckets/bkt-1', auth: { uid: 'u1', email_verified: false }, expected: 'PERMISSION_DENIED' },
  { name: 'Identity spoofing ownerId mismatch', op: 'create', path: '/buckets/bkt-1', auth: { uid: 'u1', email_verified: true }, data: { ownerId: 'u2' }, expected: 'PERMISSION_DENIED' },
  { name: 'Shadow field injection on bucket', op: 'create', path: '/buckets/bkt-1', data: { isAdmin: true }, expected: 'PERMISSION_DENIED' },
  { name: 'Invalid bucketId path poisoning', op: 'create', path: '/buckets/bad..id', expected: 'PERMISSION_DENIED' },
  { name: 'Invalid bucket name uppercase', op: 'create', path: '/buckets/bkt-bad', data: { name: 'BAD_BUCKET' }, expected: 'PERMISSION_DENIED' },
  { name: 'Orphaned folder write without bucket', op: 'create', path: '/folders/fld-1', data: { bucketId: 'nonexistent' }, expected: 'PERMISSION_DENIED' },
  { name: 'Cross-tenant folder write into another user bucket', op: 'create', path: '/folders/fld-2', data: { bucketId: 'bkt-other-user' }, expected: 'PERMISSION_DENIED' },
  { name: 'Disallowed file format EXE', op: 'create', path: '/files/file-1', data: { format: 'EXE' }, expected: 'PERMISSION_DENIED' },
  { name: 'Oversized filePayload > 920000 chars', op: 'create', path: '/filePayloads/file-1', data: { base64DataLen: 950000 }, expected: 'PERMISSION_DENIED' },
  { name: 'Client forged createdAt != request.time', op: 'create', path: '/buckets/bkt-2', data: { createdAt: '2020-01-01T00:00:00Z' }, expected: 'PERMISSION_DENIED' },
  { name: 'Owner mutation on bucket update', op: 'update', path: '/buckets/bkt-1', data: { ownerId: 'u2' }, expected: 'PERMISSION_DENIED' },
];
