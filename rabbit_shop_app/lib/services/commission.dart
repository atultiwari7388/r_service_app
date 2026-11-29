// Plan-based commission engine — Dart port of the web apps' commission.ts.
// Keep identical in rabbit_shop_app and rabbit_service_d_app
// (lib/services/commission.dart) and in sync with the web copies.
//
//   workOrderAmount     verified final amount the technician submitted on site
//   customerServiceFee  from the CUSTOMER's plan, added ON TOP of the work order
//   totalCharged        workOrderAmount + customerServiceFee
//   mechanicCommission  from the WORKSHOP OWNER's plan, deducted from payout
//   mechanicNetEarning  workOrderAmount - mechanicCommission
//   platformRevenue     customerServiceFee + mechanicCommission
//
//   payMode "online" → platform collected → platform owes mechanicNetEarning
//   payMode "cash"   → mechanic collected → mechanic owes platformRevenue
//
// Ledger: one document per job at `jobSettlements/{jobId without '#'}`.

import 'job_workflow.dart' show asDouble, asString;

double roundMoney(num value) {
  final v = value.toDouble();
  if (v.isNaN || v.isInfinite) return 0;
  final sign = v < 0 ? -1.0 : 1.0;
  return sign * ((v.abs() * 100 + 1e-9).round() / 100);
}

/// The rule actually applied to a job (stored on the job / ledger for audit).
class AppliedCommission {
  final double amount;
  final String type; // "percentage" | "flat"
  final double rate;
  final String source; // "service" | "default" | "none"
  final String? planId;
  final String? planName;

  const AppliedCommission({
    required this.amount,
    required this.type,
    required this.rate,
    required this.source,
    this.planId,
    this.planName,
  });

  static const AppliedCommission zero =
      AppliedCommission(amount: 0, type: 'percentage', rate: 0, source: 'none');

  AppliedCommission withAmount(double a) => AppliedCommission(
      amount: a, type: type, rate: rate, source: source, planId: planId, planName: planName);

  Map<String, dynamic> toMap() => {
        'amount': amount,
        'type': type,
        'rate': rate,
        'source': source,
        if (planId != null) 'planId': planId,
        if (planName != null) 'planName': planName,
      };

  static AppliedCommission? fromMap(dynamic raw) {
    if (raw is! Map) return null;
    return AppliedCommission(
      amount: asDouble(raw['amount']),
      type: asString(raw['type']) == 'flat' ? 'flat' : 'percentage',
      rate: asDouble(raw['rate']),
      source: asString(raw['source']).isEmpty ? 'none' : asString(raw['source']),
      planId: raw['planId']?.toString(),
      planName: raw['planName']?.toString(),
    );
  }

  /// "7%" / "$15 flat" / "none"
  String describe() {
    if (source == 'none' || rate <= 0) return 'none';
    final r = rate == rate.roundToDouble() ? rate.toStringAsFixed(0) : rate.toString();
    return type == 'percentage' ? '$r%' : '\$$r flat';
  }
}

/// Commission part of a plan; also snapshotted on `currentSubscription.commission`.
/// Kept as a raw map so it round-trips with the web apps unchanged:
///   { planId, planName, defaultCommission: {type, value},
///     serviceCommissions: { "<service>": {enabled, type, value} } }
typedef PlanCommissionConfig = Map<String, dynamic>;

/// Pick only the commission fields from a plan document or subscription snapshot.
PlanCommissionConfig? extractCommissionConfig(Map<String, dynamic>? source, {String? id}) {
  if (source == null) return null;
  final snap = source['commission'];
  if (snap is Map) return Map<String, dynamic>.from(snap);
  if (source['defaultCommission'] == null && source['serviceCommissions'] == null) {
    return null;
  }
  return {
    'planId': source['planId'] ?? id ?? source['id'],
    'planName': source['planName'] ?? source['name'],
    'defaultCommission': source['defaultCommission'],
    'serviceCommissions': source['serviceCommissions'],
  };
}

/// A service-specific rule (enabled) wins over the plan default.
/// [capAtBase]: a deduction can never exceed the amount it is taken from.
AppliedCommission resolveCommission(
  PlanCommissionConfig? config,
  String? serviceTitle,
  num baseAmount, {
  bool capAtBase = false,
}) {
  final base = roundMoney(baseAmount);
  if (config == null || base <= 0) return AppliedCommission.zero;

  final planId = config['planId']?.toString();
  final planName = config['planName']?.toString();

  Map? rule;
  var source = 'default';
  final services = config['serviceCommissions'];
  if (serviceTitle != null && services is Map) {
    final sr = services[serviceTitle];
    if (sr is Map && sr['enabled'] == true) {
      rule = sr;
      source = 'service';
    }
  }
  rule ??= config['defaultCommission'] is Map ? config['defaultCommission'] as Map : null;
  if (rule == null) {
    return AppliedCommission(
        amount: 0, type: 'percentage', rate: 0, source: 'none', planId: planId, planName: planName);
  }

  final type = asString(rule['type']) == 'flat' ? 'flat' : 'percentage';
  var value = asDouble(rule['value']);
  if (value <= 0) {
    return AppliedCommission(
        amount: 0, type: type, rate: 0, source: 'none', planId: planId, planName: planName);
  }
  if (type == 'percentage' && value > 100) value = 100;

  var amount = type == 'percentage' ? base * value / 100 : value;
  if (capAtBase && amount > base) amount = base;

  return AppliedCommission(
    amount: roundMoney(amount),
    type: type,
    rate: value,
    source: source,
    planId: planId,
    planName: planName,
  );
}

