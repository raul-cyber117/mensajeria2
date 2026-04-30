<?php

declare(strict_types=1);

require_once __DIR__ . '/bootstrap.php';

require_method('POST');
$body = read_json_body();

$login = trim((string)($body['login'] ?? ''));
$password = (string)($body['password'] ?? '');

if ($login === '' || $password === '') {
    error_response('Login y contraseña son requeridos', 422);
}

$stmt = db_prepare($conn, 'SELECT id, username, display_name, email, avatar_file, created_at, password_hash FROM users WHERE username = ? OR email = ? LIMIT 1');
db_bind_and_execute($stmt, 'ss', [$login, $login]);
$row = db_fetch_one_assoc($stmt);
$stmt->close();
if (!$row) {
    error_response('Credenciales inválidas', 401);
}

if (!password_verify($password, (string)$row['password_hash'])) {
    error_response('Credenciales inválidas', 401);
}

session_regenerate_id(true);
$_SESSION['user_id'] = (int)$row['id'];

ok_response(['user' => public_user_row($row)]);
