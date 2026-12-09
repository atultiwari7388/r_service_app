import { NextResponse } from "next/server";
import { stripe } from "@/lib/stripe";
import { db } from "@/lib/firebase";
import { doc, getDoc, updateDoc } from "firebase/firestore";
import { JOB_STATUS, getAcceptedOffer, type WorkflowJob } from "@/lib/jobWorkflow";

export async function POST(req: Request) {
  try {
    const { sessionId, jobId, effectiveUserId, mechanicId } = await req.json();

    if (!sessionId || !jobId) {
      return NextResponse.json(
        { error: "sessionId and jobId are required" },
        { status: 400 }
      );
    }

    const session = await stripe.checkout.sessions.retrieve(sessionId);

    if (session.payment_status !== "paid" && session.status !== "complete") {
      return NextResponse.json(
        { error: "Payment not completed yet", status: session.status },
        { status: 400 }
      );
    }

    const paymentStage =
      session.metadata?.paymentStage === "final" ? "final" : "upfront";
    const rawJobId = jobId.replace(/^#/, "");
    const jobDocId = jobId.startsWith("#") ? jobId : `#${jobId}`;
    const targetUserId =
      effectiveUserId ||
      session.metadata?.effectiveUserId ||
      session.client_reference_id;
    const targetMechanicId = mechanicId || session.metadata?.mechanicId;
    const amount = (session.amount_total || 0) / 100;
    const currency = (session.currency || "usd").toUpperCase();
    const paymentIntentId =
      typeof session.payment_intent === "string"
        ? session.payment_intent
        : session.payment_intent?.id || null;
    const nowIso = new Date().toISOString();

    // Best-effort server write (client handler also syncs user history & settlements)
    try {
      const jobRef = doc(db, "jobs", jobDocId);
      const jobSnap = await getDoc(jobRef);
      if (jobSnap.exists()) {
        const jobData = jobSnap.data() as WorkflowJob & Record<string, any>;
        const accepted = getAcceptedOffer(jobData);

        if (paymentStage === "upfront" && jobData.status < JOB_STATUS.ARRIVAL_PAID) {
          const updatedMechanicsOffer = (jobData.mechanicsOffer || []).map((offer) =>
            offer === accepted
              ? { ...offer, status: JOB_STATUS.ARRIVAL_PAID, isPaid: true, paidAmount: amount }
              : offer
          );

          await updateDoc(jobRef, {
            status: JOB_STATUS.ARRIVAL_PAID,
            payMode: "Online",
            paymentStatus: "paid",
            isPaid: true,
            paidAmount: amount,
            upfrontPaidAmount: amount,
            upfrontPayMode: "Online",
            upfrontPaymentStatus: "paid",
            paidCurrency: currency,
            stripeSessionId: session.id,
            ...(paymentIntentId ? { stripePaymentIntentId: paymentIntentId } : {}),
            paidAt: nowIso,
            mechanicsOffer: updatedMechanicsOffer,
          });
        } else if (paymentStage === "final" && !jobData.customerSignOff) {
          const upfrontPaid = Number(jobData.upfrontPaidAmount ?? 0);
          const totalPaid = Math.round((upfrontPaid + amount) * 100) / 100;
          const updatedMechanicsOffer = (jobData.mechanicsOffer || []).map((offer) =>
            offer === accepted
              ? { ...offer, status: JOB_STATUS.COMPLETED, customerSignOff: true }
              : offer
          );

          await updateDoc(jobRef, {
            status: JOB_STATUS.COMPLETED,
            customerSignOff: true,
            customerSignOffRejected: false,
            customerSignOffAt: new Date(),
            completedAt: new Date(),
            finalPayMode: "Online",
            finalPaymentMethod: "stripe",
            finalPaymentStatus: "paid",
            finalPaidAmount: amount,
            finalPaymentPaid: true,
            paidAmount: totalPaid,
            totalPaidAmount: totalPaid,
            finalDiagnosedAmount: totalPaid,
            ...(paymentIntentId ? { finalStripePaymentIntentId: paymentIntentId } : {}),
            mechanicsOffer: updatedMechanicsOffer,
          });
        }
      }
    } catch (serverErr) {
      console.warn("Server Firestore sync warning (client will finalize):", serverErr);
    }

    return NextResponse.json({
      success: true,
      verified: true,
      paymentStage,
      jobId: rawJobId,
      jobDocId,
      targetUserId,
      targetMechanicId,
      status: paymentStage === "final" ? JOB_STATUS.COMPLETED : JOB_STATUS.ARRIVAL_PAID,
      payMode: "Online",
      isPaid: true,
      amount,
      currency,
      stripeSessionId: session.id,
      stripePaymentIntentId: paymentIntentId,
      metadata: session.metadata || {},
      paidAt: nowIso,
    });
  } catch (err: any) {
    console.error("Error verifying job payment:", err);
    return NextResponse.json(
      { error: err?.message || "Failed to verify job payment" },
      { status: 500 }
    );
  }
}
