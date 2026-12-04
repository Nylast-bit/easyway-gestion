import React, { useState } from 'react';
import { ScanBarcode } from 'lucide-react';
import EscanerCodigo from './EscanerCodigo';

interface Props {
  id: string;
  value: string;
  onChange: (valor: string) => void;
  required?: boolean;
  name?: string;
  /** Solo lectura (IMEI del vehículo que este tipo de servicio no permite cambiar): sin botón de cámara. */
  bloqueado?: boolean;
}

// Campo de IMEI con botón de cámara: escanea el código de barras de la etiqueta del equipo y rellena el número.
const CampoImei: React.FC<Props> = ({ id, value, onChange, required, name, bloqueado }) => {
  const [escaneando, setEscaneando] = useState(false);
  return (
    <div className="campo-escaneable">
      <input id={id} name={name} className="form-input" inputMode="numeric" maxLength={20} required={required} autoComplete="off"
        readOnly={bloqueado} aria-readonly={bloqueado || undefined}
        value={value} onChange={e => onChange(e.target.value.replace(/[^\d\s]/g, ''))} />
      {!bloqueado && <button type="button" className="boton-escanear" aria-label="Escanear IMEI con la cámara" title="Escanear con la cámara" onClick={() => setEscaneando(true)}>
        <ScanBarcode size={22} />
      </button>}
      {escaneando && <EscanerCodigo onLeido={imei => { onChange(imei); setEscaneando(false); }} onCerrar={() => setEscaneando(false)} />}
    </div>
  );
};

export default CampoImei;
