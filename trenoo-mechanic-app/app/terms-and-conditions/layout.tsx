import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Service Provider Terms and Conditions | Treno Mechanic",
  description:
    "Read the Treno Mechanic Service Provider Terms and Conditions operated by Regal Application LLC.",
};

export default function TermsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
