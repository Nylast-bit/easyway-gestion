# Progreso — Easyway GPS Gestión

**Estado: fases 5–7 implementadas y migradas en Supabase. Siguiente: fase 8 — extras y CI; la 4 (Docker) al final.**
Las casillas se marcan únicamente cuando la tarea o verificación esté terminada.

## Fase 1 — Base inicial y Supabase
- [x] Reconstruir las nueve tablas desde el frontend y documentar decisiones.
- [x] Versionar migraciones Drizzle y probarlas en PostgreSQL 16 efímero.
- [x] Aplicar migraciones en Supabase y verificar tablas/RLS.
- [x] Instalar skills oficiales y registrar instrucciones en OpenCode.
- [x] Verificar autenticación/listado por API y bucket privado `vehicles`.
- [x] Excluir Excel real, secretos y respaldos de Git.
- [x] Ejecutar lint, typecheck, pruebas y build; registrar commits.
- La subida/descarga/borrado de fotos se probará con el adaptador en fase 3.

## Fase 2 — Next.js, monorepo y calidad
- [x] Crear este seguimiento persistente.
- [x] Crear npm workspaces `apps/web`, `apps/api` y `packages/shared`.
- [x] Migrar páginas, navegación y estilos a Next.js App Router.
- [x] Separar variables públicas y privadas; conservar Hono como backend futuro.
- [x] Añadir normalizadores compartidos con pruebas unitarias.
- [x] Configurar Vitest en web/API y Testing Library con smoke tests de las siete páginas.
- [x] Configurar Playwright y verificar navegación de la web sin acceder a producción.
- [x] Configurar husky/lint-staged: lint, tipos del workspace afectado y tests relacionados rápidos.
- [x] Bloquear secretos, respaldos y Excel real en commits.
- [x] Ejecutar lint, typecheck, unitarias, integración, e2e y build.
- [x] Actualizar README/AGENTS y hacer commit de fase 2 (`4248509`).

### Evidencia de fase 2
- 31 pruebas rápidas: 2 guardas de commits, 4 API, 8 web y 17 shared.
- 3 pruebas de integración sobre PostgreSQL 16 efímero.
- 1 escenario Playwright: siete rutas, navegación, recarga y ausencia de errores de página.
- Build Next.js 16.4.2 verificado también con Node 22.22.0.
- lint-staged ejecutado sobre los cambios reales; no ejecuta Docker ni Playwright.
- Lint termina sin errores; quedan cuatro advertencias de variables sin uso heredadas.
- La interfaz muestra conexión pendiente sin variables públicas; CRUD/API propios llegan en fase 3.

## Fase 3 — API, autenticación y transacciones
- [x] Hono, contratos/validación Zod y configuración del backend (autenticación; contratos CRUD en el bloque 2).
- [x] Migrar usuarios/sesiones; login, bloqueo temporal, roles y seed admin.
- [x] Verificación de correo por OTP (Resend, plantilla HTML con colores de la marca); cuentas solo con usuario sin OTP.
- [x] Aplicar `0002_autenticacion` y `0003_autor_imagenes` en Supabase (historial verificado: 0000–0003).
- [x] Gestión de cuentas: seed interactivo del primer admin y pantalla Usuarios (alta, edición, activación, contraseña).
- [x] Crear el administrador real (`npm run db:crear-admin`, ejecutado por el usuario).
- [x] Verificar el dominio remitente `easywagps.com` en Resend (DKIM y registros de envío verificados).
- [ ] Pruebas manuales del usuario en la plataforma.
- [x] Migrar CRUD, búsquedas y asignaciones a API con transacciones.
- [x] Portal protegido y retirada de Supabase del frontend (fotos deshabilitadas hasta el adaptador de Storage).
- [x] Adaptador Supabase Storage con autorización y URLs temporales; probar archivos.
- [x] Pruebas de autorización, aislamiento entre técnicos y rollback.
- [ ] Verificaciones, documentación y commit.

