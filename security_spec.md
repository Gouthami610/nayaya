# Firestore Security Specification (Eight Pillars & Red Team Spec)

## 1. Data Invariants
1. Every user document `/users/{userId}` can only be read, created, updated, or deleted by the verified user matching `request.auth.uid == userId`.
2. PII (`/users/{userId}/private/{docId}`) is strictly isolated in a private subcollection accessible only to the owner.
3. Conversations (`/users/{userId}/conversations/{conversationId}`) and messages (`/users/{userId}/conversations/{conversationId}/messages/{messageId}`) enforce parent existence via `exists()` (Master Gate) and strict `ownerUid == request.auth.uid` checks.
4. Once a conversation reaches `status == 'archived'`, non-admin users cannot append or mutate it without restoring it via an explicit state check or deleting it.
5. Uploaded document analyses (`/users/{userId}/documents/{documentId}`) require `consentGranted == true` and strict size/type boundaries.
6. Research experiments (`/researchExperiments/{experimentId}`) enforce `ownerUid == request.auth.uid` on create and restrict delete/update to owner or verified admin.
7. Every write mandates `request.auth.token.email_verified == true`, `isValidId()` on document IDs, strict `hasAll` / `hasOnly` key checks, `.size()` bounds on every string and array, and `request.time` temporal integrity.

## 2. The "Dirty Dozen" Adversarial Payloads
1. Unauthenticated read/write to `/users/u1` -> PERMISSION_DENIED.
2. Cross-user read of `/users/victim/private/contact` by `attacker` -> PERMISSION_DENIED.
3. Unverified email (`email_verified: false`) attempting create on `/users/u1` -> PERMISSION_DENIED.
4. Shadow field injection (`isAdmin: true` or `role: 'admin'`) on `/users/u1` -> PERMISSION_DENIED.
5. Oversized ID injection (200-char ID or invalid characters `$bad`) -> PERMISSION_DENIED.
6. Owner spoofing (`ownerUid: 'otherUser'`) on `/users/u1/documents/doc1` -> PERMISSION_DENIED.
7. Missing parent conversation (`exists()` failure) when creating `/users/u1/conversations/missing/messages/m1` -> PERMISSION_DENIED.
8. Oversized content string (`content.size() > 16000`) on message -> PERMISSION_DENIED.
9. Client-forged `createdAt` timestamp (`!= request.time`) -> PERMISSION_DENIED.
10. Immutable field mutation (`ownerUid` or `createdAt` changed during update) -> PERMISSION_DENIED.
11. Unconstrained array (`sourceRefs.size() > 10` or non-string element) -> PERMISSION_DENIED.
12. Blanket collection list scraping on `/users/victim/documents` by `attacker` -> PERMISSION_DENIED.
