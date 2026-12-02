# Catálogo móvil — RF-07

Fuente: `../../docs/DERCAS.md`§21 y contrato compartido `../../docs/CONTRATO-DETALLADO-PROPUESTA.md`§8. No añade otra API ni cambia permisos empresariales. Rama local `feature/catalogo-movil`, con WIP previo de entrada directa/recuperación/fix iOS preservado; sin publicación.

## Implementación

- Inicio→catálogo con búsqueda explícita por nombre/código, filtros por categoría y activo/inactivo/todos. Páginas de hasta20 consultadas en backend; «Cargar más» continúa sin descargar toda la colección automáticamente ni inventar totales.
- Detalle real: nombre, código, categoría vinculada, precio USD textual, descripción y estado. Si la categoría no está entre las páginas cargadas se indica, sin inventar su nombre. No muestra stock, imágenes, variantes ni métricas de ventas.
- Administrador de empresa: alta/edición de productos, creación/renombrado de categorías y desactivación con confirmación. Vendedor: consulta sin controles de escritura. `PLATFORM_ADMIN` no concede permiso comercial; backend revalida en cada operación.
- El precio viaja como cadena exacta, por ejemplo `"0.10"`; no se convierte a`number`, no se redondea ni se acepta coma/notación científica. Nombre/código/descripción siguen límites del contrato y cuentan puntos de código. Se rechazan controles antes de trim y no se aplicaNFC/casefold al código. El teclado de precio permite introducir punto explícitamente sin forzar un decimal-pad dependiente de la configuración regional.
- Primitivas React Native existentes (`ScreenFrame`, `Field`, `Button`, `Card`, `Notice`), tokens corporativos y navegación native-stack. Etiquetas, estados de carga/vacío/error, objetivos táctiles≥48, selección anunciada/glyph más color y foco visible. Sin kits/dependencias/assets nuevos, WebView, registro público ni administración de plataforma.

## Estado y seguridad

`Session` sigue siendo el único dueño de credenciales. `companyContext()` proporciona únicamente empresa/revisión; `companyRequest()` construye el prefijo empresarial, restringe las rutas al catálogo y comprueba generación/revisión antes de publicar respuestas. `CatalogStore` conserva datos solo en memoria y no conoce tokens ni accede a SecureStore.

- Cambiar empresa, logout, segundo plano o revalidación de foco limpian datos y descartan respuestas antiguas incluso si el transporte ignoraAbortSignal. La pila interna se reinicia por empresa/revisión; los borradores desaparecen al invalidarse el contexto. No se pasan registros, formularios ni credenciales por parámetros de navegación, solo identificadores.
- Abrir catálogo desde Inicio no es salir de la empresa. El antiguo cleanup de Inicio enblur limpiaba el contexto al abrir cualquier ruta hija; ahora se limpia al desmontar/salir realmente de ese espacio. Se conserva el comportamiento de selector con varias empresas y entrada directa con una.
- GET permite una renovación coordinada según el mecanismo vigente. POST/PATCH **no se renuevan ni reproducen automáticamente**. Si expira access en una escritura, se pide actualizar acceso y confirmar de nuevo tras revisar.
- Escritura en curso: bloqueo inmediato de doble envío y retroceso de formulario. Error de red/5xx/respuesta no verificable: no mostrar éxito ni afirmar fallo remoto; bloquear otra escritura hasta consulta explícita de productos/categorías. Esa consulta no repite la escritura ni demuestra por sí sola su resultado: el usuario debe comprobar datos. Un409 conocido permite corregir el código sin afirmar éxito.
- `403 COMPANY_SUSPENDED/PENDING_ACTIVATION` limpia contexto conservando identidad. `404` de catálogo no distingue producto ausente/pertenencia retirada: revalida la empresa; si ya no se puede autorizarla limpia el contexto. `403 FORBIDDEN` revalida representación empresarial para retirar controles si cambió el rol. Ocultar botones no sustituye autorización backend.
- Cursores/DTO estrictos: rechazar otras empresas, campos extra, dinero no canónico, duplicados, orden incorrecto, páginas>20 o continuaciones inconsistentes. `INVALID_CURSOR` borra las páginas y reinicia una sola vez; el segundo fallo se informa sin bucle ni falso estado vacío confirmado.

## Pruebas y ejecución aislada

