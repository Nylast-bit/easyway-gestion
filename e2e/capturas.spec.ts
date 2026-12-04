import { mkdirSync } from 'node:fs';
import { crc32, deflateSync } from 'node:zlib';
import { expect, test, type Page } from '@playwright/test';
import { prepararAislamiento, usuarioPrueba } from './sesion';

// Revisión visual: captura cada pantalla en cuatro tamaños y detecta desbordes horizontales.
// Ejecutar con `npm run test:capturas`; las imágenes quedan en capturas/<tamaño>/ (ignorado por Git).
const TAMANOS = [
  { nombre: 'movil', width: 390, height: 844, isMobile: true },
  { nombre: 'tablet', width: 820, height: 1180, isMobile: true },
  { nombre: 'laptop', width: 1366, height: 768, isMobile: false },
  { nombre: 'pc', width: 1920, height: 1080, isMobile: false },
] as const;

// Datos con textos largos a propósito: los desbordes aparecen con nombres reales, no con "Ana".
const clientes = [
  { id: 1, nombre: 'Transporte y Logística del Caribe Oriental SRL', telefono: '8095550101', correo: 'operaciones.flota@transportecaribeoriental.com.do', created_at: '2026-10-01T12:00:00Z' },
  { id: 2, nombre: 'María Fernanda De los Santos', telefono: null, correo: null, created_at: '2026-10-02T12:00:00Z' },
];
const tecnicos = [
  { id: 1, nombre: 'Pedro Antonio Martínez Rosario', telefono: '8295551234', correo: 'pedro.martinez@easyway.do', created_at: '2026-10-01T12:00:00Z' },
  // Fichas sin cuenta de acceso: aparecen en el aviso de Usuarios.
  { id: 2, nombre: 'Gabo Chamo', telefono: null, correo: null, created_at: '2026-10-01T12:00:00Z' },
  { id: 3, nombre: 'Francisco Javier Hernández de la Cruz', telefono: null, correo: null, created_at: '2026-10-01T12:00:00Z' },
];
const gps = [
  { id: 11, imei: '863829070755440', modelo: 'Teltonika FMB920', estado: 'Instalado', created_at: '', fecha_vencimiento: '2027-10-18', simcard: { id: 5, numero: '8091802704' },
    vehiculo: { id: 7, marca: 'TOYOTA', modelo: 'HILUX DOBLE CABINA', placa: 'L123456', cliente_id: 1, cliente_nombre: clientes[0].nombre, cliente_telefono: clientes[0].telefono } },
  { id: 12, imei: '863829070755441', modelo: null, estado: 'Disponible', created_at: '', fecha_vencimiento: null, simcard: null, vehiculo: null },
  { id: 13, imei: '863829070755442', modelo: 'Concox GT06N', estado: 'Dañado', created_at: '', fecha_vencimiento: '2099-09-09', simcard: null, vehiculo: null },
];
const enVehiculo7 = gps[0].vehiculo;
const vehiculos = [
  { id: 7, cliente_id: 1, cliente_nombre: clientes[0].nombre, marca: 'TOYOTA', modelo: 'HILUX DOBLE CABINA', año: 2022, placa: 'L123456', chasis: 'MR0FB8CD3N0123456', color: 'BLANCO PERLA', gps: { id: 11, imei: gps[0].imei, modelo: gps[0].modelo }, imagenes: 3, miniatura: null, created_at: '' },
  { id: 8, cliente_id: 2, cliente_nombre: clientes[1].nombre, marca: 'HONDA', modelo: 'CR-V', año: null, placa: null, chasis: null, color: null, gps: null, imagenes: 0, miniatura: null, created_at: '' },
];
const simcards = [
  { id: 5, numero: '8091802704', fecha_compra: '2026-01-15', fecha_vencimiento: '2027-01-15', estado: 'Asignada', created_at: '', gps: { id: 11, imei: gps[0].imei }, vehiculo: enVehiculo7 },
  { id: 6, numero: '8295550000', fecha_compra: null, fecha_vencimiento: null, estado: 'Disponible', created_at: '', gps: null, vehiculo: null },
  { id: 9, numero: '8495551111', fecha_compra: '2025-01-01', fecha_vencimiento: '2026-01-01', estado: 'Vencida', created_at: '', gps: null, vehiculo: null },
];
const instalaciones = [
  {
    id: 1, vehiculo_id: 7, gps_id: 11, simcard_id: 5, tecnico_id: 1, fecha_instalacion: '2026-10-18T16:30:00.000Z',
    tipo_servicio_id: 1, tipo: 'Instalación', aprobacion: 'Aprobada', costo_tecnico: 1200, costo_pagado_at: null, asunto: 'Instalación inicial con corte de corriente y botón de pánico', estado: 'Completado', created_at: '',
    notas: 'El cliente solicitó ubicar el equipo bajo el tablero del lado del copiloto. Se probó el corte de motor en ruta.',
    vehiculo: { marca: 'TOYOTA', modelo: 'HILUX DOBLE CABINA', placa: 'L123456', cliente_id: 1, cliente_nombre: clientes[0].nombre },
    gps_imei: gps[0].imei, simcard_numero: '8091802704', tecnico_nombre: tecnicos[0].nombre,
  },
  {
    id: 2, vehiculo_id: 8, gps_id: 12, simcard_id: null, tecnico_id: null, fecha_instalacion: null,
    tipo_servicio_id: 3, tipo: 'Mantenimiento', aprobacion: 'Aprobada', costo_tecnico: null, costo_pagado_at: null, asunto: null, estado: 'En Proceso', created_at: '', notas: null,
    vehiculo: { marca: 'HONDA', modelo: 'CR-V', placa: null, cliente_id: 2, cliente_nombre: clientes[1].nombre },
    gps_imei: gps[1].imei, simcard_numero: null, tecnico_nombre: null,
  },
];

const usuarios = [
  { id: 1, nombre: 'Ana Gabriela Administradora', usuario: 'admin', correo: 'ana.gabriela.administradora@magna.com.do', rol: 'admin', tecnico_id: null, activo: true, correo_verificado: true, bloqueado_hasta: null, tecnico_nombre: null, created_at: '2026-10-01T12:00:00Z' },
  { id: 2, nombre: tecnicos[0].nombre, usuario: 'pedro.martinez', correo: null, rol: 'tecnico', tecnico_id: 1, activo: true, correo_verificado: false, bloqueado_hasta: '2026-10-18T17:00:00Z', tecnico_nombre: tecnicos[0].nombre, created_at: '2026-10-02T12:00:00Z' },
  { id: 3, nombre: 'Cuenta Desactivada De Prueba', usuario: null, correo: 'pendiente.de.verificar@ejemplo.com.do', rol: 'tecnico', tecnico_id: null, activo: false, correo_verificado: false, bloqueado_hasta: null, tecnico_nombre: null, created_at: '2026-10-03T12:00:00Z' },
];

