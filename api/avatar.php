<?php

declare(strict_types=1);

require_once __DIR__ . '/bootstrap.php';

require_method('GET');

$me = require_auth($conn);
$meId = (int)$me['id'];

$userId = to_int($_GET['u'] ?? $_GET['id'] ?? null);
if (!$userId) {
    $userId = $meId;
}

$stmt = db_prepare($conn, 'SELECT id, avatar_file, avatar_mime FROM users WHERE id = ? LIMIT 1');
db_bind_and_execute($stmt, 'i', [$userId]);
$row = db_fetch_one_assoc($stmt);
$stmt->close();

if (!$row) {
    error_response('Usuario no existe', 404);
}

$avatarFile = $row['avatar_file'] !== null ? (string)$row['avatar_file'] : '';
if ($avatarFile === '') {
    error_response('Sin foto de perfil', 404);
}
if (!preg_match('/^[a-f0-9]{16,128}\\.[a-z0-9]{1,10}$/i', $avatarFile)) {
    error_response('Foto inválida', 404);
}

$avatarsDir = __DIR__ . DIRECTORY_SEPARATOR . 'uploads' . DIRECTORY_SEPARATOR . 'avatars';
$path = $avatarsDir . DIRECTORY_SEPARATOR . $avatarFile;
if (!is_file($path)) {
    error_response('Foto no encontrada', 404);
}

$mime = $row['avatar_mime'] !== null ? (string)$row['avatar_mime'] : '';
if ($mime === '' || $mime === 'application/octet-stream') {
    $mime = 'image/jpeg';
    if (function_exists('finfo_open')) {
        $finfo = finfo_open(FILEINFO_MIME_TYPE);
        if ($finfo) {
            $detected = finfo_file($finfo, $path);
            if (is_string($detected) && stripos($detected, 'image/') === 0 && strtolower($detected) !== 'image/svg+xml') {
                $mime = $detected;
            }
            finfo_close($finfo);
        }
    }
}

header('Content-Type: ' . $mime, true);
header('Cache-Control: no-store', true);
header('X-Content-Type-Options: nosniff', true);

$size = filesize($path);
if (!is_int($size) || $size < 0) {
    error_response('No se pudo leer la foto', 500);
}
header('Content-Length: ' . $size);

clear_output_buffers();
readfile($path);
exit;

