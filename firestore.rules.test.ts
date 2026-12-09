// Verification specification for Firestore Security Rules (Dirty Dozen Adversarial Suite)
// Run with Firebase Emulator Suite when available: npx vitest run firestore.rules.test.ts

export const dirtyDozenCases = [
  { id: 1, name: 'Unauthenticated read/write to /users/u1', expected: 'PERMISSION_DENIED' },
  { id: 2, name: 'Cross-user read of /users/victim/private/contact', expected: 'PERMISSION_DENIED' },
  { id: 3, name: 'Unverified email creating /users/u1', expected: 'PERMISSION_DENIED' },
  { id: 4, name: 'Shadow field injection (isAdmin: true) on /users/u1', expected: 'PERMISSION_DENIED' },
  { id: 5, name: 'Invalid/oversized document ID injection', expected: 'PERMISSION_DENIED' },
  { id: 6, name: 'Owner spoofing (ownerUid != auth.uid) on document record', expected: 'PERMISSION_DENIED' },
  { id: 7, name: 'Orphan message creation without parent conversation', expected: 'PERMISSION_DENIED' },
  { id: 8, name: 'Oversized message content (> 16000 chars)', expected: 'PERMISSION_DENIED' },
  { id: 9, name: 'Client-forged createdAt timestamp != request.time', expected: 'PERMISSION_DENIED' },
  { id: 10, name: 'Immutable ownerUid or createdAt mutation on update', expected: 'PERMISSION_DENIED' },
  { id: 11, name: 'Oversized array (> 10 sourceRefs)', expected: 'PERMISSION_DENIED' },
  { id: 12, name: 'Cross-user list scraping on /users/victim/documents', expected: 'PERMISSION_DENIED' }
];
