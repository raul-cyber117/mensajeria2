# Sistema de mensajería (HTML/CSS/JS + PHP + MySQL)

Interfaz tipo “Messenger” con:
- Registro e inicio de sesión
- Lista de usuarios existentes (contactos)
- Envío de mensajes **solo a cuentas existentes**
- Mensajes guardados en base de datos
- Tema claro/oscuro
- Alertas con SweetAlert2

## Requisitos
- XAMPP (Apache + MySQL/MariaDB)
- Carpeta del proyecto en `htdocs` (este repo ya está en `c:\xampp\htdocs\mensajeria`)

## Instalación (BD)
1. Inicia **Apache** y **MySQL** en XAMPP.
2. Abre phpMyAdmin: `http://localhost/phpmyadmin`
3. Importa `schema.sql` (crea la BD `bd_usuarios` y recrea las tablas).
4. Si tu MySQL no usa `root` sin contraseña (o tu BD no se llama `bd_usuarios`), edita `conexion_db.php`.

> Si ya tenías la BD creada y no quieres reimportar, agrega las columnas nuevas para foto de perfil:
>
> `ALTER TABLE users ADD COLUMN avatar_file VARCHAR(255) NULL DEFAULT NULL, ADD COLUMN avatar_mime VARCHAR(80) NULL DEFAULT NULL;`

## Uso
1. Abre: `http://localhost/mensajeria/`
2. Crea al menos **2 cuentas** (para poder chatear).
3. Entra con una cuenta, selecciona un usuario existente y envía mensajes.

## Datos de la cuenta (registro)
- **Usuario**: 3–30 caracteres (letras, números, `_` o `.`) y debe ser único.
- **Nombre a mostrar**: opcional (máx. 60).
- **Email**: válido y único.
- **Contraseña**: mínimo 6 caracteres + confirmación.

## UI
- Botón “ojo”: mostrar/ocultar contraseña.
- Botón “luna/sol”: cambiar entre tema claro y oscuro (se guarda en `localStorage`).
- Botón “ajustes”: foto de perfil y datos de la cuenta (usuario, apodo, correo, contraseña).
- Chat: menú “3 puntos” para vaciar chat y fijar chat (se guarda en `localStorage`).
- Composer: emojis, stickers y adjuntos (fotos/documentos/video/audio).
- Alertas: SweetAlert2 (cargado desde CDN en `index.html`). Si lo quieres 100% offline, descarga SweetAlert2 y reemplaza los `<script>/<link>` del CDN por archivos locales.

## Endpoints (referencia)
- `api/register.php` (POST JSON) `{ username, displayName, email, password }`
- `api/login.php` (POST JSON) `{ login, password }`
- `api/logout.php` (POST)
- `api/me.php` (GET)
- `api/contacts.php` (GET)
- `api/messages.php?with=ID[&after=ID]` (GET)
- `api/send.php` (POST JSON) `{ to, body }` o (POST multipart/form-data) `to`, `body` y `file`
- `api/attachment.php?m=ID` (GET) devuelve el adjunto del mensaje (requiere sesión)
- `api/avatar.php?u=ID` (GET) devuelve la foto de perfil (requiere sesión)
- `api/profile_photo.php` (POST multipart) `file` para subir/cambiar foto, o (POST JSON) `{ action: "delete" }`
- `api/account.php` (POST JSON) según `action`: `username`, `displayName`, `email`, `password`
- `api/clear_chat.php` (POST JSON) `{ with: ID }` vacía el chat (requiere sesión)
