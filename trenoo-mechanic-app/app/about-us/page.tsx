import React from "react";
import LegalPageShell from "@/components/layout/LegalPageShell";

const FEATURE_SECTIONS = [
  {
    title: "Roadside service requests",
    body: "Receive requests from drivers and fleet owners through TrenoOps. Review the service needed and the breakdown location before submitting a quote.",
  },
  {
    title: "Services and pricing",
    body: "Choose the services you offer, set your arrival charges and hourly labor rates, and update your availability.",
  },
  {
    title: "Job management",
    body: "Accept jobs, navigate to the breakdown location, and update the job status so customers can follow progress. Review completed jobs in your service history.",
  },
  {
    title: "Workshops, technicians, and vehicles",
    body: "Manage multiple workshops and service vehicles from one account. Check technician availability and assign jobs to your team.",
  },
  {
    title: "Earnings and settlements",
    body: "Review job earnings, administrative charges, payment history, and settlement details.",
  },
];

export default function AboutUsPage() {
  return (
    <LegalPageShell
      title="About Us"
      subtitle="Connecting Roadside Mechanics with Truck Drivers and Fleet Owners"
    >
      <section className="space-y-4">
        <p>
          Treno Mechanic connects roadside mechanics and service providers with
          truck drivers, owner-operators, and fleet owners who need help with
          semi-trucks and trailers.
        </p>
        <p>
          Whether you work independently or run several workshops, you can
          manage service requests, coordinate your technicians, and follow each
          job from the first quote to completion.
        </p>
      </section>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-2">
        {FEATURE_SECTIONS.map((section) => (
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

      <section className="space-y-3 pt-2">
        <h2 className="text-xl font-semibold text-gray-900">
          Our mission and vision
        </h2>
        <p>
          Our mission is to help roadside mechanics grow their businesses and
          help drivers and fleet owners reduce downtime. Our vision is a trusted
          roadside service network across North America for semi-trucks and
          trailers.
        </p>
      </section>

      <div className="pt-6 border-t border-gray-200 space-y-3 text-center">
        <p className="text-base sm:text-lg font-bold text-gray-900">
          You Keep Trucks Moving. We Help Your Business Grow.
        </p>
        <p className="text-sm text-gray-700">
          Treno Mechanic is a product of Regal Application LLC, based in Fresno,
          California, USA.
        </p>
        <p className="text-sm text-gray-700">
          <a
            href="https://www.trenomechanic.com"
            target="_blank"
            rel="noopener noreferrer"
            className="text-[#F96176] hover:underline font-medium"
          >
            www.trenomechanic.com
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
        <p className="text-[11px] font-semibold tracking-wider text-gray-400 uppercase">
          Treno Mechanic / WEBSITE / ABOUT US
        </p>
      </div>
    </LegalPageShell>
  );
}
