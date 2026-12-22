"use client";

import React from "react";

const TRENOOPS_FEATURE_SECTIONS = [
  {
    title: "Maintenance and automatic service alerts",
    body: "Keep service records, invoices, and repair costs together for each vehicle. Get reminders based on mileage, operating hours, or dates for oil changes, filters, wheel alignments, tire service, reefer maintenance, annual inspections, and smog tests.",
  },
  {
    title: "Find a Roadside Mechanic in One Click",
    body: "Select your vehicle, choose a service, and share your location. Receive quotes from roadside mechanics through the Treno Mechanic network and follow the progress of your job.",
  },
  {
    title: "Fleet and team management",
    body: "Manage multiple companies, trucks, and trailers. Assign vehicles to drivers and manage access for co-owners, managers, accountants, and drivers.",
  },
  {
    title: "Dispatch and load management",
    body: "On the website, create loads, assign a driver or carrier, organize pickup and delivery details, and track load status.",
  },
  {
    title: "Accounting and expenses",
    body: "Track invoices, partial payments, and outstanding balances. Record payment methods, write checks, and organize repair costs and other business expenses.",
  },
  {
    title: "Reports and Excel imports",
    body: "Review service history, expenses, and operational reports. Import existing records from Excel through the website.",
  },
];

export default function AboutUsComponent() {
  return (
    <div className="min-h-screen bg-gradient-to-b from-white to-gray-100">
      <div className="container mx-auto px-4 py-12 sm:py-16">
        <div className="max-w-5xl mx-auto">
          <div className="text-center mb-8">
            <h1 className="text-3xl sm:text-5xl font-bold text-gray-900">
              About Us
            </h1>
            <p className="mt-3 text-lg sm:text-xl font-semibold text-[#F96176]">
              Fleet Management Made Simple
            </p>
          </div>

          <div className="bg-white rounded-2xl shadow-lg border border-gray-200/80 p-6 sm:p-10 md:p-12 space-y-8 text-gray-700 leading-relaxed text-sm sm:text-base">
            <p>
              TrenoOps was founded by logistics professionals and built with real
              truckers in mind. It helps truck drivers, owner-operators, and
              fleet managers keep track of maintenance, costs, and daily
              operations for semi-trucks and trailers.
            </p>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {TRENOOPS_FEATURE_SECTIONS.map((section) => (
                <section
                  key={section.title}
                  className="rounded-xl border border-gray-200/80 bg-gray-50/70 p-5 space-y-2"
                >
                  <h2 className="text-lg font-semibold text-gray-900">
                    {section.title}
                  </h2>
                  <p className="text-sm text-gray-700 leading-relaxed">
                    {section.body}
                  </p>
                </section>
              ))}
            </div>

            <section className="space-y-3">
              <h2 className="text-xl font-semibold text-gray-900">
                Our mission and vision
              </h2>
              <p>
                Our mission is to make fleet management affordable and easy to
                use, helping trucking businesses reduce downtime and control
                costs. Our vision is to connect fleet owners, drivers, and
                roadside service providers across North America through one
                platform.
              </p>
            </section>

            <div className="pt-6 border-t border-gray-200 text-center space-y-3">
              <p className="text-base sm:text-lg font-bold text-gray-900">
                One Platform. Complete Fleet Management.
              </p>
              <p className="text-sm text-gray-700">
                TrenoOps is a product of Regal Application LLC, based in Fresno,
                California, USA.
              </p>
              <p className="text-sm text-gray-700">
                <a
                  href="https://www.trenoops.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[#F96176] hover:underline font-medium"
                >
                  www.trenoops.com
                </a>{" "}
                •{" "}
                <a
                  href="mailto:team@trenoops.com"
                  className="text-[#F96176] hover:underline font-medium"
                >
                  team@trenoops.com
                </a>
              </p>
              <p className="text-xs text-gray-500">
                © 2026 Regal Application LLC. All Rights Reserved.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
