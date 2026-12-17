# Colombia Barrista

Sitio público: https://colombiabarrista.com.co/

- `/`: portada, registro e inicio de sesión mediante Supabase.
- `/recuperar/`: recuperación de contraseña mediante Supabase y Resend. La URL de vuelta de producción es `https://colombiabarrista.com.co/recuperar/`.
- `/radio/`: retransmisión del MP3 estándar de AzuraCast; estado, programa y tema desde su API. La demo se elige por separado.
- `/radio/dj/`: estudio de mezcla local, no emisor. Las listas privadas requieren membresía DJ en Supabase.

## Desarrollo y publicación

Abrir por HTTP local (por ejemplo, `python3 -m http.server 8000`) o por HTTPS. No hacer altas ni recuperaciones con cuentas reales desde una vista previa; configurar un proyecto de pruebas y captura local de correo antes de probar entregas. Revisar las políticas de DJ con cuentas ficticias separadas (visitante, usuario autenticado no DJ y dos DJs).

El dominio principal sirve el Worker `colombiabarrista`; Cloudflare Workers Builds despliega `main`. GitHub Pages es un despliegue distinto, no la fuente del dominio principal. Trabajar en una rama y revisar en la vista previa; comprobar el cambio de la portada, recuperación, reproducción real y demo. Tras integrar, cotejar el commit del despliegue y repetir las pruebas en el dominio oficial. La reversión se hace desde el historial de despliegues de Cloudflare y se refleja después con un cambio en Git para no reintroducir el fallo.

El HTTPS obligatorio del dominio se gestiona en Cloudflare. No guardar claves privadas de Supabase ni de SMTP en el repositorio. El cliente usa únicamente una clave pública de Supabase y las políticas de acceso de la base.
