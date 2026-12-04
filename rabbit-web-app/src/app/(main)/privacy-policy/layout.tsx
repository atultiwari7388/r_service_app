import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Privacy Policy | TrenoOps",
  description:
    "Read how TrenoOps collects, uses, and protects your fleet, vehicle, and personal information.",
  alternates: {
    canonical: "https://www.trenoops.com/privacy-policy",
  },
  robots: {
    index: true,
    follow: true,
  },
  openGraph: {
    title: "Privacy Policy | TrenoOps",
    url: "https://www.trenoops.com/privacy-policy",
    siteName: "TrenoOps",
    type: "website",
  },
};

export default function PrivacyPolicyLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
