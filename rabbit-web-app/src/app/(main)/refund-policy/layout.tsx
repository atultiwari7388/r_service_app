import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Refund Policy | TrenoOps",
  description:
    "Learn about TrenoOps's refund and cancellation policy for service requests and fleet subscriptions.",
  alternates: {
    canonical: "https://www.trenoops.com/refund-policy",
  },
  robots: {
    index: true,
    follow: true,
  },
  openGraph: {
    title: "Refund Policy | TrenoOps",
    url: "https://www.trenoops.com/refund-policy",
    siteName: "TrenoOps",
    type: "website",
  },
};

export default function RefundPolicyLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
