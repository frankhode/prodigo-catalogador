# Pródigo · Catalogador de fotografías

El catalogador guarda fichas, colecciones y nuevas vistas reducidas en el mismo Supabase que Inventario. Ingresar con el usuario habitual de Pródigo; comparte la sesión del dashboard y ya no solicita un token de GitHub. El botón Cerrar sesión cierra la sesión compartida.

## Activación

1. Ejecutar completo `supabase/202612110001_photographs.sql` en el SQL Editor del proyecto del inventario. Instala el esquema e importa una copia fiel de 410 imágenes en tres colecciones, incluidos borradores, exclusiones, identificadores, vínculos, firmas, términos y revisiones. No modifica tablas del inventario.
2. Publicar coordinadamente las ramas `codex/photos-supabase` de este repositorio, `prodigo_colecciones_fotograficas` (visor) y `prodigo-dashboard` (exposiciones y selector de imágenes).
3. Ingresar desde el dashboard, comprobar las tres colecciones y guardar una corrección. Verificar el visor público y probar la carga de una imagen nueva. No se realizaron escrituras de prueba en producción.

El instalador es transaccional y no pisa colecciones existentes al repetirse. El snapshot procede del commit `6a31821`; antes del corte hay que comprobar que no hubo nuevas catalogaciones en GitHub. Si las hubo, actualizar `data/` y regenerar con `npm run build:migration` antes de ejecutar SQL. Durante el corte, cerrar las pestañas del catalogador anterior para evitar guardados en GitHub.

## Guardado y acceso

`photo_catalog_collections` conserva el JSON completo de cada colección. El servidor exige membresía de Inventario y compara la versión antes de escribir. Una edición global se confirma completa o se rechaza completa. Ante conflicto o falta de conexión, los cambios quedan en pantalla para exportarlos mediante Respaldo JSON y recargar. `photo_catalog_history` conserva la versión anterior de cada guardado.

Los lectores públicos usan `photo_catalog_index` y `photo_catalog_read`, que entregan las imágenes completas no excluidas. Las partes no publicadas solo aportan su vínculo para conservar cadenas, sin su descripción ni URL. Las nuevas vistas reducidas se suben a `photo-catalog-media`, público por URL como las imágenes del repositorio anterior; no se suben TIFF originales. Los nombres son nuevos en cada carga y no se sobrescriben objetos.

Las imágenes existentes siguen usando sus URL de GitHub. Se pueden trasladar físicamente más adelante; no se necesita token para leerlas. Los JSON originales permanecen como respaldo, sin recibir guardados nuevos. El visor tolera que todavía falte la instalación de Supabase leyendo esos JSON; una vez conectado a Supabase, un error no lo devuelve a la copia antigua.

`assets/photo-source.js` se distribuye idéntico en el visor y en el dashboard. La URL antigua `/prodigo_colecciones_fotograficas/catalogador/` redirige al catalogador mantenido.

## Verificación

`npm ci && npm test` prueba la interfaz por campos, guardados, conflictos, sesión, permisos y el instalador completo en PostgreSQL local mediante PGlite. No requiere credenciales reales. La prueba de base comprueba que el snapshot importado coincide con los JSON originales y que repetir la instalación conserva las ediciones posteriores.

## Autor, personas identificadas e identificador de la pieza

- **Autor / fotógrafo**: combo por colección, con opción para agregar nombres. Una colección puede contener obras de distintos autores. Un autor nuevo se incorpora al repertorio al guardar la ficha o el campo.
- **Personas identificadas**: nombres propios, uno por línea. Es independiente de las categorías Hombres/Mujeres/Niños/etc. Admite formas como `Apellido, Nombre`.
- **Identificador único**: valor de texto para conservar ceros iniciales y prefijos; tipo Barcode Aleph, Inventario u Otro. Se distingue del número original que figura en la fotografía. Se comprueba que el identificador no esté asignado a piezas distintas de la misma colección; los archivos frente/reverso vinculados a una pieza pueden compartirlo.

Las fichas anteriores conservan sus datos. Los campos nuevos se muestran vacíos hasta que se completen; no se infiere un autor a partir del nombre de la colección.

## Completar / revisar un campo

