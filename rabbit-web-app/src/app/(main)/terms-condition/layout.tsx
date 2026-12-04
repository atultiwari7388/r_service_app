import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Terms & Conditions | TrenoOps",
  description:
    "Review the Terms and Conditions for using TrenoOps fleet maintenance, dispatch, and roadside repair services.",
  alternates: {
    canonical: "https://www.trenoops.com/terms-condition",
  },
  robots: {
    index: true,
    follow: true,
  },
  openGraph: {
    title: "Terms & Conditions | TrenoOps",
    url: "https://www.trenoops.com/terms-condition",
    siteName: "TrenoOps",
    type: "website",
  },
};

export default function TermsConditionLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
