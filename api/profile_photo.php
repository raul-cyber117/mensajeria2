<?php

declare(strict_types=1);

require_once __DIR__ . '/bootstrap.php';

require_method('POST');

$me = require_auth($conn);
$meId = (int)$me['id'];

$hasFile = isset($_FILES['file']) && is_array($_FILES['file']) && (int)($_FILES['file']['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_NO_FILE;

if ($hasFile) {
    $file = $_FILES['file'];
    $err = (int)($file['error'] ?? UPLOAD_ERR_OK);
    if ($err !== UPLOAD_ERR_OK) {
        if ($err === UPLOAD_ERR_INI_SIZE || $err === UPLOAD_ERR_FORM_SIZE) {
            error_response('La imagen es demasiado grande', 422);
        }
        error_response('No se pudo subir la imagen', 422);
    }

    $tmpName = (string)($file['tmp_name'] ?? '');
    $size = (int)($file['size'] ?? 0);
    if ($tmpName === '' || !is_uploaded_file($tmpName)) {
        error_response('Archivo inválido', 422);
    }
    if ($size <= 0) {
        error_response('La imagen está vacía', 422);
    }

    $maxBytes = 5 * 1024 * 1024; // 5 MB
    if ($size > $maxBytes) {
        error_response('La imagen supera el límite (5 MB)', 422);
    }

    $info = @getimagesize($tmpName);
    $mime = is_array($info) ? strtolower((string)($info['mime'] ?? '')) : '';
    if ($mime === '' || stripos($mime, 'image/') !== 0 || $mime === 'image/svg+xml') {
        error_response('La imagen no parece válida (solo JPG/PNG/GIF/WebP/BMP)', 422);
    }

    $extByMime = [
        'image/jpeg' => 'jpg',
        'image/png' => 'png',
        'image/gif' => 'gif',
        'image/webp' => 'webp',
        'image/bmp' => 'bmp',
    ];
    $ext = (string)($extByMime[$mime] ?? '');
    if ($ext === '') {
        error_response('Tipo de imagen no permitido (solo JPG/PNG/GIF/WebP/BMP)', 422);
    }

    $uploadsDir = __DIR__ . DIRECTORY_SEPARATOR . 'uploads' . DIRECTORY_SEPARATOR . 'avatars';
    if (!is_dir($uploadsDir)) {
        if (!mkdir($uploadsDir, 0775, true) && !is_dir($uploadsDir)) {
            error_response('No se pudo crear la carpeta de avatars', 500);
        }
    }

    try {
        $token = bin2hex(random_bytes(16));
    } catch (Throwable $e) {
        $token = bin2hex((string)uniqid('', true));
    }
    $storedName = $token . '.' . $ext;
    $destPath = $uploadsDir . DIRECTORY_SEPARATOR . $storedName;

    if (!move_uploaded_file($tmpName, $destPath)) {
        error_response('No se pudo guardar la imagen', 500);
    }

    $oldStmt = db_prepare($conn, 'SELECT avatar_file FROM users WHERE id = ? LIMIT 1');
    db_bind_and_execute($oldStmt, 'i', [$meId]);
    $oldRow = db_fetch_one_assoc($oldStmt);
    $oldStmt->close();

    $oldFile = $oldRow && $oldRow['avatar_file'] !== null ? (string)$oldRow['avatar_file'] : '';

    $upd = db_prepare($conn, 'UPDATE users SET avatar_file = ?, avatar_mime = ? WHERE id = ?');
    db_bind_and_execute($upd, 'ssi', [$storedName, $mime, $meId]);
    $upd->close();

    if ($oldFile !== '' && preg_match('/^[a-f0-9]{16,128}\\.[a-z0-9]{1,10}$/i', $oldFile)) {
        $oldPath = $uploadsDir . DIRECTORY_SEPARATOR . $oldFile;
        if (is_file($oldPath)) {
            @unlink($oldPath);
        }
    }

    $user = fetch_user_by_id($conn, $meId);
    ok_response(['user' => $user]);
}

$body = read_json_body();
$action = strtolower(trim((string)($body['action'] ?? '')));
if ($action !== 'delete') {
    error_response('Acción inválida', 422);
}

$oldStmt = db_prepare($conn, 'SELECT avatar_file FROM users WHERE id = ? LIMIT 1');
db_bind_and_execute($oldStmt, 'i', [$meId]);
$oldRow = db_fetch_one_assoc($oldStmt);
$oldStmt->close();

$oldFile = $oldRow && $oldRow['avatar_file'] !== null ? (string)$oldRow['avatar_file'] : '';

$upd = db_prepare($conn, 'UPDATE users SET avatar_file = NULL, avatar_mime = NULL WHERE id = ?');
db_bind_and_execute($upd, 'i', [$meId]);
$upd->close();

if ($oldFile !== '' && preg_match('/^[a-f0-9]{16,128}\\.[a-z0-9]{1,10}$/i', $oldFile)) {
    $uploadsDir = __DIR__ . DIRECTORY_SEPARATOR . 'uploads' . DIRECTORY_SEPARATOR . 'avatars';
    $oldPath = $uploadsDir . DIRECTORY_SEPARATOR . $oldFile;
    if (is_file($oldPath)) {
        @unlink($oldPath);
    }
}

$user = fetch_user_by_id($conn, $meId);
ok_response(['user' => $user]);

