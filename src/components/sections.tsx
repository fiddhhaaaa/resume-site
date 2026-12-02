import Link from "next/link";

const BRAND_NAME = "Posting Global";
const SUPPORT_EMAIL = "support@postingglobal.com";

type IconName =
  | "upload"
  | "scan"
  | "chart"
  | "check"
  | "close"
  | "arrow"
  | "mail"
  | "globe"
  | "shield"
  | "file"
  | "plus"
  | "minus"
  | "target"
  | "sparkles";

function Icon({
  name,
  className = "h-5 w-5",
}: {
  name: IconName;
  className?: string;
}) {
  const paths: Record<IconName, React.ReactNode> = {
    upload: (
      <>
        <path d="M7 17H6a4 4 0 0 1-1-7.9A7 7 0 0 1 18.5 8a4.5 4.5 0 0 1-.5 9h-1" />
        <path d="M12 21V11m-4 4 4-4 4 4" />
      </>
    ),
    scan: (
      <>
        <path d="M8 3H5a2 2 0 0 0-2 2v3M16 3h3a2 2 0 0 1 2 2v3M3 16v3a2 2 0 0 0 2 2h3M21 16v3a2 2 0 0 1-2 2h-3M3 12h18" />
      </>
    ),
    chart: (
      <>
        <path d="M3 3v18h18" />
        <path d="m7 14 4-4 4 3 6-8" />
      </>
    ),
    check: <path d="m5 12 4 4L19 6" />,
    close: <path d="m6 6 12 12M18 6 6 18" />,
    arrow: <path d="M5 12h14m-7-7 7 7-7 7" />,
    mail: (
      <>
        <rect x="3" y="5" width="18" height="14" rx="2" />
        <path d="m3 7 9 6 9-6" />
      </>
    ),
    globe: (
      <>
        <circle cx="12" cy="12" r="9" />
        <ellipse cx="12" cy="12" rx="4" ry="9" />
        <path d="M3 12h18" />
      </>
    ),
    shield: (
      <>
        <path d="M12 3 4 6v6c0 5 8 9 8 9s8-4 8-9V6Z" />
        <path d="m8 12 3 3 5-6" />
      </>
    ),
    file: (
      <>
        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z" />
        <path d="M14 2v6h6M8 13h8M8 17h8" />
      </>
    ),
    plus: <path d="M12 5v14M5 12h14" />,
    minus: <path d="M5 12h14" />,
    target: (
      <>
        <circle cx="12" cy="12" r="9" />
        <circle cx="12" cy="12" r="5" />
        <circle cx="12" cy="12" r="1" />
      </>
    ),
    sparkles: (
      <>
        <path d="m12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5Z" />
        <path d="M5 2v4M3 4h4M20 18v4M18 20h4" />
      </>
    ),
  };

  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[name]}
    </svg>
  );
}

/* ========================================
   HOW IT WORKS
======================================== */

const STEPS: {
  number: string;
  icon: IconName;
  title: string;
  description: string;
}[] = [
  {
    number: "01",
    icon: "upload",
    title: "Upload your resume",
    description:
      "Upload your existing resume as a PDF or Word document. No account or payment is required.",
  },
  {
    number: "02",
    icon: "scan",
    title: "Personalize & analyze",
    description:
      "Choose your career level, target job market and preferred role to receive a more relevant analysis.",
  },
  {
    number: "03",
    icon: "chart",
    title: "Improve your resume",
    description:
      "Discover your ATS score, identify important issues and receive actionable recommendations.",
  },
];

export function HowItWorks() {
  return (
    <section className="section-spacing bg-white">

      <div className="section-container">

        <div className="mx-auto max-w-2xl text-center">

          <p className="section-label">
            Simple. Fast. Effective.
          </p>

          <h2 className="section-heading mt-4">
            A better resume in{" "}
            <span className="gradient-text">
              three simple steps.
            </span>
          </h2>

          <p className="section-description mt-5">
            From your existing resume to actionable
            career insights, without complicated
            processes.
          </p>

        </div>

        <div className="relative mx-auto mt-14 grid max-w-6xl gap-6 md:grid-cols-3">

          {STEPS.map((step) => (
            <article
              key={step.number}
              className="premium-card group relative overflow-hidden p-6 transition-all duration-300 hover:-translate-y-1 sm:p-8"
            >

              <div className="flex items-center justify-between">

                <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-lavender text-primary transition-colors group-hover:bg-primary group-hover:text-white">

                  <Icon
                    name={step.icon}
                    className="h-7 w-7"
                  />

                </div>

                <span className="font-display text-5xl font-extrabold text-purple-100">
                  {step.number}
                </span>

              </div>

              <h3 className="mt-7 text-xl font-extrabold text-zinc-900">
                {step.title}
              </h3>

              <p className="mt-3 text-sm leading-relaxed text-zinc-500">
                {step.description}
              </p>

              <div className="mt-6 h-1 w-12 rounded-full bg-purple-200 transition-all duration-300 group-hover:w-20 group-hover:bg-primary" />

            </article>
          ))}

        </div>

        <div className="mt-10 text-center">

          <Link
            href="/#resume-checker"
            className="btn-primary"
          >
            Start my free analysis
            <Icon name="arrow" />
          </Link>

          <p className="mt-4 text-xs text-zinc-400">
            Free analysis. No account required.
          </p>

        </div>

      </div>

    </section>
  );
}

