import type { EntityManager } from "typeorm";
import { AppDataSource } from "./data-source";

/**
 * TEMPORARY (travel-plan#242): a ¥0.01 purchase that runs the whole Alipay flow with real money.
 * It is open to every account and grants a real credit, so each account gets that credit only once.
 *
 * To remove it: delete this file and everything that uses it (search both apps for "testPack" and
 * "TEST_PACK"), and add `test_pack: 1` to LEGACY_PACK_CREDITS in api/creator.ts so old orders keep
 * their credits in the order list. A test order still unpaid at that point then grants its credit
 * whenever it is paid, without the once-per-account check; check for pending ones first.
 */
export const TEST_PACK = { id: "test_pack", credits: 1, priceCny: 0.01 };

/** Whether the account already paid for the test pack, leaving out one order if given */
export async function hasPaidTestPack(
  userId: string,
  options: { manager?: EntityManager; exceptOrderId?: number } = {}
): Promise<boolean> {
  const rows = await (options.manager ?? AppDataSource).query(
    `SELECT 1 FROM orders
     WHERE buyer_id = $1 AND item_type = 'credit_pack' AND item_id = $2 AND status = 'paid' AND id <> $3
     LIMIT 1`,
    [userId, TEST_PACK.id, options.exceptOrderId ?? 0]
  );
  return rows.length > 0;
}

/**
 * Decides inside the granting transaction whether a paid test order earns its credit. Checking at
 * checkout is not enough: several unpaid orders can be open at once and all be paid. The lock makes
 * grants for one account wait for each other, so the later one sees the earlier order as paid.
 */
export async function claimTestPackCredit(manager: EntityManager, userId: string, orderId: number): Promise<boolean> {
  await manager.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [`test_pack:${userId}`]);
  return !(await hasPaidTestPack(userId, { manager, exceptOrderId: orderId }));
}
