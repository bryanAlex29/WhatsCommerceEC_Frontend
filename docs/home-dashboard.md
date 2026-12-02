# Inicio móvil — adaptación de referencia visual

El propietario solicitó una composición similar a la referencia de dashboard: encabezado verde, empresa, saludo, tarjetas y navegación inferior. Se adapta a la paleta corporativa y a componentes nativos propios, sin nueva biblioteca visual ni permisos/endpoints.

- `HomeScreen.tsx` posee sus áreas seguras, encabezado, contenido desplazable y barra inferior fija; `AppNavigator.tsx` evita envolverlo en otro `ScreenFrame`.
- Muestra el nombre empresarial autorizado y el logo original completo de `assets/logo.png` mediante `contain`, sin recortes/recoloreado. El saludo no inventa el nombre de la persona: la API actual no lo proporciona.
- Tarjetas de ventas, pedidos, conversaciones y pendientes son estados de indisponibilidad explícita (`—`, «Sin datos integrados»), no ceros ni datos de ejemplo. El área de reportes no dibuja una tendencia falsa. No se anuncia «Chats IA» ni notificaciones inexistentes.
- Navegación disponible: Inicio, Catálogo y Más. Catálogo abre el módulo existente y queda deshabilitado sin contexto activo; Más muestra actualización, diagnóstico, cambio de empresa cuando corresponde y logout. No hay pestañas de módulos aún no implementados.
- Se conserva el acceso directo con una empresa, el cambio solo cuando la cardinalidad autorizada lo permite, la limpieza por pérdida de contexto y los estados de carga/error.
- Rejilla de dos columnas; una columna en ancho inferior a350 o fuente ampliada superior a1.3. Contenido y opciones desplazables, textos sin truncado obligatorio, objetivos táctiles de al menos48 y foco visible. Los estados no dependen solo del color.

Verificación:232Jest en21suites +3setup, tipos/lint y exportacionesAndroid/iOS correctos. Cuatro casos nuevos prueban identidad/ausencia de datos ficticios, accesos Catálogo/Más, bloqueo sin contexto y cambio empresarial condicional. Las vistas nativas están simuladas en Jest; la exportación no acredita aceptación física ni revisión visual en un dispositivo.

## Key Learnings:

1. Una referencia de dashboard no autoriza fabricar importes, nombres personales, tendencias o funciones de IA.
2. El Inicio necesita su propio contenedor de área segura para mantener la barra inferior fuera del scroll sin anidar marcos.