/* ========================================
   ILLUSTRATIVE RESUME PREVIEW
======================================== */

function ResumePreview({
  optimized,
}: {
  optimized: boolean;
}) {
  return (
    <div
      aria-hidden="true"
      className={`flex min-h-[300px] items-center justify-center overflow-hidden rounded-2xl p-6 sm:min-h-[340px] ${
        optimized
          ? "bg-gradient-to-br from-purple-100 to-purple-50"
          : "bg-zinc-100"
      }`}
    >

      <div className="relative w-full max-w-[220px]">

        <div
          className={`absolute inset-0 rounded-lg ${
            optimized
              ? "rotate-6 bg-purple-200"
              : "-rotate-6 bg-zinc-200"
          }`}
        />

        {optimized ? (
          <div className="relative rounded-lg border border-purple-100 bg-white p-5 shadow-xl">

            <div className="text-center">

              <p className="text-xs font-extrabold tracking-wide text-zinc-900">
                ALEX MORGAN
              </p>

              <p className="mt-1 text-[7px] text-zinc-500">
                SALES PROFESSIONAL
              </p>

              <div className="mx-auto mt-2 h-1 w-24 rounded-full bg-zinc-200" />

            </div>

            {[
              "PROFESSIONAL SUMMARY",
              "WORK EXPERIENCE",
              "TECHNICAL SKILLS",
              "EDUCATION",
            ].map((heading) => (
              <div key={heading} className="mt-4">

                <p className="border-b border-purple-200 pb-1 text-[7px] font-bold text-primary">
                  {heading}
                </p>

                <div className="mt-2 space-y-1.5">
                  <div className="h-1 w-full rounded-full bg-zinc-200" />
                  <div className="h-1 w-11/12 rounded-full bg-zinc-200" />
                  <div className="h-1 w-3/4 rounded-full bg-zinc-200" />
                </div>

              </div>
            ))}

          </div>
        ) : (
          <div className="relative grid min-h-[280px] grid-cols-[35%_65%] overflow-hidden rounded-lg bg-white shadow-xl">

            <div className="bg-zinc-700 p-3">

              <div className="mx-auto h-10 w-10 rounded-full bg-zinc-400" />

              <div className="mt-5 space-y-2">

                {Array.from({ length: 6 }).map((_, i) => (
                  <div
                    key={i}
                    className="h-1 rounded-full bg-zinc-400"
                    style={{
                      width: `${65 + (i % 3) * 15}%`,
                    }}
                  />
                ))}

              </div>

              <p className="mt-6 text-[7px] font-bold text-white">
                SKILLS
              </p>

              <div className="mt-3 space-y-3">

                {[80, 60, 90, 70].map((width, i) => (
                  <div
                    key={i}
                    className="h-1.5 rounded-full bg-zinc-500"
                  >
                    <div
                      className="h-full rounded-full bg-zinc-300"
                      style={{ width: `${width}%` }}
                    />
                  </div>
                ))}

              </div>

            </div>

            <div className="p-3">

              <p className="text-[10px] font-extrabold text-zinc-800">
                ALEX MORGAN
              </p>

              <p className="mt-1 text-[7px] text-zinc-500">
                Sales Professional
              </p>

              {["ABOUT ME", "EXPERIENCE", "EDUCATION"].map(
                (heading) => (
                  <div key={heading} className="mt-5">

                    <p className="text-[7px] font-bold text-zinc-600">
                      {heading}
                    </p>

                    <div className="mt-2 space-y-1.5">
                      <div className="h-1 w-full rounded-full bg-zinc-200" />
                      <div className="h-1 w-4/5 rounded-full bg-zinc-200" />
                      <div className="h-1 w-11/12 rounded-full bg-zinc-200" />
                      <div className="h-1 w-2/3 rounded-full bg-zinc-200" />
                    </div>

                  </div>
                )
              )}

            </div>

          </div>
        )}

        <div
          className={`absolute -bottom-3 -right-3 flex h-10 w-10 items-center justify-center rounded-full border-4 border-white text-white shadow-lg ${
            optimized ? "bg-green-500" : "bg-red-500"
          }`}
        >
          <Icon
            name={optimized ? "check" : "close"}
            className="h-5 w-5"
          />
        </div>

      </div>

    </div>
  );
}

