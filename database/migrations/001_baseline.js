/**
 * Baseline = everything that the old schema.sql + schema_v2…v10.sql created.
 * Safe on: an empty database, or an existing database at ANY of those versions.
 * Missing tables are created; missing columns/indexes are added; nothing is dropped.
 */
const T = 'ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci';

exports.up = async (m) => {
  const { q } = m;

  await q(`CREATE TABLE IF NOT EXISTS users (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    username VARCHAR(40) NOT NULL UNIQUE,
    email VARCHAR(255) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    avatar_url VARCHAR(500) DEFAULT NULL,
    bio TEXT DEFAULT NULL,
    role ENUM('user','moderator','admin','superadmin') NOT NULL DEFAULT 'user',
    is_verified TINYINT(1) NOT NULL DEFAULT 0,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
  ) ${T}`);
  await m.addColumn('users', 'display_name', 'VARCHAR(60) DEFAULT NULL AFTER username');
  await m.addColumn('users', 'show_drafts_on_profile', 'TINYINT(1) NOT NULL DEFAULT 0');
  await m.addColumn('users', 'last_active_at', 'TIMESTAMP NULL DEFAULT NULL');
  await q('UPDATE users SET display_name = username WHERE display_name IS NULL');

  await q(`CREATE TABLE IF NOT EXISTS tags (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(50) NOT NULL UNIQUE, slug VARCHAR(60) NOT NULL UNIQUE,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
  ) ${T}`);
  await q(`INSERT IGNORE INTO tags (name, slug) VALUES
    ('Action','action'),('Romance','romance'),('Fantasy','fantasy'),('Sci-Fi','sci-fi'),('Horror','horror'),
    ('Comedy','comedy'),('Drama','drama'),('Slice of Life','slice-of-life'),('Mystery','mystery'),
    ('Thriller','thriller'),('Historical','historical'),('Martial Arts','martial-arts'),
    ('Supernatural','supernatural'),('Isekai','isekai'),('BL','bl'),('GL','gl'),('Sports','sports'),('School','school')`);

  await q(`CREATE TABLE IF NOT EXISTS comics (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id INT UNSIGNED NOT NULL,
    title VARCHAR(200) NOT NULL,
    slug VARCHAR(220) NOT NULL UNIQUE,
    description TEXT DEFAULT NULL,
    cover_url VARCHAR(500) DEFAULT NULL,
    style ENUM('manga','manhua','manhwa','donghua','webtoon','western','graphic_novel','indie') NOT NULL DEFAULT 'manga',
    reading_dir ENUM('ltr','rtl','vertical') NOT NULL DEFAULT 'ltr',
    genre VARCHAR(80) DEFAULT NULL,
    status ENUM('ongoing','completed','hiatus','dropped') NOT NULL DEFAULT 'ongoing',
    is_mature TINYINT(1) NOT NULL DEFAULT 0,
    is_published TINYINT(1) NOT NULL DEFAULT 0,
    view_count INT UNSIGNED NOT NULL DEFAULT 0,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_comics_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    INDEX idx_comics_user (user_id), INDEX idx_comics_status (status)
  ) ${T}`);
  await m.addColumn('comics', 'is_published', 'TINYINT(1) NOT NULL DEFAULT 0');
  await m.addIndex('comics', 'idx_comics_published', 'is_published, updated_at');

  await q(`CREATE TABLE IF NOT EXISTS chapters (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    comic_id INT UNSIGNED NOT NULL,
    chapter_num DECIMAL(6,1) NOT NULL,
    title VARCHAR(200) DEFAULT NULL,
    is_published TINYINT(1) NOT NULL DEFAULT 0,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_chapters_comic FOREIGN KEY (comic_id) REFERENCES comics(id) ON DELETE CASCADE,
    UNIQUE KEY uq_chapter (comic_id, chapter_num)
  ) ${T}`);

  await q(`CREATE TABLE IF NOT EXISTS chapter_pages (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    chapter_id INT UNSIGNED NOT NULL,
    page_num INT UNSIGNED NOT NULL,
    image_url VARCHAR(500) NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_pages_chapter FOREIGN KEY (chapter_id) REFERENCES chapters(id) ON DELETE CASCADE,
    UNIQUE KEY uq_page (chapter_id, page_num), INDEX idx_cp_chapter (chapter_id)
  ) ${T}`);

  await q(`CREATE TABLE IF NOT EXISTS chat_messages (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id INT UNSIGNED NOT NULL,
    channel VARCHAR(60) NOT NULL DEFAULT 'general',
    content TEXT NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_chatmsg_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    INDEX idx_chat_channel_time (channel, created_at)
  ) ${T}`);

  for (const [tbl, a, b, refA, refB] of [['likes', 'user_id', 'comic_id', 'users', 'comics'], ['bookmarks', 'user_id', 'comic_id', 'users', 'comics']]) {
    await q(`CREATE TABLE IF NOT EXISTS ${tbl} (
      ${a} INT UNSIGNED NOT NULL, ${b} INT UNSIGNED NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (${a}, ${b}),
      CONSTRAINT fk_${tbl}_a FOREIGN KEY (${a}) REFERENCES ${refA}(id) ON DELETE CASCADE,
      CONSTRAINT fk_${tbl}_b FOREIGN KEY (${b}) REFERENCES ${refB}(id) ON DELETE CASCADE
    ) ${T}`);
  }
  await q(`CREATE TABLE IF NOT EXISTS follows (
    follower_id INT UNSIGNED NOT NULL, following_id INT UNSIGNED NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (follower_id, following_id),
    CONSTRAINT fk_follows_a FOREIGN KEY (follower_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT fk_follows_b FOREIGN KEY (following_id) REFERENCES users(id) ON DELETE CASCADE
  ) ${T}`);
  await q(`CREATE TABLE IF NOT EXISTS comments (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id INT UNSIGNED NOT NULL, comic_id INT UNSIGNED NOT NULL, parent_id INT UNSIGNED DEFAULT NULL,
    body TEXT NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_comments_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT fk_comments_comic FOREIGN KEY (comic_id) REFERENCES comics(id) ON DELETE CASCADE,
    CONSTRAINT fk_comments_parent FOREIGN KEY (parent_id) REFERENCES comments(id) ON DELETE CASCADE,
    INDEX idx_comments_comic (comic_id)
  ) ${T}`);

  // ── Waves (servers) & channels ──────────────────────────────────────────
  await q(`CREATE TABLE IF NOT EXISTS servers (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    owner_id INT UNSIGNED NOT NULL,
    name VARCHAR(100) NOT NULL, slug VARCHAR(120) NOT NULL UNIQUE,
    description TEXT DEFAULT NULL,
    icon_color VARCHAR(20) NOT NULL DEFAULT '#e63946', icon_letter CHAR(2) NOT NULL DEFAULT 'S',
    member_count INT UNSIGNED NOT NULL DEFAULT 1,
    is_public TINYINT(1) NOT NULL DEFAULT 1,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_servers_owner FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE,
    INDEX idx_servers_owner (owner_id)
  ) ${T}`);
  await m.addColumn('servers', 'require_approval', 'TINYINT(1) NOT NULL DEFAULT 0');
  await q(`CREATE TABLE IF NOT EXISTS server_members (
    server_id INT UNSIGNED NOT NULL, user_id INT UNSIGNED NOT NULL,
    joined_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (server_id, user_id),
    CONSTRAINT fk_sm_server FOREIGN KEY (server_id) REFERENCES servers(id) ON DELETE CASCADE,
    CONSTRAINT fk_sm_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  ) ${T}`);
  if (await m.addColumn('server_members', 'role', "ENUM('owner','admin','member') NOT NULL DEFAULT 'member'"))
    await q(`UPDATE server_members sm JOIN servers s ON s.id = sm.server_id SET sm.role='owner' WHERE sm.user_id = s.owner_id`);
  await q(`CREATE TABLE IF NOT EXISTS server_channels (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    server_id INT UNSIGNED NOT NULL, name VARCHAR(80) NOT NULL, description VARCHAR(255) DEFAULT NULL,
    position INT UNSIGNED NOT NULL DEFAULT 0,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_sch_server FOREIGN KEY (server_id) REFERENCES servers(id) ON DELETE CASCADE,
    INDEX idx_sch_server (server_id)
  ) ${T}`);
  await q(`CREATE TABLE IF NOT EXISTS channel_messages (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    channel_id INT UNSIGNED NOT NULL, user_id INT UNSIGNED NOT NULL,
    content TEXT NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_cm_channel FOREIGN KEY (channel_id) REFERENCES server_channels(id) ON DELETE CASCADE,
    CONSTRAINT fk_cm_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    INDEX idx_cm_channel_time (channel_id, created_at)
  ) ${T}`);
  await m.addColumn('channel_messages', 'shared_comic_id', 'INT UNSIGNED NULL');
  for (const [c, d] of [['shared_comic_title', 'VARCHAR(200) NULL'], ['shared_comic_author', 'VARCHAR(100) NULL'],
                        ['shared_comic_slug', 'VARCHAR(220) NULL'], ['shared_comic_cover_url', 'VARCHAR(255) NULL']])
    await m.addColumn('channel_messages', c, d);
  await m.addForeignKey('channel_messages', 'fk_channel_messages_comic', 'shared_comic_id', 'comics', 'id', 'SET NULL');

  await q(`CREATE TABLE IF NOT EXISTS server_join_requests (
    server_id INT UNSIGNED NOT NULL, user_id INT UNSIGNED NOT NULL,
    status ENUM('pending','rejected') NOT NULL DEFAULT 'pending',
    requested_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, decided_at TIMESTAMP NULL DEFAULT NULL,
    PRIMARY KEY (server_id, user_id),
    CONSTRAINT fk_sjr_server FOREIGN KEY (server_id) REFERENCES servers(id) ON DELETE CASCADE,
    CONSTRAINT fk_sjr_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  ) ${T}`);

  // ── Reading ─────────────────────────────────────────────────────────────
  await q(`CREATE TABLE IF NOT EXISTS reading_log (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id INT UNSIGNED NOT NULL, comic_id INT UNSIGNED NOT NULL, chapter_id INT UNSIGNED NOT NULL,
    read_date DATE NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_rl_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT fk_rl_comic FOREIGN KEY (comic_id) REFERENCES comics(id) ON DELETE CASCADE,
    CONSTRAINT fk_rl_chapter FOREIGN KEY (chapter_id) REFERENCES chapters(id) ON DELETE CASCADE,
    UNIQUE KEY uq_read_day (user_id, comic_id, read_date), INDEX idx_rl_user_date (user_id, read_date)
  ) ${T}`);
  await q(`CREATE TABLE IF NOT EXISTS reading_progress (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id INT UNSIGNED NOT NULL, comic_id INT UNSIGNED NOT NULL, chapter_id INT UNSIGNED NOT NULL,
    page_num INT UNSIGNED NOT NULL DEFAULT 1, total_pages INT UNSIGNED NOT NULL DEFAULT 0,
    completed TINYINT(1) NOT NULL DEFAULT 0,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_rp_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT fk_rp_comic FOREIGN KEY (comic_id) REFERENCES comics(id) ON DELETE CASCADE,
    CONSTRAINT fk_rp_chapter FOREIGN KEY (chapter_id) REFERENCES chapters(id) ON DELETE CASCADE,
    UNIQUE KEY uq_progress (user_id, comic_id), INDEX idx_progress_user_updated (user_id, updated_at)
  ) ${T}`);
  await q(`CREATE TABLE IF NOT EXISTS ratings (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id INT UNSIGNED NOT NULL, comic_id INT UNSIGNED NOT NULL,
    rating TINYINT UNSIGNED NOT NULL, review TEXT DEFAULT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_ratings_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT fk_ratings_comic FOREIGN KEY (comic_id) REFERENCES comics(id) ON DELETE CASCADE,
    UNIQUE KEY uq_rating (user_id, comic_id), INDEX idx_ratings_comic (comic_id, created_at)
  ) ${T}`);

  await q(`CREATE TABLE IF NOT EXISTS password_reset_tokens (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id INT UNSIGNED NOT NULL, token_hash CHAR(64) NOT NULL,
    expires_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    used_at TIMESTAMP NULL DEFAULT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_prt_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    UNIQUE KEY uq_prt_token_hash (token_hash), INDEX idx_prt_user (user_id)
  ) ${T}`);

  // ── Direct messages ─────────────────────────────────────────────────────
  await q(`CREATE TABLE IF NOT EXISTS conversations (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_a_id INT UNSIGNED NOT NULL, user_b_id INT UNSIGNED NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_conv_a FOREIGN KEY (user_a_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT fk_conv_b FOREIGN KEY (user_b_id) REFERENCES users(id) ON DELETE CASCADE,
    UNIQUE KEY uq_conversation_pair (user_a_id, user_b_id)
  ) ${T}`);
  await q(`CREATE TABLE IF NOT EXISTS conversation_state (
    conversation_id INT UNSIGNED NOT NULL, user_id INT UNSIGNED NOT NULL,
    last_read_at TIMESTAMP NULL DEFAULT NULL, typing_until TIMESTAMP NULL DEFAULT NULL,
    PRIMARY KEY (conversation_id, user_id),
    CONSTRAINT fk_cs_conv FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE,
    CONSTRAINT fk_cs_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  ) ${T}`);
  await q(`CREATE TABLE IF NOT EXISTS messages (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    conversation_id INT UNSIGNED NOT NULL, sender_id INT UNSIGNED NOT NULL,
    body TEXT NULL, reply_to_id INT UNSIGNED NULL, shared_comic_id INT UNSIGNED NULL,
    edited_at TIMESTAMP NULL DEFAULT NULL, deleted_at TIMESTAMP NULL DEFAULT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_msg_conv FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE,
    CONSTRAINT fk_msg_sender FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT fk_msg_reply FOREIGN KEY (reply_to_id) REFERENCES messages(id) ON DELETE SET NULL,
    CONSTRAINT fk_msg_comic FOREIGN KEY (shared_comic_id) REFERENCES comics(id) ON DELETE SET NULL,
    INDEX idx_messages_conversation (conversation_id, created_at)
  ) ${T}`);
  for (const [c, d] of [['shared_comic_title', 'VARCHAR(200) NULL'], ['shared_comic_author', 'VARCHAR(100) NULL'],
                        ['shared_comic_slug', 'VARCHAR(220) NULL'], ['shared_comic_cover_url', 'VARCHAR(255) NULL']])
    await m.addColumn('messages', c, d);
  await q(`CREATE TABLE IF NOT EXISTS message_images (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    message_id INT UNSIGNED NOT NULL, image_url VARCHAR(255) NOT NULL,
    CONSTRAINT fk_mi_msg FOREIGN KEY (message_id) REFERENCES messages(id) ON DELETE CASCADE
  ) ${T}`);
  await q(`CREATE TABLE IF NOT EXISTS message_hidden (
    message_id INT UNSIGNED NOT NULL, user_id INT UNSIGNED NOT NULL,
    PRIMARY KEY (message_id, user_id),
    CONSTRAINT fk_mh_msg FOREIGN KEY (message_id) REFERENCES messages(id) ON DELETE CASCADE,
    CONSTRAINT fk_mh_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  ) ${T}`);
};
