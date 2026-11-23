import { useEffect, useState } from 'react';
import type { EstadoGpsPlataforma, EstadosGps } from '@easyway/shared';
import { solicitarApi } from './api';

export type MapaEstados = Record<string, EstadoGpsPlataforma>;

// Una sola consulta para todas las tarjetas, compartida un minuto entre pantallas (Vehículos, GPS, Simcards).
let memoria: { hasta: number; promesa: Promise<MapaEstados | null> } | null = null;

export function cargarEstadosGps(): Promise<MapaEstados | null> {
  if (memoria && memoria.hasta > Date.now()) return memoria.promesa;
  // Sin WhatsGPS configurado (503) o con error, las tarjetas simplemente no muestran el estado.
  const promesa = solicitarApi<EstadosGps>('/gps/estados')
    .then(r => (r && typeof r.estados === 'object' && !Array.isArray(r.estados) ? r.estados : null))
    .catch(() => null);
  memoria = { hasta: Date.now() + 60_000, promesa };
  return promesa;
}

/** undefined mientras carga; null si no hay estados disponibles. */
export function useEstadosGps() {
  const [estados, setEstados] = useState<MapaEstados | null | undefined>(undefined);
  useEffect(() => {
    let vigente = true;
    void cargarEstadosGps().then(r => { if (vigente) setEstados(r); });
    return () => { vigente = false; };
  }, []);
  return estados;
}

export function olvidarEstadosGps() { memoria = null; }
