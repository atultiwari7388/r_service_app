import type { Metadata } from "next";
import BookingSection from "@/app/(main)/(home)/components/BookService";

export const metadata: Metadata = {
  title: "Find a Truck & Trailer Mechanic Near You | TrenoOps",
  description:
    "Request 24/7 roadside truck repair, mobile mechanics, and workshop services near your location with TrenoOps.",
  alternates: {
    canonical: "https://www.trenoops.com/find-mechanic",
  },
  robots: {
    index: true,
    follow: true,
  },
  openGraph: {
    title: "Find a Truck & Trailer Mechanic Near You | TrenoOps",
    description:
      "Request roadside assistance and trusted truck repair workshops across the USA & Canada.",
    url: "https://www.trenoops.com/find-mechanic",
    siteName: "TrenoOps",
    type: "website",
  },
};

export default function FindMechanicPage() {
  return (
    <main className="flex-grow w-full max-w-full overflow-x-hidden">
      <BookingSection />
    </main>
  );
}
