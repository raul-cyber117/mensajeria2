<?php

declare(strict_types=1);

require_once __DIR__ . '/bootstrap.php';

require_method('POST');
$body = read_json_body();

$username = trim((string)($body['username'] ?? ''));
$displayName = trim((string)($body['displayName'] ?? ''));
$email = trim((string)($body['email'] ?? ''));
$password = (string)($body['password'] ?? '');

if ($displayName === '') {
    $displayName = $username;
}

if ($username === '' || !preg_match('/^[a-zA-Z0-9_.]{3,30}$/', $username)) {
    error_response('El usuario debe tener 3-30 caracteres (letras, números, _ o .)', 422);
}
if ($displayName === '' || str_length($displayName) > 60) {
    error_response('El nombre a mostrar es requerido (máx. 60)', 422);
}
if ($email === '' || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
    error_response('Email inválido', 422);
}
if (str_length($password) < 6) {
    error_response('La contraseña debe tener al menos 6 caracteres', 422);
}

$stmt = db_prepare($conn, 'SELECT id, username, email FROM users WHERE username = ? OR email = ? LIMIT 1');
db_bind_and_execute($stmt, 'ss', [$username, $email]);
$exists = db_fetch_one_assoc($stmt);
$stmt->close();
if ($exists) {
    if (strcasecmp((string)$exists['username'], $username) === 0) {
        error_response('Ese usuario ya existe', 409);
    }
    if (strcasecmp((string)$exists['email'], $email) === 0) {
        error_response('Ese email ya está registrado', 409);
    }
    error_response('No se pudo crear la cuenta', 409);
}

$hash = password_hash($password, PASSWORD_DEFAULT);
if ($hash === false) {
    error_response('No se pudo procesar la contraseña', 500);
}

$insert = db_prepare($conn, 'INSERT INTO users (username, display_name, email, password_hash) VALUES (?, ?, ?, ?)');
db_bind_and_execute($insert, 'ssss', [$username, $displayName, $email, $hash]);
$insert->close();

$userId = (int)$conn->insert_id;
session_regenerate_id(true);
$_SESSION['user_id'] = $userId;

$user = fetch_user_by_id($conn, $userId);
ok_response(['user' => $user], 201);
