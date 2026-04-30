<?php

declare(strict_types=1);

require_once __DIR__ . '/bootstrap.php';

require_method('POST');

$me = require_auth($conn);
$meId = (int)$me['id'];

$body = read_json_body();
$withId = to_int($body['with'] ?? null);

if (!$withId) {
    error_response('Campo "with" requerido', 422);
}
if ($withId === $meId) {
    error_response('Chat inválido', 422);
}

$other = fetch_user_by_id($conn, $withId);
if (!$other) {
    error_response('El usuario no existe', 404);
}

// Recolecta adjuntos para borrar archivos huérfanos.
$stmt = db_prepare($conn, "
SELECT id, body
FROM messages
WHERE ((sender_id = ? AND recipient_id = ?) OR (sender_id = ? AND recipient_id = ?))
");
db_bind_and_execute($stmt, 'iiii', [$meId, $withId, $withId, $meId]);
$rows = db_fetch_all_assoc($stmt);
$stmt->close();

$prefix = '@msg:';
$files = [];
foreach ($rows as $row) {
    $msgBody = (string)($row['body'] ?? '');
    if ($msgBody === '' || strncmp($msgBody, $prefix, strlen($prefix)) !== 0) {
        continue;
    }

    $payload = json_decode(substr($msgBody, strlen($prefix)), true);
    if (!is_array($payload) || (string)($payload['t'] ?? '') !== 'file') {
        continue;
    }

    $storedName = (string)($payload['p'] ?? '');
    if ($storedName === '' || !preg_match('/^[a-f0-9]{16,128}\\.[a-z0-9]{1,10}$/i', $storedName)) {
        continue;
    }

    $files[$storedName] = true;
}

$del = db_prepare($conn, "
DELETE FROM messages
WHERE ((sender_id = ? AND recipient_id = ?) OR (sender_id = ? AND recipient_id = ?))
");
db_bind_and_execute($del, 'iiii', [$meId, $withId, $withId, $meId]);
$del->close();

if ($files) {
    $uploadsDir = __DIR__ . DIRECTORY_SEPARATOR . 'uploads';
    foreach (array_keys($files) as $storedName) {
        $path = $uploadsDir . DIRECTORY_SEPARATOR . $storedName;
        if (is_file($path)) {
            @unlink($path);
        }
    }
}

ok_response();

