import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Rating, Service Standards & Account Suspension Policy | Treno Mechanic",
  description:
    "Read the Treno Mechanic Rating, Service Standards and Account Suspension Policy operated by Regal Application LLC.",
};

export default function SuspensionPolicyLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
