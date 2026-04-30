<?php

declare(strict_types=1);

function clear_output_buffers(): void
{
    while (ob_get_level() > 0) {
        if (@ob_end_clean() === false) {
            @ob_clean();
            break;
        }
    }
}

function json_response(array $payload, int $status = 200): void
{
    // Asegura que la respuesta sea JSON "limpio" aunque haya warnings/notices previos.
    clear_output_buffers();
    http_response_code($status);

    try {
        echo json_encode(
            $payload,
            JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE | JSON_THROW_ON_ERROR
        );
    } catch (Throwable $e) {
        // Último recurso: evitar HTML/stacktraces en el body.
        echo '{"ok":false,"error":"Error al generar JSON"}';
    }
    exit;
}

function ok_response(array $extra = [], int $status = 200): void
{
    json_response(array_merge(['ok' => true], $extra), $status);
}

function error_response(string $message, int $status = 400, array $extra = []): void
{
    json_response(array_merge(['ok' => false, 'error' => $message], $extra), $status);
}

function require_method(string $method): void
{
    $actual = strtoupper((string)($_SERVER['REQUEST_METHOD'] ?? 'GET'));
    $expected = strtoupper($method);
    if ($actual !== $expected) {
        header('Allow: ' . $expected);
        error_response('Método no permitido', 405);
    }
}

function read_json_body(): array
{
    $contentType = (string)($_SERVER['CONTENT_TYPE'] ?? '');
    $raw = file_get_contents('php://input');
    $raw = is_string($raw) ? trim($raw) : '';

    if (stripos($contentType, 'application/json') !== false) {
        if ($raw === '') {
            return [];
        }
        $data = json_decode($raw, true);
        if (!is_array($data)) {
            error_response('JSON inválido', 400);
        }
        return $data;
    }

    if ($raw !== '') {
        $data = json_decode($raw, true);
        if (is_array($data)) {
            return $data;
        }
    }

    return is_array($_POST ?? null) ? $_POST : [];
}

function str_length(string $text): int
{
    if (function_exists('mb_strlen')) {
        return (int)mb_strlen($text);
    }
    return strlen($text);
}

function to_int($value): ?int
{
    if (is_int($value)) {
        return $value > 0 ? $value : null;
    }
    if (is_string($value) && $value !== '' && ctype_digit($value)) {
        $num = (int)$value;
        return $num > 0 ? $num : null;
    }
    if (is_numeric($value)) {
        $num = (int)$value;
        return $num > 0 ? $num : null;
    }
    return null;
}

function session_user_id(): ?int
{
    if (!isset($_SESSION['user_id'])) {
        return null;
    }
    $id = to_int($_SESSION['user_id']);
    return $id;
}

function public_user_row(array $row): array
{
    return [
        'id' => (int)$row['id'],
        'username' => (string)$row['username'],
        'display_name' => (string)$row['display_name'],
        'email' => (string)$row['email'],
        'avatar' => array_key_exists('avatar_file', $row) && $row['avatar_file'] !== null ? (string)$row['avatar_file'] : null,
        'created_at' => (string)$row['created_at'],
    ];
}

function db_exception_response(mysqli_sql_exception $e): void
{
    $code = (int)$e->getCode();
    if ($code === 1146) {
        error_response('Faltan tablas en la BD. Importa schema.sql en phpMyAdmin.', 500);
    }
    if ($code === 1049) {
        error_response('La base de datos no existe. Importa schema.sql o revisa conexion_db.php.', 500);
    }
    if ($code === 1045) {
        error_response('Acceso denegado a MySQL. Revisa usuario/contraseña en conexion_db.php.', 500);
    }
    error_response('Error de base de datos', 500);
}

function db_prepare(mysqli $conn, string $sql): mysqli_stmt
{
    try {
        $stmt = $conn->prepare($sql);
        if (!$stmt) {
            error_response('Error de base de datos', 500);
        }
        return $stmt;
    } catch (mysqli_sql_exception $e) {
        db_exception_response($e);
    }
}

function db_bind_and_execute(mysqli_stmt $stmt, string $types = '', array $params = []): void
{
    try {
        if ($types !== '') {
            $refs = [];
            foreach ($params as $k => $v) {
                $refs[$k] = &$params[$k];
            }
            array_unshift($refs, $types);
            $ok = call_user_func_array([$stmt, 'bind_param'], $refs);
            if (!$ok) {
                error_response('Error de base de datos', 500);
            }
        }

        if (!$stmt->execute()) {
            error_response('Error de base de datos', 500);
        }
    } catch (mysqli_sql_exception $e) {
        db_exception_response($e);
    }
}

function db_fetch_all_assoc(mysqli_stmt $stmt): array
{
    try {
        if (method_exists($stmt, 'get_result')) {
            $result = $stmt->get_result();
            if ($result === false) {
                error_response('Tu PHP no soporta mysqli->get_result (mysqlnd).', 500);
            }
            $rows = [];
            while ($row = $result->fetch_assoc()) {
                $rows[] = $row;
            }
            return $rows;
        }

        // Fallback (por si get_result no existe). Lee dinámicamente las columnas.
        $meta = $stmt->result_metadata();
        if (!$meta) {
            return [];
        }

        $fields = $meta->fetch_fields();
        $row = [];
        $bind = [];
        foreach ($fields as $field) {
            $row[$field->name] = null;
            $bind[] = &$row[$field->name];
        }

        call_user_func_array([$stmt, 'bind_result'], $bind);

        $rows = [];
        while ($stmt->fetch()) {
            $copy = [];
            foreach ($row as $k => $v) {
                $copy[$k] = $v;
            }
            $rows[] = $copy;
        }
        return $rows;
    } catch (mysqli_sql_exception $e) {
        db_exception_response($e);
    }
    return [];
}

function db_fetch_one_assoc(mysqli_stmt $stmt): ?array
{
    $rows = db_fetch_all_assoc($stmt);
    return $rows[0] ?? null;
}

function fetch_user_by_id(mysqli $conn, int $userId): ?array
{
    $stmt = db_prepare($conn, 'SELECT id, username, display_name, email, avatar_file, created_at FROM users WHERE id = ? LIMIT 1');
    db_bind_and_execute($stmt, 'i', [$userId]);
    $row = db_fetch_one_assoc($stmt);
    $stmt->close();

    if (!$row) {
        return null;
    }
    return public_user_row($row);
}

function require_auth(mysqli $conn): array
{
    $userId = session_user_id();
    if (!$userId) {
        error_response('No autenticado', 401);
    }

    $user = fetch_user_by_id($conn, $userId);
    if (!$user) {
        $_SESSION = [];
        error_response('Sesión inválida', 401);
    }

    return $user;
}
