// import ServiceComponent from "./components/ServiceComponent";
// import AboutSection from "./components/AboutComp";
// import BookingSection from "./components/BookService";
// import TestimonialsList from "./components/TestimonalList";
// import CustomCarousel from "./components/CustomCarosuel";
// import WhyTrenoops from "./components/WhyTrenoops";

// export const metadata = {
//   title: "Home - Trenoops",
//   description:
//     "Welcome to Treenoops, your trusted partner for automotive services. Explore our services, book an appointment, and read testimonials from satisfied customers.",
//   keywords:
//     "Home, Treenoops, Automotive Services, Car Repair, Truck Services, Customer Testimonials, Book Service",
//   robots: "index, follow",
//   openGraph: {
//     title: "Home - Treenoops",
//     description:
//       "Discover Treenoops, your go-to destination for reliable automotive services. Book your service today!",
//     url: "https://www.trenoops.com",
//     image: "https://www.trenoops.com/images/home.jpg",
//     type: "website",
//   },
//   twitter: {
//     card: "summary_large_image",
//     title: "Home - Treenoops",
//     description:
//       "Welcome to Treenoops, your trusted partner for automotive services. Explore our services and book an appointment today!",
//     image: "https://www.trenoops.com/images/home.jpg",
//   },
// };

// export default function Home() {
//   return (
//     <div className="flex flex-col min-h-screen">
//       <main className="flex-grow">
//         <BookingSection />
//       </main>
//       {/* <TestimonialsList /> */}
//       <ServiceComponent />
//       <WhyTrenoops />
//       <AboutSection />
//       <TestimonialsList />
//       <CustomCarousel />
//     </div>
//   );
// }

// 4_december_3:40
import type { Metadata } from "next";
import dynamic from "next/dynamic";

import ServiceComponent from "./components/ServiceComponent";
import AboutSection from "./components/AboutComp";
import BookingSection from "./components/BookService";
import WhyTrenoops from "./components/WhyTrenoops";

const TestimonialsList = dynamic(() => import("./components/TestimonalList"), {
  loading: () => <div className="h-48" />,
});
const CustomCarousel = dynamic(() => import("./components/CustomCarosuel"), {
  loading: () => <div className="h-64" />,
});

// export const metadata: Metadata = {
//   title: "Fleet Management Software for Trucking | TrenoOps",

//   description:
//     "Manage truck dispatch, fleet maintenance, compliance reminders and roadside assistance with TrenoOps. Simplify trucking operations across the USA and Canada.",

//   alternates: {
//     canonical: "https://www.trenoops.com/",
//   },

//   robots: {
//     index: true,
//     follow: true,
//   },

//   openGraph: {
//     title: "Fleet Management Software for Trucking | TrenoOps",
//     description:
//       "Manage truck dispatch, fleet maintenance, compliance reminders and roadside assistance with TrenoOps. Simplify trucking operations across America, Canada & Mexico.",
//     url: "https://www.trenoops.com/",
//     siteName: "TrenoOps",
//     images: [
//       {
//         url: "https://www.trenoops.com/images/home.jpg",
//         width: 1200,
//         height: 630,
//         alt: "TrenoOps fleet management software for trucking companies",
//       },
//     ],
//     locale: "en_US",
//     type: "website",
//   },

//   twitter: {
//     card: "summary_large_image",
//     title: "Fleet Management Software for Trucking | TrenoOps",
//     description:
//       "Manage truck dispatch, fleet maintenance, compliance reminders and roadside assistance with TrenoOps.",
//     images: ["https://www.trenoops.com/images/home.jpg"],
//   },
// };

export const metadata: Metadata = {
  title: "Fleet Management Software for Trucking | TrenoOps",

  description:
    "Simplify trucking operations with TrenoOps fleet management software. Manage fleet maintenance, truck dispatch, vehicle tracking, compliance and roadside assistance in one platform.",

  keywords: [
    "fleet management software",
    "fleet management software for trucking",
    "trucking fleet management software",
    "truck fleet management software",
    "fleet maintenance software",
    "truck maintenance software",
    "fleet tracking software",
    "truck dispatch software",
    "fleet management platform",
    "fleet operations software",
    "fleet maintenance management software",
    "fleet compliance software",
    "truck fleet maintenance software",
    "commercial fleet management software",
    "nearest mechanic to me",
    "mechanic near me",
    "trucking management software",
  ],

  alternates: {
    canonical: "https://www.trenoops.com/",
  },

  openGraph: {
    title: "Fleet Management Software for Trucking | TrenoOps",
    description:
      "Manage trucking operations, fleet maintenance, dispatch and compliance with TrenoOps.",
    url: "https://www.trenoops.com/",
    siteName: "TrenoOps",
    type: "website",
  },
};

export default function Home() {
  return (
    <div className="flex flex-col min-h-screen">
      <main className="flex-grow">
        <BookingSection />
      </main>

      {/* <TestimonialsList /> */}

      <ServiceComponent />
      <WhyTrenoops />
      <AboutSection />
      <TestimonialsList />
      <CustomCarousel />
    </div>
  );
}
