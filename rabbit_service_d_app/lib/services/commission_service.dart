import 'dart:developer';

import 'package:cloud_firestore/cloud_firestore.dart';

import 'commission.dart';
import 'job_workflow.dart';

/// Firestore lookups for plan commissions + the settlement ledger (customer side).
class CommissionService {
  static final FirebaseFirestore _db = FirebaseFirestore.instance;

  /// Live commission settings of `subscriptionPlans/{planId}`.
  static Future<PlanCommissionConfig?> loadPlanCommissionConfig(String? planId) async {
    if (planId == null || planId.isEmpty) return null;
    try {
      final snap = await _db.collection('subscriptionPlans').doc(planId).get();
      if (!snap.exists) return null;
      return extractCommissionConfig(snap.data(), id: snap.id);
    } catch (e) {
      log('Could not load commission config for plan $planId: $e');
      return null;
    }
  }

  /// Purchase-time snapshot, or the live plan for older subscriptions.
  static Future<PlanCommissionConfig?> resolveSubscriptionCommission(dynamic sub) async {
    if (sub is! Map) return null;
    final subscription = Map<String, dynamic>.from(sub);
    if (!isSubscriptionActive(subscription)) return null;
    final snapshot = subscription['commission'];
    if (snapshot is Map) return Map<String, dynamic>.from(snapshot);
    return loadPlanCommissionConfig(subscription['planId']?.toString());
  }

  /// Fleet owner / driver plan → customer service fee config.
  static Future<PlanCommissionConfig?> loadCustomerCommissionConfig(String? customerUid) async {
    if (customerUid == null || customerUid.isEmpty) return null;
    try {
      final snap = await _db.collection('Users').doc(customerUid).get();
      return resolveSubscriptionCommission(snap.data()?['currentSubscription']);
    } catch (e) {
      log('Could not load customer subscription: $e');
      return null;
    }
  }

  /// Workshop owner plan → mechanic commission (used when a job lacks a locked rate).
  static Future<PlanCommissionConfig?> loadWorkshopCommissionConfig(String? ownerUid) async {
    if (ownerUid == null || ownerUid.isEmpty) return null;
    try {
      final snap = await _db.collection('Mechanics').doc(ownerUid).get();
      return resolveSubscriptionCommission(snap.data()?['currentSubscription']);
    } catch (e) {
      log('Could not load workshop subscription: $e');
      return null;
    }
  }

  /// Ledger entry for a signed-off job at `jobSettlements/{jobId}`.
  /// Idempotent: never overwrites an existing (possibly already settled) entry.
  static Future<Map<String, dynamic>?> recordJobSettlement({
    required String jobId,
    required Map<String, dynamic> job,
    required String customerId,
    String? completedAt,
  }) async {
    final accepted = acceptedOffer(job);
    final workOrder = asDouble(job['finalDiagnosedAmount']);
    if (accepted == null || workOrder <= 0) return null;

    final rawId = jobId.replaceFirst(RegExp(r'^#'), '');
    final ref = _db.collection('jobSettlements').doc(rawId);
    final existing = await ref.get();
    if (existing.exists) return existing.data();

    final mechanicRule = AppliedCommission.fromMap(job['mechanicCommissionRule']) ??
        resolveCommission(
          await loadWorkshopCommissionConfig(asString(accepted['mId'])),
          asString(job['selectedService']),
          workOrder,
          capAtBase: true,
        );

    final settlement = buildSettlement(
      jobId: rawId,
      orderId: asString(job['orderId']).isEmpty ? rawId : asString(job['orderId']),
      selectedService: asString(job['selectedService']),
      currency: asString(job['paidCurrency']).isEmpty ? 'USD' : asString(job['paidCurrency']),
      customerId: customerId,
      customerName: asString(job['userName']),
      workshopOwnerId: asString(accepted['mId']),
      workshopName: asString(accepted['workshopName']).isNotEmpty
          ? asString(accepted['workshopName'])
          : asString(accepted['mName']),
      technicianId: executingTechnicianId(accepted),
      technicianName: asString(accepted['assignedMemberName']).isNotEmpty
          ? asString(accepted['assignedMemberName'])
          : asString(accepted['mName']),
      workOrderAmount: workOrder,
      // Jobs paid before service fees existed were charged no fee
      customerServiceFeeRule: AppliedCommission.fromMap(job['customerServiceFeeRule']),
      mechanicCommissionRule: mechanicRule,
      payMode: asString(job['payMode']),
      completedAt: completedAt,
    );

    await ref.set({...settlement, 'createdAt': FieldValue.serverTimestamp()});
    return settlement;
  }
}
