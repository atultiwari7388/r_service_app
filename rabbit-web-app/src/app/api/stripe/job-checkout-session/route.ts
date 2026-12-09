import { NextResponse } from "next/server";
import { stripe, getAppBaseUrl } from "@/lib/stripe";
import { db } from "@/lib/firebase";
import { doc, getDoc } from "firebase/firestore";
import {
  canCustomerSignOff,
  canPayUpfront,
  getAcceptedOffer,
  type WorkflowJob,
} from "@/lib/jobWorkflow";
import { roundMoney } from "@/lib/commission";

interface JobCheckoutRequestBody {
  jobId: string;
  effectiveUserId: string;
  mechanicId: string;
  mechanicName?: string;
  serviceName?: string;
  paymentStage?: "upfront" | "final";
  amount: number;
  calculatedAmount?: number;
  upfrontAmount?: number;
  hoursWorked?: number;
  perHourCharges?: number;
  perHourTotal?: number;
  arrivalCharges?: number;
  fixCharges?: number;
  currency?: string;
  userEmail?: string;
  originUrl?: string;
}

export async function POST(req: Request) {
  try {
    const body: JobCheckoutRequestBody = await req.json();
    const {
      jobId,
      effectiveUserId,
      mechanicId,
      mechanicName = "Assigned Mechanic",
      serviceName = "Roadside Assistance",
      paymentStage = "upfront",
      amount,
      calculatedAmount,
      upfrontAmount,
      hoursWorked,
      perHourCharges,
      perHourTotal,
      arrivalCharges,
      fixCharges,
      currency = "USD",
      userEmail,
      originUrl,
    } = body;

    if (!jobId || !effectiveUserId || !mechanicId) {
      return NextResponse.json(
        { error: "jobId, effectiveUserId, and mechanicId are required" },
        { status: 400 }
      );
    }

    let numAmount = roundMoney(
      typeof amount === "number" ? amount : parseFloat(String(amount || "0"))
    );

    const rawId = jobId.replace(/^#/, "");
    let jobData: (WorkflowJob & Record<string, any>) | null = null;
    for (const candidate of [`#${rawId}`, rawId]) {
      try {
        const snap = await getDoc(doc(db, "jobs", candidate));
        if (snap.exists()) {
          jobData = snap.data() as WorkflowJob & Record<string, any>;
          break;
        }
      } catch (readErr) {
        console.warn(`job-checkout-session: could not read jobs/${candidate}:`, readErr);
      }
    }

    if (jobData) {
      const accepted = getAcceptedOffer(jobData) as Record<string, any> | undefined;
      if (!accepted || accepted.mId !== mechanicId) {
        return NextResponse.json(
          { error: "Mechanic does not match the accepted offer." },
          { status: 409 }
        );
      }

      if (paymentStage === "upfront") {
        if (!canPayUpfront(jobData)) {
          return NextResponse.json(
            {
              error:
                jobData.status >= 3
                  ? "Arrival / upfront charges are already paid."
                  : "Upfront payment unlocks once you accept an offer.",
            },
            { status: 409 }
          );
        }

        const arrival = Number(accepted.arrivalCharges) || 0;
        const fix = Number(accepted.fixPrice) || 0;
        const isFix = Boolean(jobData.fixPriceEnabled) || (arrival <= 0 && fix > 0);
        const authoritative = isFix ? (fix > 0 ? fix : arrival) : arrival > 0 ? arrival : fix;
        if (authoritative > 0) {
          numAmount = roundMoney(authoritative);
        }
      } else {
        // Final completion stage: allow customer bargained/agreed positive amount
        if (!canCustomerSignOff(jobData)) {
          return NextResponse.json(
            { error: "Final payment unlocks once the mechanic marks the job complete." },
            { status: 409 }
          );
        }
      }
    }

    const unitAmountCents = Math.round(numAmount * 100);
    if (isNaN(unitAmountCents) || unitAmountCents <= 0) {
      return NextResponse.json(
        { error: "Invalid payment amount. Amount must be greater than $0.00." },
        { status: 400 }
      );
    }

    const cleanEmail = (userEmail || "").trim();
    const jobDocId = jobId.startsWith("#") ? jobId : `#${jobId}`;
    const appUrl =
      originUrl && !originUrl.includes("localhost")
        ? originUrl.replace(/\/+$/, "")
        : getAppBaseUrl(req);

    let customerId: string | undefined = undefined;
    if (cleanEmail) {
      try {
        const existingCustomers = await stripe.customers.list({
          email: cleanEmail,
          limit: 1,
        });
        if (existingCustomers.data.length > 0) {
          customerId = existingCustomers.data[0].id;
        } else {
          const newCust = await stripe.customers.create({
            email: cleanEmail,
            metadata: {
              userId: effectiveUserId,
              platform: "Treno Fleet - Road Service",
            },
          });
          customerId = newCust.id;
        }
      } catch (custErr) {
        console.warn("Stripe customer lookup warning:", custErr);
      }
    }

    const stageLabel =
      paymentStage === "final" ? "Final Labour Balance" : "Arrival / Upfront Charges";

    const session = await stripe.checkout.sessions.create({
      customer: customerId,
      customer_email: customerId ? undefined : cleanEmail || undefined,
      client_reference_id: effectiveUserId,
      mode: "payment",
      line_items: [
        {
          price_data: {
            currency: currency.toLowerCase(),
            product_data: {
              name: `${serviceName} (${stageLabel})`,
              description: `Job #${rawId} • Mechanic: ${mechanicName}`,
            },
            unit_amount: unitAmountCents,
          },
          quantity: 1,
        },
      ],
      metadata: {
        type: "job_payment",
        paymentStage,
        jobId: rawId,
        jobDocId,
        effectiveUserId,
        mechanicId,
        mechanicName,
        serviceName,
        amountPaid: String(numAmount),
        calculatedAmount: String(calculatedAmount ?? numAmount),
        upfrontAmount: String(upfrontAmount ?? 0),
        hoursWorked: String(hoursWorked ?? 0),
        perHourCharges: String(perHourCharges ?? 0),
        perHourTotal: String(perHourTotal ?? 0),
        arrivalCharges: String(arrivalCharges ?? 0),
        fixCharges: String(fixCharges ?? 0),
        currency: currency.toUpperCase(),
        payMode: "Online",
      },
      success_url: `${appUrl}/my-jobs/${rawId}?payment_success=true&payment_stage=${paymentStage}&session_id={CHECKOUT_SESSION_ID}&mechanicId=${mechanicId}&agreed_amount=${numAmount}`,
      cancel_url: `${appUrl}/my-jobs/${rawId}?payment_cancelled=true`,
    });

    return NextResponse.json({
      url: session.url,
      sessionId: session.id,
    });
  } catch (err: any) {
    console.error("Stripe job-checkout-session creation error:", err);
    return NextResponse.json(
      { error: err?.message || "Internal server error creating job checkout session" },
      { status: 500 }
    );
  }
}
