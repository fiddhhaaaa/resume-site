
import Header from "@/components/Header";
import UploadBox from "@/components/UploadBox";
import { Footer } from "@/components/sections";

export default function ResumeCheckerPage() {
  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">

      <Header />

      <main className="flex-1 bg-[#FAF9FC]">

        <section className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 sm:py-14">

          {/* PAGE HEADING */}

          <div className="mx-auto max-w-2xl text-center">

            <p className="text-xs font-bold uppercase tracking-widest text-primary">
              Free ATS Resume Checker
            </p>

            <h1 className="mt-3 text-[28px] font-extrabold leading-tight tracking-tight text-zinc-900 sm:text-4xl">
              Discover what your{" "}
              <span className="gradient-text">
                resume is missing.
              </span>
            </h1>

            <p className="mx-auto mt-3 max-w-lg text-sm leading-relaxed text-zinc-500 sm:text-base">
              Upload your resume and get personalized
              recommendations to improve your ATS compatibility.
            </p>

          </div>

          {/* RESUME CHECKER */}

          <div className="mx-auto mt-6 w-full min-w-0 sm:mt-10">
            <UploadBox />
          </div>

        </section>

      </main>

      <Footer />

    </div>
  );
}
