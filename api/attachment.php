<?php

declare(strict_types=1);

require_once __DIR__ . '/bootstrap.php';

require_method('GET');

$me = require_auth($conn);
$meId = (int)$me['id'];

$messageId = to_int($_GET['m'] ?? $_GET['id'] ?? null);
if (!$messageId) {
    error_response('Parámetro "m" requerido', 422);
}

$stmt = db_prepare($conn, 'SELECT id, sender_id, recipient_id, body FROM messages WHERE id = ? LIMIT 1');
db_bind_and_execute($stmt, 'i', [$messageId]);
$row = db_fetch_one_assoc($stmt);
$stmt->close();

if (!$row) {
    error_response('Mensaje no existe', 404);
}

$senderId = (int)$row['sender_id'];
$recipientId = (int)$row['recipient_id'];
if ($senderId !== $meId && $recipientId !== $meId) {
    error_response('No autorizado', 403);
}

$body = (string)$row['body'];
$prefix = '@msg:';
if (strncmp($body, $prefix, strlen($prefix)) !== 0) {
    error_response('Mensaje sin adjunto', 404);
}

$payload = json_decode(substr($body, strlen($prefix)), true);
if (!is_array($payload) || (string)($payload['t'] ?? '') !== 'file') {
    error_response('Mensaje sin adjunto', 404);
}

$storedName = (string)($payload['p'] ?? '');
$originalName = (string)($payload['n'] ?? 'archivo');
$mime = (string)($payload['m'] ?? 'application/octet-stream');

if ($storedName === '' || !preg_match('/^[a-f0-9]{16,128}\\.[a-z0-9]{1,10}$/i', $storedName)) {
    error_response('Adjunto inválido', 404);
}

$uploadsDir = __DIR__ . DIRECTORY_SEPARATOR . 'uploads';
$path = $uploadsDir . DIRECTORY_SEPARATOR . $storedName;
if (!is_file($path)) {
    error_response('Archivo no encontrado', 404);
}

// Para respuestas binarias, reemplazamos el Content-Type JSON que setea bootstrap.php.
header('Content-Type: ' . $mime, true);
header('X-Content-Type-Options: nosniff');
header('Accept-Ranges: bytes');

$filename = preg_replace('/[\\x00-\\x1F\\x7F]+/', '', $originalName) ?? '';
$filename = trim($filename);
if ($filename === '') {
    $filename = 'archivo';
}

$disposition = 'attachment';
if (preg_match('#^(image/|audio/|video/)#i', $mime) || strtolower($mime) === 'application/pdf') {
    $disposition = 'inline';
}
header('Content-Disposition: ' . $disposition . '; filename="' . addcslashes($filename, "\"\\") . '"');

$size = filesize($path);
if (!is_int($size) || $size < 0) {
    error_response('No se pudo leer el archivo', 500);
}

$start = 0;
$end = $size > 0 ? $size - 1 : 0;
$status = 200;

$range = (string)($_SERVER['HTTP_RANGE'] ?? '');
if ($range !== '' && preg_match('/bytes=(\\d*)-(\\d*)/i', $range, $m)) {
    $rStart = $m[1] !== '' ? (int)$m[1] : null;
    $rEnd = $m[2] !== '' ? (int)$m[2] : null;

    if ($rStart === null && $rEnd !== null) {
        // suffix bytes: "-500"
        $suffix = max(0, $rEnd);
        $rStart = max(0, $size - $suffix);
        $rEnd = $size - 1;
    } elseif ($rStart !== null && $rEnd === null) {
        $rEnd = $size - 1;
    }

    if ($rStart !== null && $rEnd !== null && $rStart <= $rEnd && $rStart < $size) {
        $start = $rStart;
        $end = min($rEnd, $size - 1);
        $status = 206;
    }
}

$length = $end - $start + 1;
http_response_code($status);
if ($status === 206) {
    header("Content-Range: bytes {$start}-{$end}/{$size}");
}
header('Content-Length: ' . $length);

while (ob_get_level() > 0) {
    ob_end_clean();
}

$fp = fopen($path, 'rb');
if ($fp === false) {
    error_response('No se pudo abrir el archivo', 500);
}

if ($start > 0) {
    fseek($fp, $start);
}

set_time_limit(0);
$chunkSize = 1024 * 256;
$remaining = $length;
while ($remaining > 0 && !feof($fp)) {
    $read = fread($fp, (int)min($chunkSize, $remaining));
    if ($read === false) {
        break;
    }
    $remaining -= strlen($read);
    echo $read;
    if (connection_status() !== CONNECTION_NORMAL) {
        break;
    }
}
fclose($fp);
exit;