/* ========================================
   RESUME COMPARISON
======================================== */

const BEFORE = [
  "Complex layouts that may cause parsing issues",
  "Missing relevant job keywords",
  "Vague descriptions without measurable results",
];

const AFTER = [
  "Clean, readable single-column structure",
  "Relevant keywords aligned with the target role",
  "Clear achievements supported by measurable results",
];

export function Comparison() {
  return (
    <section className="section-spacing bg-surface">

      <div className="section-container">

        <div className="mx-auto max-w-3xl text-center">

          <p className="section-label">
            Built for the way hiring works
          </p>

          <h2 className="section-heading mt-4">
            A great-looking resume isn&apos;t always a{" "}
            <span className="gradient-text">
              great-performing resume.
            </span>
          </h2>

          <p className="section-description mt-5">
            Your resume needs to communicate your
            experience clearly to both hiring software
            and recruiters.
          </p>

        </div>

        <div className="mx-auto mt-12 grid max-w-5xl gap-6 md:grid-cols-2">

          {/* BEFORE OPTIMIZATION */}

          <article className="premium-card p-5 sm:p-7">

            <div className="mb-5 flex items-center gap-2">

              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-red-50 text-red-600">
                <Icon name="close" />
              </span>

              <h3 className="text-base font-bold text-zinc-900">
                Before optimization
              </h3>

            </div>

            <ResumePreview optimized={false} />

            <ul className="mt-7 space-y-4">

              {BEFORE.map((item) => (
                <li
                  key={item}
                  className="flex items-start gap-3 text-sm leading-relaxed text-zinc-600"
                >
                  <Icon
                    name="close"
                    className="mt-0.5 h-5 w-5 shrink-0 text-red-500"
                  />

                  {item}
                </li>
              ))}

            </ul>

            <div className="mt-6 rounded-xl border border-red-100 bg-red-50/60 p-4">

              <p className="text-xs font-semibold text-red-700">
                Example of vague wording
              </p>

              <p className="mt-2 text-sm italic leading-relaxed text-zinc-600">
                &quot;Responsible for sales tasks.&quot;
              </p>

            </div>

          </article>

          {/* AFTER OPTIMIZATION */}

          <article className="premium-card border-purple-200 p-5 sm:p-7">

            <div className="mb-5 flex items-center gap-2">

              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-green-50 text-green-600">
                <Icon name="check" />
              </span>

              <h3 className="text-base font-bold text-zinc-900">
                After optimization
              </h3>

            </div>

            <ResumePreview optimized />

            <ul className="mt-7 space-y-4">

              {AFTER.map((item) => (
                <li
                  key={item}
                  className="flex items-start gap-3 text-sm leading-relaxed text-zinc-600"
                >
                  <Icon
                    name="check"
                    className="mt-0.5 h-5 w-5 shrink-0 text-green-600"
                  />

                  {item}
                </li>
              ))}

            </ul>

            <div className="mt-6 rounded-xl border border-green-100 bg-green-50/60 p-4">

              <p className="text-xs font-semibold text-green-700">
                Example of results-focused wording
              </p>

              <p className="mt-2 text-sm italic leading-relaxed text-zinc-600">
                &quot;Grew regional sales by 22% in
                12 months.&quot;
              </p>

            </div>

          </article>

        </div>

        <p className="mx-auto mt-6 max-w-2xl text-center text-xs leading-relaxed text-zinc-500">
          These resume layouts and achievements are
          illustrative examples. Actual ATS behavior
          varies between employers and systems.
          Only include achievements that are accurate
          and supported by your experience.
        </p>

        {/* ADDITIONAL BENEFITS */}

        <div className="mx-auto mt-14 grid max-w-6xl gap-5 sm:grid-cols-2 lg:grid-cols-4">

          {[
            {
              icon: "scan" as const,
              title: "ATS compatibility",
              text: "Identify potential readability and parsing issues.",
            },
            {
              icon: "target" as const,
              title: "Role-focused insights",
              text: "Evaluate relevant skills and job keywords.",
            },
            {
              icon: "chart" as const,
              title: "Detailed analysis",
              text: "Understand your performance across scoring categories.",
            },
            {
              icon: "globe" as const,
              title: "India & UAE",
              text: "Analysis adapted to your selected job market.",
            },
          ].map((feature) => (
            <article
              key={feature.title}
              className="rounded-2xl border border-purple-100 bg-white p-5"
            >

              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-lavender text-primary">

                <Icon name={feature.icon} />

              </div>

              <h3 className="mt-4 text-sm font-bold text-zinc-900">
                {feature.title}
              </h3>

              <p className="mt-2 text-xs leading-relaxed text-zinc-500">
                {feature.text}
              </p>

            </article>
          ))}

        </div>

      </div>

    </section>
  );
}

