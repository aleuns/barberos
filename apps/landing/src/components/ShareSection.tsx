import { Copy, Facebook, Linkedin, MessageCircle, Share2 } from 'lucide-react';
import { marketingBaseUrl, shareText } from '../data/config';
import { useState } from 'react';

const socialLinks = (url: string) => [
  { label: 'WhatsApp', href: `https://wa.me/?text=${encodeURIComponent(`${shareText} ${url}`)}`, icon: MessageCircle },
  { label: 'Facebook', href: `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`, icon: Facebook },
  { label: 'X/Twitter', href: `https://twitter.com/intent/tweet?text=${encodeURIComponent(shareText)}&url=${encodeURIComponent(url)}`, icon: Share2 },
  { label: 'LinkedIn', href: `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(url)}`, icon: Linkedin },
] as const;

export function ShareSection() {
  const [copied, setCopied] = useState(false);

  const shareUrl = typeof window !== 'undefined' ? window.location.href : marketingBaseUrl;

  const handleShare = async () => {
    if (navigator.share) {
      await navigator.share({ title: 'Barberos', text: shareText, url: shareUrl });
      return;
    }

    await navigator.clipboard.writeText(shareUrl);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2200);
  };

  const handleCopy = async () => {
    await navigator.clipboard.writeText(shareUrl);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2200);
  };

  return (
    <section className="py-20 sm:py-24">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="rounded-[2rem] border border-white/8 bg-gradient-to-r from-white/[0.04] via-gold/10 to-copper/12 p-8 shadow-panel">
          <div className="grid gap-8 lg:grid-cols-[1fr,auto] lg:items-center">
            <div>
              <p className="text-xs uppercase tracking-[0.3em] text-gold/75">Compartir</p>
              <h2 className="mt-3 font-display text-4xl text-ivory">Comparti BarberOS.Fashion con Peluquerías, Barberías y Salones</h2>
              <p className="mt-4 max-w-2xl text-base leading-8 text-mist">Sistema online para gestionar turnos, caja, ventas e inventario de barberias, sin instalar nada y con acceso desde cualquier lugar.</p>
            </div>

            <div className="flex flex-wrap gap-3">
              <button type="button" onClick={handleShare} className="rounded-full bg-gold px-5 py-3 text-sm font-semibold text-obsidian transition hover:bg-sand">
                Compartir ahora
              </button>
              <button type="button" onClick={handleCopy} className="inline-flex items-center gap-2 rounded-full border border-white/12 px-5 py-3 text-sm font-semibold text-ivory transition hover:border-gold/40 hover:bg-white/5">
                <Copy size={16} /> {copied ? 'Link copiado' : 'Copiar link'}
              </button>
            </div>
          </div>

          <div className="mt-6 flex flex-wrap gap-3">
            {socialLinks(shareUrl).map((item) => {
              const Icon = item.icon;
              return (
                <a key={item.label} href={item.href} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-full border border-white/10 px-4 py-2.5 text-sm text-mist transition hover:border-gold/40 hover:text-ivory">
                  <Icon size={16} /> {item.label}
                </a>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}