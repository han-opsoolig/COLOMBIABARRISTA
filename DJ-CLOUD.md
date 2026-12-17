# Biblioteca DJ · preparación de piloto

La cabina puede consultar un catálogo privado de pistas autorizadas y cargarlas en disco A o B sin reproducirlas automáticamente. Ciérrala, o sal de la cuenta, para descargar de memoria las pistas y cerrar las solicitudes pendientes. Esta integración no se conecta a la salida al aire, no sincroniza playlists ni modifica AzuraCast.

El nuevo módulo corre en el mismo Worker, fuera de activos públicos. Confirma permiso DJ (también para administradores, si lo tienen) con el RPC existente **antes** de tocar R2. La lista no expone claves de almacenamiento, y el acceso a cada pista vuelve a comprobar el permiso. No se usa ni se crea clave administrativa de AzuraCast o de Supabase. El piloto mantiene la biblioteca desactivada si falta configuración y no crea buckets ni carga contenido automáticamente. Los archivos de prueba son ficticios.

Para habilitarla, primero valida una muestra propia o licenciada para descarga al navegador, un bucket privado dedicado y un entorno de piloto. El binding de R2 puede acceder al bucket completo: no conectar una colección que también contenga datos ajenos al piloto. Configurar el binding `CB_DJ_PRIVATE_MEDIA`, `SUPABASE_PUBLISHABLE_KEY`, `CB_DJ_R2_PREFIX`, y `CB_DJ_TRACK_CATALOG` (lista de pistas autorizadas con id, title, artist, key y allow_local_playback=true). No activar `CB_DJ_CLOUD_ENABLED=1` en producción hasta probar roles y audio con una canción autorizada; limitar el catálogo a material aprobado. El máximo por pista es 32 MiB.

Pruebas sin tocar producción: `node dj-cloud-worker.test.mjs` y `node dj-cloud-panel.test.cjs`. Si falla el piloto, desactivar el flag no afecta el audio público ni las funciones de AutoDJ.