/// Cancelled / expired subscriptions charge nothing.
bool isSubscriptionActive(Map<String, dynamic>? sub) {
  if (sub == null) return false;
  if (asString(sub['planId']).isEmpty) return false;
  final status = asString(sub['status']);
  return status.isEmpty || status == 'active' || status == 'renewed';
}

/// Ledger entry for one signed-off job (same shape as the web `JobSettlement`).
Map<String, dynamic> buildSettlement({
  required String jobId,
  String? orderId,
  String? selectedService,
  String? currency,
  required String customerId,
  String? customerName,
  required String workshopOwnerId,
  String? workshopName,
  required String technicianId,
  String? technicianName,
  required double workOrderAmount,
  AppliedCommission? customerServiceFeeRule,
  AppliedCommission? mechanicCommissionRule,
  String? payMode,
  String? completedAt,
}) {
  final workOrder = roundMoney(workOrderAmount);
  final customerRule = customerServiceFeeRule ?? AppliedCommission.zero;
  final mechanicRule = mechanicCommissionRule ?? AppliedCommission.zero;
  final customerFee = roundMoney(customerRule.amount < 0 ? 0 : customerRule.amount);
  var mechanicCommission = mechanicRule.amount < 0 ? 0.0 : mechanicRule.amount;
  if (mechanicCommission > workOrder) mechanicCommission = workOrder;
  mechanicCommission = roundMoney(mechanicCommission);

  final totalCharged = roundMoney(workOrder + customerFee);
  final mechanicNet = roundMoney(workOrder - mechanicCommission);
  final platformRevenue = roundMoney(customerFee + mechanicCommission);

  // Web + app both write "cash"; legacy app value "COD" also means cash
  final mode = (payMode ?? '').toLowerCase() == 'online' ? 'online' : 'cash';
  final collectedBy = mode == 'online' ? 'platform' : 'mechanic';
  final direction =
      collectedBy == 'platform' ? 'platform_owes_mechanic' : 'mechanic_owes_platform';
  final balanceDue = collectedBy == 'platform' ? mechanicNet : platformRevenue;
  final id = jobId.replaceFirst(RegExp(r'^#'), '');
  final done = completedAt ?? DateTime.now().toUtc().toIso8601String();
  final nothingDue = balanceDue <= 0;

  return {
    'id': id,
    'jobId': id,
    'orderId': orderId ?? id,
    'selectedService': selectedService ?? '',
    'currency': (currency ?? 'USD').toUpperCase(),
    'customerId': customerId,
    'customerName': customerName ?? '',
    'workshopOwnerId': workshopOwnerId,
    'workshopName': workshopName ?? '',
    'technicianId': technicianId,
    'technicianName': technicianName ?? '',
    'workOrderAmount': workOrder,
    'customerServiceFee': customerFee,
    'customerServiceFeeRule': customerRule.withAmount(customerFee).toMap(),
    'totalCharged': totalCharged,
    'mechanicCommission': mechanicCommission,
    'mechanicCommissionRule': mechanicRule.withAmount(mechanicCommission).toMap(),
    'mechanicNetEarning': mechanicNet,
    'platformRevenue': platformRevenue,
    'payMode': mode,
    'collectedBy': collectedBy,
    'direction': direction,
    'balanceDue': balanceDue,
    'status': nothingDue ? 'settled' : 'pending',
    'completedAt': done,
    'settledAt': nothingDue ? done : null,
    'settledBy': nothingDue ? 'system' : null,
    'settlementNote': nothingDue ? 'Nothing due' : null,
  };
}

class SettlementSummary {
  final int jobs;
  final double workOrderVolume;
  final double platformRevenue;
  final double mechanicNet;
  final double pendingPlatformOwes;
  final double pendingMechanicOwes;
  double get netPosition => roundMoney(pendingPlatformOwes - pendingMechanicOwes);
  const SettlementSummary(this.jobs, this.workOrderVolume, this.platformRevenue,
      this.mechanicNet, this.pendingPlatformOwes, this.pendingMechanicOwes);
}

SettlementSummary summarizeSettlements(List<Map<String, dynamic>> rows) {
  double volume = 0, revenue = 0, net = 0, platformOwes = 0, mechanicOwes = 0;
  for (final r in rows) {
    volume += asDouble(r['workOrderAmount']);
    revenue += asDouble(r['platformRevenue']);
    net += asDouble(r['mechanicNetEarning']);
    if (r['status'] != 'pending') continue;
    if (r['direction'] == 'platform_owes_mechanic') {
      platformOwes += asDouble(r['balanceDue']);
    } else {
      mechanicOwes += asDouble(r['balanceDue']);
    }
  }
  return SettlementSummary(rows.length, roundMoney(volume), roundMoney(revenue),
      roundMoney(net), roundMoney(platformOwes), roundMoney(mechanicOwes));
}
