
import Header from "@/components/Header";
import Pricing from "@/components/Pricing";
import { Footer } from "@/components/sections";

export default function PricingPage() {
  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <Header />

      <main className="flex-1">
        <Pricing />
      </main>

      <Footer />
    </div>
  );
}
