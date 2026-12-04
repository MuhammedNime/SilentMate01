# SilentMate Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. Every document under `/users/{userId}` belongs strictly to the authenticated user whose `request.auth.uid == userId` and `request.auth.token.email_verified == true`.
2. Subcollections (`savedGames`, `watchlists`, `playerProfiles`) cannot be created unless the parent `/users/{userId}` profile document exists and is owned by `request.auth.uid`.
3. `userId`, `id`, and `createdAt` are immutable after creation; timestamps (`createdAt`, `updatedAt`) MUST equal server `request.time`.
4. All strings enforce explicit `.size()` bounds; all document IDs enforce `^[a-zA-Z0-9_-]+$` (`<= 128` chars); arrays (`tags`, `searchTokens`) are strictly bounded to `<= 10` items and type-checked.
5. `list` queries on any subcollection enforce `resource.data.userId == request.auth.uid` directly without extra `get()`/`exists()` reads.

## 2. Dirty Dozen Security Payloads (All MUST Return PERMISSION_DENIED)
1. **Unauthenticated read/write**: Anonymous request reading `/users/u1/savedGames/g1` -> DENIED (`request.auth == null`).
2. **Unverified email write**: Authenticated user with `email_verified: false` creating `/users/u1` -> DENIED.
3. **Cross-user access**: `u2` reading or writing `/users/u1/savedGames/g1` -> DENIED.
4. **UID Spoofing**: `u1` creating `/users/u1/savedGames/g1` with `userId: "u2"` -> DENIED.
5. **Shadow / Ghost Field Injection**: `u1` creating `/users/u1/savedGames/g1` with extra field `isAdmin: true` -> DENIED (`hasOnly`).
6. **ID Poisoning**: `u1` writing `/users/u1/savedGames/invalid$id..very..long` -> DENIED (`isValidId`).
7. **Timestamp Forgery**: `u1` creating document with client-forged `createdAt` not matching `request.time` -> DENIED.
8. **Immutable Field Mutation**: `u1` updating `savedGames/g1` changing `userId` or `createdAt` -> DENIED.
9. **Oversized Payload / Denial of Wallet**: `u1` writing `pgn` of 100KB (> 40,000 limit) or `title` > 220 chars -> DENIED.
10. **Array Overflow**: `u1` writing `tags` with 15 elements (> 10 limit) -> DENIED.
11. **Invalid Enum Value**: `u1` setting `era: "future"` or `source: "unknown"` -> DENIED.
12. **Blanket List Query Bypass**: `u2` listing `/users/u1/savedGames` -> DENIED (`resource.data.userId == request.auth.uid`).
