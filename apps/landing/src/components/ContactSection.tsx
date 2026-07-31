import { FormEvent, useMemo, useState } from 'react';
import { MessageCircle, Send } from 'lucide-react';
import { isValidWhatsappPhone } from '@barberos/shared';
import { contactEmail, contactWhatsapp, currentMarketingSite, landingApiUrl, productName } from '../data/config';
import { SectionHeading } from './SectionHeading';

type LeadForm = {
  fullName: string;
  barbershopName: string;
  city: string;
  whatsapp: string;
  email: string;
  barbersCount: string;
  locationsCount: string;
  message: string;
};

const initialForm: LeadForm = {
  fullName: '',
  barbershopName: '',
  city: '',
  whatsapp: '',
  email: '',
  barbersCount: '',
  locationsCount: '',
  message: '',
};

function isValidEmail(value: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

export function ContactSection() {
  const [form, setForm] = useState<LeadForm>(initialForm);
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isSalon = currentMarketingSite.id === 'salon';
  const isConsulta = currentMarketingSite.id === 'consulta';
  const isLightMarketing = true;

  const whatsappHref = useMemo(
    () => `https://wa.me/${contactWhatsapp}?text=${encodeURIComponent(`Hola, quiero información sobre ${productName} para mi actividad.`)}`,
    [],
  );

  const whatsappLeadHref = useMemo(() => {
    const text = [
      `Hola, quiero información sobre ${productName} para mi actividad.`,
      '',
      `Nombre: ${form.fullName || '-'}`,
      `Negocio o consultorio: ${form.barbershopName || '-'}`,
      `Ciudad: ${form.city || '-'}`,
      `WhatsApp: ${form.whatsapp || '-'}`,
      `Email: ${form.email || '-'}`,
      `Cantidad de profesionales: ${form.barbersCount || '-'}`,
      `Cantidad de sucursales o consultorios: ${form.locationsCount || '-'}`,
      `Mensaje: ${form.message || '-'}`,
    ].join('\n');

    return `https://wa.me/${contactWhatsapp}?text=${encodeURIComponent(text)}`;
  }, [form]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedEmail = form.email.trim();

    if (!isValidEmail(trimmedEmail)) {
      setError('Ingresá un email válido.');
      return;
    }

    if (!isValidWhatsappPhone(form.whatsapp)) {
      setError('Ingresá un número de WhatsApp válido. Ejemplo: +54 9 291 123 4567.');
      return;
    }

    try {
      setSubmitting(true);
      setError(null);

      const response = await fetch(`${landingApiUrl}/public/contact`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ ...form, email: trimmedEmail }),
      });

      const payload = await response.json().catch(() => null) as { message?: string; fields?: Record<string, string> } | null;

      if (!response.ok) {
        throw new Error(payload?.fields?.email || payload?.message || 'No pudimos enviar tus datos en este momento.');
      }

      setSubmitted(true);
      setForm(initialForm);
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : 'No pudimos enviar tus datos en este momento.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section id="contacto" className={`landing-contact border-t py-20 sm:py-24 ${isLightMarketing ? 'landing-contact--light border-[rgb(var(--landing-border))] bg-[rgb(var(--landing-surface))]' : 'border-white/5 bg-charcoal'}`}>
      <div className="mx-auto grid max-w-7xl gap-10 px-4 sm:px-6 lg:grid-cols-[0.9fr,1.1fr] lg:px-8">
        <div>
          <SectionHeading
            eyebrow="Contacto"
            title="Pedi una demo o deja tus datos y te contactamos"
            description="Si queres probar el sistema, conocer el plan gratis o evaluar un abono mensual para tu equipo, dejanos tus datos."
            tone={isLightMarketing ? 'light' : 'dark'}
          />

          <div className="mt-8 space-y-4 rounded-[1.8rem] border border-white/8 bg-white/[0.03] p-6">
            <p className="text-sm uppercase tracking-[0.26em] text-gold/80">Canales directos</p>
            <a href={whatsappHref} target="_blank" rel="noreferrer" className="flex items-center gap-3 rounded-2xl border border-gold/25 bg-gold/10 px-4 py-4 text-sm font-semibold text-sand transition hover:bg-gold/20">
              <MessageCircle size={18} /> Hablar por WhatsApp
            </a>
            <a href={`mailto:${contactEmail}`} className="flex items-center gap-3 rounded-2xl border border-white/10 px-4 py-4 text-sm text-mist transition hover:text-ivory">
              <Send size={18} /> {contactEmail}
            </a>
            <p className="text-sm leading-7 text-mist">Tambien podes escribir directo por WhatsApp o enviarnos un correo a {contactEmail}.</p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="rounded-[2rem] border border-white/8 bg-white/[0.03] p-6 shadow-panel sm:p-7">
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Nombre y apellido">
              <input value={form.fullName} onChange={(event) => setForm((current) => ({ ...current, fullName: event.target.value }))} required placeholder="Tu nombre" />
            </Field>
            <Field label="Nombre del negocio o consultorio">
              <input value={form.barbershopName} onChange={(event) => setForm((current) => ({ ...current, barbershopName: event.target.value }))} required placeholder="Ej. Consultorio Central" />
            </Field>
            <Field label="Ciudad">
              <input value={form.city} onChange={(event) => setForm((current) => ({ ...current, city: event.target.value }))} required placeholder="Tu ciudad" />
            </Field>
            <Field label="WhatsApp">
              <input type="tel" inputMode="tel" value={form.whatsapp} onChange={(event) => setForm((current) => ({ ...current, whatsapp: event.target.value }))} required placeholder="+54 9 11 2345 6789" />
            </Field>
            <Field label="Email">
              <input type="email" value={form.email} onChange={(event) => setForm((current) => ({ ...current, email: event.target.value }))} required placeholder="tu@email.com" />
            </Field>
            <Field label="Cantidad de profesionales">
              <input value={form.barbersCount} onChange={(event) => setForm((current) => ({ ...current, barbersCount: event.target.value }))} required placeholder="Ej. 4" />
            </Field>
            <Field label="Cantidad de sucursales o consultorios">
              <input value={form.locationsCount} onChange={(event) => setForm((current) => ({ ...current, locationsCount: event.target.value }))} required placeholder="Ej. 1" />
            </Field>
            <div className="md:col-span-2">
              <Field label="Mensaje">
                <textarea value={form.message} onChange={(event) => setForm((current) => ({ ...current, message: event.target.value }))} rows={5} placeholder="Contanos qué necesitás ordenar hoy en tu actividad" />
              </Field>
            </div>
          </div>

          <div className="mt-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-col gap-3 sm:flex-row">
              <button type="submit" disabled={submitting} className={`rounded-full px-7 py-4 text-sm font-semibold transition disabled:opacity-60 ${isConsulta || !isSalon ? 'landing-solid-cta' : 'bg-gold text-obsidian hover:bg-sand'}`}>
                {submitting ? 'Enviando...' : 'Enviar por correo'}
              </button>
              <a href={whatsappLeadHref} target="_blank" rel="noreferrer" className="rounded-full border border-gold/35 bg-gold/10 px-7 py-4 text-sm font-semibold text-sand transition hover:bg-gold/20">
                Enviar por WhatsApp
              </a>
            </div>
            {submitted ? <p className="text-sm text-sand">Recibimos tus datos correctamente. Te contactaremos a la brevedad.</p> : null}
            {error ? <p className="text-sm text-rose-300">{error}</p> : null}
          </div>
        </form>
      </div>
    </section>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block text-sm text-mist">
      <span className="mb-2 block uppercase tracking-[0.2em] text-xs text-gold/80">{label}</span>
      <span className="block [&>input]:w-full [&>input]:rounded-2xl [&>input]:border [&>input]:border-white/10 [&>input]:bg-obsidian/80 [&>input]:px-4 [&>input]:py-3.5 [&>input]:text-ivory [&>input]:outline-none [&>input]:transition [&>input]:placeholder:text-mist/40 [&>input]:focus:border-gold/40 [&>textarea]:w-full [&>textarea]:rounded-2xl [&>textarea]:border [&>textarea]:border-white/10 [&>textarea]:bg-obsidian/80 [&>textarea]:px-4 [&>textarea]:py-3.5 [&>textarea]:text-ivory [&>textarea]:outline-none [&>textarea]:transition [&>textarea]:placeholder:text-mist/40 [&>textarea]:focus:border-gold/40">
        {children}
      </span>
    </label>
  );
}
