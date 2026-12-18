import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Privacy Policy | Treno Mechanic",
  description:
    "Read the Treno Mechanic Privacy Policy operated by Regal Application LLC.",
};

export default function PrivacyPolicyLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
