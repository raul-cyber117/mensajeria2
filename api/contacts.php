<?php

declare(strict_types=1);

require_once __DIR__ . '/bootstrap.php';

$me = require_auth($conn);
$meId = (int)$me['id'];

$sql = "
SELECT
  u.id,
  u.username,
  u.display_name,
  u.avatar_file,
  m.id AS last_message_id,
  m.body AS last_message_body,
  m.created_at AS last_message_created_at,
  m.sender_id AS last_message_sender_id,
  COALESCE(uc.unseen_count, 0) AS unseen_count
FROM users u
LEFT JOIN (
  SELECT
    CASE WHEN sender_id = ? THEN recipient_id ELSE sender_id END AS other_id,
    MAX(id) AS last_message_id
  FROM messages
  WHERE sender_id = ? OR recipient_id = ?
  GROUP BY other_id
) lm ON lm.other_id = u.id
LEFT JOIN messages m ON m.id = lm.last_message_id
LEFT JOIN (
  SELECT sender_id AS other_id, COUNT(*) AS unseen_count
  FROM messages
  WHERE recipient_id = ? AND seen_at IS NULL
  GROUP BY sender_id
) uc ON uc.other_id = u.id
WHERE u.id <> ?
ORDER BY (m.created_at IS NULL) ASC, m.created_at DESC, u.display_name ASC
";

$contacts = [];
$stmt = db_prepare($conn, $sql);
db_bind_and_execute($stmt, 'iiiii', [$meId, $meId, $meId, $meId, $meId]);
$rows = db_fetch_all_assoc($stmt);
$stmt->close();

foreach ($rows as $row) {
    $contacts[] = [
        'id' => (int)$row['id'],
        'username' => (string)$row['username'],
        'display_name' => (string)$row['display_name'],
        'avatar' => $row['avatar_file'] !== null ? (string)$row['avatar_file'] : null,
        'unseen_count' => (int)$row['unseen_count'],
        'last_message' => $row['last_message_id'] ? [
            'id' => (int)$row['last_message_id'],
            'body' => (string)$row['last_message_body'],
            'created_at' => (string)$row['last_message_created_at'],
            'sender_id' => (int)$row['last_message_sender_id'],
        ] : null,
    ];
}

ok_response(['me' => $me, 'contacts' => $contacts]);
