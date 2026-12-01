'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Users, Wrench, Car, Satellite, Cpu, ClipboardList, LayoutDashboard, Search, LogOut, UserCog, CalendarClock, FileUp, Smartphone, ClipboardCheck, HandCoins, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import toast from 'react-hot-toast';
import type { UsuarioSesion } from '@easyway/shared';
import GlobalSearch from '../components/GlobalSearch';
import BotonInstalar from '../components/BotonInstalar';
import CambiarContrasena from '../components/CambiarContrasena';
import { ErrorApi, solicitarApi } from '../lib/api';
import { ContextoSesion, EVENTO_APROBACIONES, RUTAS_TECNICO } from '../lib/sesion';
import { listarBorradores, useEnvioAutomatico, vaciarCola } from '../lib/colaCampo';

// Menú del admin por secciones; el técnico solo ve las rutas de RUTAS_TECNICO.
const navItems = [
  { to: '/', icon: LayoutDashboard, label: 'Dashboard', seccion: '' },
  { to: '/clients', icon: Users, label: 'Clientes', seccion: 'Negocio' },
  { to: '/vehicles', icon: Car, label: 'Vehículos', seccion: 'Negocio' },
  { to: '/gps', icon: Satellite, label: 'GPS', seccion: 'Negocio' },
  { to: '/simcards', icon: Cpu, label: 'Simcards', seccion: 'Negocio' },
  { to: '/technicians', icon: Wrench, label: 'Técnicos', seccion: 'Técnicos' },
  { to: '/installations', icon: ClipboardList, label: 'Instalaciones', seccion: 'Técnicos' },
  { to: '/approvals', icon: ClipboardCheck, label: 'Aprobaciones', seccion: 'Técnicos' },
  { to: '/field', icon: Smartphone, label: 'Trabajo de campo', seccion: 'Técnicos' },
  { to: '/expirations', icon: CalendarClock, label: 'Vencimientos', seccion: 'Vencimientos y pagos' },
  { to: '/technician-costs', icon: HandCoins, label: 'Pagos a técnicos', seccion: 'Vencimientos y pagos' },
  { to: '/users', icon: UserCog, label: 'Usuarios', seccion: 'Sistema' },
  { to: '/import', icon: FileUp, label: 'Importar Excel', seccion: 'Sistema' },
];

type ElementoMenu = (typeof navItems)[number];

/** Agrupa los elementos por sección conservando el orden. */
const agrupar = (elementos: ElementoMenu[]) => elementos.reduce<{ titulo: string; elementos: ElementoMenu[] }[]>((grupos, item) => {
  const ultimo = grupos[grupos.length - 1];
  if (ultimo && ultimo.titulo === item.seccion) ultimo.elementos.push(item);
  else grupos.push({ titulo: item.seccion, elementos: [item] });
  return grupos;
}, []);

const CLAVE_MENU = 'easyway-menu-ampliado';
const esTelefono = () => typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 768px)').matches;

const nombresTecnico: Record<string, string> = { '/': 'Inicio', '/installations': 'Instalaciones', '/field': 'Registrar' };

// El menú puede desplazarse en pantallas bajas: el tooltip es `fixed` (no lo recorta el scroll del menú)
// y toma la altura real del icono al pasar el ratón o enfocarlo con el teclado.
const fijarTooltip = (e: React.SyntheticEvent<HTMLElement>) => {
  const caja = e.currentTarget.getBoundingClientRect();
  e.currentTarget.style.setProperty('--tooltip-y', `${caja.top + caja.height / 2}px`);
};

const MainLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const pathname = usePathname();
  const router = useRouter();
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [usuario, setUsuario] = useState<UsuarioSesion | null>(null);
  // Menú ampliado (iconos con nombre y secciones). Se recuerda en el navegador; en el teléfono se abre encima y se cierra al navegar.
  const [ampliado, setAmpliado] = useState(false);
  useEffect(() => {
    let guardado: string | null = null;
    try { guardado = localStorage.getItem(CLAVE_MENU); } catch { /* sin almacenamiento */ }
    setAmpliado(!esTelefono() && (guardado === null ? window.innerWidth >= 1280 : guardado === '1'));
  }, []);
  const alternarMenu = () => setAmpliado(actual => {
    if (!esTelefono()) { try { localStorage.setItem(CLAVE_MENU, actual ? '0' : '1'); } catch { /* sin almacenamiento */ } }
    return !actual;
  });
  useEffect(() => { if (esTelefono()) setAmpliado(false); }, [pathname]);

  // Trabajos por aprobar (numerito amarillo en Aprobaciones): al entrar, al cambiar de pantalla, cada minuto
  // y cuando Aprobaciones avisa de que aprobó o rechazó uno.
  const [pendientes, setPendientes] = useState(0);
  const esAdmin = usuario?.rol === 'admin';
  useEffect(() => {
    if (!esAdmin) return;
    let vigente = true;
    const contar = () => solicitarApi<{ total: number }>('/aprobaciones/pendientes')
      .then(r => { if (vigente) setPendientes(Number(r?.total) || 0); }).catch(() => undefined);
    void contar();
    const reloj = setInterval(contar, 60_000);
    window.addEventListener(EVENTO_APROBACIONES, contar);
    return () => { vigente = false; clearInterval(reloj); window.removeEventListener(EVENTO_APROBACIONES, contar); };
  }, [esAdmin, pathname]);

  // La API decide si la sesión es válida; con 401 (cookie caducada) se vuelve al login.
  useEffect(() => {
    let activo = true;
    solicitarApi<{ usuario: UsuarioSesion }>('/auth/sesion')
      .then(datos => { if (activo) setUsuario(datos.usuario); })
      .catch(error => {
        if (!activo) return;
        if (error instanceof ErrorApi && error.estado === 401) router.replace(`/login?siguiente=${encodeURIComponent(pathname ?? '/')}`);
        else toast.error(error instanceof ErrorApi ? error.message : 'No se pudo comprobar la sesión');
      });
    return () => { activo = false; };
  }, [router, pathname]);

  // Un técnico solo usa sus instalaciones; las rutas de administración responderían 403.
  const esTecnico = usuario?.rol === 'tecnico';
  const rutaPermitida = !esTecnico || RUTAS_TECNICO.includes(pathname ?? '/');
  useEffect(() => {
    if (usuario && !rutaPermitida) router.replace(RUTAS_TECNICO[0]);
  }, [usuario, rutaPermitida, router]);
  // El técnico ve el menú en el orden de RUTAS_TECNICO y con nombres pensados para él.
  const elementos = esTecnico
    ? RUTAS_TECNICO.flatMap(ruta => navItems.filter(item => item.to === ruta)).map(item => ({ ...item, label: nombresTecnico[item.to] ?? item.label }))
    : navItems.filter(item => item.to !== '/field');

  // Trabajos guardados sin señal: se envían solos al abrir la app o volver la conexión.
  useEnvioAutomatico(esTecnico && usuario?.tecnico_id && !usuario.debe_cambiar_contrasena ? usuario.id : null);

  const cerrarSesion = async () => {
    // Los borradores no sobreviven al cierre de sesión: el teléfono puede pasar a otra persona.
    const pendientes = usuario ? await listarBorradores(usuario.id).catch(() => []) : [];
    if (pendientes.length && !window.confirm(`Tienes ${pendientes.length} trabajo(s) sin enviar. Si cierras sesión se borrarán del teléfono. ¿Cerrar sesión?`)) return;
    await vaciarCola().catch(() => {});
    try { await solicitarApi('/auth/logout', { metodo: 'POST' }); }
    catch { toast.error('No se pudo cerrar la sesión en el servidor'); }
    router.replace('/login');
  };

  const esTecnicoRef = React.useRef(false);
  esTecnicoRef.current = esTecnico;

  // Intercepta las teclas para abrir la búsqueda con Ctrl+K o Cmd+K
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'k' && !esTecnicoRef.current) {
        e.preventDefault(); // ¡Evita que el navegador abra su propia búsqueda!
        setIsSearchOpen(true);
      }
      if (e.key === 'Escape') {
        setIsSearchOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Contraseña temporal o puesta por un admin: no se muestra el portal hasta cambiarla (la API también lo exige).
  if (usuario?.debe_cambiar_contrasena) return (
    <main className="login-pagina">
      <section className="login-tarjeta" aria-labelledby="login-titulo">
        <div className="login-marca"><span className="login-logo" aria-hidden="true">E</span><span>Easyway GPS</span></div>
        <CambiarContrasena usuario={usuario} onCambiada={setUsuario} onSalir={cerrarSesion} />
      </section>
    </main>
  );

  const enlace = (item: ElementoMenu) => {
    const contador = item.to === '/approvals' && esAdmin ? pendientes : 0;
    return (
    <Link
      key={item.to}
      href={item.to}
      aria-label={contador ? `${item.label} (${contador} por aprobar)` : item.label}
      aria-current={pathname === item.to ? 'page' : undefined}
      className={`sidebar-icon ${pathname === item.to ? 'active' : ''}`}
      onMouseEnter={fijarTooltip}
      onFocus={fijarTooltip}
    >
      <item.icon size={24} />
      {/* Texto visible con el menú ampliado y en el menú inferior del técnico; si no, tooltip. */}
      <span className="sidebar-texto">{item.label}</span>
      {contador > 0 && <span className="sidebar-contador" aria-hidden="true">{contador > 99 ? '99+' : contador}</span>}
      <span className="tooltip" aria-hidden="true">{contador ? `${item.label} · ${contador} por aprobar` : item.label}</span>
    </Link>
    );
  };

  return (
    <div className={esTecnico ? 'app-layout es-tecnico' : 'app-layout'}>
      <aside className={!esTecnico && ampliado ? 'sidebar ampliado' : 'sidebar'} aria-label="Menú principal">
        {usuario && !esTecnico && (
          <button type="button" className="sidebar-icon sidebar-alternar" onClick={alternarMenu} aria-expanded={ampliado}
            aria-label={ampliado ? 'Contraer menú' : 'Ampliar menú'} title={ampliado ? 'Contraer menú' : 'Ampliar menú'}>
            {ampliado ? <PanelLeftClose size={22} /> : <PanelLeftOpen size={22} />}
            <span className="sidebar-texto">Contraer menú</span>
          </button>
        )}
        {usuario && (esTecnico ? elementos.map(enlace) : agrupar(elementos).map(grupo => (
          <div key={grupo.titulo || 'inicio'} className="sidebar-grupo" role="group" aria-label={grupo.titulo || 'Inicio'}>
            {grupo.titulo && <span className="sidebar-seccion" aria-hidden="true">{grupo.titulo}</span>}
            {grupo.elementos.map(enlace)}
          </div>
        )))}
      </aside>
      {ampliado && !esTecnico && <div className="sidebar-fondo" onClick={() => setAmpliado(false)} aria-hidden="true" />}

      <div className="main-content">
        <header className="top-header">
          {esTecnico ? <div /> : (
            <div className="global-search" onClick={() => setIsSearchOpen(true)}>
              <Search size={18} />
              <span>Buscar... (Ctrl + K)</span>
            </div>
          )}
          <div className="cabecera-usuario">
            <BotonInstalar variante="cabecera" />
            <div className="cabecera-nombre">
              <span>{usuario?.nombre ?? ' '}</span>
              <small>{usuario ? (usuario.rol === 'admin' ? 'Administrador' : 'Técnico') : ''}</small>
            </div>
            <div className="cabecera-avatar" aria-hidden="true">{usuario?.nombre.charAt(0).toUpperCase()}</div>
            <button type="button" className="cabecera-salir" onClick={cerrarSesion} aria-label="Cerrar sesión" title="Cerrar sesión">
              <LogOut size={18} />
            </button>
          </div>
        </header>

        <main className="page-area">
          {/* El contenido espera a conocer la sesión: evita peticiones con permisos que no corresponden. */}
          {usuario && rutaPermitida && <ContextoSesion.Provider value={usuario}>{children}</ContextoSesion.Provider>}
        </main>
      </div>

      {/* Modal de Búsqueda Global */}
      <GlobalSearch isOpen={isSearchOpen} onClose={() => setIsSearchOpen(false)} />
    </div>
  );
};

export default MainLayout;
