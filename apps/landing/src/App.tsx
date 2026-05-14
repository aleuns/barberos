import { Footer } from './components/Footer';
import { HeroSection } from './components/HeroSection';
import { Navbar } from './components/Navbar';
import { ProblemSection } from './components/ProblemSection';
import { BenefitsSection } from './components/BenefitsSection';
import { FeaturesSection } from './components/FeaturesSection';
import { ReportsSection } from './components/ReportsSection';
import { HowItWorksSection } from './components/HowItWorksSection';
import { PlansSection } from './components/PlansSection';
import { TestimonialsSection } from './components/TestimonialsSection';
import { RoadmapSection } from './components/RoadmapSection';
import { ContactSection } from './components/ContactSection';
import { ShareSection } from './components/ShareSection';

export default function App() {
  return (
    <div className="min-h-screen bg-obsidian text-ivory">
      <Navbar />
      <main>
        <HeroSection />
        <ProblemSection />
        <BenefitsSection />
        <FeaturesSection />
        <ReportsSection />
        <HowItWorksSection />
        <PlansSection />
        <TestimonialsSection />
        <RoadmapSection />
        <ContactSection />
        <ShareSection />
      </main>
      <Footer />
    </div>
  );
}