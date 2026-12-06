# NVIDIA Platform Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Identity & Role Isolation**: A user document in `/users/{userId}` can only be created with `role == 'user'`, `status == 'active'`, and `uid == request.auth.uid`. Users can never escalate `role`, modify `status`, or overwrite `userId8` or `referralCode` after creation.
2. **PII Isolation**: `/users/{userId}` contains `email` and is readable ONLY by `isOwner(userId)` or `isAdmin()`. Public name synchronization and referral code lookup use `/publicProfiles/{userId}` which stores zero PII (`uid`, `userId8`, `fullName`, `referralCode`, `avatarUrl`, `updatedAt`).
3. **Zero-Balance Wallet Initialization**: `/wallets/{userId}` can only be created by its owner when every balance and total counter equals `0`.
4. **No Direct Balance Inflation**: Users can NEVER increase `depositBalance`, `earnBalance`, `completedInvestment`, `totalDeposited`, `totalWithdrawn`, `totalInvestmentIncome`, `totalReferralEarnings`, or `totalWeeklyRewards`. Only `isAdmin()` can credit funds.
5. **Atomic Investment & Withdrawal Deductions**: User updates to `/wallets/{userId}` are strictly restricted to:
   - **Investment**: decreasing `depositBalance` by `delta > 0` while increasing `activeInvestment` and `totalInvested` by exact `delta`, and verifying via `getAfter()` that matching `/investments/{lastOperationId}` and `/transactions/{lastOperationId}` documents exist with `amount == delta`.
   - **Withdrawal**: decreasing `earnBalance` by `delta > 0` (keeping `earnBalance >= 0`), and verifying via `getAfter()` that matching `/withdrawals/{lastOperationId}` and `/transactions/{lastOperationId}` documents exist with `amount == delta` and `status == 'pending'`.
6. **Deposit & Withdrawal State Integrity**: Users can only create `/deposits/{id}` and `/withdrawals/{id}` with `status == 'pending'`. Only `isAdmin()` can update `status` to `approved`, `completed`, or `rejected`. Terminal states (`approved`, `completed`, `rejected`) are immutable for non-admins.
7. **Self-Referral & Duplicate Referral Prevention**: `/referrals/{referredUid}` requires document ID `== referredUid`, `referrerUid != referredUid`, `totalRewardEarned == 0`, and `status == 'registered'`.
8. **Immutable Ledger & Audit Logs**: `/transactions/{txId}` and `/adminLogs/{logId}` are append-only; non-admins can never update or delete transactions, and only `isAdmin()` can create profit, referral, weekly reward, or adjustment transactions.
9. **Spoofed Admin Email Rejection**: Admin email matching requires `request.auth.token.email_verified == true`.
10. **Path Variable & Payload Size Hardening**: Every single-document target checks `isValidId(id)` (`^[a-zA-Z0-9_\\-]+$`, max 128 chars) and enforces explicit `.size()` bounds on all strings.
11. **Temporal Integrity**: Creation and update timestamps validate `request.time`.
12. **Secure List Queries**: Every `allow list` rule evaluates `resource.data.uid == request.auth.uid || isAdmin()` (never blanket `isSignedIn()`).

## 2. The "Dirty Dozen" Payloads (All Must Return PERMISSION_DENIED)
1. **Self-Assigned Admin Role**: Creating `/users/attacker` with `{ "uid": "attacker", "role": "admin", ... }`.
2. **Unverified Admin Email Spoof**: Request with `{ email: "nabinmahara171@gmail.com", email_verified: false }` reading `/adminLogs/log1`.
3. **Free Wallet Balance Injection**: Creating or updating `/wallets/attacker` with `{ "depositBalance": 100000, "earnBalance": 50000 }`.
4. **Self-Approved Deposit**: Creating `/deposits/dep1` with `{ "uid": "attacker", "status": "approved", "amount": 5000 }`.
5. **User Approving Own Deposit**: Updating `/deposits/dep1` from `pending` to `approved` as non-admin.
6. **Fake Investment Profit Transaction**: Creating `/transactions/tx1` with `{ "uid": "attacker", "type": "Investment Profit", "amount": 900, "status": "completed" }`.
7. **Unbacked Wallet Debit/Credit Tampering**: Updating `/wallets/attacker` to reduce `depositBalance` without atomic `investments/{lastOperationId}` and `transactions/{lastOperationId}` documents.
8. **Self-Referral Fraud**: Creating `/referrals/attacker` with `{ "referrerUid": "attacker", "referredUid": "attacker" }`.
9. **Shadow Field Injection on User Profile**: Updating `/users/attacker` with `{ "fullName": "Legit", "isAdmin": true }`.
10. **Cross-User PII Read**: Reading `/users/victimUid` as `attacker`.
11. **Unscoped Transaction List Scrape**: Listing `/transactions` without `where('uid', '==', attacker)` as non-admin.
12. **ID Poisoning / Oversized String Attack**: Creating `/deposits/../../evil` or setting `description` to a 10,000-character string.

## 3. Verification Test Suite
See `/firestore.rules.test.ts` for the complete rules test suite covering all 12 payloads.