// Planes (los usa el importador) con nombres largos.
const planes = [
  { id: 1, nombre: 'Plan Anual', periodicidad: 'Anual', precio: 5500, activo: true, servicios_activos: 1284 },
  { id: 2, nombre: 'Plan Anual (Sin monitoreo) histórico importado del Excel', periodicidad: 'Anual', precio: 0, activo: false, servicios_activos: 0 },
];
const vencimientos = [
  { tipo: 'gps', id: 11, identificador: gps[0].imei, fecha: '2026-10-10', dias_restantes: -8,
    vehiculo: { id: 7, descripcion: 'TOYOTA HILUX DOBLE CABINA (L123456)', cliente_nombre: clientes[0].nombre } },
  { tipo: 'simcard', id: 5, identificador: '8091802704', fecha: '2026-10-25', dias_restantes: 7, vehiculo: null },
  { tipo: 'servicio', id: 1, identificador: 'Plan Anual', fecha: '2026-11-01', dias_restantes: 14,
    vehiculo: { id: 7, descripcion: 'TOYOTA HILUX DOBLE CABINA (L123456)', cliente_nombre: clientes[0].nombre } },
];

// Importación del Excel (fase 6): análisis pendiente con alias y filas con problemas.
const conteoImportacion = { clientes: 163, vehiculos: 480, gps: 456, simcards: 349, instalaciones: 519, tecnicos: 7, planes: 7, tipos_servicio: 0, servicios: 224, asignaciones_gps: 503, asignaciones_sim: 434 };
const importacion = {
  id: 7, archivo_nombre: 'Control de instalación Easyway GPS - copia revisada por administración 2026.xlsx', estado: 'Analizada',
  creado_por_nombre: 'Ana Gabriela Administradora', created_at: '2026-10-18T12:00:00Z', confirmada_at: null, revertida_at: null,
  resumen: {
    archivo: 'Control.xlsx', hoja: 'Data de instalaciones e cliente', filas: 524, filas_validas: 519, filas_con_error: 5, filas_con_advertencia: 126, filas_omitidas: 0,
    nuevos: conteoImportacion, existentes: { clientes: 12, vehiculos: 3, gps: 0, simcards: 0 },
    tecnicos: [
      { clave: 'eliezer', texto: 'Eliezer', filas: 277, sugerencia: { accion: 'crear', nombre: 'Eliezer' } },
      { clave: 'gabo', texto: 'Gabo', filas: 2, sugerencia: { accion: 'crear', nombre: 'Gabo' } },
      { clave: 'gabo chamo', texto: 'Gabo Chamo', filas: 20, sugerencia: { accion: 'crear', nombre: 'Gabo Chamo' } },
      { clave: '-', texto: '-', filas: 58, sugerencia: { accion: 'ninguno' } },
    ],
    planes: [
      { clave: 'plan anual (monitoreo)', texto: 'Plan Anual (monitoreo)', filas: 161, sugerencia: { accion: 'existente', id: 1 } },
      { clave: 'plan anual (sin monit.)', texto: 'Plan Anual (Sin monit.) con equipo propio del cliente', filas: 1, sugerencia: { accion: 'crear', nombre: 'Plan Anual (Sin monit.) con equipo propio del cliente' } },
    ],
    tipos: [
      { clave: 'instalacion', texto: 'Instalación', filas: 382, sugerencia: { accion: 'existente', id: 1 } },
      { clave: 'cambio', texto: 'Cambio', filas: 17, sugerencia: { accion: 'existente', id: 4 } },
    ],
  },
  opciones: {
    tecnicos: { eliezer: { accion: 'crear', nombre: 'Eliezer' }, gabo: { accion: 'crear', nombre: 'Gabo Chamo' }, 'gabo chamo': { accion: 'crear', nombre: 'Gabo Chamo' }, '-': { accion: 'ninguno' } },
    planes: { 'plan anual (monitoreo)': { accion: 'existente', id: 1 }, 'plan anual (sin monit.)': { accion: 'crear', nombre: 'Plan Anual (Sin monit.) con equipo propio del cliente' } },
    tipos: { instalacion: { accion: 'existente', id: 1 }, cambio: { accion: 'existente', id: 4 } },
    crear_servicios: true,
  },
};
const filasImportacion = [
  { id: 1, hoja: 'Data de instalaciones e cliente', fila: 16, datos: null, advertencias: [], errores: ['Fila sin IMEI'] },
  { id: 2, hoja: 'Data de instalaciones e cliente', fila: 45, errores: [], advertencias: ['SIM con número largo (20 dígitos); revisa que no sea un IMEI', 'Vehículo sin placa ni descripción: se identifica por el IMEI'],
    datos: { cliente: { nombre: clientes[0].nombre, clave: 'x', telefono: null, correo: null, empresa: true }, imei: '863829070755440', sim: '89010260000000000005', fecha: '2024-01-10',
      vehiculo: { marca: null, modelo: null, año: null, color: null, placa: null, chasis: null, tipo: 'Carro', descripcion: null }, tecnico: 'Eliezer', plan: 'Plan Anual', tipo_servicio: 'Instalación' } },
];

