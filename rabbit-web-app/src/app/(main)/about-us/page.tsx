import type { Metadata } from "next";
import AboutUsComponent from "@/components/aboutUs/AboutUsCom";

export const metadata: Metadata = {
  title: "About Us - TrenoOps",
  description:
    "Fleet Management Made Simple. TrenoOps helps truck drivers, owner-operators, and fleet managers keep track of maintenance, costs, and daily operations for semi-trucks and trailers.",
  keywords:
    "About Us, TrenoOps, Automotive Services, Truck & Trailer Care, Fleet Maintenance",
  alternates: {
    canonical: "https://www.trenoops.com/about-us",
  },
  robots: {
    index: true,
    follow: true,
  },
  openGraph: {
    title: "About Us - TrenoOps",
    description:
      "Learn about TrenoOps's mission, values, and the dedicated team behind our trucking & repair platform.",
    url: "https://www.trenoops.com/about-us",
    siteName: "TrenoOps",
    images: [
      {
        url: "https://www.trenoops.com/images/about-us.jpg",
        width: 1200,
        height: 630,
        alt: "About TrenoOps",
      },
    ],
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "About Us - TrenoOps",
    description:
      "Discover TrenoOps, a leader in trucking & roadside repair services across the USA.",
    images: ["https://www.trenoops.com/images/about-us.jpg"],
  },
};

const AboutUs: React.FC = () => {
  return <AboutUsComponent />;
};

export default AboutUs;
