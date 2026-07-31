import { Copy, Facebook, Linkedin, MessageCircle, Share2 } from 'lucide-react';
import { currentMarketingSite, marketingBaseUrl, productName, shareText } from '../data/config';
import { useState } from 'react';

const socialLinks = (url: string) => [
  { label: 'WhatsApp', href: `https://wa.me/?text=${encodeURIComponent(`${shareText} ${url}`)}`, icon: MessageCircle },
  { label: 'Facebook', href: `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`, icon: Facebook },
  { label: 'X/Twitter', href: `https://twitter.com/intent/tweet?text=${encodeURIComponent(shareText)}&url=${encodeURIComponent(url)}`, icon: Share2 },
  { label: 'LinkedIn', href: `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(url)}`, icon: Linkedin },
] as const;

export function ShareSection() {
  const [copied, setCopied] = useState(false);
  const isSalon = currentMarketingSite.id === 'salon';
  const isConsulta = currentMarketingSite.id === 'consulta';
  const isLightMarketing = true;

  const shareUrl = typeof window !== 'undefined' ? window.location.href : marketingBaseUrl;

  const handleShare = async () => {
    if (navigator.share) {
      await navigator.share({ title: productName, text: shareText, url: shareUrl });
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
    <section className={`py-20 sm:py-24 ${isLightMarketing ? 'bg-[rgb(var(--landing-background))]' : ''}`}>
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className={`rounded-[2rem] border p-8 ${isLightMarketing ? 'border-[rgb(var(--landing-border))] bg-[rgb(var(--landing-surface))] shadow-[0_14px_30px_rgb(var(--landing-primary)/0.08)]' : 'border-white/8 bg-gradient-to-r from-white/[0.04] via-gold/10 to-copper/12 shadow-panel'}`}>
          <div className="grid gap-8 lg:grid-cols-[1fr,auto] lg:items-center">
            <div>
              <p className="text-xs uppercase tracking-[0.3em] text-gold/75">Compartir</p>
              <h2 className={`mt-3 font-display text-4xl ${isLightMarketing ? 'text-obsidian' : 'text-ivory'}`}>Compartí {productName} con profesionales y equipos que trabajan con turnos</h2>
              <p className="mt-4 max-w-2xl text-base leading-8 text-mist">{currentMarketingSite.description}</p>
            </div>

            <div className="flex flex-wrap gap-3">
              <button type="button" onClick={handleShare} className={`rounded-full px-5 py-3 text-sm font-semibold transition ${isConsulta || !isSalon ? 'landing-solid-cta' : 'bg-gold text-obsidian hover:bg-sand'}`}>
                Compartir ahora
              </button>
              <button type="button" onClick={handleCopy} className={`inline-flex items-center gap-2 rounded-full border px-5 py-3 text-sm font-semibold transition ${isLightMarketing ? 'border-[rgb(var(--landing-primary)/0.35)] text-[rgb(var(--landing-primary))] hover:bg-[rgb(var(--landing-primary)/0.08)]' : 'border-white/12 text-ivory hover:border-gold/40 hover:bg-white/5'}`}>
                <Copy size={16} /> {copied ? 'Link copiado' : 'Copiar link'}
              </button>
            </div>
          </div>

          <div className="mt-6 flex flex-wrap gap-3">
            {socialLinks(shareUrl).map((item) => {
              const Icon = item.icon;
              return (
                <a key={item.label} href={item.href} target="_blank" rel="noreferrer" className={`inline-flex items-center gap-2 rounded-full border px-4 py-2.5 text-sm transition ${isLightMarketing ? 'border-[rgb(var(--landing-border))] text-[rgb(var(--landing-primary))] hover:border-[rgb(var(--landing-primary)/0.5)]' : 'border-white/10 text-mist hover:border-gold/40 hover:text-ivory'}`}>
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