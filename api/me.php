<?php

declare(strict_types=1);

require_once __DIR__ . '/bootstrap.php';

$userId = session_user_id();
if (!$userId) {
    ok_response(['authenticated' => false]);
}

$user = fetch_user_by_id($conn, $userId);
if (!$user) {
    $_SESSION = [];
    ok_response(['authenticated' => false]);
}

ok_response(['authenticated' => true, 'user' => $user]);
