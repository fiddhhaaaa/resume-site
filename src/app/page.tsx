
import Header from "@/components/Header";
import Hero from "@/components/Hero";
import Testimonials from "@/components/Testimonials";
import { Footer } from "@/components/sections";

export default function Home() {
  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">

      <Header />

      <main className="flex-1">

        <section id="home">
          <Hero />
        </section>

        <Testimonials />

      </main>

      <Footer />

    </div>
  );
}