`npm run test:catalog:isolated` necesita Docker **local** y el backend ya compilado en `../WhatsCommerceEC_Backend_RecoveryPublish` (o`BACKEND_DIR`). No compila ni modifica ese repositorio. Rechaza contextos Docker remotos, crea PG17/Redis7 propios con puertos loopback efímeros, aplica000–006/008/009/010 únicamente en su base nueva y elimina sus contenedores al terminar. No ejecuta007, no lee perfilesDEV y no envía correo. Usa Argon2/JWT/Nest/Prisma/HTTP y los archivos TypeScript reales `Session`, cliente, contratos y `CatalogStore`, con almacenamiento en memoria porque Node no ejecuta SecureStore nativo.

Se verificaron **33 comprobaciones integradas**: login real con cuotasRedis, autorización empresarial, ocho rutas, productos/categorías, precios decimales exactos, código duplicado409, vendedor consultando y rechazado medianteAPI directa, paginación20+20+5, cambio de empresa, contexto antiguo, recurso/categoría ajenos, suspensión, segundo plano/foco y logout.

Se inyectó pérdida de respuesta **después de que la API real confirmara una creación**: el cliente marcó incertidumbre, no reenvió y PostgreSQL conservó una sola fila. Es una inyección del transporte de prueba, no una medición de pérdida de paquetes física.

Las pruebas Jest nuevas cubren contratos, generación de sesión/contexto, búsquedas fuera de orden, respuestas tardías, permisos, formularios, doble envío, categorías, confirmación de desactivación, navegación, borradores, background/foreground y mensajes de error. Los eventosAppState se emiten a todas las suscripciones activas: elegir solo el primer listener puede invocar uno de React Navigation en lugar del de la app. Las vistas nativas/API/SecureStore se simulan en Jest; no sustituye el runner integrado ni pruebas físicas.

Comandos: `npm run typecheck`, `npm run lint`, `npm test`, `node --test scripts/status-bar.test.cjs scripts/prepare-monochrome-logo.test.cjs`; integración`npm run test:catalog:isolated`, regresión`npm run test:company-entry:isolated` y`npm run test:recovery:isolated`. Las exportaciones ExpoAndroid/iOS comprueban bundles, no binarios instalados ni ejecución nativa.

### Evidencia de este incremento

| Comprobación ejecutada | Resultado |
| --- | --- |
| TypeScript, ESLint y `git diff --check` | Correctos |
| `npm test` | 217 Jest,19 suites correctas;3 setup correctas |
| Guardas de barra de estado y recursos de marca | 3 guardas y5 pruebas del logo correctas; incluye nuevo stack sin traits incompatibles con ExpoGo iOS |
| Catálogo integrado con API/Prisma/PG17/Redis7 | 33 comprobaciones correctas |
| Regresión integrada de entrada empresarial | 13 comprobaciones correctas |
| Regresión integrada de recuperación | 25 comprobaciones correctas |
| Expo exportAndroid e iOS | Ambos correctos, artefactos en carpeta temporal aprobada `opencode/wc-catalog-{android,ios}-718c3fd5`; sin leer`.env`, URL pública sintética loopback |

No se instalaron dependencias ni se actualizaron SDK/paquetes. No se ejecutó una auditoría nueva de dependencias; los avisos históricos no se presentan como resueltos por estas pruebas. Backend/AdminWeb y perfiles privados permanecen sin modificaciones de este incremento móvil. Sincommit/push/PR/merge ni interrupción intencional de los servicios existentes.

## Límites y aceptación pendiente

- El catálogo backend permanece deshabilitado enDEV; no se aplicóSQL009/010 ni se cambiaron perfiles o datos. La API activa anterior puede responder404/503; el móvil informa el error sin cargar ejemplos ni fingir catálogo vacío. Habilitarlo requiere aprobación operativa separada, respaldo/restauración y recibo revisados.
- Falta validar visualmente estas pantallas nuevas en Android e iPhone: teclado/punto decimal, retroceso/gestos, áreas seguras, texto ampliado, VoiceOver/TalkBack, contraste/foco, red intermitente y regreso desde segundo plano. Las confirmaciones previas del propietario sobre login/recuperación no acreditan este catálogo.
- Inventario y movimientos son el siguiente incremento funcional, no una existencia inicial de cero. Fotos/almacenamiento, variantes y pedidos permanecen pendientes. No se añadió disponibilidad offline ni persistencia de catálogo.

## Key Learnings:

1. Navegar dentro de una empresa no debe invalidar su contexto por un simpleblur; la invalidación pertenece al cambio real de contexto/logout/segundo plano.
2. Una creación puede quedar confirmada en PostgreSQL aunque el cliente pierda la respuesta. El cliente debe bloquear reenvíos automáticos y no atribuir éxito ni fallo sin evidencia.
3. Los identificadores de revisión y los validadores de empresa protegen también frente a respuestas tardías cuando la cancelación de red no se respeta.
