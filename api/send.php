<?php

declare(strict_types=1);

require_once __DIR__ . '/bootstrap.php';

require_method('POST');

$me = require_auth($conn);
$meId = (int)$me['id'];

$body = read_json_body();
$toId = to_int($body['to'] ?? null);
$text = trim((string)($body['body'] ?? ''));

if (!$toId) {
    error_response('Campo "to" requerido', 422);
}
if ($toId === $meId) {
    error_response('No puedes enviarte mensajes a ti mismo', 422);
}
if ($text === '') {
    error_response('El mensaje no puede ir vacío', 422);
}
if (str_length($text) > 2000) {
    error_response('El mensaje es demasiado largo (máx. 2000)', 422);
}

$other = fetch_user_by_id($conn, $toId);
if (!$other) {
    error_response('El usuario no existe', 404);
}

$ins = db_prepare($conn, 'INSERT INTO messages (sender_id, recipient_id, body) VALUES (?, ?, ?)');
db_bind_and_execute($ins, 'iis', [$meId, $toId, $text]);
$ins->close();

$msgId = (int)$conn->insert_id;
$stmt = db_prepare($conn, 'SELECT id, sender_id, recipient_id, body, created_at, seen_at FROM messages WHERE id = ? LIMIT 1');
db_bind_and_execute($stmt, 'i', [$msgId]);
$row = db_fetch_one_assoc($stmt);
$stmt->close();
if (!$row) {
    error_response('No se pudo leer el mensaje guardado', 500);
}

ok_response([
    'message' => [
        'id' => (int)$row['id'],
        'sender_id' => (int)$row['sender_id'],
        'recipient_id' => (int)$row['recipient_id'],
        'body' => (string)$row['body'],
        'created_at' => (string)$row['created_at'],
        'seen_at' => $row['seen_at'] !== null ? (string)$row['seen_at'] : null,
    ],
]);
