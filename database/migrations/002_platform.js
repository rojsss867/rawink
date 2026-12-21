/**
 * Platform upgrade:
 *  - role "creator", account activation (is_active), email verification
 *  - notifications, reports (moderation queue), activity log (admin feed)
 *  - comic / comment moderation flags, featured comics, chapter publish date
 * Purely additive. Existing users keep working: they are marked verified and
 * anyone who already owns a comic is promoted from "user" to "creator".
 */
const T = 'ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci';

exports.up = async (m) => {
  const { q } = m;

  await q(`ALTER TABLE users MODIFY COLUMN role ENUM('user','creator','moderator','admin','superadmin') NOT NULL DEFAULT 'user'`);
  const addedActive = await m.addColumn('users', 'is_active', 'TINYINT(1) NOT NULL DEFAULT 1');
  await m.addColumn('users', 'deactivated_at', 'TIMESTAMP NULL DEFAULT NULL');
  await m.addIndex('users', 'idx_users_role', 'role');

  // Existing accounts were never asked to verify — don't lock them out.
  await q('UPDATE users SET is_verified = 1 WHERE is_verified = 0');
  // Existing comic owners are creators.
  await q(`UPDATE users u SET u.role='creator' WHERE u.role='user' AND EXISTS (SELECT 1 FROM comics c WHERE c.user_id = u.id)`);

  await q(`CREATE TABLE IF NOT EXISTS email_verification_tokens (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id INT UNSIGNED NOT NULL, token_hash CHAR(64) NOT NULL,
    expires_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    used_at TIMESTAMP NULL DEFAULT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_evt_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    UNIQUE KEY uq_evt_hash (token_hash), INDEX idx_evt_user (user_id)
  ) ${T}`);

  await q(`CREATE TABLE IF NOT EXISTS notifications (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id INT UNSIGNED NOT NULL,
    type VARCHAR(40) NOT NULL,
    title VARCHAR(200) NOT NULL,
    body VARCHAR(500) DEFAULT NULL,
    link VARCHAR(300) DEFAULT NULL,
    actor_id INT UNSIGNED DEFAULT NULL,
    is_read TINYINT(1) NOT NULL DEFAULT 0,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_notif_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT fk_notif_actor FOREIGN KEY (actor_id) REFERENCES users(id) ON DELETE SET NULL,
    INDEX idx_notif_user (user_id, is_read, created_at)
  ) ${T}`);

  await q(`CREATE TABLE IF NOT EXISTS reports (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    reporter_id INT UNSIGNED NOT NULL,
    target_type ENUM('comic','comment','user','server','message') NOT NULL,
    target_id INT UNSIGNED NOT NULL,
    reason VARCHAR(60) NOT NULL,
    details VARCHAR(1000) DEFAULT NULL,
    status ENUM('open','resolved','dismissed') NOT NULL DEFAULT 'open',
    resolved_by INT UNSIGNED DEFAULT NULL,
    resolution_note VARCHAR(500) DEFAULT NULL,
    resolved_at TIMESTAMP NULL DEFAULT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_reports_reporter FOREIGN KEY (reporter_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT fk_reports_resolver FOREIGN KEY (resolved_by) REFERENCES users(id) ON DELETE SET NULL,
    INDEX idx_reports_status (status, created_at), INDEX idx_reports_target (target_type, target_id)
  ) ${T}`);

  await q(`CREATE TABLE IF NOT EXISTS activity_log (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    actor_id INT UNSIGNED DEFAULT NULL,
    action VARCHAR(60) NOT NULL,
    target_type VARCHAR(30) DEFAULT NULL,
    target_id INT UNSIGNED DEFAULT NULL,
    summary VARCHAR(300) DEFAULT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_activity_actor FOREIGN KEY (actor_id) REFERENCES users(id) ON DELETE SET NULL,
    INDEX idx_activity_time (created_at)
  ) ${T}`);

  await m.addColumn('comics', 'is_hidden', 'TINYINT(1) NOT NULL DEFAULT 0');     // moderation takedown
  await m.addColumn('comics', 'is_featured', 'TINYINT(1) NOT NULL DEFAULT 0');
  await m.addColumn('comments', 'is_hidden', 'TINYINT(1) NOT NULL DEFAULT 0');
  if (await m.addColumn('chapters', 'published_at', 'TIMESTAMP NULL DEFAULT NULL'))
    await q('UPDATE chapters SET published_at = created_at WHERE is_published = 1 AND published_at IS NULL');
  await m.addIndex('chapters', 'idx_chapters_published', 'is_published, published_at');
  await m.addIndex('comics', 'idx_comics_featured', 'is_featured, is_published');
  await m.addIndex('users', 'idx_users_active', 'is_active');
};
