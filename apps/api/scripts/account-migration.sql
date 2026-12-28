-- Account migration without the admin console (Ticket #204)
--
-- Moves everything an old Auth0 ID (sub) owns to a new Auth0 ID, with the same rules as the admin
-- console's "账号迁移" (POST /api/admin/account-migration in api/admin.ts). Use it when nobody can sign
-- in to the admin console, e.g. right after moving to another Auth0 tenant.
--
-- How to run (Neon console → SQL Editor, production branch):
--   1. Sign in to https://www.planpingo.site/ once with the NEW account, so it has a user_accounts row.
--   2. Find both IDs: SELECT user_id, username, uid FROM user_accounts ORDER BY created_at DESC;
--      (or user_identities.provider_user_id / email).
--   3. Replace OLD_AUTH0_ID and NEW_AUTH0_ID in STEP 1, run it alone and check the counts.
--   4. Replace them in STEP 2 as well, run it alone. It is one transaction: on any error nothing changes.
--   5. Run STEP 1 again: every count should now be 0.
--
-- Never commit real IDs or emails to this file: the repository is public.
--
-- Keep in sync with PLAIN_USER_COLUMNS / MERGED_USER_COLUMNS / mergeUserRows in lib/account-merge.ts.

-- ─── STEP 1: preview (read-only) ────────────────────────────────────────────

WITH ids AS (SELECT 'OLD_AUTH0_ID'::text AS old_id, 'NEW_AUTH0_ID'::text AS new_id)
SELECT 'old account' AS item,
       (SELECT format('uid=%s username=%s', ua.uid, ua.username) FROM user_accounts ua WHERE ua.user_id = ids.old_id) AS value
FROM ids
UNION ALL
SELECT 'new account (must not be empty)',
       (SELECT format('uid=%s username=%s', ua.uid, ua.username) FROM user_accounts ua WHERE ua.user_id = ids.new_id)
FROM ids
UNION ALL SELECT 'packet.user_id', (SELECT COUNT(*)::text FROM packet, ids WHERE user_id = ids.old_id)
UNION ALL SELECT 'marker.user_id', (SELECT COUNT(*)::text FROM marker, ids WHERE user_id = ids.old_id)
UNION ALL SELECT 'packet_favorites.user_id', (SELECT COUNT(*)::text FROM packet_favorites, ids WHERE user_id = ids.old_id)
UNION ALL SELECT 'packet_purchase.user_id', (SELECT COUNT(*)::text FROM packet_purchase, ids WHERE user_id = ids.old_id)
UNION ALL SELECT 'packet_share_access.visitor_user_id', (SELECT COUNT(*)::text FROM packet_share_access, ids WHERE visitor_user_id = ids.old_id)
UNION ALL SELECT 'orders.buyer_id', (SELECT COUNT(*)::text FROM orders, ids WHERE buyer_id = ids.old_id)
UNION ALL SELECT 'orders.seller_id', (SELECT COUNT(*)::text FROM orders, ids WHERE seller_id = ids.old_id)
UNION ALL SELECT 'guide_redeem_codes.creator_id', (SELECT COUNT(*)::text FROM guide_redeem_codes, ids WHERE creator_id = ids.old_id)
UNION ALL SELECT 'guide_redeem_codes.used_by', (SELECT COUNT(*)::text FROM guide_redeem_codes, ids WHERE used_by = ids.old_id)
UNION ALL SELECT 'credit_transactions.user_id', (SELECT COUNT(*)::text FROM credit_transactions, ids WHERE user_id = ids.old_id)
UNION ALL SELECT 'packet_contacts.user_id', (SELECT COUNT(*)::text FROM packet_contacts, ids WHERE user_id = ids.old_id)
UNION ALL SELECT 'guide_reviews.user_id', (SELECT COUNT(*)::text FROM guide_reviews, ids WHERE user_id = ids.old_id)
UNION ALL SELECT 'guide_clone_logs.user_id', (SELECT COUNT(*)::text FROM guide_clone_logs, ids WHERE user_id = ids.old_id)
UNION ALL SELECT 'quick_markers.user_id', (SELECT COUNT(*)::text FROM quick_markers, ids WHERE user_id = ids.old_id)
UNION ALL SELECT 'creator_grants.creator_id', (SELECT COUNT(*)::text FROM creator_grants, ids WHERE creator_id = ids.old_id)
UNION ALL SELECT 'creator_grants.target_user_id', (SELECT COUNT(*)::text FROM creator_grants, ids WHERE target_user_id = ids.old_id)
UNION ALL SELECT 'ai_usage_logs.user_id', (SELECT COUNT(*)::text FROM ai_usage_logs, ids WHERE user_id = ids.old_id)
UNION ALL SELECT 'user_referrals.inviter_user_id', (SELECT COUNT(*)::text FROM user_referrals, ids WHERE inviter_user_id = ids.old_id)
UNION ALL SELECT 'user_accounts.user_id', (SELECT COUNT(*)::text FROM user_accounts, ids WHERE user_id = ids.old_id)
UNION ALL SELECT 'creator_profiles.user_id', (SELECT COUNT(*)::text FROM creator_profiles, ids WHERE user_id = ids.old_id)
UNION ALL SELECT 'user_code_credits.user_id', (SELECT COUNT(*)::text FROM user_code_credits, ids WHERE user_id = ids.old_id)
UNION ALL SELECT 'ai_wallets.user_id', (SELECT COUNT(*)::text FROM ai_wallets, ids WHERE user_id = ids.old_id)
UNION ALL SELECT 'ai_daily_usage.user_id', (SELECT COUNT(*)::text FROM ai_daily_usage, ids WHERE user_id = ids.old_id)
UNION ALL SELECT 'creator_subscriptions.user_id', (SELECT COUNT(*)::text FROM creator_subscriptions, ids WHERE user_id = ids.old_id)
UNION ALL SELECT 'creator_subscriptions.creator_id', (SELECT COUNT(*)::text FROM creator_subscriptions, ids WHERE creator_id = ids.old_id)
UNION ALL SELECT 'user_friends.user_id', (SELECT COUNT(*)::text FROM user_friends, ids WHERE user_id = ids.old_id)
UNION ALL SELECT 'user_friends.friend_id', (SELECT COUNT(*)::text FROM user_friends, ids WHERE friend_id = ids.old_id)
UNION ALL SELECT 'user_feedback.user_id', (SELECT COUNT(*)::text FROM user_feedback, ids WHERE user_id = ids.old_id)
UNION ALL SELECT 'user_referrals.invitee_user_id', (SELECT COUNT(*)::text FROM user_referrals, ids WHERE invitee_user_id = ids.old_id)
UNION ALL SELECT 'announcement_reads.user_id', (SELECT COUNT(*)::text FROM announcement_reads, ids WHERE user_id = ids.old_id)
UNION ALL SELECT 'route_stamps.user_id', (SELECT COUNT(*)::text FROM route_stamps, ids WHERE user_id = ids.old_id);

-- ─── STEP 2: migrate (one transaction) ──────────────────────────────────────

DO $migrate$
DECLARE
  old_id CONSTANT text := 'OLD_AUTH0_ID';
  new_id CONSTANT text := 'NEW_AUTH0_ID';
  migration_reason CONSTANT text := 'Ticket #204: move the old Auth0 account to the new tenant login';

  -- Plain references, rewritten in place (PLAIN_USER_COLUMNS)
  plain_columns CONSTANT text[][] := ARRAY[
    ['packet', 'user_id'], ['marker', 'user_id'], ['packet_favorites', 'user_id'],
    ['packet_purchase', 'user_id'], ['packet_share_access', 'visitor_user_id'],
    ['orders', 'buyer_id'], ['orders', 'seller_id'],
    ['guide_redeem_codes', 'creator_id'], ['guide_redeem_codes', 'used_by'],
    ['credit_transactions', 'user_id'], ['packet_contacts', 'user_id'], ['guide_reviews', 'user_id'],
    ['guide_clone_logs', 'user_id'], ['quick_markers', 'user_id'],
    ['creator_grants', 'creator_id'], ['creator_grants', 'target_user_id'], ['ai_usage_logs', 'user_id'],
    ['user_referrals', 'inviter_user_id']
  ];
  -- Under a unique key, merged below (MERGED_USER_COLUMNS); listed here only for the counts
  merged_columns CONSTANT text[][] := ARRAY[
    ['user_accounts', 'user_id'], ['creator_profiles', 'user_id'], ['user_code_credits', 'user_id'],
    ['ai_wallets', 'user_id'], ['ai_daily_usage', 'user_id'],
    ['creator_subscriptions', 'user_id'], ['creator_subscriptions', 'creator_id'],
    ['user_friends', 'user_id'], ['user_friends', 'friend_id'], ['user_feedback', 'user_id'],
    ['user_referrals', 'invitee_user_id'], ['announcement_reads', 'user_id'],
    ['route_stamps', 'user_id']
  ];

  i int;
  n bigint;
  total bigint := 0;
  counts jsonb := '{}'::jsonb;
  kept_uid bigint;
BEGIN
  IF old_id IN ('', 'OLD_AUTH0_ID') OR new_id IN ('', 'NEW_AUTH0_ID') THEN
    RAISE EXCEPTION 'Replace OLD_AUTH0_ID and NEW_AUTH0_ID with the real Auth0 IDs first';
  END IF;
  IF old_id = new_id THEN
    RAISE EXCEPTION 'The old and the new Auth0 ID must differ';
  END IF;

  -- Same lock as the admin console, so the two never run at once
  PERFORM pg_advisory_xact_lock(hashtext('admin_account_migration'));

  IF NOT EXISTS (SELECT 1 FROM user_accounts WHERE user_id = new_id) THEN
    RAISE EXCEPTION 'The new account has never signed in: sign in to planpingo.site once with it, then run this again';
  END IF;

  -- Count first, for the audit log
  FOR i IN 1 .. array_length(plain_columns, 1) LOOP
    EXECUTE format('SELECT COUNT(*) FROM %I WHERE %I = $1', plain_columns[i][1], plain_columns[i][2]) INTO n USING old_id;
    IF n > 0 THEN counts := counts || jsonb_build_object(plain_columns[i][1] || '.' || plain_columns[i][2], n); END IF;
    total := total + n;
  END LOOP;
  FOR i IN 1 .. array_length(merged_columns, 1) LOOP
    EXECUTE format('SELECT COUNT(*) FROM %I WHERE %I = $1', merged_columns[i][1], merged_columns[i][2]) INTO n USING old_id;
    IF n > 0 THEN counts := counts || jsonb_build_object(merged_columns[i][1] || '.' || merged_columns[i][2], n); END IF;
    total := total + n;
  END LOOP;

  IF total = 0 THEN
    RAISE NOTICE 'Nothing left under the old Auth0 ID; nothing changed';
    RETURN;
  END IF;

  FOR i IN 1 .. array_length(plain_columns, 1) LOOP
    EXECUTE format('UPDATE %I SET %I = $2 WHERE %I = $1', plain_columns[i][1], plain_columns[i][2], plain_columns[i][2])
      USING old_id, new_id;
  END LOOP;

  -- Keep the old username and user ID; every sign-in of the new account now points at the old user ID
  SELECT uid INTO kept_uid FROM user_accounts WHERE user_id = old_id FOR UPDATE;
  IF kept_uid IS NOT NULL THEN
    UPDATE user_identities SET uid = kept_uid
    WHERE (provider = 'auth0' AND provider_user_id = new_id)
       OR uid = (SELECT uid FROM user_accounts WHERE user_id = new_id);
    DELETE FROM user_accounts WHERE user_id = new_id;
    UPDATE user_accounts SET user_id = new_id, updated_at = NOW() WHERE user_id = old_id;
  END IF;

  -- The old creator profile wins when there is one
  DELETE FROM creator_profiles WHERE user_id = new_id AND EXISTS (SELECT 1 FROM creator_profiles WHERE user_id = old_id);
  UPDATE creator_profiles SET user_id = new_id, updated_at = NOW() WHERE user_id = old_id;

  -- Balances add up
  INSERT INTO user_code_credits (user_id, day_credits, perm_credits, total_day_purchased, total_perm_purchased, updated_at)
  SELECT new_id, day_credits, perm_credits, total_day_purchased, total_perm_purchased, NOW()
  FROM user_code_credits WHERE user_id = old_id
  ON CONFLICT (user_id) DO UPDATE SET
    day_credits = user_code_credits.day_credits + EXCLUDED.day_credits,
    perm_credits = user_code_credits.perm_credits + EXCLUDED.perm_credits,
    total_day_purchased = user_code_credits.total_day_purchased + EXCLUDED.total_day_purchased,
    total_perm_purchased = user_code_credits.total_perm_purchased + EXCLUDED.total_perm_purchased,
    updated_at = NOW();
  DELETE FROM user_code_credits WHERE user_id = old_id;

  INSERT INTO ai_wallets (user_id, points, total_points_added, updated_at)
  SELECT new_id, points, total_points_added, NOW() FROM ai_wallets WHERE user_id = old_id
  ON CONFLICT (user_id) DO UPDATE SET
    points = ai_wallets.points + EXCLUDED.points,
    total_points_added = ai_wallets.total_points_added + EXCLUDED.total_points_added,
    updated_at = NOW();
  DELETE FROM ai_wallets WHERE user_id = old_id;

  -- Free AI rounds used on the same day: the larger count
  INSERT INTO ai_daily_usage (user_id, day, free_used)
  SELECT new_id, day, free_used FROM ai_daily_usage WHERE user_id = old_id
  ON CONFLICT (user_id, day) DO UPDATE SET free_used = GREATEST(ai_daily_usage.free_used, EXCLUDED.free_used);
  DELETE FROM ai_daily_usage WHERE user_id = old_id;

  -- Reading subscriptions: the later expiry wins; a subscription to oneself is dropped
  INSERT INTO creator_subscriptions (user_id, creator_id, started_at, expires_at)
  SELECT new_id, creator_id, started_at, expires_at FROM creator_subscriptions
  WHERE user_id = old_id AND creator_id NOT IN (old_id, new_id)
  ON CONFLICT (user_id, creator_id) DO UPDATE SET
    started_at = LEAST(creator_subscriptions.started_at, EXCLUDED.started_at),
    expires_at = GREATEST(creator_subscriptions.expires_at, EXCLUDED.expires_at);
  DELETE FROM creator_subscriptions WHERE user_id = old_id;
  INSERT INTO creator_subscriptions (user_id, creator_id, started_at, expires_at)
  SELECT user_id, new_id, started_at, expires_at FROM creator_subscriptions
  WHERE creator_id = old_id AND user_id <> new_id
  ON CONFLICT (user_id, creator_id) DO UPDATE SET
    started_at = LEAST(creator_subscriptions.started_at, EXCLUDED.started_at),
    expires_at = GREATEST(creator_subscriptions.expires_at, EXCLUDED.expires_at);
  DELETE FROM creator_subscriptions WHERE creator_id = old_id;

  -- Friends: duplicates and friending oneself are dropped
  INSERT INTO user_friends (user_id, friend_id, created_at)
  SELECT new_id, friend_id, created_at FROM user_friends WHERE user_id = old_id AND friend_id NOT IN (old_id, new_id)
  ON CONFLICT (user_id, friend_id) DO NOTHING;
  DELETE FROM user_friends WHERE user_id = old_id;
  INSERT INTO user_friends (user_id, friend_id, created_at)
  SELECT user_id, new_id, created_at FROM user_friends WHERE friend_id = old_id AND user_id <> new_id
  ON CONFLICT (user_id, friend_id) DO NOTHING;
  DELETE FROM user_friends WHERE friend_id = old_id;

  -- One unresolved feedback per user: if both have one, the old one is marked resolved first
  UPDATE user_feedback SET status = 'resolved', resolved_at = COALESCE(resolved_at, NOW()), updated_by = 'sql-console'
  WHERE user_id = old_id AND status <> 'resolved'
    AND EXISTS (SELECT 1 FROM user_feedback WHERE user_id = new_id AND status <> 'resolved');
  UPDATE user_feedback SET user_id = new_id WHERE user_id = old_id;

  -- Who invited this account: the old binding wins; an account that ends up inviting itself is dropped
  DELETE FROM user_referrals WHERE invitee_user_id = new_id
    AND EXISTS (SELECT 1 FROM user_referrals WHERE invitee_user_id = old_id);
  UPDATE user_referrals SET invitee_user_id = new_id WHERE invitee_user_id = old_id;
  DELETE FROM user_referrals WHERE invitee_user_id = new_id AND inviter_user_id = new_id AND rewarded_at IS NULL;

  -- Announcements already read on either account stay read
  INSERT INTO announcement_reads (user_id, version, read_at)
  SELECT new_id, version, read_at FROM announcement_reads WHERE user_id = old_id
  ON CONFLICT (user_id) DO UPDATE SET version = GREATEST(announcement_reads.version, EXCLUDED.version);
  DELETE FROM announcement_reads WHERE user_id = old_id;

  -- Stops stamped on either account stay stamped
  INSERT INTO route_stamps (packet_id, user_id, stop_ids, updated_at)
  SELECT packet_id, new_id, stop_ids, updated_at FROM route_stamps WHERE user_id = old_id
  ON CONFLICT (packet_id, user_id) DO UPDATE SET
    stop_ids = ARRAY(SELECT DISTINCT x FROM unnest(route_stamps.stop_ids || EXCLUDED.stop_ids) AS x),
    updated_at = GREATEST(route_stamps.updated_at, EXCLUDED.updated_at);
  DELETE FROM route_stamps WHERE user_id = old_id;

  -- Shows up in the admin console's audit log; admin_id 0 marks "not done through the console"
  INSERT INTO admin_audit_log (admin_id, admin_email, action, target_type, target_id, detail, reason)
  VALUES (0, 'sql-console', 'account_migrate', 'user', new_id,
          jsonb_build_object('from', old_id, 'to', new_id, 'keptUid', kept_uid, 'rows', counts, 'via', 'scripts/account-migration.sql'),
          migration_reason);

  RAISE NOTICE 'Moved % rows from the old Auth0 ID to the new one (kept uid %)', total, kept_uid;
END
$migrate$;