/* ========================================
   FREQUENTLY ASKED QUESTIONS
======================================== */

const FAQS: {
  q: string;
  a: React.ReactNode;
}[] = [
  {
    q: "What is an ATS?",
    a: "An applicant tracking system (ATS) is software employers use to collect, organize, search and manage job applications. Some systems also help employers evaluate resumes against job requirements.",
  },
  {
    q: "Is the resume check really free?",
    a: "Yes. You can upload your resume, receive your ATS readiness score, review your priority issues and request your complete report by email without payment or creating an account.",
  },
  {
    q: "Which file types can I upload?",
    a: "We support PDF and Word (.docx) files up to 4 MB. For the best results, use a text-based PDF or Word document rather than a scanned or image-only PDF.",
  },
  {
    q: "What does my ATS score mean?",
    a: "Your score estimates how well your resume meets the readability, structure, keyword and other checks used by our analysis engine. It is not an official employer ATS score or a guarantee of an interview.",
  },
  {
    q: "Can freshers use this resume checker?",
    a: "Yes. Select the starting-my-career option when uploading your resume. The analysis takes your selected career level into account.",
  },
  {
    q: "Is my resume kept private?",
    a: (
      <>
        Please refer to our{" "}
        <Link
          href="/privacy"
          className="font-semibold text-primary underline underline-offset-2"
        >
          Privacy Policy
        </Link>{" "}
        for information about how we handle, store
        and retain your information.
      </>
    ),
  },
  {
    q: "Does this work for jobs in India and the UAE?",
    a: "Yes. Choose your target job market and career level during the analysis. Relevant checks, including contact information and recommended resume sections, are adapted to your selections.",
  },
  {
    q: "Can Posting Global rewrite my resume?",
    a: (
      <>
        We are preparing our professional resume
        writing service. Please{" "}
        <Link
          href="/contact"
          className="font-semibold text-primary underline underline-offset-2"
        >
          contact our team
        </Link>{" "}
        for availability, service inclusions and
        delivery information.
      </>
    ),
  },
  {
    q: "How can I receive my complete ATS report?",
    a: "After analyzing your resume, enter your email address in the report form and complete the security verification. Your full report link will be sent to your inbox.",
  },
];

export function Faq() {
  return (
    <section className="section-spacing bg-white">

      <div className="section-container">

        <div className="mx-auto max-w-2xl text-center">

          <p className="section-label">
            We&apos;re here to help
          </p>

          <h2 className="section-heading mt-4">
            Frequently asked{" "}
            <span className="gradient-text">
              questions.
            </span>
          </h2>

          <p className="section-description mt-5">
            Everything you need to know before
            getting started with Posting Global.
          </p>

        </div>

        <div className="mx-auto mt-12 max-w-3xl space-y-3">

          {FAQS.map((faq) => (
            <details
              key={faq.q}
              className="faq-item group overflow-hidden rounded-2xl border border-zinc-200 bg-white transition-colors hover:border-purple-200 open:border-purple-200 open:bg-lavender"
            >

              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 p-5 sm:p-6">

                <span className="text-sm font-semibold leading-relaxed text-zinc-900 sm:text-base">
                  {faq.q}
                </span>

                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-lavender text-primary transition-colors group-open:bg-primary group-open:text-white">

                  <Icon
                    name="plus"
                    className="h-4 w-4 group-open:hidden"
                  />

                  <Icon
                    name="minus"
                    className="hidden h-4 w-4 group-open:block"
                  />

                </span>

              </summary>

              <div className="px-5 pb-6 text-sm leading-relaxed text-zinc-600 sm:px-6">
                {faq.a}
              </div>

            </details>
          ))}

        </div>

        {/* SUPPORT CARD */}

        <div className="mx-auto mt-10 flex max-w-3xl flex-col items-center gap-4 rounded-2xl border border-purple-100 bg-lavender p-6 text-center sm:flex-row sm:text-left">

          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-white text-primary">

            <Icon
              name="mail"
              className="h-6 w-6"
            />

          </div>

          <div className="flex-1">

            <h3 className="font-bold text-zinc-900">
              Still have questions?
            </h3>

            <p className="mt-1 text-sm text-zinc-500">
              Our team is here to help.
            </p>

          </div>

          <Link
            href="/contact"
            className="btn-secondary shrink-0"
          >
            Contact us
            <Icon name="arrow" />
          </Link>

        </div>

      </div>

    </section>
  );
}

