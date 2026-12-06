import * as admin from 'firebase-admin';
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';

admin.initializeApp();

// Note: Configure your target databaseId when using a named Firestore database
const db = admin.firestore();

async function assertAdmin(uid: string | undefined, email?: string, emailVerified?: boolean) {
  if (!uid) {
    throw new HttpsError('unauthenticated', 'Authentication required.');
  }
  const adminSnap = await db.collection('admins').doc(uid).get();
  const isBootstrappedOwner = emailVerified === true && email === 'nabinmahara171@gmail.com';
  if (!adminSnap.exists && !isBootstrappedOwner) {
    throw new HttpsError('permission-denied', 'Administrator role required.');
  }
}

export const approveDeposit = onCall(async (request) => {
  await assertAdmin(
    request.auth?.uid,
    request.auth?.token?.email,
    request.auth?.token?.email_verified
  );

  const { depositId } = request.data as { depositId?: string };
  if (!depositId) throw new HttpsError('invalid-argument', 'depositId is required.');

  const adminUid = request.auth!.uid;

  await db.runTransaction(async (tx) => {
    const depRef = db.collection('deposits').doc(depositId);
    const depSnap = await tx.get(depRef);
    if (!depSnap.exists) throw new HttpsError('not-found', 'Deposit not found.');

    const dep = depSnap.data()!;
    if (!['pending', 'PENDING REVIEW', 'DETECTING', 'CONFIRMING'].includes(dep.status)) {
      throw new HttpsError('failed-precondition', 'Deposit already processed.');
    }
    if (dep.blockchainVerified !== true || !dep.verifiedAmount || dep.verifiedAmount <= 0) {
      throw new HttpsError('failed-precondition', 'Blockchain verification required before approval.');
    }

    const walletRef = db.collection('wallets').doc(dep.uid);
    const walletSnap = await tx.get(walletRef);
    if (!walletSnap.exists) throw new HttpsError('not-found', 'Wallet not found.');
    const wallet = walletSnap.data()!;
    const creditAmount = Number(dep.verifiedAmount);

    const now = admin.firestore.FieldValue.serverTimestamp();
    tx.update(depRef, { status: 'COMPLETED', reviewedBy: adminUid, approvedAt: now, completedAt: now, updatedAt: now });
    tx.update(walletRef, {
      depositBalance: Number((wallet.depositBalance + creditAmount).toFixed(2)),
      totalDeposited: Number((wallet.totalDeposited + creditAmount).toFixed(2)),
      updatedAt: now,
    });

    const logRef = db.collection('adminLogs').doc();
    tx.set(logRef, {
      id: logRef.id,
      adminUid,
      actionType: 'CF_APPROVE_DEPOSIT',
      targetUid: dep.uid,
      previousValue: `pending:$${dep.amount}`,
      newValue: `approved:$${dep.amount}`,
      createdAt: now,
    });
  });

  return { ok: true };
});

export const processWithdrawal = onCall(async (request) => {
  await assertAdmin(
    request.auth?.uid,
    request.auth?.token?.email,
    request.auth?.token?.email_verified
  );

  const { withdrawalId, action, payoutTxRef, reason } = request.data as {
    withdrawalId?: string;
    action?: 'complete' | 'reject';
    payoutTxRef?: string;
    reason?: string;
  };
  if (!withdrawalId || !action) {
    throw new HttpsError('invalid-argument', 'withdrawalId and action are required.');
  }

  const adminUid = request.auth!.uid;

  await db.runTransaction(async (tx) => {
    const wdrRef = db.collection('withdrawals').doc(withdrawalId);
    const wdrSnap = await tx.get(wdrRef);
    if (!wdrSnap.exists) throw new HttpsError('not-found', 'Withdrawal not found.');
    const wdr = wdrSnap.data()!;
    if (
      wdr.status === 'COMPLETED' ||
      wdr.status === 'completed' ||
      wdr.status === 'REJECTED' ||
      wdr.status === 'rejected'
    ) {
      throw new HttpsError('failed-precondition', 'Withdrawal already processed.');
    }

    const walletRef = db.collection('wallets').doc(wdr.uid);
    const walletSnap = await tx.get(walletRef);
    if (!walletSnap.exists) throw new HttpsError('not-found', 'Wallet not found.');
    const wallet = walletSnap.data()!;
    const amountTotal = Number(wdr.totalDeduction ?? wdr.amount);
    const now = admin.firestore.FieldValue.serverTimestamp();

    if (action === 'complete') {
      if (!payoutTxRef) throw new HttpsError('invalid-argument', 'payoutTxRef is required.');
      tx.update(wdrRef, {
        status: 'COMPLETED',
        payoutTxRef,
        blockchainVerified: true,
        reviewedBy: adminUid,
        completedAt: now,
        updatedAt: now,
      });
      tx.update(walletRef, {
        totalWithdrawn: Number((wallet.totalWithdrawn + amountTotal).toFixed(2)),
        updatedAt: now,
      });
    } else {
      if (wdr.refunded === true) {
        throw new HttpsError('failed-precondition', 'Reserved funds already refunded.');
      }
      tx.update(wdrRef, {
        status: 'REJECTED',
        refunded: true,
        rejectionReason: reason || 'Rejected by administrator',
        reviewedBy: adminUid,
        rejectedAt: now,
        updatedAt: now,
      });
      tx.update(walletRef, {
        earnBalance: Number((wallet.earnBalance + amountTotal).toFixed(2)),
        updatedAt: now,
      });
    }
  });

  return { ok: true };
});

export const scheduledWeeklyRankRecalculation = onSchedule('every sunday 23:55', async () => {
  const now = new Date();
  const utcDay = now.getUTCDay();
  const diffToMonday = utcDay === 0 ? -6 : 1 - utcDay;
  const start = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + diffToMonday, 0, 0, 0, 0)
  );
  const thursday = new Date(start.getTime() + 3 * 24 * 60 * 60 * 1000);
  const yearStart = new Date(Date.UTC(thursday.getUTCFullYear(), 0, 1));
  const weekNum = Math.ceil(((thursday.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  const weekId = `${thursday.getUTCFullYear()}-W${String(weekNum).padStart(2, '0')}`;

  const cfgSnap = await db.collection('appConfig').doc('settings').get();
  const cfg = cfgSnap.exists ? cfgSnap.data()! : null;

  const depSnap = await db.collection('deposits').where('status', 'in', ['approved', 'COMPLETED']).get();
  const totals = new Map<string, number>();

  for (const docSnap of depSnap.docs) {
    const dep = docSnap.data();
    const dt = dep.updatedAt?.toDate?.();
    if (dt && dt >= start) {
      totals.set(dep.uid, (totals.get(dep.uid) || 0) + Number(dep.verifiedAmount ?? dep.amount ?? 0));
    }
  }

  const sorted = Array.from(totals.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 50);

  const batch = db.batch();
  sorted.forEach(([uid, eligibleAmount], idx) => {
    const rank = idx + 1;
    const rewardAmount =
      rank === 1
        ? cfg?.rank1Reward ?? 5
        : rank === 2
        ? cfg?.rank2Reward ?? 3
        : rank === 3
        ? cfg?.rank3Reward ?? 2
        : rank <= 10
        ? cfg?.rank4To10Reward ?? 1
        : 0;

    const docId = `${weekId}_${uid}`;
    batch.set(
      db.collection('rankings').doc(docId),
      {
        id: docId,
        weekId,
        uid,
        eligibleAmount: Number(eligibleAmount.toFixed(2)),
        rank,
        rewardAmount,
        rewardPaid: false,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
  });

  await batch.commit();
});
