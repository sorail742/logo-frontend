import { Suspense } from "react";
import type { Metadata } from "next";
import { PublicProof } from "@/components/apparel/public-proof";

export const metadata: Metadata = { title: "BAT | Marka Guinée", robots: { index: false, follow: false } };

export default function PublicProofPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:py-10">
      <Suspense>
        <PublicProof />
      </Suspense>
    </div>
  );
}
