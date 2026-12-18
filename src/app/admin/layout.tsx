import type { Metadata } from "next";
import { Suspense, type ReactNode } from "react";

import AdminNavigation from
  "@/components/AdminNavigation";

export const metadata: Metadata = {
  robots: {
    index: false,
    follow: false,
  },
  referrer: "no-referrer",
};

export default function AdminLayout({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <div className="min-h-screen bg-zinc-50">
      <Suspense fallback={null}>
        <AdminNavigation />
      </Suspense>

      {children}
    </div>
  );
}