# Cabina DJ profesional — candidata Colombia Barrista

Mesa original de dos canales WebAudio. Entrada habitual: `/#cabina-dj` después del acceso con rol DJ. La ruta histórica conserva un enlace a la cabina central. No requiere nuevas dependencias, compras o servicios.

## Flujo
- Deck A/B: seleccionar archivos propios o catálogo R2 autorizado cuando esté habilitado por servidor; no reproducción automática. Play/pausa, CUE, seek, loop completo, pitch/tempo, tap BPM manual, trim, EQ de tres bandas, filtro y eco. Para scratch, preparar explícitamente un archivo local/Blob aprobado: hasta 32 MiB, 5 min, dos canales; forma de onda y jog bidireccional con resíntesis PCM por granos. Audio HTTPS remoto conserva reproducción/seek normal, no se descarga para scratch.
- Mezcla: crossfader potencia constante o corte, reversa; nivel, EQ master, compresor y techo suave. Medidores del bus; latencia estimada, no certificada. La salida CUE requiere dispositivo diferente y soporte setSinkId; si no existe, no simula preescucha privada.
- Pads originales de percusión e instrumentos de notas aisladas, teclado MIDI virtual de 13 notas, dos samples locales de hasta 2 MiB/10 s. Sin biblioteca de canciones ni samples externos.
- Voz: permiso explícito del micrófono, mute inicial, ganancia/monitor voluntario, grabación de voz aislada 60 s máximo; detener libera tracks. Guardar descarga local, asignar saludo corto a pad A. Grabación del bus master, independiente de micrófono activo, hasta 10 min/64 MiB, sólo descarga local. Sin subida, emisión ni persistencia servidor. Al ocultar pestaña se detiene ensayo/voz; logout destruye audio, permisos y recursos.
- Acciones de programación, emisión, mensajería, catálogo e historial accesibles desde la cabina; las operaciones reales de emisión conservan su ruta/ACL existentes. R2 sigue OFF, AzuraCast/AutoDJ no se modifica. La cabina es ensayo local, no está al aire.

## QA
`node --test test-dj-roles.cjs dj-cloud-panel.test.cjs dj-cloud-worker.test.mjs dj-pro-engine.test.cjs`: 9/9. Candidata probada por Chromium en la entrada real con autenticación sintética, archivos de tonos sintéticos, micrófono ficticio autorizado y dos salidas simuladas: control de acceso, decks independientes, scratch reversible, velocidad, EQ/master, CUE RMS separado, pads/teclas, grabaciones locales, micrófono rechazado/concedido/tardío, logout y gesto táctil 360px. No se usó música externa ni se ejecutaron escrituras de producción. Salidas físicas, Safari móvil y emisión real quedan pendientes de ventana controlada y permisos. El procesamiento no es sustituto de certificación de mastering, latencia de hardware ni derechos de difusión.

## Rollback
Sin migraciones, configuración del servidor, nuevas credenciales o cambios a PRs SSO/AR. Revertir el commit de esta candidata para eliminarla; mantener flags originales y el panel histórico. No fusionar hasta revisar CI y realizar QA autorizada de audio/dispositivos.