### Evidencia de fase 3 — bloque 1
- 41 pruebas rápidas: 2 guardas, 9 API, 12 web y 20 shared (entre ellas contratos de login y plantilla OTP).
- 10 pruebas de integración con PostgreSQL 16 efímero: login por usuario, bloqueo 15 min, OTP con
  reenvío/espera/agotamiento/caducidad, fallo del proveedor de correo, sesión caducada, roles y CSRF por JSON.
- Prueba de humo del proceso real: migración, seed admin, login 202 → OTP → cookie HttpOnly → crear usuario.
- 3 escenarios Playwright: redirección sin sesión, login con OTP → ruta solicitada y navegación de las siete rutas.
- Build Next con `/login` y proxy de sesión; lint sin errores (cuatro advertencias heredadas).

### Evidencia de fase 3 — bloque 2
- 58 pruebas rápidas: 2 guardas, 9 API, 16 web (CRUD contra API simulada) y 24 shared (contratos de entidades).
- 17 pruebas de integración: 7 nuevas de gestión con PostgreSQL 16 efímero (401/403 en todas las rutas, CRUD y
  normalización, asignación/cambio/retirada de GPS y SIM, rollback completo ante equipo no disponible,
  3 peticiones simultáneas por el mismo GPS → una 201 y dos 409, historial, resumen y búsqueda con comodines escapados).
- 3 escenarios Playwright con API simulada y Supabase bloqueado.
- Humo con pila real (PostgreSQL efímero + API + Next): login, alta encadenada cliente → SIM → GPS → vehículo, 409 al reutilizar el GPS y pantallas mostrando los datos.
- Lint sin errores ni advertencias; build Next correcto; `@supabase/supabase-js` retirado de la web.

### Evidencia de fase 3 — bloque 3
- Prueba real contra el bucket privado `vehicles` (`npm run storage:verificar`): subida, no sobrescritura,
  descarga con URL firmada, URL pública rechazada, borrado y URL firmada inservible tras borrar.
- 22 pruebas de integración: 5 nuevas de aislamiento y fotos (técnicos solo ven/actualizan lo suyo, 403 en
  administración, URL temporal que caduca y no se puede alterar, 7 subidas simultáneas → 5 aceptadas,
  formato por firma, 8 MB, mismo origen, borrado solo de fotos propias, rollback si Storage falla al borrar,
  borrado de vehículo con sus fotos).
- 66 pruebas rápidas: 2 guardas, 14 API (almacén local y adaptador Supabase simulado), 19 web (menú por rol,
  avance de técnico, galería multipart) y 24 shared.
- Build y lint correctos.

## Orden acordado (2026-10-18)
Fases 5 → 6 → 7 → 8; la fase 4 (Docker) queda al final. Decisiones de negocio:
- Cobros = a clientes, por plan recurrente por vehículo. Hoy solo se vende el Plan Anual a RD$5,500;
  otros planes se crearán desde la app. Variantes históricas del Excel se importan como planes inactivos.
- Facturas fiscales (NCF/FACT) siguen en el sistema actual: la plataforma guarda solo la referencia.
- Vencimientos: GPS/IMEI a 1 año de la instalación y SIM a 1 año; ambos editables por equipo.
- Técnicos registran trabajos desde campo (incluso cliente/vehículo nuevo) y quedan pendientes de
  aprobación. Al aprobar, el admin fija el costo del técnico (variable según dificultad) y luego lo marca pagado.
- Importación desde la hoja "Data de instalaciones e cliente" (la hoja "Simcards" solo completa fechas de SIM).

## Fase 5 — Modelo ampliado
- [x] Clientes (tipo, documento), vehículos (tipo), planes, servicios por vehículo y tipos de servicio.
- [x] Vencimientos editables de GPS y SIM; aprobación y costo de técnico en instalaciones (campos; flujo en fase 7).
- [x] Cobros: cargos por periodo, pagos con aplicación a cargos, anulación y estado de cuenta.
- [x] Auditoría de acciones sensibles.
- [x] Migraciones/seed y restricciones verificadas (incluida la conservación de datos de 0004).
- [x] Aplicar 0004/0005 en Supabase (historial 0000–0005; 19 tablas con RLS, catálogo y Plan Anual sembrados).
- [x] Verificaciones, documentación y commit.

