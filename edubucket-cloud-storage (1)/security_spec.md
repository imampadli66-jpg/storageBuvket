# Security Specification — EduBucket Cloud Storage

## 1. Data Invariants
1. Every document (`buckets`, `folders`, `files`, `filePayloads`) MUST be owned by a verified authenticated user (`ownerId == request.auth.uid`).
2. `buckets`: `name` must match `^[a-z0-9][a-z0-9-]*[a-z0-9]$` (3–48 chars); `quotaBytes` > 0 and <= 1 GB; `createdAt == request.time`.
3. `folders`: Cannot exist without an existing parent `bucket` owned by the same user (`exists(/databases/$(database)/documents/buckets/$(incoming().bucketId))`).
4. `files`: Cannot exist without an existing parent `bucket` owned by the same user; `format` must be in `['PDF', 'DOCX', 'XLSX', 'JPG']`; `uploadedAt == request.time`; `sizeBytes >= 0 && sizeBytes <= 104857600`.
5. `filePayloads`: Cannot exist without an existing `files/{fileId}` document or atomic batch creation (`existsAfter(...)`); `base64Data.size() <= 920000`.
6. No unauthenticated access and no shadow fields (`keys().hasAll(...) && keys().hasOnly(...)`).
7. `ownerId`, `id`, and creation timestamps are immutable after creation.

## 2. Dirty Dozen Attack Vectors (Must All Return PERMISSION_DENIED)
1. Unauthenticated read or list on `/buckets`, `/folders`, `/files`, or `/filePayloads`.
2. Unverified email user (`email_verified == false`) attempting to create a bucket or file.
3. Identity spoofing: User A creating a bucket with `ownerId: "user-B"`.
4. Shadow field injection: Creating a bucket with extra field `isAdmin: true`.
5. Invalid bucket ID poisoning: Creating `/buckets/../../etc` or 200-char ID.
6. Invalid bucket name format: Creating a bucket named `INVALID_BUCKET` or `-bad-`.
7. Orphaned folder write: Creating a folder referencing a nonexistent `bucketId`.
8. Cross-tenant folder write: User A creating a folder inside User B's `bucketId`.
9. Invalid file format injection: Creating a file with `format: "EXE"`.
10. Oversized payload DoW: Writing a `filePayloads` doc with `base64Data` > 920,000 bytes.
11. Client-forged timestamp: Writing `createdAt` or `uploadedAt` != `request.time`.
12. Owner mutation on update: Attempting to change `ownerId` or `bucketId` via `update`.