/* ========================================
   FOOTER LINKS
======================================== */

const FOOTER_LINKS = [
  {
    heading: "Explore",
    links: [
      { label: "Home", href: "/" },
      { label: "ATS Resume Checker", href: "/resume-checker" },
      { label: "Pricing", href: "/pricing" },
    ],
  },
  {
    heading: "Support",
    links: [
      { label: "Contact us", href: "/contact" },
    ],
  },
  {
    heading: "Legal",
    links: [
      { label: "Privacy Policy", href: "/privacy" },
      { label: "Terms & Conditions", href: "/terms" },
    ],
  },
];

/* ========================================
   PREMIUM FOOTER
======================================== */

export function Footer() {
  return (
    <footer className="bg-[#191919] text-white">

      <div className="section-container !px-5 py-9 sm:!px-6 sm:py-12">

        <div className="grid grid-cols-2 gap-x-5 gap-y-8 lg:grid-cols-[1.4fr_1fr_1fr_1fr] lg:gap-10">

          {/* BRAND INFORMATION */}

          <div className="col-span-2 min-w-0 lg:col-span-1">

            <Link
              href="/"
              aria-label="Posting Global homepage"
              className="inline-flex flex-col"
            >
              <span className="font-display text-3xl font-extrabold italic leading-none tracking-[-0.07em] text-white sm:text-4xl">
                posting
                <span className="text-purple-400">.</span>
              </span>

              <span className="mt-2 text-right text-[9px] font-semibold uppercase tracking-[0.35em] text-zinc-300">
                Global
              </span>
            </Link>

            <p className="mt-4 text-sm font-medium text-zinc-200">
              Your gateway to the dream job.
            </p>

            <p className="mt-2 max-w-xs text-sm leading-relaxed text-zinc-400">
              Helping job seekers build stronger resumes
              and take the next step in their careers.
            </p>

            <div className="mt-4 flex items-center gap-2 text-sm text-zinc-400">
              <Icon
                name="globe"
                className="h-4 w-4 shrink-0 text-purple-300"
              />
              Serving India & UAE
            </div>

            <a
              href={`mailto:${SUPPORT_EMAIL}`}
              className="mt-3 flex items-center gap-2 break-all text-sm text-purple-300 transition-colors hover:text-white"
            >
              <Icon
                name="mail"
                className="h-4 w-4 shrink-0"
              />
              {SUPPORT_EMAIL}
            </a>

          </div>

          {/* FOOTER NAVIGATION */}

          {FOOTER_LINKS.map((group) => (
            <div key={group.heading} className="min-w-0">

              <h3 className="text-sm font-bold text-white">
                {group.heading}
              </h3>

              <ul className="mt-3 space-y-3">
                {group.links.map((link) => (
                  <li key={link.href}>
                    <Link
                      href={link.href}
                      className="text-sm leading-relaxed text-zinc-400 transition-colors hover:text-purple-300"
                    >
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>

            </div>
          ))}

        </div>

      </div>

      {/* COPYRIGHT */}

      <div className="border-t border-white/10">
        <div className="section-container flex flex-col items-center justify-between gap-2 !px-5 py-5 text-center text-xs text-zinc-400 sm:flex-row sm:!px-6 sm:text-left">

          <p>
            © 2026 {BRAND_NAME}. All rights reserved.
          </p>

          <p>
            Built for your next career opportunity.
          </p>

        </div>
      </div>

    </footer>
  );
}