Abrir el panel **Completar / revisar un campo**, encima de la grilla. Sus cantidades y listas respetan la colección y los filtros actuales de carpeta, estado y búsqueda.

Las tarjetas muestran cobertura de autor, personas identificadas e identificador. El selector **Campo** también permite recorrer los demás campos: fecha, número original, retrato, encuadre, categorías de personas, objetos, destacados, firma y notas. Para los campos exclusivos de retratos se consideran las fichas de tipo Retrato.

Elegir qué revisar: **Vacíos sin revisar**, **Sin revisar (con o sin dato)**, **Con dato** o **Todas las imágenes**. La lista presenta el valor actual junto a una miniatura. Pulsar una fila para empezar allí, o **Empezar recorrido** para comenzar por la primera. Se muestran hasta 50 filas; el recorrido incluye todas las coincidencias.

Durante el recorrido se muestra la imagen y únicamente el campo elegido:

- **Guardar y siguiente imagen** (o Enter/Ctrl+Enter): guarda ese campo, lo marca como revisado y avanza.
- **Guardar y cerrar**: guarda ese campo y termina la sesión.
- **Saltar imagen**: avanza sin guardar ni marcar revisado.
- **Imagen anterior**: vuelve a la anterior. Solicita confirmación si hay un cambio sin guardar.

Se puede guardar un campo vacío como revisado si el dato no está disponible; así deja de aparecer entre los vacíos sin revisar. Para volver a recorrerlo, elegir Todas las imágenes o Con dato, según corresponda. Los nombres propios se escriben uno por línea, por lo que Enter agrega una línea en ese campo; Ctrl+Enter guarda y avanza.

El guardado puntual conserva todos los demás campos, las vistas y el estado de la ficha: no convierte automáticamente un borrador en catalogado ni reabre una ficha completa. Cada operación conserva el control de revisiones y se registra en Supabase. Las marcas de revisión se almacenan en `fieldReviews`, fuera de los datos descriptivos de la imagen. El panel se genera desde las definiciones de `assets/record-fields.js`, donde pueden incorporarse futuros campos.

El visor público muestra autor, identificador y personas identificadas, y ofrece filtros por autor y por nombres cuando hay datos.

### Piezas con varias imágenes
En el paso Identificación se puede vincular cualquier imagen con otra de la misma pieza, incluso formando cadenas (tapa → otros → frente → reverso). No se admiten ciclos. Las vinculaciones anteriores siguen funcionando.

Cada imagen tiene un «Orden de visualización», también disponible en Completar / revisar un campo. Usar 1, 2, 3… para fijar la secuencia; sin orden explícito se usa frente, reverso, tapa, otros y nombre de archivo para desempatar. El visor muestra una tarjeta por frente completo. Las partes sin un frente vinculado no generan tarjetas. Dentro de la ficha solo se publican las imágenes completas; autor y personas identificadas se reúnen de todas sus partes para filtros y detalle.


