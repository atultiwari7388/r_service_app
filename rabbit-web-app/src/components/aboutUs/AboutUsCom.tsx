"use client";

import React from "react";
import Link from "next/link";

const TRENOOPS_CAPABILITIES = [
  "Manage multiple companies, trucks, and trailers.",
  "Keep service records and upload invoices for each vehicle.",
  "Receive automatic service and inspection reminders.",
  "Track truck mileage and trailer operating hours.",
  "Find a Roadside Mechanic in One Click.",
  "Manage drivers, vehicle assignments, and team access.",
  "Track expenses, payments, and outstanding balances.",
  "Review maintenance and financial reports.",
];

export default function AboutUsComponent() {
  return (
    <div className="min-h-screen bg-gradient-to-b from-white to-gray-100">
      <div className="container mx-auto px-4 py-12 sm:py-16">
        <div className="max-w-4xl mx-auto">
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

            <section className="space-y-4">
              <h2 className="text-xl font-bold text-gray-900">
                What you can do with TrenoOps
              </h2>
              <ul className="space-y-2.5 pl-1">
                {TRENOOPS_CAPABILITIES.map((item) => (
                  <li key={item} className="flex items-start gap-2.5">
                    <span className="text-[#F96176] font-bold mt-0.5">•</span>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </section>

            <div className="rounded-xl bg-gray-50 border border-gray-200 px-5 py-4 text-sm text-gray-700">
              For dispatch and load management,{" "}
              <Link
                href="/login"
                className="font-semibold text-[#F96176] hover:underline"
              >
                sign in
              </Link>{" "}
              to the TrenoOps website.
            </div>

            <section className="space-y-2">
              <p>
                Our mission is to make fleet management affordable and easy to
                use, helping trucking businesses reduce downtime and control
                costs.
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
              <p className="text-[11px] font-semibold tracking-wider text-gray-400 uppercase">
                TrenoOps / MOBILE APP / ABOUT US
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
