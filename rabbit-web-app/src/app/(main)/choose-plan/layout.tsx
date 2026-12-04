import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Fleet Subscription Plans | TrenoOps",
  description:
    "Compare TrenoOps fleet management subscription plans for trucks and trailers across the USA, Canada, and Mexico.",
  alternates: {
    canonical: "https://www.trenoops.com/choose-plan",
  },
  robots: {
    index: true,
    follow: true,
  },
  openGraph: {
    title: "Fleet Subscription Plans | TrenoOps",
    url: "https://www.trenoops.com/choose-plan",
    siteName: "TrenoOps",
    type: "website",
  },
};

export default function ChoosePlanLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