// Fase 7: trabajos de campo, aprobación y costos con textos largos.
const trabajoCampo = {
  id: 21, fotos: 3, aprobacion: 'Pendiente', estado: 'Completado', tipo: 'Instalación', fecha_instalacion: '2026-10-17T14:00:00Z', created_at: '',
  motivo_rechazo: null, notas: 'El cliente pidió ubicar el equipo bajo el tablero y probar el corte de motor en presencia del chofer.',
  cliente_nombre: `${clientes[0].nombre} · nuevo`, vehiculo_descripcion: 'TOYOTA HILUX DOBLE CABINA (L123456) · nuevo',
  imei: gps[0].imei, sim: '89010260000000000005', vehiculo_id: null, costo_tecnico: null, costo_pagado_at: null,
  tecnico_nombre: tecnicos[0].nombre, registrada_por_nombre: 'pedro.martinez',
  propuesta: { cliente_id: null, cliente_nuevo: { nombre: clientes[0].nombre, telefono: '8095550101', correo: null, tipo: 'Empresa', documento: null, notas: null },
    vehiculo_nuevo: { marca: 'TOYOTA', modelo: 'HILUX DOBLE CABINA', placa: 'L123456', año: 2022, chasis: null, color: 'BLANCO', tipo: 'Carro' }, imei: gps[0].imei, sim: '89010260000000000005' },
  coincidencias: { clientes: [{ id: 1, nombre: clientes[0].nombre }], vehiculos: [], gps: { id: 11, estado: 'Instalado', vehiculo: 'TOYOTA HILUX DOBLE CABINA (L123456)' }, simcard: null },
  ubicacion: { lat: 18.4861, lon: -69.9312, precision: 1450, capturada_at: '2026-10-18T02:40:00Z' },
};
// Ubicación (WhatsGPS) y enlaces compartidos con textos largos.
const equipoPlataforma = {
  imei: gps[0].imei, car_id: '224684', nombre: 'TOYOTA HILUX DOBLE CABINA L123456', placa: 'L123456', sim: '8091802704', en_linea: true,
  ultima_senal_at: '2026-10-18T14:59:00Z', ultima_posicion_at: '2026-10-18T14:58:30Z', lat: 18.4861, lon: -69.9312, velocidad: 87,
  vencimiento_plataforma: '2099-09-09', vencimiento_usuario: '2027-03-19',
};
const enlacesVehiculo = [
  { id: 3, vehiculo_id: 7, motivo: 'Robo reportado por el cliente · denuncia 2026-118842 en la Policía Nacional, destacamento de Los Mina', creado_por_nombre: 'Ana Gabriela Administradora',
    created_at: '2026-10-18T14:00:00Z', expira_at: '2099-10-19T14:00:00Z', revocado_at: null, accesos: 128, ultimo_acceso_at: '2026-10-18T14:55:00Z' },
  { id: 2, vehiculo_id: 7, motivo: null, creado_por_nombre: 'Ana Gabriela Administradora', created_at: '2026-09-01T14:00:00Z', expira_at: '2026-09-02T14:00:00Z',
    revocado_at: null, accesos: 3, ultimo_acceso_at: null },
  { id: 1, vehiculo_id: 7, motivo: 'Prueba con el cliente', creado_por_nombre: null, created_at: '2026-08-01T14:00:00Z', expira_at: '2026-08-08T14:00:00Z',
    revocado_at: '2026-08-01T15:00:00Z', accesos: 0, ultimo_acceso_at: null },
];
const TOKEN_ENLACE = 'Qm9sZXRvLWRlLXBydWViYS1wYXJhLWNhcHR1cmFzLTEyMzQ1';
const comprobacion = {
  semaforo: 'amarillo', distancia_m: 2650, consultado_at: '2026-10-18T15:00:00Z',
  ubicacion_tecnico: { lat: 18.4861, lon: -69.9312, precision: 1450, capturada_at: '2026-10-18T02:40:00Z' },
  motivos: [
    { nivel: 'amarillo', texto: 'Ubicación del teléfono poco precisa (±1.5 km).' },
    { nivel: 'amarillo', texto: 'Se envió 12 h después del trabajo: la ubicación puede no ser la del lugar.' },
    { nivel: 'amarillo', texto: 'A la hora del registro el GPS estaba a 2.7 km del teléfono del técnico.' },
    { nivel: 'verde', texto: 'El equipo está en línea.' },
  ],
  equipo: equipoPlataforma,
  posicion_comparada: { lat: 18.5, lon: -69.91, at: '2026-10-18T02:39:00Z', origen: 'historial' },
};

// PNG 2×2 válido para miniaturas de fotos simuladas.
/** PNG real (degradado) que el navegador puede decodificar: lo usa el editor de fotos. */
function pngDegradado(ancho: number, alto: number) {
  const bloque = (tipo: string, datos: Buffer) => {
    const largo = Buffer.alloc(4); largo.writeUInt32BE(datos.length);
    const cuerpo = Buffer.concat([Buffer.from(tipo, 'ascii'), datos]);
    const control = Buffer.alloc(4); control.writeUInt32BE(crc32(cuerpo));
    return Buffer.concat([largo, cuerpo, control]);
  };
  const cabecera = Buffer.alloc(13);
  cabecera.writeUInt32BE(ancho, 0); cabecera.writeUInt32BE(alto, 4); cabecera[8] = 8; cabecera[9] = 2;
  const filas = Buffer.alloc((ancho * 3 + 1) * alto);
  for (let y = 0; y < alto; y++) for (let x = 0; x < ancho; x++) {
    const i = y * (ancho * 3 + 1) + 1 + x * 3;
    filas[i] = 40 + Math.round((x / ancho) * 120); filas[i + 1] = 60 + Math.round((y / alto) * 100); filas[i + 2] = 90;
  }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), bloque('IHDR', cabecera), bloque('IDAT', deflateSync(filas)), bloque('IEND', Buffer.alloc(0))]);
}

const PNG_MUESTRA = 'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGNgYGD4z8DAwMDAwMDAAAANAAH/kFz4AAAAAElFTkSuQmCC';
const trabajosTecnico = [
  { ...trabajoCampo, coincidencias: { clientes: [], vehiculos: [], gps: null, simcard: null } },
  { ...trabajoCampo, id: 22, aprobacion: 'Rechazada', motivo_rechazo: 'El IMEI de la foto no coincide con el registrado; vuelve a enviarlo con una foto legible de la etiqueta.' },
  { ...trabajoCampo, id: 23, aprobacion: 'Aprobada', cliente_nombre: clientes[0].nombre, vehiculo_id: 7, costo_tecnico: 1200, costo_pagado_at: '2026-10-18T12:00:00Z' },
];
const costosTecnicos = [
  { instalacion_id: 23, tecnico_id: 1, tecnico_nombre: tecnicos[0].nombre, fecha_instalacion: '2026-10-17T14:00:00Z', tipo: 'Instalación',
    cliente_nombre: clientes[0].nombre, vehiculo_descripcion: 'TOYOTA HILUX DOBLE CABINA (L123456)', costo: 1200, pagado_at: null, referencia: null },
];

