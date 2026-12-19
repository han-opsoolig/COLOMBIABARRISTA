# Tarjetas de estadio

Piloto del Américo Montanini. La página de invitación es pública y el mensaje se prepara desde el perfil de oyente. Colombia Barrista no guarda el número. WhatsApp abre el texto preparado y el remitente confirma Enviar. La RA es opcional en Android compatible y el visor web 3D no requiere registrarse.

## Agregar un estadio sin otro visor

`stadium-catalog.js` es la lista editorial única para el selector y la página reutilizable.
Una ficha en preparación tiene solo `id`, `name`, `city` (y `team` si corresponde), además de `status: 'preparation'`. Es seleccionable, pero no habilita contactos, URLs ni medios. No rellenar con imágenes de otro estadio.

1. Reunir y verificar el origen y permiso de las imágenes, referencias y modelo. Preparar imagen de la propia maqueta, GLB y USDZ, con prueba visual y de escala. No incluir personas identificables ni imágenes sin autorización.
2. Subir los tres medios previamente aprobados bajo `/estadios-media/<id>/<version>/`. Interfaz de almacenamiento: GET público, HTTPS, exactamente en el mismo origen, sin tokens, redirecciones ni URL externas. WebP/JPEG/PNG para vista previa, `model/gltf-binary` para GLB y `model/vnd.usdz+zip` para USDZ. Puede servirse por assets estáticos o enlazarse a R2 detrás de esa ruta (este PR no crea el binding ni cambia Cloudflare). Mantener versiones inmutables y conservar la anterior para revertir.
3. El visor `flat-v1` reutiliza el renderizador de geometría y color plano de la maqueta existente: GLB 2 autocontenido de hasta 700.000 bytes, posición y normal Float32, índices Uint16, color por material, triángulos, sin texturas ni recursos externos, sin compresión ni transformaciones en nodos. Hasta 64 nodos/mallas y 128 superficies; ajustar encuadre de exportación antes de aprobar. Probar GLB y USDZ por separado sobre Android/iOS reales si se anuncia RA; no confundir con escala real del estadio.
4. Tras probar los tres activos, agregar `version`, `viewer:'flat-v1'` y `media:{preview,glb,usdz}`, y cambiar a `status:'published'`. El enlace resultante es `/tarjetas/estadio?ficha=<id>`; no hay que editar el perfil ni hacer otro visor. El piloto Montanini conserva sus rutas originales. Si se necesita desactivar una ficha, volver a `preparation` y verificar que no se pueda compartir.

Pruebas locales: `node --test test-cards-profile.cjs test-stadium-catalog.cjs`. Para nuevos modelos, comprobar que el enlace de invitado abre sin sesión, que el GLB se carga solo con gesto durante el uso del visor web y que RA requiere un gesto separado. El enlace puede compartirse manualmente en WhatsApp; no se programa ni se envía desde la web.

### Materiales fotográficos: `textured-v1`

Usar `viewer:'textured-v1'` en un registro publicado que tenga los mismos tres archivos versionados: `preview.webp`, `model.glb` y `model.usdz`. Las imágenes del GLB deben ser texturas PNG/JPEG embebidas mediante `bufferView`, con UV y al menos un material con textura de color base. GLB 2 de hasta 8 MiB; hasta 12 imágenes de 2048 × 2048 máximo, con un máximo sumado de 16.777.216 píxeles. Geometría estática sin animación, piel, URL, extensiones, compresión Draco/Meshopt ni KTX/Basis. Revisar procedencia y permisos igual que cualquier medio publicado. El filtro evita recursos externos y pone límites; no sustituye la validación del GLB, revisión visual y prueba en teléfono. Exportar con color y orientación correctos, sin efectos de luz dependientes del exterior.

Solo al pulsar el visor se descarga el GLB y se carga el paquete autocontenido `@google/model-viewer` fijado en **4.4.0**, servido desde `tarjetas/`, sin CDN ni telemetría. El GLB validado se entrega por Blob con URL revocada al cerrar la vista. La imagen estática sigue siendo el respaldo si se bloquea WebGL o falla el archivo. La política CSP solo afecta a la página genérica y bloquea orígenes externos, workers y objetos. Dejamos los botones de RA con las mismas rutas nativas Android/iOS que `flat-v1`; no se usan cámaras en el visor web.

