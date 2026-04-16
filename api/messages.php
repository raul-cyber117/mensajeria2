<?php

declare(strict_types=1);

require_once __DIR__ . '/bootstrap.php';

$me = require_auth($conn);
$meId = (int)$me['id'];

$withId = to_int($_GET['with'] ?? null);
if (!$withId) {
    error_response('Parámetro "with" requerido', 422);
}
if ($withId === $meId) {
    error_response('Chat inválido', 422);
}

$other = fetch_user_by_id($conn, $withId);
if (!$other) {
    error_response('El usuario no existe', 404);
}

$after = to_int($_GET['after'] ?? null);

$messages = [];
if ($after) {
    $stmt = db_prepare($conn, "
SELECT id, sender_id, recipient_id, body, created_at, seen_at
FROM messages
WHERE ((sender_id = ? AND recipient_id = ?) OR (sender_id = ? AND recipient_id = ?))
  AND id > ?
ORDER BY id ASC
LIMIT 200
");
    db_bind_and_execute($stmt, 'iiiii', [$meId, $withId, $withId, $meId, $after]);
} else {
    $stmt = db_prepare($conn, "
SELECT id, sender_id, recipient_id, body, created_at, seen_at
FROM messages
WHERE ((sender_id = ? AND recipient_id = ?) OR (sender_id = ? AND recipient_id = ?))
ORDER BY id ASC
LIMIT 200
");
    db_bind_and_execute($stmt, 'iiii', [$meId, $withId, $withId, $meId]);
}

$rows = db_fetch_all_assoc($stmt);
$stmt->close();

foreach ($rows as $row) {
    $messages[] = [
        'id' => (int)$row['id'],
        'sender_id' => (int)$row['sender_id'],
        'recipient_id' => (int)$row['recipient_id'],
        'body' => (string)$row['body'],
        'created_at' => (string)$row['created_at'],
        'seen_at' => $row['seen_at'] !== null ? (string)$row['seen_at'] : null,
    ];
}

// Marcar como vistos los mensajes recibidos desde el otro usuario (si estás en este chat).
$upd = db_prepare($conn, 'UPDATE messages SET seen_at = CURRENT_TIMESTAMP WHERE sender_id = ? AND recipient_id = ? AND seen_at IS NULL');
db_bind_and_execute($upd, 'ii', [$withId, $meId]);
$upd->close();

ok_response(['me' => $me, 'other' => $other, 'messages' => $messages]);
