import 'dart:developer';

import 'package:cloud_firestore/cloud_firestore.dart';

import 'commission.dart';

/// Firestore lookups for plan commissions (mechanic side).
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

  /// Snapshot stored on `currentSubscription.commission` at activation so later
  /// admin edits never change the rate a subscriber already paid for.
  static Future<PlanCommissionConfig?> snapshotForPlan(String? planId) =>
      loadPlanCommissionConfig(planId);

  /// Purchase-time snapshot, or the live plan for older subscriptions.
  static Future<PlanCommissionConfig?> resolveSubscriptionCommission(dynamic sub) async {
    if (sub is! Map) return null;
    final subscription = Map<String, dynamic>.from(sub);
    if (!isSubscriptionActive(subscription)) return null;
    final snapshot = subscription['commission'];
    if (snapshot is Map) return Map<String, dynamic>.from(snapshot);
    return loadPlanCommissionConfig(subscription['planId']?.toString());
  }

  /// Workshop owner plan → mechanic commission (team members use their owner's plan).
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
}
