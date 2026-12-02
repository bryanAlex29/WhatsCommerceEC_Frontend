# Entrada directa y selección de empresa

Solicitud del propietario: una empresa vinculada abre Inicio; con otra empresa aparece el selector. Las empresas se registran desdeAdminWeb y la pertenencia debe estar autorizada: no se añadió autorregistro móvil, alta de administrador o asignación por datos enviados desde el teléfono.

`companyEntry` solo afirma unicidad con lista validada/cargada, una fila y `nextCursor:null`. Una página parcial se resuelve antes de abrir automáticamente; dos filas ya requieren selección. Cero vínculos muestra un estado vacío. Única pendiente/suspendida informa bloqueo sin hacer una apertura comercial. La lista no concede permiso: se consulta `/companies/:id` y únicamente el contexto validado permiteInicio.

La ruta internaCompany ahora presenta `HomeScreen` (Inicio), no el formulario/consulta de metadatos administrativos. No hay gráficos ficticios ni módulos comerciales inventados. Se muestra el nombre empresarial ya autorizado y acciones de actualizar acceso, diagnóstico/logout y cambiar empresa solo cuando hay varias. Con una empresa se reemplaza la ruta inicial, sin historial público ni selector detrás. Los metadatos fiscales no se renderizan enInicio, aunque el backend mantenga su representaciónFULL autorizada para otros usos.

`Session.focus` vuelve a consultar pertenencias y revalida el contexto elegido; descubrir otra pertenencia habilita el cambio sin otro login. Quitar vínculos/suspender limpia el contexto; ninguna respuesta de una sesión/contexto anterior puede reabrir datos. Fallo o rechazo de apertura única no dispara un bucle de solicitudes. No se persiste navegación o autoridad local.

La aplicación conserva recuperación y los permisos del backend. Sin cambios en API/SQL ni datos existentes. Los administradores sin pertenencias comerciales no reciben acceso global en el móvil. El nuevo alta del responsable y activación inicial siguen pendientes (DERCAS§19).

Pruebas de navegación usan router JS real y vistas/almacenamiento/API simulados, no gestos físicos. `test:company-entry:isolated` usa clienteTS/Nest/Prisma/PG17/Redis7 reales con datos sintéticos desechables y accesoBASIC de vendedor, empresa ajena404,1→2→1→0pertenencias/suspensión/logout. No lee perfiles, no envía correo ni ejecuta ReactNative/SecureStore real. Requiere backend instalado/compilado con `BACKEND_DIR` o el checkouthermano indicado en el script. Nunca ejecutar fixtures contraDEV.
