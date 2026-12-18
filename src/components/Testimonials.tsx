type Testimonial = {
  id: number;
  name: string;
  initials: string;
  profession: string;
  location: string;
  review: string;
  isExample?: boolean;
};

const TESTIMONIALS: Testimonial[] = [
  {
    id: 1,
    name: "Aman Najeeb",
    initials: "AN",
    profession: "Business Analyst",
    location: "Dubai, UAE",
    review:
      "Really happy with how my resume turned out. It looks much cleaner and more professional now. The whole process was easy, and the team was very helpful.",
  },
  {
    id: 2,
    name: "Customer name",
    initials: "CN",
    profession: "Experienced Professional",
    location: "UAE",
    review: "Customer feedback will appear here.",
    isExample: true,
  },
  {
    id: 3,
    name: "Customer name",
    initials: "CN",
    profession: "Career Switcher",
    location: "India",
    review: "Customer feedback will appear here.",
    isExample: true,
  },
];

export default function Testimonials() {
  const reviews = TESTIMONIALS;

  if (reviews.length === 0) return null;

  return (
    <section
      aria-labelledby="testimonials-heading"
      className="relative overflow-hidden border-b border-white/10 bg-[#21182e] py-10 text-white sm:py-16"
    >

      {/* BACKGROUND GLOW */}

      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-20 -top-20 h-72 w-72 rounded-full bg-purple-600/15 blur-[100px]"
      />

      <div className="section-container relative z-10 min-w-0 !px-5 sm:!px-6">

        {/* SECTION HEADING */}

        <div className="mx-auto max-w-2xl text-center">

          <p className="text-xs font-bold uppercase tracking-[0.18em] text-purple-300">
            Customer Stories
          </p>

          <h2
            id="testimonials-heading"
            className="mt-3 text-[28px] font-extrabold leading-tight tracking-tight text-white sm:text-4xl"
          >
            Real people.{" "}
            <span className="gradient-text-light">
              Real career journeys.
            </span>
          </h2>

          <p className="mx-auto mt-3 max-w-lg text-sm leading-relaxed text-zinc-400 sm:text-base">
            Every career has a story. Discover the
            experiences of our community.
          </p>

        </div>

        {/* TESTIMONIAL CARDS */}

        <div
          tabIndex={0}
          aria-label="Customer testimonials"
          className="mt-7 flex min-w-0 snap-x snap-mandatory gap-4 overflow-x-auto pb-4 md:grid md:grid-cols-2 md:overflow-visible lg:mt-10 lg:grid-cols-3"
        >

          {reviews.map((review) => (
            <article
              key={review.id}
              className="flex w-[88%] min-w-0 shrink-0 snap-start flex-col rounded-2xl border border-purple-400/15 bg-white/5 p-5 sm:w-[65%] sm:p-6 md:w-full"
            >

              {/* QUOTE ICON */}

              <div className="flex items-center justify-between gap-3">

                <svg
                  viewBox="0 0 24 24"
                  fill="currentColor"
                  className="h-8 w-8 text-purple-400"
                  aria-hidden="true"
                >
                  <path d="M10 5C5 7 3 10 3 15a4 4 0 1 0 4-4H6c0-2 2-4 4-5V5Zm11 0c-5 2-7 5-7 10a4 4 0 1 0 4-4h-1c0-2 2-4 4-5V5Z" />
                </svg>

                {review.isExample && (
                  <span className="text-xs text-zinc-400">
                    Example
                  </span>
                )}

              </div>

              {/* CUSTOMER REVIEW */}

              <blockquote className="mt-4 flex-1 break-words text-sm leading-relaxed text-zinc-200">
                &ldquo;{review.review}&rdquo;
              </blockquote>

              {/* CUSTOMER DETAILS */}

              <div className="mt-5 flex items-center gap-3 border-t border-white/10 pt-4">

                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-purple-400/20 bg-purple-500/20 text-sm font-bold text-purple-200">
                  {review.initials}
                </div>

                <div className="min-w-0">

                  <p className="break-words text-sm font-semibold text-white">
                    {review.name}
                  </p>

                  <p className="mt-1 break-words text-xs leading-relaxed text-zinc-400">
                    {review.profession} &middot; {review.location}
                  </p>

                </div>

              </div>

            </article>
          ))}

        </div>

        {/* MOBILE SWIPE INDICATOR */}

        {reviews.length > 1 && (
          <div className="mt-2 flex items-center justify-center gap-2 text-xs text-purple-300 md:hidden">
            <span>Swipe to explore more stories</span>

            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="h-4 w-4"
              aria-hidden="true"
            >
              <path d="M5 12h14m-7-7 7 7-7 7" />
            </svg>
          </div>
        )}

      </div>
    </section>
  );
}