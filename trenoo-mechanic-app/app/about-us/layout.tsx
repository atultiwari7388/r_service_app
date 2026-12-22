import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "About Us | Treno Mechanic",
  description:
    "Treno Mechanic connects roadside mechanics and service providers with truck drivers, owner-operators, and fleet owners for semi-trucks and trailers.",
};

export default function AboutUsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