### Evidencia de fase 5
- 34 pruebas de integración: 7 nuevas de cobros (catálogos y auditoría, generación idempotente y en paralelo,
  pago automático/parcial/sobrante, validación de aplicaciones, anulaciones, 3 pagos simultáneos sin
  sobreaplicar, vencimientos y resumen) y 1 de migración que conserva los tipos existentes.
- 67 pruebas rápidas (26 shared con periodos de fin de mes/bisiestos, 14 API, 25 web, 2 guardas).
- Capturas en 4 tamaños de Cobros, estado de cuenta, Planes y Vencimientos; se corrigieron importes que se
  salían de las tarjetas en móvil y se añadió esa comprobación a las capturas.

## Fase 6 — Importación Excel
- [x] Fixture anonimizado y normalizadores completos.
- [x] Análisis/staging, vista previa, alias (técnicos, planes, tipos) y advertencias por fila.
- [x] Confirmación transaccional, idempotencia, reporte y reversión segura.
- [x] Pruebas de conteos, duplicados y rollback.
- [x] Aplicar 0006 en Supabase (historial 0000–0006; 22 tablas con RLS, 0 políticas).
- [ ] Importar el Excel real (lo hace el usuario desde la pantalla Importar).
- [x] Verificaciones, documentación y commit.

### Evidencia de fase 6
- Excel real analizado en seco (solo conteos): 524 filas, 519 válidas, 5 con error; 163 clientes, 480 vehículos,
  456 GPS, 349 SIM, 519 instalaciones, 503 asignaciones de GPS y 434 de SIM; 224 planes de cobro con primer cargo
  en su próxima renovación (desde 2026-11).
- Unitarias del lector y planificador con el fixture (historial, cambio de SIM, desinstalación, reutilización).
- 4 de integración: análisis e idempotencia, confirmación con alias, rollback completo ante conflicto a mitad,
  reversión bloqueada por datos posteriores y después permitida; descarte borra el staging.
- Captura de la pantalla Importar en 4 tamaños (contadores en 2 columnas en móvil).

## Fase 7 — Técnicos, aprobación y cobros
- [x] Portal móvil del técnico: nueva instalación (cliente/vehículo nuevos), fotos e historial propio.
- [x] Cola de aprobación del admin, costo del técnico y asignaciones atómicas.
- [x] Costos de técnicos pagados/pendientes, reportes y auditoría de reversiones.
- [x] E2e técnico → aprobación → costo pagado.
- [x] Verificaciones, documentación y commit.

### Evidencia de fase 7
- Sin migraciones nuevas: usa los campos de aprobación y costo preparados en 0004.
- 3 pruebas de integración: flujo completo (registro sin tocar inventario, unión con cliente duplicado, asignación
  GPS/SIM, plan, mantenimiento sin cambios, desinstalación, costos todo-o-nada y desmarcado auditado), aislamiento y
  validación, y rollback total si el GPS está instalado en otro vehículo.
- Playwright: flujo técnico → aprobación → pago en el navegador con API simulada con estado; capturas de Trabajo de
  campo, nuevo trabajo, aprobación y costos en 4 tamaños (se corrigió el tipo por defecto y el espaciado en móvil).

## Entre fases 7 y 8 — Revisión de la migración y filtros
- [x] Análisis de los datos importados (solo lectura): ningún técnico tenía cuenta; Gabo Chamo (ficha 2) tiene 22 instalaciones.
- [x] Filtros de instalaciones por periodo (semana, mes, mes anterior, año, rango), técnico (incl. sin técnico), tipo y estado, con resumen por técnico y tipo.
- [x] Usuarios: aviso de técnicos sin cuenta con atajo de alta ligado a su ficha.
- [x] Pruebas: integración de filtros y aislamiento, unitarias web/shared, e2e y capturas en 4 tamaños.
- [x] Recuperación de contraseña: código por correo, o usuario + cédula con contraseña temporal; cambio obligatorio al entrar con contraseña temporal o puesta por un admin (migración 0007).
- [x] Aplicar la migración 0007 en Supabase.
- [x] Fotos en el trabajo de campo: cámara o adjuntos (hasta 10), visibles al aprobar y enlazadas al vehículo (migración 0008).
- [ ] Aplicar la migración 0008 en Supabase.

