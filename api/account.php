<?php

declare(strict_types=1);

require_once __DIR__ . '/bootstrap.php';

require_method('POST');

$me = require_auth($conn);
$meId = (int)$me['id'];

$body = read_json_body();
$action = strtolower(trim((string)($body['action'] ?? '')));

if ($action === 'username') {
    $username = trim((string)($body['username'] ?? ''));
    if ($username === '' || !preg_match('/^[a-zA-Z0-9_.]{3,30}$/', $username)) {
        error_response('El usuario debe tener 3-30 caracteres (letras, números, _ o .)', 422);
    }

    $currentStmt = db_prepare($conn, 'SELECT username, display_name FROM users WHERE id = ? LIMIT 1');
    db_bind_and_execute($currentStmt, 'i', [$meId]);
    $currentRow = db_fetch_one_assoc($currentStmt);
    $currentStmt->close();
    if (!$currentRow) {
        $_SESSION = [];
        error_response('Sesión inválida', 401);
    }

    $currentUsername = (string)$currentRow['username'];
    $currentDisplayName = (string)$currentRow['display_name'];

    if (strcasecmp($currentUsername, $username) !== 0) {
        $stmt = db_prepare($conn, 'SELECT id FROM users WHERE username = ? AND id <> ? LIMIT 1');
        db_bind_and_execute($stmt, 'si', [$username, $meId]);
        $exists = db_fetch_one_assoc($stmt);
        $stmt->close();
        if ($exists) {
            error_response('Ese usuario ya existe', 409);
        }

        if ($currentDisplayName === $currentUsername) {
            $upd = db_prepare($conn, 'UPDATE users SET username = ?, display_name = ? WHERE id = ?');
            db_bind_and_execute($upd, 'ssi', [$username, $username, $meId]);
            $upd->close();
        } else {
            $upd = db_prepare($conn, 'UPDATE users SET username = ? WHERE id = ?');
            db_bind_and_execute($upd, 'si', [$username, $meId]);
            $upd->close();
        }
    }

    $user = fetch_user_by_id($conn, $meId);
    ok_response(['user' => $user]);
}

if ($action === 'displayname' || $action === 'display_name' || $action === 'nickname') {
    $displayName = trim((string)($body['displayName'] ?? ''));
    if (str_length($displayName) > 60) {
        error_response('El apodo es demasiado largo (máx. 60)', 422);
    }
    if ($displayName === '') {
        $displayName = (string)$me['username'];
    }

    $upd = db_prepare($conn, 'UPDATE users SET display_name = ? WHERE id = ?');
    db_bind_and_execute($upd, 'si', [$displayName, $meId]);
    $upd->close();

    $user = fetch_user_by_id($conn, $meId);
    ok_response(['user' => $user]);
}

if ($action === 'email') {
    $email = trim((string)($body['email'] ?? ''));
    if ($email === '' || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
        error_response('Email inválido', 422);
    }

    if (strcasecmp((string)$me['email'], $email) !== 0) {
        $stmt = db_prepare($conn, 'SELECT id FROM users WHERE email = ? AND id <> ? LIMIT 1');
        db_bind_and_execute($stmt, 'si', [$email, $meId]);
        $exists = db_fetch_one_assoc($stmt);
        $stmt->close();
        if ($exists) {
            error_response('Ese email ya está registrado', 409);
        }

        $upd = db_prepare($conn, 'UPDATE users SET email = ? WHERE id = ?');
        db_bind_and_execute($upd, 'si', [$email, $meId]);
        $upd->close();
    }

    $user = fetch_user_by_id($conn, $meId);
    ok_response(['user' => $user]);
}

if ($action === 'password') {
    $currentPassword = (string)($body['currentPassword'] ?? '');
    $newPassword = (string)($body['newPassword'] ?? '');
    $newPassword2 = (string)($body['newPassword2'] ?? '');

    if ($currentPassword === '' || $newPassword === '') {
        error_response('La contraseña actual y la nueva son requeridas', 422);
    }
    if (str_length($newPassword) < 6) {
        error_response('La contraseña debe tener al menos 6 caracteres', 422);
    }
    if ($newPassword2 !== '' && $newPassword !== $newPassword2) {
        error_response('Las contraseñas no coinciden', 422);
    }

    $stmt = db_prepare($conn, 'SELECT password_hash FROM users WHERE id = ? LIMIT 1');
    db_bind_and_execute($stmt, 'i', [$meId]);
    $row = db_fetch_one_assoc($stmt);
    $stmt->close();
    if (!$row) {
        $_SESSION = [];
        error_response('Sesión inválida', 401);
    }

    if (!password_verify($currentPassword, (string)$row['password_hash'])) {
        error_response('La contraseña actual es incorrecta', 401);
    }

    $hash = password_hash($newPassword, PASSWORD_DEFAULT);
    if ($hash === false) {
        error_response('No se pudo procesar la contraseña', 500);
    }

    $upd = db_prepare($conn, 'UPDATE users SET password_hash = ? WHERE id = ?');
    db_bind_and_execute($upd, 'si', [$hash, $meId]);
    $upd->close();

    session_regenerate_id(true);

    $user = fetch_user_by_id($conn, $meId);
    ok_response(['user' => $user]);
}

error_response('Acción inválida', 422);

