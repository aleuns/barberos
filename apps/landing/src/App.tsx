import { normalizeReferralCode } from '@barberos/shared';
import { useMemo } from 'react';
import { Footer } from './components/Footer';
import { HeroSection } from './components/HeroSection';
import { Navbar } from './components/Navbar';
import { ProblemSection } from './components/ProblemSection';
import { BenefitsSection } from './components/BenefitsSection';
import { ReportsSection } from './components/ReportsSection';
import { HowItWorksSection } from './components/HowItWorksSection';
import { PlansSection } from './components/PlansSection';
import { TestimonialsSection } from './components/TestimonialsSection';
import { RoadmapSection } from './components/RoadmapSection';
import { ContactSection } from './components/ContactSection';
import { ShareSection } from './components/ShareSection';

export default function App() {
  const referralCode = useMemo(() => {
    if (typeof window === 'undefined') {
      return '';
    }

    return normalizeReferralCode(new URLSearchParams(window.location.search).get('ref') ?? '');
  }, []);

  return (
    <div className="min-h-screen bg-obsidian text-ivory">
      <Navbar />
      <main>
        <HeroSection />
        <ProblemSection />
        <BenefitsSection />
        <ReportsSection />
        <HowItWorksSection />
        <PlansSection referralCode={referralCode} />
        <TestimonialsSection />
        <RoadmapSection />
        <ContactSection />
        <ShareSection />
      </main>
      <Footer />
    </div>
  );
}