async function simularApi(page: Page) {
  const datos: Record<string, unknown> = {
    '/api/auth/sesion': { usuario: { ...usuarioPrueba, nombre: 'Ana Gabriela Administradora' } },
    '/api/resumen': { clientes: 1284, vehiculos: 1530, gps: 1702, simcards: 1655 },
    '/api/clientes': clientes, '/api/tecnicos': tecnicos, '/api/vehiculos': vehiculos,
    '/api/vehiculos?cliente_id=1': vehiculos.filter(v => v.cliente_id === 1),
    '/api/vehiculos?cliente_id=2': vehiculos.filter(v => v.cliente_id === 2),
    '/api/gps': gps, '/api/gps?estado=Disponible': gps.filter(g => g.estado === 'Disponible'),
    '/api/simcards': simcards, '/api/simcards?estado=Disponible': simcards.filter(s => s.estado === 'Disponible'),
    '/api/simcards/5/historial': [
      { fecha_inicio: '2026-03-01T12:00:00Z', fecha_fin: null, gps: { id: 11, imei: gps[0].imei, modelo: gps[0].modelo },
        vehiculos: [{ fecha_inicio: '2026-03-02T12:00:00Z', fecha_fin: null, vehiculo: enVehiculo7 }] },
      { fecha_inicio: '2026-01-15T12:00:00Z', fecha_fin: '2026-03-01T11:00:00Z', gps: { id: 13, imei: gps[2].imei, modelo: gps[2].modelo },
        vehiculos: [{ fecha_inicio: '2026-01-16T12:00:00Z', fecha_fin: '2026-02-28T12:00:00Z',
          vehiculo: { id: 8, marca: 'HONDA', modelo: 'CR-V', placa: null, cliente_id: 2, cliente_nombre: clientes[1].nombre, cliente_telefono: null } }] },
    ],
    '/api/aprobaciones/pendientes': { total: 12 },
    '/api/clientes/1/ficha': {
      cliente: { ...clientes[0], tipo: 'Empresa', documento: '1-01-12345-6', notas: 'Paga por transferencia los primeros cinco días de cada mes; llamar antes a la encargada de flota.' },
      vehiculos: [
        { id: 7, marca: 'TOYOTA', modelo: 'HILUX DOBLE CABINA', año: 2022, placa: 'L123456', color: 'BLANCO PERLA', tipo: 'Carro', imagenes: 3,
          gps: { id: 11, imei: gps[0].imei, modelo: gps[0].modelo, estado: 'Instalado', fecha_vencimiento: '2026-01-10' },
          simcard: { id: 5, numero: '89010260000000000005', estado: 'Asignada', fecha_vencimiento: '2099-09-09' },
          ultimo_trabajo: { fecha: '2026-10-18T16:30:00Z', tipo: 'Reinstalación con cambio de vehículo', tecnico_nombre: tecnicos[0].nombre } },
        { id: 9, marca: 'MERCEDES-BENZ', modelo: 'SPRINTER 516 CDI CARGA EXTENDIDA', año: 2019, placa: 'EL098765', color: 'GRIS GRAFITO METALIZADO', tipo: 'Camión', imagenes: 0,
          gps: null, simcard: null, ultimo_trabajo: null },
      ],
    },
    '/api/gps/11/historial': {
      vehiculos: [
        { fecha_inicio: '2026-03-02T12:00:00Z', fecha_fin: null, vehiculo: enVehiculo7 },
        { fecha_inicio: '2025-06-01T12:00:00Z', fecha_fin: '2026-02-28T12:00:00Z',
          vehiculo: { id: 8, marca: 'HONDA', modelo: 'CR-V', placa: null, cliente_id: 2, cliente_nombre: clientes[1].nombre, cliente_telefono: null } },
      ],
      simcards: [{ fecha_inicio: '2026-03-01T12:00:00Z', fecha_fin: null, simcard: { id: 5, numero: '8091802704' } }],
      instalaciones: [{ id: 1, fecha: '2026-03-02T12:00:00Z', tipo: 'Reinstalación con cambio de vehículo', estado: 'Completado', tecnico_nombre: tecnicos[0].nombre, cliente_nombre: clientes[0].nombre }],
    },
    '/api/instalaciones': instalaciones,
    '/api/instalaciones/resumen': { total: 519, por_tipo: [{ tipo_servicio_id: 1, nombre: 'Instalación', total: 399 }, { tipo_servicio_id: 2, nombre: 'Venta', total: 66 }, { tipo_servicio_id: 3, nombre: 'Mantenimiento', total: 20 }],
      por_tecnico: [{ tecnico_id: 1, nombre: tecnicos[0].nombre, total: 275 }, { tecnico_id: 5, nombre: 'Francis', total: 66 }, { tecnico_id: null, nombre: 'Sin técnico', total: 63 }, { tecnico_id: 2, nombre: 'Gabo Chamo', total: 22 }] },
    '/api/usuarios': usuarios,
    '/api/tipos-servicio?activos=1': [{ id: 1, nombre: 'Instalación', activo: true }, { id: 3, nombre: 'Mantenimiento', activo: true }],
    '/api/tipos-servicio': [{ id: 1, nombre: 'Instalación', activo: true }, { id: 3, nombre: 'Mantenimiento', activo: true }, { id: 4, nombre: 'Cambio de equipo', activo: true }],
    '/api/planes': planes,
    '/api/instalaciones/clientes': clientes.map((c, i) => ({ id: c.id, nombre: c.nombre, total: 120 - i })),
    '/api/campo/panel': { instalaciones: 1284, pendientes_aprobacion: 3, gps_asignados: 1190, pagado: 1539999.5, pendiente_pago: 55200, instalaciones_mes: 27 },
    // Más de 20 filas para que se vea el paginado.
    '/api/vencimientos?dias=30': [...vencimientos, ...Array.from({ length: 22 }, (_, i) => ({ tipo: 'simcard', id: 100 + i,
      identificador: `80955500${String(i).padStart(2, '0')}`, fecha: '2026-11-30', dias_restantes: 12,
      vehiculo: { id: 7, descripcion: 'TOYOTA HILUX DOBLE CABINA (L123456)', cliente_nombre: clientes[0].nombre } }))],
    '/api/importaciones': [importacion],
    '/api/aprobaciones': [trabajoCampo],
    '/api/aprobaciones/21/comprobar': comprobacion,
    '/api/gps/estados': { consultado_at: '2026-10-18T15:00:00Z', estados: {
      [gps[0].imei]: { en_linea: true, ultima_senal_at: new Date().toISOString() },
      [gps[1].imei]: { en_linea: false, ultima_senal_at: new Date(Date.now() - 5 * 3_600_000).toISOString() },
      [gps[2].imei]: { en_linea: false, ultima_senal_at: new Date(Date.now() - 89 * 86_400_000).toISOString() },
    } },
    '/api/vehiculos/7/ubicacion': { vehiculo_id: 7, imei: gps[0].imei, equipo: equipoPlataforma, consultado_at: '2026-10-18T15:00:00Z' },
    '/api/fotos?vehiculo_id=7': [1, 2, 3].map(id => ({ id, url: `data:image/png;base64,${PNG_MUESTRA}`, created_at: '', propia: true, autor: tecnicos[0].nombre, trabajo_id: null })),
    [`/api/publico/ubicacion/${TOKEN_ENLACE}`]: {
      vehiculo: { marca: 'TOYOTA', modelo: 'HILUX DOBLE CABINA 4X4 EDICIÓN ESPECIAL', año: 2022, color: 'BLANCO PERLA METALIZADO', placa: 'L123456', chasis: 'MR0FB8CD3N0123456', tipo: 'Carro' },
      posicion: { lat: 18.4861, lon: -69.9312, velocidad: 87, en_linea: true, ultima_posicion_at: '2026-10-18T14:58:30Z' },
      aviso: null, fotos: [1, 2, 3, 4].map(() => `data:image/png;base64,${PNG_MUESTRA}`),
      expira_at: '2026-10-19T14:00:00Z', consultado_at: '2026-10-18T15:00:00Z',
    },
    '/api/fotos/trabajo/21': [1, 2, 3].map(id => ({ id, url: `data:image/png;base64,${PNG_MUESTRA}`, created_at: '', propia: true, autor: tecnicos[0].nombre, trabajo_id: 21 })),
    '/api/costos-tecnicos/resumen': [{ tecnico_id: 1, tecnico_nombre: tecnicos[0].nombre, trabajos: 128, total: 153600, pagado: 98400, pendiente: 55200 }],
    '/api/costos-tecnicos?estado=pendientes': costosTecnicos,
    '/api/importaciones/7/filas?filtro=problemas': filasImportacion,
    '/api/buscar?q=car': [
      { tipo: 'cliente', id: 1, etiqueta: clientes[0].nombre },
      { tipo: 'vehiculo', id: 7, etiqueta: 'TOYOTA HILUX DOBLE CABINA (L123456)' },
    ],
  };
  await page.route('**/api/**', route => {
    const url = new URL(route.request().url());
    // Instalaciones con filtros (periodo, cliente…): mismos datos que sin filtrar.
    const sinFiltros = url.pathname.startsWith('/api/instalaciones') ? datos[url.pathname] : undefined;
    return route.fulfill({ json: datos[url.pathname + url.search] ?? sinFiltros ?? [] });
  });
  await page.route('**/api/vehiculos/7/enlaces', route => (route.request().method() === 'POST'
    ? route.fulfill({ status: 201, json: { ...enlacesVehiculo[0], id: 4, token: TOKEN_ENLACE } })
    : route.fulfill({ json: enlacesVehiculo })));
  await page.route('**/api/publico/ubicacion/caducado-0000000000000000000000', route => route.fulfill({ status: 404, json: { error: 'Enlace caducado o inválido' } }));
  // El mapa incrustado (OpenStreetMap) se sustituye por un recuadro: las capturas no dependen de red externa.
  await page.route('https://www.openstreetmap.org/**', route => route.fulfill({
    contentType: 'text/html', body: '<body style="margin:0;background:#dbeafe;font:14px sans-serif;display:grid;place-items:center;height:100vh">Mapa</body>',
  }));
}

