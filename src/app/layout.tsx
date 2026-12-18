import type { Metadata } from "next";
import { Suspense } from "react";

import {
  Inter,
  Plus_Jakarta_Sans,
  Geist_Mono,
} from "next/font/google";

import WebsiteVisitTracker from
  "@/components/WebsiteVisitTracker";

import "./globals.css";

const inter = Inter({
  variable: "--font-geist-sans",
  subsets: ["latin"],
  display: "swap",
});

const jakarta = Plus_Jakarta_Sans({
  variable: "--font-heading",
  subsets: ["latin"],
  display: "swap",
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(
    "https://www.postingglobal.com"
  ),

  title: {
    default:
      "Free ATS Resume Checker | Posting Global",
    template: "%s | Posting Global",
  },

  description:
    "Your gateway to the dream job. Check your ATS resume score, discover missing keywords, improve your resume, and explore professional resume writing services with Posting Global.",

  keywords: [
    "ATS Resume Checker",
    "Free ATS Checker",
    "Resume Score Checker",
    "Resume Analysis",
    "ATS Friendly Resume",
    "Professional Resume Writing",
    "Resume Optimization",
    "CV Writing Services",
    "Posting Global",
    "Resume Services Dubai",
    "Resume Services India",
  ],

  applicationName: "Posting Global",

  openGraph: {
    title:
      "Posting Global | Your Gateway to the Dream Job",

    description:
      "Build a stronger resume with free ATS analysis, actionable insights, and professional resume writing services.",

    url: "https://www.postingglobal.com",
    siteName: "Posting Global",
    type: "website",
    locale: "en_US",
  },

  twitter: {
    card: "summary",

    title:
      "Posting Global | Free ATS Resume Checker",

    description:
      "Check your resume, improve your ATS score, and take the next step in your career.",
  },

  robots: {
    index: true,
    follow: true,
  },
};

export default function RootLayout({
  children,
}: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${jakarta.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">

        {children}

        <Suspense fallback={null}>
          <WebsiteVisitTracker />
        </Suspense>

      </body>
    </html>
  );
}