Pruebas: `node --test test-stadium-catalog.cjs test-cards-profile.cjs test-textured-glb.mjs`. La comprobación de navegador se hizo con el GLB [BoxTextured de Khronos](https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/BoxTextured) fuera del repositorio; no es una tarjeta ni un estadio. Licencia, atribuciones y checksum del bundle en `tarjetas/`. Para actualizarlo, descargar el tarball npm de una versión específica, conservar su licencia y avisos, verificar el checksum, sustituir el nombre de import y repetir las pruebas de carga/CSP. No copiar el paquete completo, el mapa de fuentes ni fixtures al despliegue.

---

# Colombia Barrista: incorporar un estadio sin reemplazar el visor

**Alcance:** El Campín, Pascual Guerrero, Atanasio Girardot y Palmaseca entran en preparación. El piloto existente de Montanini conserva sus enlaces y archivos. La ficha compartida es pública; los controles de envío permanecen en el perfil. Una ficha en preparación no puede compartirse ni cargar RA.

## Almacenamiento R2
El bucket `colombiabarrista-estadios` es privado y separado de la emisora. No activar r2.dev ni publicar el bucket completo. Guardar insumos y originales fuera de la ruta `publicados/` (p. ej., `originales/<slug>/`); conservar su inventario de autoría, fecha, dimensiones, licencia y enlace. No subir imágenes personales ni materiales sin permiso. El binding `CB_STADIUM_MEDIA` expone exclusivamente las versiones aprobadas; no es un token. Costes según cuota R2 vigente: no contratar ni cambiar el plan para el piloto.

| Archivo aprobado | Uso |
|---|---|
| `publicados/<slug>/v1/preview.webp` | Poster de carga y alternativa al visor |
| `publicados/<slug>/v1/model.glb` | Visor web y Scene Viewer en Android compatible |
| `publicados/<slug>/v1/model.usdz` | Quick Look en iPhone/iPad compatible |

La URL comienza con `/estadios-media/<slug>/v1/`. Las versiones públicas son inmutables; no sobrescribirlas. El acceso GET/HEAD utiliza tipos verificados, admite rangos y rechaza archivos con otros nombres o fuera de la lista de aprobados. Para retirar rápidamente un asset cacheado, quita la versión de la lista, revoca la ficha y purga la URL aprobada en el dominio si aplica.

## Criterios para modelar
1. Levantar fecha y cobertura de fachada, graderías, techo, terreno, accesos y contorno. Usar fotos originales de al menos 3840 px de ancho para detalles cuando estén disponibles. No ampliar archivos pequeños para etiquetarlos como 4K. Imágenes sueltas o de fechas distintas sirven de referencia, no prueban exactitud de escala ni son un escaneo.
2. Separar síntesis geométrica y texturizado. Para fotogrametría, primero reunir una serie continua y solapada del mismo estado del recinto y una medida documentada de referencia. Si falta, reconstruir manualmente en Blender y rotular grado de fidelidad. Nunca usar como modelo final imágenes generadas o pertenecientes a otro recinto.
3. Conservar el máster y acreditar el trabajo derivado de cada foto conforme a su licencia; si se reutiliza material CC BY-SA, documentar las obligaciones de compartir igual de los derivados y publicarlos con condiciones compatibles. Tratar marcas de clubes por separado. No extraer texturas de Street View.
4. Preparar GLB con texturas optimizadas y USDZ independiente. Probar materiales, escala de maqueta, rotación, zoom, recuperación si falla la carga y arranque en red móvil. Validar GLB con Khronos glTF Validator y USDZ con OpenUSD; probar Android e iPhone físicos antes de afirmar que la RA está comprobada en teléfonos.

## Publicación por estadio
Completar datos y caras de la tarjeta, mapa/enlaces, autoría y QR al enlace público; verificar que la referencia más reciente corresponde al recinto. Subir la versión de los 3 archivos, habilitarla en APPROVED_RELEASES del Worker y pasar HEAD/GET/Range y controles en el navegador. Solo entonces marcar la ficha como publicada en el catálogo, probar desde el perfil el flujo de invitación y abrir el enlace como visitante. Para deshacer un alta, volver a la versión anterior del catálogo; no tocar el piloto Montanini ni la radio.

Documentación: [Cloudflare R2](https://developers.cloudflare.com/r2/api/workers/workers-api-usage/), [exportador glTF](https://github.com/KhronosGroup/glTF-Blender-IO/blob/main/docs/blender_docs/scene_gltf2.rst), [guía Khronos](https://github.com/KhronosGroup/3DC-Asset-Creation/blob/main/asset-creation-guidelines/full-version/sec01_FileStructure/FileStructure.md).
