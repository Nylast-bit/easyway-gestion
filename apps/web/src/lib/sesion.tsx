'use client';

import { createContext, useContext } from 'react';
import type { UsuarioSesion } from '@easyway/shared';

// Usuario de la sesión actual, cargado por MainLayout. null mientras se comprueba.
export const ContextoSesion = createContext<UsuarioSesion | null>(null);

export const useSesion = () => useContext(ContextoSesion);

// Rutas visibles para un técnico (inicio con su resumen, sus instalaciones y registrar trabajo); el resto es de administración.
export const RUTAS_TECNICO = ['/', '/installations', '/field'];

// Aprobaciones lo emite al aprobar o rechazar un trabajo: el menú actualiza el contador de pendientes.
export const EVENTO_APROBACIONES = 'easyway:aprobaciones';
