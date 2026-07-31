import { AlertTriangle, CheckCircle2, Download, ExternalLink, LockKeyhole, ShieldCheck, Smartphone } from 'lucide-react';
import { productName } from '../data/config';

const betaVersion = '0.7.0';
const betaPackage = 'com.turnogestor.app';
const signedApkAvailable = false;
const apkPath = '/apps/turnogestor-android-0.7.0-vc1.apk';
const checksumPath = '/apps/turnogestor-android-0.7.0-vc1.sha256';

const installationSteps = [
  'Descargar el APK desde esta página.',
  'Abrir el archivo descargado.',
  'Si Android lo solicita, permitir la instalación desde el navegador.',
  'Confirmar la instalación.',
  `Abrir ${productName} e iniciar sesión.`,
];

const safetyNotes = [
  'Usar sólo en teléfonos autorizados para el piloto.',
  'No instalar desde enlaces reenviados.',
  'Verificar que la URL sea turnogestor.com.',
  'Android puede mostrar una advertencia porque la app no viene desde Google Play.',
  'La versión estable se distribuirá por Google Play cuando esté aprobada.',
];

export function BetaAndroidPage() {
  const showDownload = signedApkAvailable;

  return (
    <div className="min-h-screen bg-sand text-obsidian">
      <header className="border-b border-charcoal/15 bg-ivory/95">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-4 sm:px-6 lg:px-8">
          <a href="/" className="flex min-w-0 items-center gap-3" aria-label={`Ir al inicio de ${productName}`}>
            <img src="/brand/turnogestor/logo-horizontal.png" alt={productName} className="h-9 w-auto max-w-[11rem] object-contain sm:h-10" />
          </a>
          <a href="/" className="inline-flex shrink-0 items-center gap-2 text-sm font-semibold text-charcoal transition hover:text-obsidian">
            Sitio principal
            <ExternalLink size={15} aria-hidden="true" />
          </a>
        </div>
      </header>

      <main className="overflow-hidden">
        <section className="border-b border-charcoal/10 bg-[radial-gradient(circle_at_15%_0%,rgb(var(--landing-secondary-accent)_/_0.26),transparent_28%),radial-gradient(circle_at_85%_30%,rgb(var(--landing-primary)_/_0.12),transparent_30%),rgb(var(--landing-background))]">
          <div className="mx-auto grid max-w-6xl gap-8 px-4 py-12 sm:px-6 sm:py-16 lg:grid-cols-[minmax(0,1fr)_21rem] lg:items-end lg:gap-12 lg:px-8 lg:py-20">
            <div className="max-w-3xl">
              <p className="text-xs font-bold uppercase tracking-[0.2em] text-charcoal">Canal beta controlado</p>
              <h1 className="mt-4 font-display text-4xl leading-tight text-obsidian sm:text-5xl">TurnoGestor Android Beta</h1>
              <p className="mt-5 max-w-2xl text-base leading-7 text-mist sm:text-lg">
                Instalación anticipada para clientes piloto y pruebas controladas.
              </p>
            </div>

            <div className="rounded-lg border border-copper/45 bg-copper/15 p-5 text-sm leading-6 text-obsidian shadow-[0_16px_40px_rgb(var(--landing-primary)_/_0.12)]">
              <div className="flex items-start gap-3">
                <AlertTriangle className="mt-0.5 shrink-0 text-charcoal" size={20} aria-hidden="true" />
                <div>
                  <p className="font-semibold">Beta privada por APK</p>
                  <p className="mt-1 text-mist">Este canal es temporal para pilotos. La publicación pública definitiva será por Google Play.</p>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="mx-auto grid max-w-6xl gap-6 px-4 py-8 sm:px-6 sm:py-10 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start lg:gap-8 lg:px-8 lg:py-14">
          <div className="space-y-6">
            <section className="rounded-lg border border-charcoal/15 bg-ivory p-5 shadow-[0_14px_36px_rgb(var(--landing-primary)_/_0.1)] sm:p-7">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <p className="text-xs font-bold uppercase tracking-[0.18em] text-charcoal">Versión piloto</p>
                  <h2 className="mt-2 text-2xl font-semibold text-obsidian">Android {betaVersion}</h2>
                </div>
                <span className="inline-flex items-center gap-2 rounded-full border border-charcoal/20 bg-charcoal/5 px-3 py-1.5 text-xs font-semibold text-charcoal">
                  <Smartphone size={15} aria-hidden="true" />
                  APK directa
                </span>
              </div>

              <dl className="mt-6 grid gap-4 border-y border-charcoal/10 py-5 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-mist">Versión</dt>
                  <dd className="mt-1 font-semibold text-obsidian">{betaVersion}</dd>
                </div>
                <div>
                  <dt className="text-mist">Package</dt>
                  <dd className="mt-1 break-all font-mono text-xs font-semibold text-obsidian">{betaPackage}</dd>
                </div>
                <div>
                  <dt className="text-mist">Canal</dt>
                  <dd className="mt-1 font-semibold text-obsidian">Beta directa por APK</dd>
                </div>
                <div>
                  <dt className="text-mist">Estado</dt>
                  <dd className="mt-1 font-semibold text-obsidian">No publicada todavía en Google Play</dd>
                </div>
              </dl>

              {showDownload ? (
                <div className="mt-6">
                  <a href={apkPath} className="landing-primary-cta inline-flex w-full items-center justify-center gap-2 rounded-md px-5 py-3.5 text-base font-bold shadow-[0_12px_24px_rgb(var(--landing-primary)_/_0.2)] sm:w-auto">
                    <Download size={19} aria-hidden="true" />
                    Descargar APK
                  </a>
                  <p className="mt-3 text-sm leading-6 text-mist">Descargá e instalá sólo desde esta página en turnogestor.com.</p>
                </div>
              ) : (
                <div className="mt-6 rounded-md border border-charcoal/15 bg-sand p-4">
                  <button type="button" disabled className="inline-flex w-full cursor-not-allowed items-center justify-center gap-2 rounded-md bg-charcoal/30 px-5 py-3.5 text-base font-bold text-ivory/90 sm:w-auto" aria-describedby="apk-pending-status">
                    <Download size={19} aria-hidden="true" />
                    Descarga pendiente
                  </button>
                  <p id="apk-pending-status" className="mt-3 text-sm leading-6 text-mist">
                    El APK firmado para beta todavía no fue publicado. Este botón se habilitará sólo cuando estén disponibles el archivo firmado y su verificación SHA-256.
                  </p>
                </div>
              )}
            </section>

            <section className="rounded-lg border border-charcoal/15 bg-ivory p-5 sm:p-7">
              <h2 className="text-xl font-semibold text-obsidian">Instalación en Android</h2>
              <ol className="mt-5 space-y-4">
                {installationSteps.map((step, index) => (
                  <li key={step} className="flex gap-3 text-sm leading-6 text-mist">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-charcoal text-xs font-bold text-ivory">{index + 1}</span>
                    <span>{step}</span>
                  </li>
                ))}
              </ol>
            </section>
          </div>

          <aside className="space-y-6 lg:sticky lg:top-5">
            <section className="rounded-lg border border-charcoal/15 bg-ivory p-5">
              <div className="flex items-center gap-2 text-charcoal">
                <ShieldCheck size={20} aria-hidden="true" />
                <h2 className="font-semibold">Instalación segura</h2>
              </div>
              <ul className="mt-4 space-y-3">
                {safetyNotes.map((note) => (
                  <li key={note} className="flex gap-2 text-sm leading-6 text-mist">
                    <CheckCircle2 className="mt-1 shrink-0 text-charcoal" size={15} aria-hidden="true" />
                    <span>{note}</span>
                  </li>
                ))}
              </ul>
            </section>

            <section className="rounded-lg border border-charcoal/15 bg-charcoal p-5 text-ivory">
              <div className="flex items-center gap-2 text-copper">
                <LockKeyhole size={19} aria-hidden="true" />
                <h2 className="font-semibold">Verificación de archivo</h2>
              </div>
              {showDownload ? (
                <a href={checksumPath} className="mt-3 inline-flex text-sm font-semibold text-ivory underline decoration-copper/70 underline-offset-4 hover:text-copper">
                  Ver SHA-256 del APK
                </a>
              ) : (
                <p className="mt-3 text-sm leading-6 text-ivory/75">SHA-256 pendiente de publicación junto con el APK firmado.</p>
              )}
            </section>
          </aside>
        </section>
      </main>
    </div>
  );
}