## Fase 8 — Extras y CI completo
- [ ] Dashboard, stock mínimo y vencimientos.
- [ ] Historial de vehículo/GPS/SIM.
- [ ] Baja lógica y exportaciones Excel.
- [ ] GitHub Actions con cobertura, integración, e2e y builds Docker.
- [ ] Protección de main (requiere permisos del repositorio).
- [ ] Verificaciones, documentación y commit.

## Fase PWA — App instalable para técnicos (antes de Docker)
- [x] Manifiesto, iconos de la marca y metadatos (tema #00b494, apple-touch-icon, pantalla completa).
- [x] Service worker: estáticos en caché, página sin conexión y `/api` siempre a la red.
- [x] Botón "Descargar app" en Trabajo de campo y Mis instalaciones (diálogo nativo o pasos para iPhone/otros).
- [x] Pruebas web, e2e, capturas en 4 tamaños y prueba del service worker en Chromium real (registro, caché y modo sin conexión).
- [ ] Probar la instalación en teléfonos reales (Android e iPhone) con el portal en HTTPS.
- [x] Cola sin conexión: trabajos y fotos en IndexedDB, envío al volver la señal (online, Background Sync, Reintentar), Descartar y borrado al cerrar sesión.
- [x] Idempotencia de `POST /campo/trabajos` (`clave_idempotencia`, migración 0009) con prueba de integración (reintentos y envíos en paralelo).
- [x] Pruebas web de la cola simulando sin conexión, prueba del service worker y capturas en 4 tamaños.
- [x] Migración 0009 aplicada en Supabase y verificada (`db:verify`, `db:historial`).
- [ ] Probar la cola en teléfonos reales (modo avión en Android e iPhone).

## WhatsGPS — Comprobación de instalaciones y ubicación compartida
- [x] Cliente del API de WhatsGPS en la API (sesión con token, zona RD, reintento con token caducado, errores sin credenciales) y configuración opcional `WHATSGPS_*`.
- [x] Ubicación del teléfono al registrar trabajos de campo (migración 0010, columnas `ubicacion_*`), también en la cola sin conexión.
- [x] Aprobaciones: "Comprobar en WhatsGPS" con semáforo (IMEI en la cuenta, reporte, distancia al técnico según el historial).
- [x] Vehículos: ubicación en vivo, fotos y búsqueda por IMEI/chasis; enlaces temporales y revocables (`enlaces_ubicacion`, página pública `/u/<token>`).
- [x] Pruebas unitarias, de integración, web, e2e, build y capturas en 4 tamaños.
- [x] Probar con la cuenta real de WhatsGPS en local: el login del manual está obsoleto; el cliente usa el API del portal web (`npm run whatsgps:verificar`, 443 equipos, estado y vencimientos correctos).
- [x] Aplicar la migración 0010 en Supabase.
- [ ] Configurar `WHATSGPS_*` (usuario, clave y las cuatro `WHATSGPS_APP_*`) en Render y probar en producción.
- [ ] Pedir al proveedor el Open API oficial y migrar el cliente cuando llegue; confirmar que 2099-09-09 = sin vencimiento.

## Reestructuración técnico/admin (diciembre 2026)
- [x] Inicio del técnico: instalaciones totales, GPS asignados y dinero pagado (`GET /campo/panel`); menú Inicio / Instalaciones / Registrar (lateral en PC, inferior en el teléfono).
- [x] Instalaciones con filtros de hoy, día específico, semana, mes, mes concreto, año, todo o rango, y por cliente (`cliente_id`, `GET /instalaciones/clientes`).
- [x] Escáner de código de barras para el IMEI (trabajo de campo y formulario de GPS): BarcodeDetector nativo o ZXing; probado con la etiqueta R16 de ejemplo (Code 128).
- [x] Cobros a clientes fuera de la web (menú, pantalla, plan en Aprobaciones y opción del importador); API y datos intactos.
- [x] Pruebas web, integración, e2e, build y capturas en 4 tamaños.
- [ ] Probar el escáner en teléfonos reales (Android e iPhone) sobre HTTPS.
- [x] Escáner a pantalla completa (enfoque continuo, zoom, linterna, «Tomar foto» con la cámara nativa) y prefijo `]C1` descartado.
- [x] Fotos: la lista de vehículos ya no descarga miniaturas; la galería muestra «cargando…» y no cuenta las fotos de trabajos de campo.
- [x] GPS y Simcards: filtros (vencimiento, WhatsGPS, estado, vehículo), contador, vehículo y cliente con enlace, historial con el desglose (`GET /gps/:id/historial`).
- [x] Menú lateral por secciones (Negocio, Técnicos, Vencimientos y pagos, Sistema) que se amplía y contrae.
- [x] Contador amarillo de aprobaciones pendientes en el menú y Usuarios en Sistema.
- [x] Ficha del cliente (vehículos, GPS, SIM, vencimientos y último trabajo) con enlaces desde GPS, Simcards y Vehículos.
- [x] Registrar: IMEI y SIM del vehículo registrado se rellenan solos y solo se cambian según el tipo de servicio (también validado en la API).
- [x] Editor de fotos al registrar un trabajo: lápiz, flecha, círculo, cuadrado, colores y grosor.
- [ ] Probar el editor de fotos y el autollenado en teléfonos reales.
- [x] Cruce con WhatsGPS (`whatsgps:cruce`) y carga de la cuenta principal (`whatsgps:cargar`): 28 clientes con vehículo/GPS/SIM/instalación (técnico «Por verificar»), 87 GPS de inventario y 2 dañados; respaldo previo en `backups/`.
- [ ] Completar `backups/whatsgps/subcuentas-por-completar.xlsx` (178 equipos, 98 subcuentas) y cargarlo con `--desde-csv`.
- [ ] Renombrar o reasignar el técnico «Por verificar» cuando se sepa quién instaló.
- [x] Corregidos 2 IMEI mal escritos (869671087291687→869671078291687 sin duplicado; 869022030945682→868022030945682).
- [x] Ensayo del reinicio en copia local (`scripts/whatsgps/reiniciar.ts` + `revision.ts`): 524 GPS, 0 diferencias con WhatsGPS; revisión en `backups/whatsgps/revision-reinicio.xlsx`.
- [x] Segundo ensayo con las decisiones del 2026-12-07: clientes de la plataforma anterior conservados (141 GPS, 69 clientes) y etiqueta «Plataforma anterior · sin estado» en la app.
- [x] Reinicio aplicado en Supabase el 2026-12-08 (calculado en copia local y transferido en una transacción): 665 GPS (524 WhatsGPS + 141 plataforma anterior), 256 clientes, 577 vehículos; 0 diferencias con WhatsGPS. Respaldo previo `backups/supabase-*-antes-reinicio-20261208-0823.dump`.
- [ ] Asignar dueño a los 68 vehículos de «Por identificar · subcuenta N» y nombre real del técnico «Por verificar».
- [x] Decidido (2026-12-01): la API y las tablas de cobros se conservan ocultas, sin pantallas.
- [ ] Commit.

## Fase 4 — Docker (al final, por decisión del usuario)
- [ ] Imágenes multi-stage de Next.js/API y compose de desarrollo/producción.
- [ ] PostgreSQL, almacenamiento portable y respaldos con retención.
- [ ] Configuración validada, healthchecks y prueba de restauración.
- [ ] Verificaciones, documentación y commit.