### Editar las listas de catalogación
El archivo **[options.json](https://github.com/frankhode/prodigo-catalogador/edit/main/options.json)** es la fuente única de las listas fijas, tanto para la ficha como para el panel de revisión y la validación del guardado. Se lee siempre desde `prodigo-catalogador`, incluso al usar la copia del catalogador alojada en `prodigo_bixio/catalogador/`.

En GitHub: abrir el enlace, editar, guardar con **Commit changes** y recargar el catalogador. Mantener las claves; agregar, quitar o reordenar los textos dentro de cada lista. JSON requiere comillas dobles y comas entre elementos, sin coma después del último.

| Clave | Lista |
| --- | --- |
| `options.side` | Parte del documento |
| `options.kind` | Tipo de imagen |
| `options.portrait` | Tipo de retrato |
| `options.frame` | Encuadre |
| `options.direction` | Orientación |
| `options.environment` | Ambiente |
| `options.color` | Color: byn, col, sepia, iluminado, otros |
| `terms.people` | Categorías de personas |
| `terms.objects` | Objetos |
| `terms.highlights` | Destacados |

Ejemplo: `"side": ["Frente", "Reverso", "Tapa", "Interior", "Otros"]`.

Los cambios se aplican al recargar; GitHub puede tardar brevemente en propagarlos. Una configuración inválida muestra un error y bloquea la carga para evitar trabajar con listas inconsistentes. Los valores quitados se conservan en las fichas anteriores y se muestran como «valor anterior»: no se borran ni se renombran automáticamente. Los términos ya agregados a una colección también se conservan en `terms` de su JSON.

**Frente** determina las tarjetas públicas y **Retrato** habilita los campos de retrato: conservar esos textos mientras se use ese comportamiento. Las partes nuevas se muestran dentro de la ficha vinculada a un frente, con su orden de visualización.

Autores, firmas, colecciones y carpetas ya se construyen desde datos JSON: los autores (`authors`), firmas (`signatures`) y términos incorporados (`terms`) están en el documento de cada colección de `photo_catalog_collections`. La fuente vigente de las colecciones es Supabase; `data/` es el respaldo anterior a la migración. No editar esos JSON para cambiar fichas compartidas. Los combos de estado y alcance de revisión son controles del sistema, no vocabularios documentales.


### Color y edición global por campo
«Color» se carga en el paso Tipo de imagen y en Completar / revisar un campo. Las fichas anteriores quedan sin dato hasta que se completen; no se asigna un color automáticamente.

El panel permite recorrer todos los campos de una ficha, incluida Imagen vinculada. Para una corrección masiva, elegir el campo, ajustar los filtros de carpeta/estado/búsqueda y el alcance (Vacíos sin revisar, Sin revisar, Con dato o Todas las imágenes). **Editar seleccionadas…** se ofrece para los combos de clasificación, color, autor y firma. El panel muestra una grilla de miniaturas: marcar las imágenes que deben recibir el cambio y abrir **Editar seleccionadas…**. La ventana muestra exclusivamente ese conjunto; elegir un valor y pulsar **Aplicar a N imágenes**. La selección se fija al abrir esa ventana. No hay imágenes preseleccionadas ni un límite de 50 tarjetas.

El guardado global usa una única transacción de Supabase: modifica exclusivamente el campo elegido, marca ese campo revisado y conserva los demás datos, las vinculaciones, los medios y el estado de catalogación. Si una ficha cambió o el servidor rechaza la escritura, no se aplica ninguna parte de la operación. Los subcampos de retrato solo incluyen imágenes clasificadas como Retrato. Los campos libres, identificadores y vínculos se revisan individualmente.


### Selección visual para cambios globales
Cada miniatura del panel por campo tiene una casilla. Clic sobre la miniatura o su texto marca/desmarca la imagen; el botón **Revisar imagen** abre la revisión individual. Las casillas también se operan con Tab y Espacio.

Usar **Seleccionar todas las visibles**, **Quitar selección** o **Invertir selección** para trabajar por conjuntos. El contador informa seleccionadas / visibles. El filtro **Parte** permite trabajar solo con frentes, reversos, tapas u otras partes, además de los filtros existentes. Al ocultar imágenes con filtros salen de la selección; al cambiar de campo o colección se limpia toda la selección.

Ejemplo: elegir Color y Vacíos sin revisar, filtrar Parte a Frente si corresponde, marcar solo las fotografías sepia y pulsar Editar seleccionadas… → sepia → Aplicar a N imágenes. Los reversos sin marcar conservan su valor vacío. El botón global se habilita únicamente con imágenes marcadas. Después de guardar se limpia la selección aplicada; las restantes fichas quedan intactas.

**Empezar recorrido** recorre las imágenes marcadas cuando hay selección; si no hay ninguna, recorre todas las visibles. **Revisar imagen** abre únicamente la tarjeta elegida.


### Tamaño y contenido de la grilla
En el panel de revisión, activar **Solo imágenes** para ocultar textos y datos de las tarjetas. Las casillas de selección se mantienen disponibles y el acceso de revisión aparece al pasar el mouse o enfocar la tarjeta; en pantallas táctiles permanece visible. **Columnas** permite elegir de 2 a 12 imágenes por fila o ajuste automático. Las miniaturas se adaptan al ancho y se muestran completas, sin recortar. Estos cambios no alteran la selección ni los datos. La preferencia se recuerda en este navegador; si el almacenamiento local no está disponible, los controles siguen funcionando durante la sesión.
