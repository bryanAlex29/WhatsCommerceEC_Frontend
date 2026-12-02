# Contraseña inicial — DERCAS§22

El login normal por correo/contraseña distingue la acción `CHANGE_INITIAL_PASSWORD`. Esa respuesta no crea sesión, no consulta empresas y no guarda secretos enSecureStore, snapshot o navegación. El pase solo existe en el propietario privado de sesión; salir/background lo descarta, al igual que un login temporal que llega después de perder foco.

La pantalla «Cambiar contraseña inicial» exige contraseña definitiva y confirmación con la política vigente. Completar responde204 sin iniciar sesión: hay que ingresar con la contraseña definitiva. El servidor crea cuenta/pertenencia y activa la empresa atómicamente; una empresa suspendida no se reactiva.

Ante red/respuesta inválida/fallo incierto no hay replay del cambio y se descarta el pase: se indica comprobar el login definitivo y, si no funciona, solicitar nueva emisión a plataforma. La contraseña temporal queda consumida al primer login válido; salir de este paso puede requerir un reenvío autorizado.

Verificación:228Jest+3setup, tipos/lint y exportacionesAndroid/iOS correctas;18comprobaciones integradas conclientesTS móvil/web, Nest/Prisma/PG17/Redis7/BullMQ reales en contenedores nuevos y correo simulado. UI/routerJS probados con vistas nativas simuladas. No acredita aceptación física ni recepción de correo real.

`npm run test:initial-access:isolated` no lee perfilesDEV ni crea empresas en la base compartida. El backend debe estar compilado previamente.
