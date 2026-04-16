<?php

declare(strict_types=1);

require_once __DIR__ . '/lib.php';

$config = require __DIR__ . '/config.php';

$isSecure = !empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off';
$sessionName = (string)($config['session_name'] ?? 'mensajeria_session');

session_name($sessionName);
session_set_cookie_params([
    'lifetime' => 0,
    'path' => '/',
    'secure' => $isSecure,
    'httponly' => true,
    'samesite' => 'Lax',
]);
session_start();

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');

try {
    if (!defined('MENSAGERIA_API')) {
        define('MENSAGERIA_API', true);
    }
    $conn = require __DIR__ . '/conexion.php';
} catch (Throwable $e) {
    error_response('No se pudo conectar a la base de datos. Revisa conexion_db.php', 500);
}
