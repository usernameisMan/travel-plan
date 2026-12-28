import { AppDataSource } from "./data-source";

let tablesReadyPromise: Promise<void> | null = null;

// Idempotently create every table/column: the TypeORM entity tables (TypeORM never synchronizes)
// plus the tables that have no entity and are read/written with raw SQL
export async function ensureCreatorTables(): Promise<void> {
  if (tablesReadyPromise) return tablesReadyPromise;
  tablesReadyPromise = (async () => {
    // Entity tables — keep in sync with lib/entities/*.ts
    await AppDataSource.query(`
      CREATE TABLE IF NOT EXISTS packet (
        id SERIAL PRIMARY KEY,
        name TEXT,
        user_id TEXT,
        is_public BOOLEAN DEFAULT FALSE,
        cover_img_url TEXT,
        description TEXT,
        cost NUMERIC(10, 2),
        currency_code TEXT DEFAULT 'USD',
        created_at TIMESTAMP DEFAULT NOW(),
        updated_at TIMESTAMP DEFAULT NOW(),
        share_code TEXT UNIQUE,
        share_type TEXT DEFAULT 'private',
        share_enabled_at TIMESTAMP,
        share_views INTEGER DEFAULT 0,
        share_mode_changed_at TIMESTAMP
      );
    `);
    await AppDataSource.query(`
      ALTER TABLE packet ADD COLUMN IF NOT EXISTS share_mode_changed_at TIMESTAMP;
    `);
    await AppDataSource.query(`
      CREATE TABLE IF NOT EXISTS itinerary_day (
        id TEXT PRIMARY KEY,
        name TEXT,
        packet_id TEXT,
        day_number TEXT,
        description TEXT,
        sort_order INTEGER,
        created_at TIMESTAMP DEFAULT NOW(),
        updated_at TIMESTAMP DEFAULT NOW()
      );
    `);
    await AppDataSource.query(`
      CREATE TABLE IF NOT EXISTS marker (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        title TEXT,
        lng TEXT,
        lat TEXT,
        packet_id TEXT,
        user_id TEXT,
        description TEXT,
        day_id TEXT,
        type TEXT,
        sort_order INTEGER,
        created_at TIMESTAMP DEFAULT NOW(),
        updated_at TIMESTAMP DEFAULT NOW()
      );
    `);
    await AppDataSource.query(`
      CREATE TABLE IF NOT EXISTS orders (
        id SERIAL PRIMARY KEY,
        order_number TEXT,
        buyer_id TEXT,
        seller_id TEXT,
        item_id TEXT,
        item_type TEXT,
        quantity INTEGER,
        total_price NUMERIC(10, 2),
        status TEXT,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );
    `);
    await AppDataSource.query(`
      CREATE TABLE IF NOT EXISTS "user" (
        id SERIAL PRIMARY KEY,
        family_name TEXT,
        country TEXT,
        city TEXT,
        gender TEXT,
        age TEXT,
        auth0_id TEXT,
        auth0_email TEXT,
        auth0_login_connection TEXT,
        email TEXT,
        given_name TEXT,
        avatar_url TEXT,
        language_code TEXT,
        created_at TIMESTAMP DEFAULT NOW(),
        updated_at TIMESTAMP DEFAULT NOW()
      );
    `);
    await AppDataSource.query(`
      CREATE TABLE IF NOT EXISTS packet_favorites (
        id SERIAL PRIMARY KEY,
        user_id TEXT,
        packet_id TEXT,
        created_at TIMESTAMP DEFAULT NOW()
      );
    `);
    await AppDataSource.query(`
      CREATE TABLE IF NOT EXISTS packet_purchase (
        id SERIAL PRIMARY KEY,
        user_id TEXT,
        item_id TEXT,
        item_type TEXT,
        order_id INTEGER,
        acquired_at TIMESTAMPTZ,
        access_expires_at TIMESTAMPTZ,
        revoked BOOLEAN
      );
    `);
    await AppDataSource.query(`
      CREATE TABLE IF NOT EXISTS packet_share_access (
        id SERIAL PRIMARY KEY,
        packet_id INTEGER NOT NULL,
        share_code TEXT NOT NULL,
        visitor_ip INET,
        visitor_user_id TEXT,
        access_type TEXT,
        user_agent TEXT,
        accessed_at TIMESTAMP DEFAULT NOW()
      );
    `);
    await AppDataSource.query(`
      CREATE TABLE IF NOT EXISTS payment_log (
        id SERIAL PRIMARY KEY,
        order_id TEXT,
        buyer_id TEXT,
        seller_id TEXT,
        total_amount NUMERIC(10, 2),
        platform_fee NUMERIC(10, 2),
        seller_amount NUMERIC(10, 2),
        stripe_payment_intent TEXT,
        paid_at TIMESTAMPTZ,
        status TEXT
      );
    `);
    await AppDataSource.query(`
      CREATE TABLE IF NOT EXISTS refund_log (
        id SERIAL PRIMARY KEY,
        payment_log_id INTEGER,
        refund_amount NUMERIC(10, 2),
        stripe_refund_id TEXT,
        refunded_at TIMESTAMPTZ,
        status TEXT
      );
    `);
    await AppDataSource.query(`
      CREATE TABLE IF NOT EXISTS seller_payout (
        id SERIAL PRIMARY KEY,
        seller_id TEXT,
        payment_log_id INTEGER,
        amount NUMERIC(10, 2),
        stripe_transfer_id TEXT,
        transferred_at TIMESTAMPTZ,
        status TEXT
      );
    `);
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
    // Our own user ID: a number we hand out, shown to the user and never changed. Other tables still
    // key on user_id (the Auth0 sub) for now; user_accounts maps one to the other.
    await AppDataSource.query(`CREATE SEQUENCE IF NOT EXISTS user_accounts_uid_seq START WITH 100001;`);
    await AppDataSource.query(`ALTER TABLE user_accounts ADD COLUMN IF NOT EXISTS uid BIGINT;`);
    await AppDataSource.query(
      `ALTER TABLE user_accounts ALTER COLUMN uid SET DEFAULT nextval('user_accounts_uid_seq');`
    );
    // Accounts made before the column existed get numbers in sign-up order; a no-op afterwards
    await AppDataSource.query(`
      UPDATE user_accounts a SET uid = s.uid
      FROM (
        SELECT user_id, nextval('user_accounts_uid_seq') AS uid
        FROM (SELECT user_id FROM user_accounts WHERE uid IS NULL ORDER BY created_at NULLS LAST, user_id) pending
      ) s
      WHERE a.user_id = s.user_id AND a.uid IS NULL;
    `);
    await AppDataSource.query(`CREATE UNIQUE INDEX IF NOT EXISTS user_accounts_uid_key ON user_accounts (uid);`);
    // Mirror of each way a user signs in (Auth0, WeChat mini program), so we can move off a provider
    await AppDataSource.query(`
      CREATE TABLE IF NOT EXISTS user_identities (
        id SERIAL PRIMARY KEY,
        uid BIGINT NOT NULL,
        provider TEXT NOT NULL,
        provider_user_id TEXT NOT NULL,
        connection TEXT,
        email TEXT,
        email_verified BOOLEAN,
        name TEXT,
        nickname TEXT,
        picture TEXT,
        profile JSONB,
        first_seen_at TIMESTAMPTZ DEFAULT NOW(),
        last_login_at TIMESTAMPTZ DEFAULT NOW(),
        synced_at TIMESTAMPTZ,
        UNIQUE (provider, provider_user_id)
      );
    `);
    // Only for provider "password" (lib/passwords.ts); never return it from an endpoint
    await AppDataSource.query(`ALTER TABLE user_identities ADD COLUMN IF NOT EXISTS secret_hash TEXT;`);
    await AppDataSource.query(`CREATE INDEX IF NOT EXISTS user_identities_uid_idx ON user_identities (uid);`);
    await AppDataSource.query(
      `CREATE INDEX IF NOT EXISTS user_identities_email_idx ON user_identities (LOWER(email));`
    );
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

    // Admin console: who may sign in, what they changed, and routes an admin took down
    await AppDataSource.query(`
      ALTER TABLE packet
        ADD COLUMN IF NOT EXISTS admin_disabled_at TIMESTAMPTZ,
        ADD COLUMN IF NOT EXISTS admin_disabled_reason TEXT,
        ADD COLUMN IF NOT EXISTS admin_disabled_by TEXT;
      CREATE TABLE IF NOT EXISTS admin_users (
        id SERIAL PRIMARY KEY,
        email_lower TEXT NOT NULL UNIQUE,
        user_id TEXT UNIQUE,
        role TEXT NOT NULL DEFAULT 'admin' CHECK (role IN ('super', 'admin')),
        created_by TEXT,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        last_login_at TIMESTAMPTZ
      );
      CREATE TABLE IF NOT EXISTS admin_audit_log (
        id SERIAL PRIMARY KEY,
        admin_id INTEGER NOT NULL,
        admin_email TEXT NOT NULL,
        action TEXT NOT NULL,
        target_type TEXT NOT NULL,
        target_id TEXT NOT NULL,
        detail JSONB,
        reason TEXT,
        created_at TIMESTAMPTZ DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS admin_audit_log_created_idx ON admin_audit_log (created_at DESC);
    `);

    // Referrals: who invited whom. One row per invitee (bound once, within a day of signing up);
    // rewarded_at is set once the invitee qualifies, reward_credits = 0 when the monthly cap was reached
    await AppDataSource.query(`
      CREATE TABLE IF NOT EXISTS user_referrals (
        invitee_user_id TEXT PRIMARY KEY,
        inviter_user_id TEXT NOT NULL,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        rewarded_at TIMESTAMPTZ,
        reward_credits INTEGER NOT NULL DEFAULT 0,
        pending_reason TEXT
      );
      CREATE INDEX IF NOT EXISTS user_referrals_inviter_idx ON user_referrals (inviter_user_id, rewarded_at);
    `);

    // User feedback: one unresolved item per user (the partial unique index also stops concurrent submits)
    await AppDataSource.query(`
      CREATE TABLE IF NOT EXISTS user_feedback (
        id SERIAL PRIMARY KEY,
        user_id TEXT NOT NULL,
        content TEXT NOT NULL,
        page_path TEXT,
        status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'accepted', 'resolved')),
        created_at TIMESTAMPTZ DEFAULT NOW(),
        accepted_at TIMESTAMPTZ,
        resolved_at TIMESTAMPTZ,
        updated_by TEXT
      );
      CREATE UNIQUE INDEX IF NOT EXISTS user_feedback_one_unresolved_idx
        ON user_feedback (user_id) WHERE status <> 'resolved';
      CREATE INDEX IF NOT EXISTS user_feedback_user_idx ON user_feedback (user_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS user_feedback_created_idx ON user_feedback (created_at DESC);
    `);

    // Announcements: one row per published version (id = version, rows are never edited); the newest is
    // the one on show. announcement_reads keeps the newest version each user has marked as read
    await AppDataSource.query(`
      CREATE TABLE IF NOT EXISTS announcements (
        id SERIAL PRIMARY KEY,
        title_zh TEXT NOT NULL,
        content_zh TEXT NOT NULL,
        title_en TEXT,
        content_en TEXT,
        published_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        published_by TEXT NOT NULL,
        withdrawn_at TIMESTAMPTZ,
        withdrawn_by TEXT
      );
      CREATE TABLE IF NOT EXISTS announcement_reads (
        user_id TEXT PRIMARY KEY,
        version INTEGER NOT NULL,
        read_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    // "Been here" stamps: one row per reader and route, holding the marker ids they have visited.
    // packet_id leads the key so deleting a route finds its rows; only account migration looks up by user_id
    await AppDataSource.query(`
      CREATE TABLE IF NOT EXISTS route_stamps (
        packet_id INTEGER NOT NULL,
        user_id TEXT NOT NULL,
        stop_ids UUID[] NOT NULL DEFAULT '{}',
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        PRIMARY KEY (packet_id, user_id)
      );
    `);

    // Texted sign-in codes: one row per message sent and per code tried, for the limits in
    // lib/phone-limits.ts. Keyed hashes only, deleted after a day
    await AppDataSource.query(`
      CREATE TABLE IF NOT EXISTS phone_code_events (
        id BIGSERIAL PRIMARY KEY,
        kind TEXT NOT NULL CHECK (kind IN ('send', 'check')),
        phone_hash TEXT NOT NULL,
        ip_hash TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS phone_code_events_created_idx ON phone_code_events (created_at);
    `);

    // Our own sign-in sessions (lib/user-sessions.ts): only the token's hash, deleted once expired
    await AppDataSource.query(`
      CREATE TABLE IF NOT EXISTS login_sessions (
        token_hash TEXT PRIMARY KEY,
        identity_id INTEGER NOT NULL,
        expires_at TIMESTAMPTZ NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS login_sessions_expires_idx ON login_sessions (expires_at);
    `);

    // Keys the backend makes for itself (lib/phone-limits.ts). Never return them from an endpoint, and
    // always copy this table when moving to another database
    await AppDataSource.query(`
      CREATE TABLE IF NOT EXISTS app_secrets (
        name TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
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
