import { Link } from 'react-router-dom';

export function PaymentSuspendedPage() {
  return (
    <div className="grid min-h-screen place-items-center bg-[radial-gradient(circle_at_top,_#1f140c,_#120d08_48%,_#090909)] px-6 text-white">
      <div className="w-full max-w-2xl rounded-[2rem] border border-gold/20 bg-black/55 p-8 shadow-[0_24px_80px_rgba(0,0,0,0.35)] backdrop-blur">
        <p className="text-sm uppercase tracking-[0.32em] text-gold/80">Cuenta suspendida</p>
        <h1 className="mt-3 font-display text-4xl text-ivory">El acceso al dashboard está suspendido</h1>
        <p className="mt-4 text-sm leading-7 text-mist">
          La suscripción de esta Cuenta fue suspendida desde backend. El acceso no se reactiva por volver desde una URL del frontend: depende del estado real registrado por la plataforma.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Link to="/payment/pending" className="rounded-2xl bg-gold px-5 py-3 text-sm font-semibold text-obsidian">
            Ver estado comercial
          </Link>
          <Link to="/login" className="rounded-2xl border border-white/15 px-5 py-3 text-sm font-semibold text-white/85">
            Volver al login
          </Link>
        </div>
      </div>
    </div>
  );
}