for (const tamano of TAMANOS) {
  test.describe(`capturas ${tamano.nombre}`, () => {
    test.use({ viewport: { width: tamano.width, height: tamano.height }, isMobile: tamano.isMobile, hasTouch: tamano.isMobile });

    test(`pantallas en ${tamano.nombre} (${tamano.width}x${tamano.height})`, async ({ page, context }) => {
      // Recorre todas las pantallas, paneles y modales: necesita más que los 30 s por defecto.
      test.setTimeout(180_000);
      const carpeta = `capturas/${tamano.nombre}`;
      mkdirSync(carpeta, { recursive: true });
      const errores: string[] = [];
      page.on('pageerror', error => errores.push(error.message));
      await prepararAislamiento(page);

      // Falla suave: registra el desborde y sigue capturando el resto de pantallas.
      const capturar = async (nombre: string) => {
        await page.waitForLoadState('networkidle');
        await page.screenshot({ path: `${carpeta}/${nombre}.png`, fullPage: true });
        const desborde = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        expect.soft(desborde, `${nombre}: desborde horizontal de ${desborde}px en ${tamano.nombre}`).toBeLessThanOrEqual(0);
        // Texto que sobresale de un contenedor con overflow oculto: no desborda la página, pero se corta.
        const recortados = await page.evaluate(() => {
          const resultado: string[] = [];
          for (const elemento of document.querySelectorAll<HTMLElement>('body *:not(input):not(textarea):not(select):not(svg *)')) {
            const texto = [...elemento.childNodes].filter(n => n.nodeType === Node.TEXT_NODE).map(n => n.textContent ?? '').join('').trim();
            if (!texto || getComputedStyle(elemento).textOverflow === 'ellipsis') continue;
            const caja = elemento.getBoundingClientRect();
            if (!caja.width || !caja.height) continue;
            // Un elemento fijo (p. ej. el tooltip del menú) escapa del overflow de sus ancestros.
            if (getComputedStyle(elemento).position === 'fixed') continue;
            for (let padre = elemento.parentElement; padre && padre !== document.body; padre = padre.parentElement) {
              const estilo = getComputedStyle(padre);
              if (!/hidden|clip/.test(estilo.overflowX)) {
                // Un ancestro fijo (panel, modal) no lo recortan los contenedores de más arriba.
                if (estilo.position === 'fixed') break;
                continue;
              }
              const limite = padre.getBoundingClientRect();
              if (caja.right > limite.right + 1 || caja.left < limite.left - 1) resultado.push(texto.slice(0, 50));
              break;
            }
          }
          return resultado;
        });
        expect.soft(recortados, `${nombre}: texto recortado en ${tamano.nombre}`).toEqual([]);
        // Contenido que sobresale visiblemente de su tarjeta (sin overflow oculto no se recorta, pero se sale).
        const desbordados = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.stat-card, .entity-card, .vehicle-card, .cuenta-totales > div')]
          .filter(tarjeta => tarjeta.scrollWidth > tarjeta.clientWidth + 1)
          .map(tarjeta => (tarjeta.textContent ?? '').trim().slice(0, 50)));
        expect.soft(desbordados, `${nombre}: contenido fuera de su tarjeta en ${tamano.nombre}`).toEqual([]);
      };

      // Login y verificación por OTP (sin sesión).
      await page.route('**/api/auth/login', route => route.fulfill({
        status: 202, json: { estado: 'verificacion_requerida', desafio: 'd'.repeat(43), correo: 'an•••@magna.com.do', reintentarEn: 60 },
      }));
      await page.goto('/login');
      await capturar('01-login');
      await page.getByLabel('Usuario o correo').fill('ana@magna.com.do');
      await page.getByLabel('Contraseña', { exact: true }).fill('clave-segura-1');
      await page.getByRole('button', { name: 'Entrar' }).click();
      await expect(page.getByRole('heading', { name: 'Verifica tu correo' })).toBeVisible();
      await capturar('02-verificar-correo');

      // Recuperación de acceso: por código al correo y por cédula (contraseña temporal).
      await page.route('**/api/auth/recuperar', route => route.fulfill({
        status: 202, json: { desafio: 'd'.repeat(43), correo: 'an•••••••••••••••••••@magna.com.do', reintentarEn: 60 },
      }));
      await page.route('**/api/auth/recuperar/cedula', route => route.fulfill({ json: { contrasena_temporal: 'k7Pm-x3Qa-Z9tR' } }));
      await page.goto('/login');
      await page.getByRole('button', { name: '¿Olvidaste tu contraseña?' }).click();
      await expect(page.getByRole('heading', { name: 'Recuperar acceso' })).toBeVisible();
      await capturar('24-recuperar-correo');
      await page.getByLabel('Correo de tu cuenta').fill('ana.gabriela.administradora@magna.com.do');
      await page.getByRole('button', { name: 'Enviar código' }).click();
      await expect(page.getByLabel('Código de 6 dígitos')).toBeVisible();
      await capturar('25-recuperar-codigo');
      await page.getByRole('button', { name: /Sin correo/ }).click();
      await page.getByLabel('Usuario', { exact: true }).fill('francisco.hernandez');
      await page.getByLabel('Cédula').fill('001-1234567-8');
      await page.getByRole('button', { name: 'Validar cédula' }).click();
      await expect(page.getByLabel('Contraseña temporal', { exact: true })).toBeVisible();
      await capturar('26-recuperar-cedula');

      // Portal con sesión y datos simulados.
      await context.addCookies([{ name: 'easyway_sesion', value: 'token-capturas', url: 'http://127.0.0.1:3100', httpOnly: true, sameSite: 'Lax' }]);
      await simularApi(page);
      const pantallas = [
        ['03-dashboard', '/', 'Dashboard'], ['04-clientes', '/clients', 'Clientes'], ['05-tecnicos', '/technicians', 'Técnicos'],
        ['06-vehiculos', '/vehicles', 'Vehículos'], ['07-gps', '/gps', 'GPS'], ['08-simcards', '/simcards', 'Simcards'],
        ['09-instalaciones', '/installations', 'Instalaciones'], ['14-usuarios', '/users', 'Usuarios'],
        ['19-vencimientos', '/expirations', 'Vencimientos'],
        ['23-costos-tecnicos', '/technician-costs', 'Costos de técnicos'],
      ] as const;
      for (const [nombre, ruta, titulo] of pantallas) {
        await page.goto(ruta);
        await expect(page.getByRole('heading', { name: titulo, exact: true })).toBeVisible();
        await capturar(nombre);
      }

      // Menú lateral del admin contraído (iconos y separadores de sección): cabe sin desplazarse y el tooltip sale junto al icono.
      const menu = page.locator('.sidebar');
      const alternar = page.getByRole('button', { name: /(Ampliar|Contraer) menú/ });
      if (await alternar.getAttribute('aria-expanded') === 'true') await alternar.click();
      await expect(page.getByRole('button', { name: 'Ampliar menú' })).toBeVisible();
      expect(await menu.evaluate(el => el.scrollHeight - el.clientHeight), `menú lateral con scroll en ${tamano.nombre}`).toBeLessThanOrEqual(0);
      const ultimo = page.getByRole('link', { name: 'Usuarios' });
      await ultimo.hover();
      const [icono, globo] = await Promise.all([ultimo.boundingBox(), ultimo.locator('.tooltip').boundingBox()]);
      expect(Math.abs(icono!.y + icono!.height / 2 - (globo!.y + globo!.height / 2))).toBeLessThanOrEqual(2);
      await capturar('03b-menu-tooltip');
      // Ampliado: nombres y secciones (en el teléfono se abre encima del contenido).
      await page.getByRole('button', { name: 'Ampliar menú' }).click();
      await expect(page.getByText('Vencimientos y pagos')).toBeVisible();
      if (tamano.nombre !== 'movil') expect(await menu.evaluate(el => el.scrollHeight - el.clientHeight), `menú ampliado con scroll en ${tamano.nombre}`).toBeLessThanOrEqual(0);
      await capturar('03c-menu-ampliado');
      await page.getByRole('button', { name: 'Contraer menú' }).click();

      // Paneles y modales.
      await page.goto('/vehicles');
      await page.getByRole('button', { name: /Agregar/ }).click();
      await expect(page.getByText('Nuevo Vehículo')).toBeVisible();
      await capturar('10-formulario-vehiculo');

      // Ubicación en vivo, fotos y enlace para la policía.
      await page.goto('/vehicles');
      await page.getByRole('button', { name: 'Ubicación y fotos' }).first().click();
      await expect(page.getByRole('region', { name: 'Ubicación actual' }).getByText('En línea')).toBeVisible();
      await expect.poll(() => page.locator('.drawer-content img').count()).toBe(3);
      await capturar('10b-ubicacion-vehiculo');
      await page.getByLabel('Motivo').fill('Robo reportado por el cliente · denuncia 2026-118842');
      await page.getByRole('button', { name: 'Crear enlace' }).click();
      await expect(page.getByText('Enlace listo.')).toBeVisible();
      await page.getByText('Enlace listo.').scrollIntoViewIfNeeded();
      await capturar('10c-enlace-compartido');

      await page.goto(`/u/${TOKEN_ENLACE}`);
      await expect(page.getByRole('heading', { name: 'Ubicación del vehículo' })).toBeVisible();
      await expect.poll(() => page.locator('.compartida-fotos img').count()).toBe(4);
      await capturar('28-ubicacion-compartida');
      await page.goto('/u/caducado-0000000000000000000000');
      await expect(page.getByRole('heading', { name: 'Enlace no disponible' })).toBeVisible();
      await capturar('28b-enlace-caducado');

      await page.goto('/installations');
      await page.getByRole('button', { name: 'Editar instalación' }).first().click();
      await expect(page.getByText('Editar Instalación')).toBeVisible();
      await capturar('11-formulario-instalacion');

      await page.goto('/simcards');
      await page.getByRole('button', { name: 'Ver historial' }).first().click();
      await expect(page.getByText('Historial de 8091802704')).toBeVisible();
      await expect(page.getByText('Lo tiene ahora')).toBeVisible();
      await capturar('12-historial-simcard');

      // Filtros de Simcards: vencen en un mes concreto, con el contador.
      await page.goto('/simcards');
      await page.getByRole('combobox', { name: /^Vencimiento/ }).selectOption('mes');
      await page.getByLabel('Mes de vencimiento').fill('2027-01');
      await expect(page.getByText('1 de 3 simcards')).toBeVisible();
      await capturar('08b-filtros-simcards');

      await page.goto('/gps');
      await page.getByRole('button', { name: 'Ver historial' }).first().click();
      await expect(page.getByText('Historial del GPS 863829070755440')).toBeVisible();
      await expect(page.getByText(/Reinstalación con cambio de vehículo/)).toBeVisible();
      await capturar('07b-historial-gps');

      await page.goto('/users');
      await page.getByRole('button', { name: /Agregar/ }).click();
      await expect(page.getByText('Nueva cuenta')).toBeVisible();
      await capturar('15-formulario-usuario');

      // Ficha del cliente: se abre por enlace (desde GPS, Simcards o Vehículos).
      await page.goto('/clients?cliente=1');
      await expect(page.getByRole('dialog', { name: `Ficha de ${clientes[0].nombre}` })).toBeVisible();
      await expect(page.getByText('Resumen del cliente', { exact: false }).or(page.getByLabel('Resumen del cliente'))).toBeVisible();
      await capturar('04b-ficha-cliente');

      await page.goto('/import');
      await page.getByRole('button', { name: /copia revisada/ }).click();
      await expect(page.getByRole('button', { name: 'Confirmar importación' })).toBeVisible();
      await capturar('20-importar');

      await page.goto('/approvals');
      await page.getByRole('button', { name: /Instalación ·/ }).click();
      await expect(page.getByLabel('Costo del técnico (RD$) *')).toBeVisible();
      await capturar('22-aprobacion');
      await page.getByRole('button', { name: 'Comprobar en WhatsGPS' }).click();
      await expect(page.getByText('Revisar antes de aprobar')).toBeVisible();
      await page.getByText('Revisar antes de aprobar').scrollIntoViewIfNeeded();
      await capturar('22b-aprobacion-whatsgps');

      // Vencimientos: filtro por cliente y edición de fecha en modal.
      await page.goto('/expirations');
      await page.locator('.paginacion').scrollIntoViewIfNeeded();
      await expect(page.getByText('1–20 de 25 · Página 1 de 2')).toBeVisible();
      await capturar('19c-paginacion');
      await page.getByLabel('Filtrar por cliente').fill('transporte');
      await page.getByRole('button', { name: `Cambiar vencimiento de ${gps[0].imei}` }).click();
      await expect(page.getByLabel('Nueva fecha de vencimiento *')).toBeVisible();
      await capturar('19b-editar-vencimiento');

      // Costos de técnicos: editar el monto en modal.
      await page.goto('/technician-costs');
      await page.getByRole('button', { name: 'Editar costo del trabajo 23' }).click();
      await expect(page.getByLabel('Nuevo costo (RD$) *')).toBeVisible();
      await capturar('23b-editar-costo');

      await page.goto('/');
      await page.locator('.global-search').click();
      await page.getByPlaceholder('Buscar clientes, vehículos o GPS...').fill('car');
      await expect(page.getByText('TOYOTA HILUX DOBLE CABINA (L123456)')).toBeVisible();
      await capturar('13-busqueda-global');

      await page.route('**/api/auth/sesion', route => route.fulfill({ json: { usuario: { ...usuarioPrueba, nombre: tecnicos[0].nombre, rol: 'tecnico', tecnico_id: 1 } } }));
      await page.route('**/api/campo/trabajos', route => route.fulfill({ json: trabajosTecnico }));
      await page.route('**/api/campo/costos', route => route.fulfill({ json: { tecnico_id: 1, tecnico_nombre: tecnicos[0].nombre, trabajos: 128, total: 153600, pagado: 98400, pendiente: 55200 } }));
      // Inicio del técnico: su resumen y el menú (lateral en PC, inferior en el teléfono).
      await page.goto('/');
      await expect(page.getByText('Instalaciones totales')).toBeVisible();
      await capturar('21j-inicio-tecnico');
      await page.goto('/field');
      await expect(page.getByRole('heading', { name: 'Trabajo de campo' })).toBeVisible();
      await capturar('21-trabajo-campo');
      // Instrucciones para instalar la PWA (sin diálogo nativo en el navegador de pruebas).
      await page.getByRole('button', { name: /Descargar app/ }).click();
      await expect(page.getByText('Instalar la app')).toBeVisible();
      await expect.poll(() => page.locator('.instalar-ayuda img').evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
      await capturar('21d-instalar-app');
      await page.goto('/field');
      await expect(page.getByRole('heading', { name: 'Trabajo de campo' })).toBeVisible();
      await page.getByRole('button', { name: /Nuevo trabajo/ }).click();
      await page.getByRole('button', { name: 'Es un cliente nuevo' }).click();
      await capturar('21b-nuevo-trabajo');
      // El botón de enviar queda fijo al pie del panel: visible sin desplazar el formulario.
      await expect(page.getByRole('button', { name: 'Enviar trabajo' })).toBeInViewport({ ratio: 1 });
      const png = Buffer.from(PNG_MUESTRA, 'base64');
      await page.getByTestId('adjuntar-trabajo').setInputFiles([1, 2, 3, 4].map(n => ({ name: `foto-del-tablero-y-del-equipo-${n}.png`, mimeType: 'image/png', buffer: n === 1 ? pngDegradado(800, 600) : png })));
      await expect(page.getByText('Fotos — 4/10')).toBeVisible();
      await page.getByText('Fotos — 4/10').scrollIntoViewIfNeeded();
      await capturar('21c-nuevo-trabajo-fotos');
      // Editor de la foto: una flecha y un círculo en amarillo.
      await page.getByRole('button', { name: 'Editar foto 1' }).click();
      const lienzo = page.locator('.editor-lienzo');
      await expect(lienzo).toBeVisible();
      await page.getByRole('radio', { name: 'Amarillo' }).click();
      await page.getByRole('radio', { name: 'Flecha' }).click();
      const caja = (await lienzo.boundingBox())!;
      await page.mouse.move(caja.x + caja.width * 0.15, caja.y + caja.height * 0.8);
      await page.mouse.down();
      await page.mouse.move(caja.x + caja.width * 0.45, caja.y + caja.height * 0.45, { steps: 5 });
      await page.mouse.up();
      await page.getByRole('radio', { name: 'Círculo' }).click();
      await page.mouse.move(caja.x + caja.width * 0.5, caja.y + caja.height * 0.2);
      await page.mouse.down();
      await page.mouse.move(caja.x + caja.width * 0.85, caja.y + caja.height * 0.5, { steps: 5 });
      await page.mouse.up();
      await expect(page.getByRole('button', { name: 'Deshacer' })).toBeEnabled();
      await capturar('21m-editor-foto');
      await page.getByRole('button', { name: 'Listo' }).click();
      await expect(page.getByRole('dialog', { name: 'Editar foto' })).toHaveCount(0);
      // Aviso de ubicación del teléfono (Playwright concede la geolocalización con un punto fijo).
      await expect(page.getByText(/Ubicación lista/)).toBeVisible();
      await page.getByText(/Ubicación lista/).scrollIntoViewIfNeeded();
      await capturar('21i-ubicacion-tecnico');
      // Escáner del IMEI: la cámara falsa de Chromium no lee códigos; se ve el visor con la guía.
      await page.getByRole('button', { name: 'Escanear IMEI con la cámara' }).click();
      await expect(page.getByRole('dialog', { name: 'Escanear IMEI' })).toBeVisible();
      await capturar('21k-escaner-imei');
      await page.getByRole('button', { name: 'Escribir a mano' }).click();
      await expect(page.getByRole('button', { name: 'Enviar trabajo' })).toBeInViewport({ ratio: 1 });
      // Vehículo ya registrado: IMEI y SIM salen de él y quedan bloqueados en una Instalación.
      await page.route('**/api/campo/clientes?q=*', route => route.fulfill({ json: [{ id: 1, nombre: clientes[0].nombre }] }));
      await page.route('**/api/campo/vehiculos?cliente_id=1', route => route.fulfill({ json: [
        { id: 7, descripcion: 'TOYOTA HILUX DOBLE CABINA (L123456)', placa: 'L123456', tipo: 'Carro', imei: gps[0].imei, sim: '89010260000000000005' },
      ] }));
      await page.goto('/field');
      await page.getByRole('button', { name: /Nuevo trabajo/ }).click();
      await page.getByLabel('Cliente *').fill('Transporte');
      await page.getByRole('option', { name: clientes[0].nombre }).click();
      await page.getByRole('combobox', { name: 'Vehículo *' }).selectOption('7');
      await expect(page.locator('#campo-imei')).toHaveValue(gps[0].imei);
      await page.locator('#campo-imei').scrollIntoViewIfNeeded();
      await capturar('21n-vehiculo-registrado');
      // Fotos de un trabajo pendiente desde "Mis trabajos".
      await page.goto('/field');
      await page.getByRole('button', { name: 'Fotos (3)' }).first().click();
      await expect(page.getByRole('heading', { name: 'Fotos del trabajo' })).toBeVisible();
      await expect.poll(() => page.locator('.drawer-content img').count()).toBe(3);
      await capturar('21g-fotos-trabajo');
      // Cola sin conexión: borradores guardados en IndexedDB; el envío falla por falta de red y siguen en cola.
      await page.route('**/api/campo/trabajos', route => (route.request().method() === 'POST' ? route.abort('internetdisconnected') : route.fulfill({ json: trabajosTecnico })));
      await page.route('**/api/fotos/trabajo/**', route => route.abort('internetdisconnected'));
      await page.evaluate(async ({ cliente, vehiculo }) => {
        const bd = await new Promise<IDBDatabase>((resolver, rechazar) => {
          const peticion = indexedDB.open('easyway-campo', 1);
          peticion.onupgradeneeded = () => peticion.result.createObjectStore('borradores', { keyPath: 'clave' });
          peticion.onsuccess = () => resolver(peticion.result);
          peticion.onerror = () => rechazar(peticion.error);
        });
        const foto = { nombre: 'tablero.jpg', tipo: 'image/jpeg', datos: new ArrayBuffer(8) };
        const base = (n: number) => ({
          clave: `0000000${n}-0000-4000-8000-000000000000`, usuario_id: 1, creado: `2026-10-18T1${n}:00:00Z`, trabajo_id: null, fotos_fallidas: 0, error: null as string | null,
          cuerpo: {}, fotos: [foto, foto, foto], resumen: { tipo: 'Reinstalación con cambio de equipo', cliente: `${cliente} · nuevo`, vehiculo, imei: '863829070000001', fecha: '2026-10-18T14:00:00Z' },
        });
        const tx = bd.transaction('borradores', 'readwrite');
        tx.objectStore('borradores').put(base(1));
        tx.objectStore('borradores').put({ ...base(2), trabajo_id: 99, fotos: [foto] });
        tx.objectStore('borradores').put({ ...base(3), error: 'El vehículo elegido no pertenece a ese cliente; revisa el cliente y vuelve a registrar el trabajo.' });
        await new Promise(resolver => { tx.oncomplete = resolver; });
        bd.close();
      }, { cliente: clientes[0].nombre, vehiculo: 'TOYOTA HILUX DOBLE CABINA 4X4 (L123456) · nuevo' });
      await page.goto('/field');
      await expect(page.getByText('Sin enviar · se enviará al volver la señal')).toBeVisible();
      await capturar('21f-trabajos-sin-enviar');
      await page.evaluate(() => new Promise(resolver => { indexedDB.deleteDatabase('easyway-campo').onsuccess = resolver; }));
      await page.goto('/installations');
      await expect(page.getByRole('heading', { name: 'Mis instalaciones' })).toBeVisible();
      await capturar('21e-mis-instalaciones');
      await page.getByLabel('Periodo').selectOption('mes_puntual');
      await page.getByLabel('Cliente').selectOption(String(clientes[0].id));
      await expect(page.getByLabel('Mes', { exact: true })).toBeVisible();
      await capturar('21l-filtros-tecnico');
      await page.getByRole('button', { name: 'Actualizar avance' }).first().click();
      await expect(page.getByRole('button', { name: 'Guardar avance' })).toBeInViewport({ ratio: 1 });
      await capturar('21h-actualizar-avance');

      // Contraseña temporal: el portal pide cambiarla antes de mostrar nada.
      await page.route('**/api/auth/sesion', route => route.fulfill({
        json: { usuario: { ...usuarioPrueba, nombre: 'Francisco Javier Hernández de la Cruz', rol: 'tecnico', tecnico_id: 3, debe_cambiar_contrasena: true } },
      }));
      await page.goto('/field');
      await expect(page.getByRole('heading', { name: 'Crea tu contraseña' })).toBeVisible();
      await capturar('27-cambiar-contrasena');

      expect(errores).toEqual([]);
    });
  });
}
