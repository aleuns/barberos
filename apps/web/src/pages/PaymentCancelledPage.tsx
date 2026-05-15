import { Link } from 'react-router-dom';

export function PaymentCancelledPage() {
  return (
    <div className="grid min-h-screen place-items-center bg-[radial-gradient(circle_at_top,_#1f140c,_#120d08_48%,_#090909)] px-6 text-white">
      <div className="w-full max-w-2xl rounded-[2rem] border border-gold/20 bg-black/55 p-8 shadow-[0_24px_80px_rgba(0,0,0,0.35)] backdrop-blur">
        <p className="text-sm uppercase tracking-[0.32em] text-gold/80">Cuenta cancelada</p>
        <h1 className="mt-3 font-display text-4xl text-ivory">La suscripción fue cancelada</h1>
        <p className="mt-4 text-sm leading-7 text-mist">
          Esta Cuenta ya no tiene acceso operativo al dashboard. Si quieres reactivarla, el cambio debe confirmarse desde backend o por el proceso comercial correspondiente.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Link to="/login" className="rounded-2xl bg-gold px-5 py-3 text-sm font-semibold text-obsidian">
            Volver al login
          </Link>
        </div>
      </div>
    </div>
  );
}