import type { Metadata } from "next";
import ContactUsComp from "@/components/contactUs/ContactUsComp";

export const metadata: Metadata = {
  title: "Contact Us - TrenoOps",
  description:
    "Get in touch with TrenoOps for inquiries, support, or feedback. We're here to help you with your fleet and roadside repair needs.",
  keywords:
    "Contact Us, TrenoOps, Truck Repair, Fleet Management Support, Customer Inquiries",
  alternates: {
    canonical: "https://www.trenoops.com/contact-us",
  },
  robots: {
    index: true,
    follow: true,
  },
  openGraph: {
    title: "Contact Us - TrenoOps",
    description:
      "Reach out to TrenoOps for questions or support regarding our trucking & repair services.",
    url: "https://www.trenoops.com/contact-us",
    siteName: "TrenoOps",
    images: [
      {
        url: "https://www.trenoops.com/images/contact-us.jpg",
        width: 1200,
        height: 630,
        alt: "Contact TrenoOps",
      },
    ],
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Contact Us - TrenoOps",
    description:
      "Have questions? Contact TrenoOps for assistance with our fleet and roadside repair services.",
    images: ["https://www.trenoops.com/images/contact-us.jpg"],
  },
};

export default function ContactUsPage() {
  return <ContactUsComp />;
}
