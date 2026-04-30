<?php

declare(strict_types=1);

require_once __DIR__ . '/bootstrap.php';

require_method('POST');

$me = require_auth($conn);
$meId = (int)$me['id'];

$contentType = (string)($_SERVER['CONTENT_TYPE'] ?? '');
// Importante: en multipart/form-data no leemos php://input para evitar cargar archivos grandes en memoria.
$body = stripos($contentType, 'multipart/form-data') !== false ? (is_array($_POST ?? null) ? $_POST : []) : read_json_body();

$toId = to_int($body['to'] ?? null);
$text = trim((string)($body['body'] ?? ''));

if (!$toId) {
    error_response('Campo "to" requerido', 422);
}
if ($toId === $meId) {
    error_response('No puedes enviarte mensajes a ti mismo', 422);
}

$other = fetch_user_by_id($conn, $toId);
if (!$other) {
    error_response('El usuario no existe', 404);
}

$hasFile = isset($_FILES['file']) && is_array($_FILES['file']) && (int)($_FILES['file']['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_NO_FILE;

if (!$hasFile) {
    if ($text === '') {
        error_response('El mensaje no puede ir vacío', 422);
    }
    if (str_length($text) > 2000) {
        error_response('El mensaje es demasiado largo (máx. 2000)', 422);
    }
} else {
    if (str_length($text) > 2000) {
        error_response('El texto es demasiado largo (máx. 2000)', 422);
    }

    $file = $_FILES['file'];
    $err = (int)($file['error'] ?? UPLOAD_ERR_OK);
    if ($err !== UPLOAD_ERR_OK) {
        if ($err === UPLOAD_ERR_INI_SIZE || $err === UPLOAD_ERR_FORM_SIZE) {
            error_response('El archivo es demasiado grande', 422);
        }
        error_response('No se pudo subir el archivo', 422);
    }

    $tmpName = (string)($file['tmp_name'] ?? '');
    $size = (int)($file['size'] ?? 0);
    if ($tmpName === '' || !is_uploaded_file($tmpName)) {
        error_response('Archivo inválido', 422);
    }
    if ($size <= 0) {
        error_response('El archivo está vacío', 422);
    }

    $maxBytes = 50 * 1024 * 1024; // 50 MB
    if ($size > $maxBytes) {
        error_response('El archivo supera el límite (50 MB)', 422);
    }

    $originalName = trim((string)($file['name'] ?? 'archivo'));
    $originalName = basename(str_replace(['\\', '/'], DIRECTORY_SEPARATOR, $originalName));
    $originalName = preg_replace('/[\\x00-\\x1F\\x7F]+/', '', $originalName) ?? '';
    $originalName = trim($originalName);
    if ($originalName === '') {
        $originalName = 'archivo';
    }
    if (str_length($originalName) > 200) {
        $originalName = function_exists('mb_substr') ? (string)mb_substr($originalName, 0, 200) : substr($originalName, 0, 200);
    }

    $ext = '';
    $dot = strrpos($originalName, '.');
    if ($dot !== false) {
        $ext = strtolower(substr($originalName, $dot + 1));
    }
    $ext = preg_replace('/[^a-z0-9]/', '', (string)$ext) ?? '';

    $allowedExt = [
        // Fotos
        'jpg' => 'image',
        'jpeg' => 'image',
        'png' => 'image',
        'gif' => 'image',
        'webp' => 'image',
        'bmp' => 'image',
        // Video
        'mp4' => 'video',
        'webm' => 'video',
        'ogv' => 'video',
        // Audio
        'mp3' => 'audio',
        'wav' => 'audio',
        'ogg' => 'audio',
        'oga' => 'audio',
        'm4a' => 'audio',
        // Documentos
        'pdf' => 'doc',
        'txt' => 'doc',
        'doc' => 'doc',
        'docx' => 'doc',
        'xls' => 'doc',
        'xlsx' => 'doc',
        'ppt' => 'doc',
        'pptx' => 'doc',
    ];

    if ($ext === '' || !isset($allowedExt[$ext])) {
        error_response('Tipo de archivo no permitido (solo fotos, documentos, video y audio)', 422);
    }

    $mimeByExt = [
        // Fotos
        'jpg' => 'image/jpeg',
        'jpeg' => 'image/jpeg',
        'png' => 'image/png',
        'gif' => 'image/gif',
        'webp' => 'image/webp',
        'bmp' => 'image/bmp',
        // Video
        'mp4' => 'video/mp4',
        'webm' => 'video/webm',
        'ogv' => 'video/ogg',
        // Audio
        'mp3' => 'audio/mpeg',
        'wav' => 'audio/wav',
        'ogg' => 'audio/ogg',
        'oga' => 'audio/ogg',
        'm4a' => 'audio/mp4',
        // Documentos
        'pdf' => 'application/pdf',
        'txt' => 'text/plain',
        'doc' => 'application/msword',
        'docx' => 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'xls' => 'application/vnd.ms-excel',
        'xlsx' => 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'ppt' => 'application/vnd.ms-powerpoint',
        'pptx' => 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    ];

    $mime = '';
    if (function_exists('finfo_open')) {
        $finfo = finfo_open(FILEINFO_MIME_TYPE);
        if ($finfo) {
            $detected = finfo_file($finfo, $tmpName);
            if (is_string($detected)) {
                $mime = $detected;
            }
            finfo_close($finfo);
        }
    }
    if ($mime === '' && function_exists('mime_content_type')) {
        $detected = mime_content_type($tmpName);
        if (is_string($detected)) {
            $mime = $detected;
        }
    }
    $mime = strtolower(trim($mime));
    if ($mime === '' || $mime === 'application/octet-stream') {
        $fallback = (string)($mimeByExt[$ext] ?? '');
        $mime = $fallback !== '' ? $fallback : 'application/octet-stream';
    }
    if ($mime === 'image/svg+xml') {
        error_response('Por seguridad, SVG no está permitido', 422);
    }

    $kind = (string)$allowedExt[$ext];
    if ($kind === 'image') {
        $info = @getimagesize($tmpName);
        $imgMime = is_array($info) ? strtolower((string)($info['mime'] ?? '')) : '';
        if ($imgMime === '' || stripos($imgMime, 'image/') !== 0 || $imgMime === 'image/svg+xml') {
            error_response('El archivo no parece una imagen válida', 422);
        }
        $mime = $imgMime;
    } elseif ($kind === 'video') {
        if (stripos($mime, 'video/') !== 0) {
            $fallback = (string)($mimeByExt[$ext] ?? '');
            if ($fallback !== '' && stripos($fallback, 'video/') === 0) {
                $mime = $fallback;
            } else {
                error_response('El archivo no parece un video válido', 422);
            }
        }
    } elseif ($kind === 'audio') {
        if (stripos($mime, 'audio/') !== 0) {
            $fallback = (string)($mimeByExt[$ext] ?? '');
            if ($fallback !== '' && stripos($fallback, 'audio/') === 0) {
                $mime = $fallback;
            } else {
                error_response('El archivo no parece un audio válido', 422);
            }
        }
    } else {
        if (stripos($mime, 'application/') !== 0 && stripos($mime, 'text/') !== 0) {
            $fallback = (string)($mimeByExt[$ext] ?? '');
            if ($fallback !== '' && (stripos($fallback, 'application/') === 0 || stripos($fallback, 'text/') === 0)) {
                $mime = $fallback;
            } else {
                error_response('El archivo no parece un documento válido', 422);
            }
        }
    }

    $uploadsDir = __DIR__ . DIRECTORY_SEPARATOR . 'uploads';
    if (!is_dir($uploadsDir)) {
        if (!mkdir($uploadsDir, 0775, true) && !is_dir($uploadsDir)) {
            error_response('No se pudo crear la carpeta de uploads', 500);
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
        error_response('No se pudo guardar el archivo', 500);
    }

    $payload = [
        't' => 'file',
        'p' => $storedName,
        'n' => $originalName,
        'm' => $mime,
        's' => $size,
    ];
    if ($text !== '') {
        $payload['c'] = $text;
    }
    $json = json_encode($payload, JSON_UNESCAPED_UNICODE);
    if (!is_string($json)) {
        error_response('No se pudo procesar el adjunto', 500);
    }

    $text = '@msg:' . $json;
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
