import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, resolveAssetUrl } from '../lib/api';

type PublicAccount = {
  slug: string;
  plan: 'INITIAL' | 'PROFESSIONAL' | 'MULTI_BRANCH';
  businessName: string;
  features: {
    customBranding: boolean;
    publicBooking: boolean;
    multiBranch: boolean;
  };
  branding: {
    businessName?: string | null;
    primaryColor?: string | null;
    loginBackgroundUrl?: string | null;
    welcomeText?: string | null;
  } | null;
  branches: Array<{
    id: string;
    nombre: string;
    direccion?: string | null;
  }>;
};

export function PublicBookingPage() {
  const { accountSlug } = useParams();
  const [account, setAccount] = useState<PublicAccount | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!accountSlug) {
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    void api.get(`/public/accounts/${accountSlug}`).then((response) => {
      if (!cancelled) {
        setAccount(response.data.account);
        setLoading(false);
      }
    }).catch(() => {
      if (!cancelled) {
        setAccount(null);
        setLoading(false);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [accountSlug]);

  const primaryColor = account?.features.customBranding ? account.branding?.primaryColor || '#a95d2d' : '#a95d2d';
  const backgroundStyle = useMemo(() => {
    const backgroundUrl = account?.features.customBranding ? resolveAssetUrl(account.branding?.loginBackgroundUrl) : null;
    if (backgroundUrl) {
      return {
        backgroundImage: `linear-gradient(135deg, rgba(14,14,14,0.82), rgba(74,42,23,0.62)), url(${backgroundUrl})`,
        backgroundSize: 'cover',
        backgroundPosition: 'center',
      };
    }

    return {
      backgroundImage: 'radial-gradient(circle at top, #f4efe4, #f8f5ee 42%, #fdfcf9)',
    };
  }, [account?.branding?.loginBackgroundUrl, account?.features.customBranding]);

  if (loading) {
    return <div className="grid min-h-screen place-items-center bg-[radial-gradient(circle_at_top,_#f4efe4,_#f8f5ee_42%,_#fdfcf9)] px-6 text-stone-500">Cargando cuenta pública...</div>;
  }

  return (
    <div className="grid min-h-screen place-items-center px-6 text-ink" style={backgroundStyle}>
      <div className="w-full max-w-2xl rounded-[2rem] border border-stone-200 bg-white p-8 shadow-xl">
        <p className="text-sm uppercase tracking-[0.3em] text-copper">Turnos públicos</p>
        <h1 className="mt-3 font-display text-4xl">{account?.branding?.businessName || account?.businessName || 'Reserva online'}</h1>
        <p className="mt-4 text-sm leading-7 text-stone-600">
          {account?.branding?.welcomeText || `La cuenta ${accountSlug ?? 'sin-slug'} ya tiene una ruta pública reservada para turnos online.`}
        </p>

        {!account ? <p className="mt-4 text-sm text-red-600">No encontramos la cuenta pública solicitada.</p> : null}

        {account && !account.features.publicBooking ? (
          <div className="mt-6 rounded-3xl border border-amber-200 bg-amber-50 px-5 py-4 text-sm text-amber-800">
            El plan actual de esta Cuenta todavía no incluye turnos online para clientes. Esta ruta queda reservada como placeholder hasta pasar a Profesional o Multi Sucursal.
          </div>
        ) : null}

        {account?.features.publicBooking ? (
          <div className="mt-6 rounded-3xl border border-stone-200 bg-stone-50 p-5">
            <p className="text-xs uppercase tracking-[0.22em] text-stone-500">Sucursal{account.features.multiBranch ? 'es disponibles' : ' disponible'}</p>
            <div className="mt-4 space-y-3">
              {account.branches.map((branch) => (
                <div key={branch.id} className="rounded-2xl border border-stone-200 bg-white px-4 py-3">
                  <p className="font-semibold" style={{ color: primaryColor }}>{branch.nombre}</p>
                  <p className="mt-1 text-sm text-stone-500">{branch.direccion || 'Dirección a confirmar'}</p>
                </div>
              ))}
            </div>
          </div>
        ) : null}

        <div className="mt-8 flex flex-wrap gap-3">
          <Link to={account ? `/login?account=${account.slug}` : '/login'} className="rounded-2xl px-5 py-3 text-sm font-semibold text-white" style={{ backgroundColor: primaryColor }}>
            Ir al login
          </Link>
          <Link to="/register?plan=professional" className="rounded-2xl border border-stone-300 px-5 py-3 text-sm font-semibold text-stone-700">
            Crear cuenta Profesional
          </Link>
        </div>
      </div>
    </div>
  );
}