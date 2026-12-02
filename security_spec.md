# Security Specification — Administrasi Surat PKL SMKN 3 Kota Madiun

## 1. Data Invariants
1. **Strict Ownership Isolation**: Every workspace document (`/users/{userId}`) and every subcollection document (`/users/{userId}/profile/{docId}`, `/users/{userId}/datasets/{datasetId}`, `/users/{userId}/settings/{docId}`, `/users/{userId}/assets/{docId}`) belongs strictly to `userId == request.auth.uid`, with `data.ownerId == request.auth.uid`.
2. **Master Gate Parent Existence**: Subcollection single-document operations (`get`, `create`, `update`, `delete`) verify that the parent `/users/{userId}` document exists and its `ownerId == request.auth.uid`.
3. **Verified Identity for Writes**: All write operations require `request.auth != null && request.auth.token.email_verified == true`.
4. **Immutable Ownership & Creation Time**: `ownerId` and `createdAt` are immutable after creation; `createdAt` must equal `request.time` on creation, and `updatedAt` must equal `request.time` on creation and update.
5. **Strict Schema & No Ghost Fields**: Every entity enforces `keys().hasAll(...) && keys().hasOnly(...)` on creation and `affectedKeys().hasOnly(...)` on update, plus string `.size()` bounds and ID regex `^[a-zA-Z0-9_\-]+$`.
6. **Dataset Key Integrity & Bounded Arrays**: `datasets/{datasetId}` permits only known dataset keys (`siswa`, `dudi`, `cqList`, `programKeahlianList`, `surat`, `lampiran`, `ploting`, `changeLogs`), requires `datasetKey == datasetId`, and bounds `items` to `<= 5000` map elements.
7. **Secure List Queries**: `allow list` on subcollections explicitly validates `resource.data.ownerId == request.auth.uid` without `get()` lookups.

## 2. The "Dirty Dozen" Payloads (All Must Return PERMISSION_DENIED)
1. **Unauthenticated Read/Write**: Anonymous/unauthenticated read or write to `/users/alice/datasets/siswa`.
2. **Unverified Email Write**: Authenticated user with `email_verified: false` creating `/users/alice/datasets/siswa`.
3. **Cross-Tenant Read (PII Leak)**: Authenticated user `bob` reading `/users/alice/profile/info`.
4. **Identity Spoofing on Create**: Authenticated user `bob` creating `/users/bob/datasets/siswa` with `ownerId: "alice"`.
5. **Path Variable ID Poisoning**: Creating `/users/bob/datasets/bad$id!with.invalid` with disallowed characters or >128 chars.
6. **Ghost / Shadow Field Injection**: Creating `/users/bob/datasets/siswa` with extra field `isAdmin: true`.
7. **Orphan Subcollection Write (Missing Master Gate Parent)**: Writing `/users/bob/datasets/siswa` when `/users/bob` does not exist.
8. **Dataset Key Mismatch**: Writing `/users/bob/datasets/siswa` with `datasetKey: "surat"` or invalid `datasetId: "hack"`.
9. **Array Type / Bound Poisoning**: Writing `/users/bob/datasets/siswa` with `items: ["not_a_map"]` or non-list `items`.
10. **Immutable Field Mutation on Update**: Updating `/users/bob/datasets/siswa` while changing `ownerId` or `createdAt`.
11. **Client Timestamp Forgery**: Creating or updating `/users/bob/datasets/siswa` with forged `updatedAt` != server timestamp.
12. **Oversized String / Value Poisoning**: Writing `/users/bob/settings/school` with `namaSekolah` > 200 chars or `assets/media` with `logoDataUrl` > 450,000 chars.
