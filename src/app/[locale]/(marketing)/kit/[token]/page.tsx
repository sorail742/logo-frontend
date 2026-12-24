import { Suspense } from "react";
import type { Metadata } from "next";
import { PublicKit } from "@/components/kit/public-kit";

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default function PublicKitPage() {
  return (
    <div className="mx-auto max-w-6xl px-3 py-6 sm:px-4 sm:py-10">
      <Suspense>
        <PublicKit />
      </Suspense>
    </div>
  );
}
