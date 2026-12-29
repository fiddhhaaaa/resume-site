import Link from "next/link";
import LimitedOfferBanner from "./LimitedOfferBanner";

export default function Hero() {
  return (
    <>
      {/* HERO SECTION */}
      <section className="hero-dark relative overflow-hidden">

        {/* Background waves */}
        <div
          className="pointer-events-none absolute inset-0 overflow-hidden"
          aria-hidden="true"
        >
          <svg
            className="absolute right-0 top-0 h-full w-full opacity-30"
            viewBox="0 0 1440 800"
            preserveAspectRatio="xMidYMid slice"
          >
            <defs>
              <linearGradient
                id="waveGradient"
                x1="0%"
                y1="0%"
                x2="100%"
                y2="100%"
              >
                <stop offset="0%" stopColor="#7545CC" />
                <stop offset="50%" stopColor="#A855F7" />
                <stop offset="100%" stopColor="#C45198" />
              </linearGradient>
            </defs>

            {Array.from({ length: 32 }, (_, i) => (
              <path
                key={i}
                d={`
                  M -100 ${100 + i * 12}
                  C 300 ${-200 + i * 18},
                    600 ${950 - i * 12},
                    900 ${350 + i * 10}
                  S 1300 ${-100 + i * 15},
                    1600 ${300 + i * 12}
                `}
                fill="none"
                stroke="url(#waveGradient)"
                strokeWidth="1.2"
              />
            ))}
          </svg>
        </div>

        <div className="section-container relative z-10 grid min-w-0 items-center gap-8 !px-5 py-10 sm:gap-12 sm:py-16 lg:min-h-[650px] lg:grid-cols-2 lg:gap-16 lg:!px-6 lg:py-28">

          {/* LEFT CONTENT */}
          <div className="animate-fade-up flex flex-col">

            <div className="order-1 mb-7 inline-flex w-[290px] max-w-full items-center justify-center gap-2 rounded-full border border-purple-400/20 bg-purple-400/10 px-4 py-2 text-xs font-medium text-purple-200 lg:order-2 lg:w-auto lg:max-w-none lg:justify-start">
              <span className="h-2 w-2 rounded-full bg-purple-400" />
              YOUR GATEWAY TO THE DREAM JOB
            </div>

            <h1 className="order-2 max-w-2xl text-[32px] font-extrabold leading-[1.15] tracking-tight text-white sm:text-5xl lg:order-3 lg:text-[64px]">
              <span className="gradient-text-light">
                better resume.
              </span>
            </h1>

            <p className="order-3 mt-6 max-w-xl text-base leading-relaxed text-zinc-300 sm:text-lg lg:order-4">
              Discover your ATS score, identify missing
              keywords, and understand exactly what your
              resume needs to stand out.
            </p>

            {/* CTA BUTTONS */}
            <div className="order-4 mt-6 flex flex-col flex-wrap gap-3 sm:mt-9 sm:flex-row sm:items-stretch lg:order-5">

              {/* FREE ATS RESUME CHECKER */}
              <Link
                href="/resume-checker"
                className="btn-primary w-full text-center sm:w-auto"
              >
                Check my resume for free

                <svg
                  width="19"
                  height="19"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M5 12h14" />
                  <path d="m12 5 7 7-7 7" />
                </svg>
              </Link>

              {/* PROFESSIONAL RESUME SERVICE */}
              <Link
                href="/order"
                className="inline-flex w-full items-center justify-center gap-2 rounded-full border border-purple-400/60 bg-purple-400/10 px-6 py-3.5 text-center text-sm font-semibold text-white transition-colors duration-200 hover:border-purple-300 hover:bg-purple-400/20 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-purple-400 sm:w-auto"
              >
                Get Your Resume

                <svg
                  width="19"
                  height="19"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M5 12h14" />
                  <path d="m12 5 7 7-7 7" />
                </svg>
              </Link>

            </div>

            <LimitedOfferBanner className="order-5 mt-5 lg:order-1 lg:mb-7 lg:mt-0" />

            {/* TRUST INDICATORS */}
            <div className="order-6 mt-8 flex flex-wrap gap-x-6 gap-y-3 text-sm text-zinc-400 lg:order-6">

              {[
                "100% free analysis",
                "No account required",
                "Instant results",
              ].map((item) => (
                <div
                  key={item}
                  className="flex items-center gap-2"
                >
                  <svg
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="#C4B5FD"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="m5 12 4 4L19 6" />
                  </svg>

                  {item}
                </div>
              ))}
            </div>
          </div>

          {/* RIGHT SIDE - RESUME PREVIEW */}
          <div
            className="relative mx-auto flex min-h-[340px] w-full min-w-0 max-w-[500px] items-center justify-center sm:min-h-[490px]"
          >

            {/* Purple glow */}
            <div className="absolute h-72 w-72 rounded-full bg-purple-600/25 blur-[100px]" />

            {/* Decorative background */}
            <div className="absolute left-[12%] top-[10%] h-[78%] w-[65%] -rotate-12 rounded-3xl border border-purple-400/20 bg-purple-500/10" />

            {/* RESUME DOCUMENT */}
            <div className="relative w-[76%] max-w-[330px] -rotate-6 rounded-xl bg-white p-4 text-left text-zinc-900 shadow-2xl sm:p-8">

              <div className="border-b-2 border-purple-500 pb-4">
                <h2 className="text-xl font-extrabold tracking-tight sm:text-2xl">
                  ALEX MORGAN
                </h2>

                <p className="mt-1 text-[10px] font-semibold tracking-widest text-purple-600">
                  PRODUCT SPECIALIST
                </p>

                <div className="mt-3 h-1.5 w-3/4 rounded-full bg-zinc-200" />
              </div>

              {[
                {
                  title: "PROFESSIONAL SUMMARY",
                  lines: [100, 90, 70],
                },
                {
                  title: "WORK EXPERIENCE",
                  lines: [100, 95, 85, 70],
                },
                {
                  title: "EDUCATION",
                  lines: [95, 65],
                },
                {
                  title: "TECHNICAL SKILLS",
                  lines: [100, 80, 60],
                },
              ].map((section) => (
                <div key={section.title} className="mt-5">

                  <h3 className="mb-2 text-[9px] font-bold tracking-wide text-purple-700">
                    {section.title}
                  </h3>

                  <div className="space-y-2">
                    {section.lines.map((width, index) => (
                      <div
                        key={index}
                        className="h-1.5 rounded-full bg-zinc-200"
                        style={{ width: `${width}%` }}
                      />
                    ))}
                  </div>
                </div>
              ))}
            </div>

            {/* FLOATING ATS SCORE CARD */}
            <div className="animate-float absolute right-0 top-[25%] z-20 w-[140px] rounded-2xl border border-purple-100 bg-white p-3 text-zinc-900 shadow-2xl sm:w-[220px] sm:p-5">

              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-zinc-500">
                  ATS Score
                </p>

                <span className="rounded-full bg-green-50 px-2 py-1 text-[9px] font-semibold text-green-700">
                  Strong
                </span>
              </div>

              {/* SCORE RING */}
              <div className="relative mx-auto my-3 h-20 w-20 sm:my-4 sm:h-28 sm:w-28">

                <svg
                  className="h-full w-full -rotate-90"
                  viewBox="0 0 120 120"
                >
                  <defs>
                    <linearGradient id="scoreGradient">
                      <stop
                        offset="0%"
                        stopColor="#7545CC"
                      />
                      <stop
                        offset="100%"
                        stopColor="#C45198"
                      />
                    </linearGradient>
                  </defs>

                  <circle
                    cx="60"
                    cy="60"
                    r="49"
                    fill="none"
                    stroke="#EDE9FE"
                    strokeWidth="10"
                  />

                  <circle
                    cx="60"
                    cy="60"
                    r="49"
                    fill="none"
                    stroke="url(#scoreGradient)"
                    strokeWidth="10"
                    strokeDasharray="283.25 307.88"
                    strokeLinecap="round"
                  />
                </svg>

                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span className="text-3xl font-extrabold sm:text-4xl">
                    92
                  </span>

                  <span className="text-[10px] text-zinc-500">
                    out of 100
                  </span>
                </div>
              </div>

              {/* SCORE BREAKDOWN */}
              <div className="space-y-3">
                {[
                  { label: "Readability", score: 96 },
                  { label: "Keywords", score: 88 },
                  { label: "Structure", score: 92 },
                ].map((item) => (
                  <div key={item.label}>

                    <div className="mb-1 flex justify-between text-[10px]">
                      <span className="text-zinc-500">
                        {item.label}
                      </span>

                      <span className="font-semibold">
                        {item.score}%
                      </span>
                    </div>

                    <div className="h-1.5 overflow-hidden rounded-full bg-purple-100">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-purple-600 to-purple-400"
                        style={{ width: `${item.score}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>

              <p className="mt-4 text-center text-[10px] text-zinc-400">
                Sample analysis
              </p>
            </div>

            {/* FLOATING SUCCESS CARD */}
            <div className="animate-float animation-delay-400 absolute bottom-[4%] left-0 z-30 flex items-center gap-3 rounded-xl border border-zinc-100 bg-white px-4 py-3 shadow-xl">

              <div className="flex h-9 w-9 items-center justify-center rounded-full bg-green-100 text-green-600">
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="m5 12 4 4L19 6" />
                </svg>
              </div>

              <div>
                <p className="text-xs font-bold text-zinc-900">
                  ATS compatible
                </p>

                <p className="mt-1 text-[10px] text-zinc-500">
                  Resume structure verified
                </p>
              </div>
            </div>

          </div>
        </div>
      </section>

    </>
  );
}