import { AppDataSource } from "./data-source";

let tablesReadyPromise: Promise<void> | null = null;

// Idempotently create the tables/columns that are not covered by TypeORM entities
export async function ensureCreatorTables(): Promise<void> {
  if (tablesReadyPromise) return tablesReadyPromise;
  tablesReadyPromise = (async () => {
    await AppDataSource.query(`
      CREATE TABLE IF NOT EXISTS guide_redeem_codes (
        id SERIAL PRIMARY KEY,
        code TEXT UNIQUE NOT NULL,
        packet_id INTEGER NOT NULL,
        creator_id TEXT NOT NULL,
        pass_type TEXT NOT NULL DEFAULT 'permanent',
        used_by TEXT,
        used_at TIMESTAMPTZ,
        note TEXT,
        created_at TIMESTAMPTZ DEFAULT NOW()
      );
    `);
    await AppDataSource.query(`
      ALTER TABLE guide_redeem_codes
      ADD COLUMN IF NOT EXISTS pass_type TEXT NOT NULL DEFAULT 'permanent';
    `);
    // Subscription codes belong to a creator, not to a route
    await AppDataSource.query(`
      ALTER TABLE guide_redeem_codes ALTER COLUMN packet_id DROP NOT NULL;
    `);
    await AppDataSource.query(`
      CREATE TABLE IF NOT EXISTS creator_subscriptions (
        user_id TEXT NOT NULL,
        creator_id TEXT NOT NULL,
        started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        expires_at TIMESTAMPTZ NOT NULL,
        PRIMARY KEY (user_id, creator_id)
      );
    `);
    await AppDataSource.query(`
      ALTER TABLE packet_purchase
      ADD COLUMN IF NOT EXISTS access_expires_at TIMESTAMPTZ;
    `);
    await AppDataSource.query(`
      CREATE TABLE IF NOT EXISTS user_code_credits (
        user_id TEXT PRIMARY KEY,
        day_credits INTEGER NOT NULL DEFAULT 0 CHECK (day_credits >= 0),
        perm_credits INTEGER NOT NULL DEFAULT 0 CHECK (perm_credits >= 0),
        total_day_purchased INTEGER NOT NULL DEFAULT 0,
        total_perm_purchased INTEGER NOT NULL DEFAULT 0,
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );
    `);
    await AppDataSource.query(`
      CREATE TABLE IF NOT EXISTS credit_transactions (
        id SERIAL PRIMARY KEY,
        user_id TEXT NOT NULL,
        pass_type TEXT NOT NULL,
        delta INTEGER NOT NULL,
        tx_type TEXT NOT NULL,
        order_id INTEGER,
        packet_id INTEGER,
        note TEXT,
        created_at TIMESTAMPTZ DEFAULT NOW()
      );
    `);
    await AppDataSource.query(`
      CREATE TABLE IF NOT EXISTS packet_contacts (
        packet_id INTEGER PRIMARY KEY,
        user_id TEXT NOT NULL,
        contact_info TEXT,
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );
    `);
    await AppDataSource.query(`
      CREATE TABLE IF NOT EXISTS guide_reviews (
        id SERIAL PRIMARY KEY,
        packet_id INTEGER NOT NULL,
        user_id TEXT NOT NULL,
        user_name TEXT,
        rating INTEGER NOT NULL CHECK (rating >= 1 AND rating <= 5),
        comment TEXT NOT NULL,
        created_at TIMESTAMPTZ DEFAULT NOW()
      );
    `);
    await AppDataSource.query(`
      CREATE TABLE IF NOT EXISTS creator_profiles (
        user_id TEXT PRIMARY KEY,
        display_name TEXT,
        bio TEXT,
        payment_qr_url TEXT,
        payment_note TEXT,
        contact_info TEXT,
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );
    `);
    await AppDataSource.query(`
      CREATE TABLE IF NOT EXISTS creem_saas_product_cache (
        pack_id TEXT NOT NULL,
        price_cents INTEGER NOT NULL,
        currency TEXT NOT NULL,
        creem_mode TEXT NOT NULL,
        creem_product_id TEXT NOT NULL,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        PRIMARY KEY (pack_id, price_cents, currency, creem_mode)
      );
    `);
    // A product is reused only while its name is unchanged, so renaming a pack creates a new product
    await AppDataSource.query(`
      ALTER TABLE creem_saas_product_cache ADD COLUMN IF NOT EXISTS product_name TEXT;
    `);
    await AppDataSource.query(`
      CREATE TABLE IF NOT EXISTS guide_clone_logs (
        id SERIAL PRIMARY KEY,
        user_id TEXT NOT NULL,
        source_packet_id INTEGER NOT NULL,
        source_packet_name TEXT NOT NULL,
        cloned_packet_id INTEGER NOT NULL,
        cloned_packet_name TEXT NOT NULL,
        source_type TEXT NOT NULL DEFAULT 'showcase',
        created_at TIMESTAMPTZ DEFAULT NOW()
      );
    `);
    await AppDataSource.query(`
      CREATE TABLE IF NOT EXISTS quick_markers (
        id SERIAL PRIMARY KEY,
        user_id TEXT NOT NULL,
        title TEXT NOT NULL,
        description TEXT,
        type TEXT NOT NULL DEFAULT 'studio',
        lng TEXT NOT NULL,
        lat TEXT NOT NULL,
        address TEXT,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );
    `);
    // Usernames let creators find people to add as friends or grant access to
    await AppDataSource.query(`
      CREATE TABLE IF NOT EXISTS user_accounts (
        user_id TEXT PRIMARY KEY,
        username TEXT NOT NULL,
        username_lower TEXT NOT NULL UNIQUE,
        display_name TEXT,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );
    `);
    // A creator's own contact list; the friend does not have to accept
    await AppDataSource.query(`
      CREATE TABLE IF NOT EXISTS user_friends (
        user_id TEXT NOT NULL,
        friend_id TEXT NOT NULL,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        PRIMARY KEY (user_id, friend_id)
      );
    `);
    // Access a creator granted directly; each grant used up one of the creator's unused codes
    await AppDataSource.query(`
      CREATE TABLE IF NOT EXISTS creator_grants (
        id SERIAL PRIMARY KEY,
        creator_id TEXT NOT NULL,
        target_user_id TEXT NOT NULL,
        packet_id INTEGER,
        pass_type TEXT NOT NULL,
        code_id INTEGER NOT NULL,
        expires_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ DEFAULT NOW()
      );
    `);
    await AppDataSource.query(`
      CREATE INDEX IF NOT EXISTS creator_grants_creator_idx ON creator_grants (creator_id, created_at DESC);
    `);
    // AI chat: free rounds per day, a points wallet bought with credits, and a cost log per round
    await AppDataSource.query(`
      CREATE TABLE IF NOT EXISTS ai_daily_usage (
        user_id TEXT NOT NULL,
        day DATE NOT NULL,
        free_used INTEGER NOT NULL DEFAULT 0 CHECK (free_used >= 0),
        PRIMARY KEY (user_id, day)
      );
    `);
    await AppDataSource.query(`
      CREATE TABLE IF NOT EXISTS ai_wallets (
        user_id TEXT PRIMARY KEY,
        points BIGINT NOT NULL DEFAULT 0 CHECK (points >= 0),
        total_points_added BIGINT NOT NULL DEFAULT 0,
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );
    `);
    await AppDataSource.query(`
      CREATE TABLE IF NOT EXISTS ai_usage_logs (
        id SERIAL PRIMARY KEY,
        user_id TEXT NOT NULL,
        mode TEXT NOT NULL,
        input_tokens INTEGER NOT NULL DEFAULT 0,
        cached_tokens INTEGER NOT NULL DEFAULT 0,
        output_tokens INTEGER NOT NULL DEFAULT 0,
        cost_micro_cny BIGINT NOT NULL DEFAULT 0,
        points INTEGER NOT NULL DEFAULT 0,
        outcome TEXT NOT NULL,
        created_at TIMESTAMPTZ DEFAULT NOW()
      );
    `);
  })();
  try {
    await tablesReadyPromise;
  } catch (err) {
    tablesReadyPromise = null;
    throw err;
  }
}
