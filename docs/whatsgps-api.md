# API de WhatsGPS: hallazgos y sugerencias

Fuentes: manual "WhatsGPS API" (inglés, traducción automática con errores) y el PDF de demostración con
respuestas reales. Revisado el 2026-11-21.

**Implementado (2026-11-21):** comprobar instalaciones al aprobar, ubicación en vivo de un vehículo y enlaces
temporales propios de EasyWay para compartirla (sección 5, prioridad 1, y el enlace para la policía). El enlace
de compartir de WhatsGPS no está documentado en el manual: la app genera el suyo (`/u/<token>`) y toma la
posición de WhatsGPS en cada visita. El resto de las sugerencias sigue pendiente.

## 0. Lo que de verdad funciona hoy (probado el 2026-11-21 con la cuenta de EasyWay)

El manual describe un API **antiguo**: `user/login.do` responde siempre HTTP 401
`{"ret":0,"msg":"需要认证","code":"C08007"}` («se requiere autenticación»), con cualquier usuario y clave.
La app usa el API del **portal web**, documentado por el proyecto público
[hass-whatsgps](https://github.com/rgerr/hass-whatsgps) (MIT, no afiliado a WhatsGPS):

| Qué | Petición |
| --- | --- |
| Base | `https://www.whatsgps.com/web/api` |
| Encabezados en todas | `appId`, `appKey`, `appVersion`, `clientType` (constantes del JavaScript público del portal) y `Accept: application/json` |
| Login | `POST user-service/user/login`, formulario `name`, `password` (en claro, solo HTTPS), `timeZoneSecond=-14400`, `lang=en` → `data.token` |
| Token | Encabezado `token`. HTTP 401 o `code: "10006"` = caducado (se renueva una vez) |
| Todos los equipos | `POST device-service/structure/v2/getMonitorCars`, JSON `{"subFlag":1,…,"mapType":2}`. Con `subFlag: 1` incluye las subcuentas de los clientes (443 equipos, ~0,5 MB); con `0` solo los de la cuenta principal (46). Cada equipo: `carId`, `imei`, `customExpireTime`, `carStatus` |
| Estado en vivo | `GET device-service/carStatus/getByCarIds?carIds=<id>&mapType=2` (parámetros en la URL; en JSON responde «Required String parameter 'carIds'») |
| Detalle y vencimientos | `GET device-service/car/deviceDetail?carId=<id>`: `serviceTime` = «Expiry time» (plataforma) del Device List; `customExpireTime` = «User Expiration Time» (usuario); además `carNo`, `simNo`, `machineName` |
| Historial | `location-service/position/queryHistory` existe pero responde 500 con los parámetros del manual: **no se usa**; la comprobación compara con la posición actual |

**Subcuentas (exploración de solo lectura del 2026-12-04):**
- `getMonitorCars` con `subFlag: 1` devuelve hoy **524 equipos** (el Device List del 2026-11-18 tenía 443) en un solo
  grupo (`carGroupId`). Cada equipo trae `entId`: la cuenta («empresa») dueña. Hay **154 cuentas**: la principal
  (127 equipos, `entId` = el de la sesión) y **153 subcuentas** (116 con 1 equipo, 16 con 2–3, 12 con 4–10 y 9 con más de 10;
  la mayor tiene 39).
- Por equipo también vienen `carNO` (placa, 513 equipos), `simNO` (439), `iccid` (175), `machineName`, `machineType`,
  `serviceState`, `customExpireTime` y `customInfoList` (18 campos personalizados `{ id, value }`, sin la etiqueta;
  las definiciones de los campos no se encontraron).
- **No se encontró cómo obtener el nombre o los datos de cada subcuenta.** La sesión (`user/login` y
  `user/getUserInfo`, `userType: 1` = agente) trae `userId`, `entId`, `userName`, `nickName`, `deptId`, pero solo de la
  cuenta propia. `deviceDetail` no trae dueño (`driverName`/`driverTel` no vienen). Se probaron ~25 rutas habituales de
  solo lectura (`user-service/user/*`, `user-service/ent/*`, `device-service/structure/*`): todas 404. El JavaScript del
  portal bloquea descargas automáticas (403) y hass-whatsgps no documenta rutas de cuentas.
- Para seguir: ver en el navegador (herramientas de desarrollador → Red) qué petición hace el portal al abrir la lista de
  clientes/subcuentas, o pedir al proveedor el Open API oficial. Con esa ruta se podría unir cada `entId` con un cliente.

**Carga desde WhatsGPS (2026-12-04):** `npm run whatsgps:cruce [-- --detalle]` compara (solo lectura) y
`npm run whatsgps:cargar -- …` carga lo que falta (simula salvo `--aplicar`; todo en una transacción, registro de
lo creado en `backups/whatsgps/carga-*.json`, auditoría `importar_whatsgps`). Se cargaron los 117 de la cuenta
principal: 28 clientes (nombre del equipo = cliente) con su vehículo, GPS, SIM e instalación del técnico «Por verificar»,
87 GPS de inventario (Disponible) y 2 quemados (Dañado). Respaldo previo: `backups/supabase-antes-whatsgps-*.dump`.
Los 178 de subcuentas están en `backups/whatsgps/subcuentas-por-completar.xlsx` (IMEI en la primera columna, columna «Cliente (llenar)» vacía; hoja «Por subcuenta» con los IMEI y vehículos de cada una; también en .csv); al
completarlo: `npm run whatsgps:cargar -- --desde-csv <archivo .xlsx o .csv>` y luego con `--aplicar`.

**Reinicio desde WhatsGPS (ensayo 2026-12-07):** `REINICIO_URL=… npx tsx scripts/whatsgps/reiniciar.ts [--aplicar]`
deja la base solo con los GPS de la plataforma (una transacción; se niega a usar Supabase sin `--produccion`).
Usa `backups/whatsgps/decisiones.json` (dueños por IMEI, SIM en conflicto, clientes iguales) y el Excel de
subcuentas; conserva usuarios, técnicos, tipos de servicio, auditoría y las instalaciones indicadas.
`scripts/whatsgps/revision.ts` genera el Excel de revisión comparando la base real con la copia ensayada.

Horas en milisegundos UTC; `lat/lon` y `latc/lonc` coinciden fuera de China. Las constantes del portal van en
`WHATSGPS_APP_ID`, `WHATSGPS_APP_KEY`, `WHATSGPS_APP_VERSION` y `WHATSGPS_CLIENT_TYPE` (no se versionan):
si WhatsGPS las cambia, la app responde «WhatsGPS rechazó la aplicación» y hay que actualizarlas. No es un API
oficial: conviene pedir al proveedor acceso al **Open API** oficial y migrar cuando llegue.
`npm run whatsgps:verificar -- <IMEI …>` prueba la conexión en solo lectura (sin imprimir credenciales ni coordenadas).

> El PDF de demostración incluye usuario, contraseña y tokens de una cuenta de prueba. No se copian aquí
> ni deben versionarse.

## 1. Cómo funciona

| Tema | Hallazgo |
| --- | --- |
| Protocolo | HTTP + JSON, peticiones `GET` a `https://www.whatsgps.com/<modulo>/<accion>.do`. Respuesta `{ ret: 1 \| 0, data: … }`. |
| Autenticación | `user/login.do?name=…&password=…` devuelve un `token`; todas las demás llamadas lo llevan como parámetro `token`. Errores `-1001`/`-1002` = token ausente o inválido (hay que volver a iniciar sesión). |
| Cuentas | Jerarquía agente → subcuentas (`userType`: 0 admin, 1 agente, 2 general, 3 logística, 4 alquiler, 5 usuario de vehículo, 6 control de riesgo). Cada equipo tiene un `carId` interno además del IMEI. |
| Zona horaria | Por defecto UTC+8 (China). Hay que enviar `timeZoneSecond=-14400` (RD, UTC−4) al iniciar sesión. Varios reportes devuelven horas UTC que hay que convertir. |
| Coordenadas | `mapType` por defecto 1 = Baidu (desplazamiento solo válido en China). Usar `mapType=2` (Google) o `0` (original). Las respuestas traen `lat/lon` (original) y `latc/lonc` (calibrada). |
| Paginación | `pageNO` y `rowCount` en las consultas `…Page.do`. |
| Avisos en tiempo real | No hay webhooks: todo se obtiene consultando (polling). Errores `-101`/`-105` indican sistema ocupado: hay que espaciar las consultas. |

## 2. Qué datos da por equipo

**Ficha** (`car/getByImei.do`, `car/getByUserId.do`, `car/getByUserIdPage.do`, `search/queryByImeiBatch.do`):
`imei`, `carNO` (placa), `machineName` (nombre del equipo), `machineType` (modelo), `carType` (icono),
`simNO`, `iccid`, `imsi`, `joinTime` (alta), `activeTime` (activación), `saleTime` (venta),
`platformTime` (vencimiento de plataforma = "Expiry time" del Device List), `serviceTime` (vencimiento de
usuario = "User Expiration Time"), `serviceState` (vencido o no), `driverName` y `driverTel` (dueño),
`email`, `address`, `remark`.

**Estado en vivo** (`carStatus/getByCarIds.do`, `carStatus/getByUserId.do`): `online`, `lat/lon`,
`speed`, `dir`, `pointTime` (hora de la última posición), `heartTime` (último latido), `staticTime`,
`accStatus` (encendido), `status` (estado del equipo: corte de corriente, motor bloqueado, retirado…) y
`exData` (voltaje en mV, batería %, combustible, temperatura según modelo).

**Alarmas** (`carAlarm/getNotReadByUser.do`, `carAlarm/getNotReadByUserCarId.do`): tipos útiles para
EasyWay: 2 corte de alimentación, 3/8 batería baja, 4 SOS, 10 desconexión, 13 antidesarme,
15 bloqueador de señal, 25 equipo fuera de línea.

**Reportes:** historial de recorrido (`position/queryHistory.do`), kilometraje por día, paradas, excesos de
velocidad, encendido/apagado (ACC) y viajes, cada uno con su exportación a Excel.

**Listas preparadas:** vencidos o por vencer (`car/queryExpireCarPage.do`, con `type` 0 = plataforma o
1 = usuario y rango de fechas), fuera de línea (`car/queryOfflineCarPage.do`), detenidos
(`car/queryStopCarPage.do`) y sin usar (`car/getNotUseByUserIdsPage.do`).

## 3. Hallazgos importantes para EasyWay

1. **El año 2099 es casi seguro "sin vencimiento".** En la respuesta de demostración oficial, un equipo
   normal trae `platformTime: "2099-09-09"`. Es el valor que pone la plataforma cuando no se fija
   vencimiento de plataforma, lo que encaja con una licencia *lifetime*. Coincide con los 47 equipos
   que traen 2099 en el Device List (46 del cruce y 1 de los Expired/Unuse). Falta que el proveedor lo confirme.
2. **Hay dos vencimientos distintos:** plataforma (`platformTime`) y usuario (`serviceTime`). En el
   Device List del 2026-11-18 difieren en 5 equipos. La app debería guardar ambos.
3. **La app puede escribir en WhatsGPS.** `car/update.do` permite cambiar `serviceTime`, `simNO`,
   `carNO`, `machineName`, `driverName`, `driverTel`, `email`, `address` y `remark`. En cambio,
   `platformTime` no se puede editar por API: se renueva con tarjetas o puntos de recarga
   (errores `-10012` y `-10018`).
4. **Validar una instalación es posible:** con el IMEI se obtiene el `carId` (`search/queryTop1ByImei.do`
   o `car/getByImei.do`) y su estado (`carStatus/getByCarIds.do`). Con eso se sabe si está en la cuenta,
   si está en línea, la hora de su último reporte y su posición, que se puede comparar con la ubicación
   que guardó el teléfono del técnico.
5. **Sincronizar todo sin Excel:** `search/queryByImeiBatch.do` (varios IMEI separados por coma) o
   `car/getByUserIdPage.do` traen la ficha de todos los equipos. Así se reemplaza la descarga manual
   del Device List.
6. **Cuentas de clientes:** `user/add.do` crea subcuentas y `carManager/transferBatch.do` mueve equipos
   entre cuentas. Permitiría dar a cada empresa su propio acceso a la app de WhatsGPS.
7. **Funciones insinuadas pero no documentadas:** los códigos de error `-120001…-120007` ("compartir
   caducado", "tiempo efectivo") sugieren enlaces de ubicación compartida con caducidad. Los
   `-70001…-70005` ("control remoto") sugieren corte de motor. No hay endpoints descritos: no usarlos sin
   documentación del proveedor.

## 4. Riesgos y seguridad

- **Contraseña y token viajan en la URL** (`GET`), así que pueden quedar en registros de servidores
  intermedios. Usar siempre `https` (un ejemplo del manual usa `http`) y llamar solo desde la API Hono,
  nunca desde el navegador. Las credenciales irían en variables de entorno de Render (`WHATSGPS_USUARIO`,
  `WHATSGPS_CLAVE`), nunca `NEXT_PUBLIC_*`.
- **Un token de agente ve la ubicación de todos los clientes.** Conviene una subcuenta dedicada y, si el
  proveedor lo permite, de solo lectura. Toda consulta de ubicación de un cliente debería quedar en
  `auditoria`.
- **El manual tiene errores de traducción y de nombres de parámetros** (por ejemplo `usreld` en lugar de
  `userId` en la demostración). Hay que probar cada llamada con una cuenta real antes de depender de ella.
- **Límites de consultas desconocidos:** sincronizar por lotes, con reintentos espaciados y fuera de
  horas pico.

## 5. Sugerencias para la app

### Prioridad 1: encajan con lo acordado

| Idea | Qué hace | Endpoints |
| --- | --- | --- |
| Comprobar instalación al aprobar | Botón "Comprobar en WhatsGPS" en Aprobaciones: muestra si el IMEI existe en la cuenta, si está en línea, el último reporte, la distancia entre su última posición y la ubicación del teléfono del técnico, y la hora. Semáforo verde/amarillo/rojo; el admin decide y nunca se aprueba solo. | `search/queryTop1ByImei.do`, `carStatus/getByCarIds.do` |
| Sincronización diaria | Cada madrugada actualiza estado (Online/Offline/Expired/Unuse) y los dos vencimientos de cada GPS. Lo que esté en WhatsGPS y no en la app (o al revés) entra en la lista de revisión. | `car/getByUserIdPage.do`, `search/queryByImeiBatch.do` |
| Panel de vencimientos completo | Muestra vencimiento de plataforma y de usuario; 2099 se ve como "Sin vencimiento" y es editable. | datos de la sincronización |
| Correo semanal a admins | Resumen de lo que vence, alimentado por la sincronización (ya acordado). | `car/queryExpireCarPage.do` |

### Prioridad 2: ahorran trabajo

- **Escribir en WhatsGPS al aprobar** (opcional, con confirmación): placa, nombre del equipo, SIM y
  nombre y teléfono del dueño. Evita digitar dos veces (`car/update.do`).
- **Alertas de posible retiro o manipulación:** corte de alimentación, desconexión, antidesarme o equipo
  fuera de línea varios días se agrupan en una lista para el admin (`carAlarm/getNotReadByUser.do`).
- **Diagnóstico de equipos Offline:** cruzar el tiempo sin reportar con el estado de la SIM para saber si
  el problema es la línea o el equipo.
- **Stock desde la plataforma:** los equipos "Unuse" son inventario disponible. Se puede aplicar la regla
  de la hoja "Presupuesto-Stock-Planes": 50 de stock mínimo y comprar al quedar 25.

### Prioridad 3: futuro

- **Chatbot de ubicación para clientes:**
  1. El cliente escribe su cédula o RNC.
  2. La app busca sus vehículos en la base propia.
  3. Le envía un código al teléfono registrado, porque la cédula sola no es secreta.
  4. Con el código válido consulta `carStatus/getByCarIds.do` y responde la dirección y la hora del
     último reporte.

  Requisitos: tener cédula y teléfono de los clientes (hoy faltan en los 138), consentimiento, límite de
  consultas y auditoría. Si el proveedor confirma los enlaces de ubicación compartida, el bot podría
  enviar un enlace temporal en lugar de la dirección.
- **Reporte mensual para empresas con flotas:** kilometraje, paradas y excesos de velocidad
  (`position/getStaOverview.do`).
- **Geocercas para flotas:** aviso al entrar o salir de una zona (`carFence/*`, `carFenceBound/*`).

## 6. Antes de implementar, confirmar con el proveedor

1. Cuenta para la integración (ideal: subcuenta dedicada) y si la contraseña se envía en texto o con hash.
2. Límite de consultas por minuto.
3. Que `2099-09-09` significa "sin vencimiento de plataforma".
4. Si existen los enlaces de ubicación compartida y el control remoto, y su documentación.
