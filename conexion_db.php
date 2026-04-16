<?php

$Servidor = "localhost";
$Usuario = "root";
$password = "";
$BaseDeDatos = "bd_usuarios";

// crear conexion
$conn = new mysqli($Servidor, $Usuario, $password, $BaseDeDatos);

// verificar conexion
if ($conn->connect_error) {
    $msg = "Conexion fallida: " . $conn->connect_error;
    if (defined('MENSAGERIA_API')) {
        throw new RuntimeException($msg);
    }
    die($msg);
}

// Charset recomendado para emojis/acentos.
$conn->set_charset('utf8mb4');

// Si se ejecuta directamente (no incluido), muestra salida y cierra.
if (!defined('MENSAGERIA_API')) {
    echo "Conexion exitosa";
    // cerrar conexion
    $conn->close();
    exit;
}

return $conn;

