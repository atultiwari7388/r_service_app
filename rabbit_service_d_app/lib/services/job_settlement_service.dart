import 'dart:developer';
import 'package:cloud_firestore/cloud_firestore.dart';

/// Executes idempotent plan-based commission & wallet settlement in two stages:
/// 1) Stage 1 (`settleUpfrontPayment`): On arrival/fix upfront payment (`status == 3`).
/// 2) Stage 2 (`settleCompletedJob`): On per-hour balance payment & customer sign-off (`status == 5`).
class JobSettlementService {
  JobSettlementService._();

  static final FirebaseFirestore _firestore = FirebaseFirestore.instance;

  static double _round2(double value) =>
      value.isFinite ? ((value * 100).round() / 100.0) : 0.0;

  static double _toDouble(dynamic value, {double fallback = 0.0}) {
    if (value == null) return fallback;
    if (value is num) return value.toDouble();
    return double.tryParse(value.toString().trim()) ?? fallback;
  }

  /// Resolves the workshop owner UID in case `mechanicId` is a team member.
  static Future<String> resolveMechanicOwnerId(String mechanicId) async {
    final trimmed = mechanicId.trim();
    if (trimmed.isEmpty) return '';
    try {
      final snap = await _firestore.collection('Mechanics').doc(trimmed).get();
      final data = snap.data();
      if (data == null) return trimmed;
      final isTeam = data['isTeamMember'] == true ||
          (data['role']?.toString().toLowerCase() == 'member');
      final ownerRef =
          (data['createdBy'] ?? data['ownerId'] ?? '').toString().trim();
      if (isTeam && ownerRef.isNotEmpty && ownerRef != trimmed) {
        return ownerRef;
      }
      return trimmed;
    } catch (_) {
      return trimmed;
    }
  }

  /// Resolves commission config for `ownerId` from `currentSubscription` or `subscriptionPlans`.
  static Future<Map<String, dynamic>> _loadMechanicCommissionRule(
    String ownerId,
    String selectedService, {
    bool isLabourStage = false,
  }) async {
    String planId = '';
    String planName = '';
    Map<String, dynamic>? commissionConfig;

    try {
      final ownerDoc =
          await _firestore.collection('Mechanics').doc(ownerId).get();
      final ownerData = ownerDoc.data() ?? <String, dynamic>{};

      Map<String, dynamic>? currentSub = ownerData['currentSubscription'] is Map
          ? Map<String, dynamic>.from(ownerData['currentSubscription'] as Map)
          : null;

      // Fallback: check active document inside Mechanics/{ownerId}/subscriptions
      if (currentSub == null ||
          (currentSub['status'] ?? '').toString().toLowerCase() != 'active') {
        final subsSnap = await _firestore
            .collection('Mechanics')
            .doc(ownerId)
            .collection('subscriptions')
            .where('status', isEqualTo: 'active')
            .limit(1)
            .get();
        if (subsSnap.docs.isNotEmpty) {
          currentSub = subsSnap.docs.first.data();
        }
      }

      if (currentSub != null) {
        final subStatus = (currentSub['status'] ?? '').toString().toLowerCase();
        if (subStatus == 'active' || subStatus == 'renewed') {
          planId = (currentSub['planId'] ?? ownerData['subscriptionPlanId'] ?? '')
              .toString()
              .trim();
          planName = (currentSub['planName'] ?? '').toString();
          if (currentSub['commissionSnapshot'] is Map) {
            commissionConfig = Map<String, dynamic>.from(
              currentSub['commissionSnapshot'] as Map,
            );
          } else if (currentSub['commission'] is Map) {
            commissionConfig = Map<String, dynamic>.from(
              currentSub['commission'] as Map,
            );
          }
        }
      } else {
        planId = (ownerData['subscriptionPlanId'] ?? '').toString().trim();
      }

      // Match planId in global subscriptionPlans collection if snapshot missing
      // or if snapshot predates `labourCommission`
      if (planId.isNotEmpty &&
          (commissionConfig == null ||
              (isLabourStage && commissionConfig['labourCommission'] == null))) {
        final planSnap =
            await _firestore.collection('subscriptionPlans').doc(planId).get();
        if (planSnap.exists && planSnap.data() != null) {
          final planData = planSnap.data()!;
          planName = (planData['name'] ?? planName).toString();
          if (commissionConfig == null) {
            commissionConfig = {
              'defaultCommission': planData['defaultCommission'],
              'labourCommission': planData['labourCommission'],
              'serviceCommissions': planData['serviceCommissions'],
            };
          } else if (planData['labourCommission'] != null) {
            commissionConfig['labourCommission'] = planData['labourCommission'];
          }
        }
      }
    } catch (e) {
      log('Error loading commission config for $ownerId: $e');
    }

    if (commissionConfig == null) {
      return {
        'planId': planId,
        'planName': planName,
        'type': 'percentage',
        'value': 0.0,
        'source': 'none',
      };
    }

    Map<String, dynamic>? chosenRule;
    String source = 'none';

    if (isLabourStage && commissionConfig['labourCommission'] is Map) {
      final rawLabour = commissionConfig['labourCommission'] as Map;
      if (rawLabour['enabled'] != false) {
        chosenRule = Map<String, dynamic>.from(rawLabour);
        source = 'labour';
      }
    }

    final serviceMap = commissionConfig['serviceCommissions'];
    if (chosenRule == null &&
        selectedService.trim().isNotEmpty &&
        serviceMap is Map) {
      final rawSvcRule = serviceMap[selectedService];
      if (rawSvcRule is Map && rawSvcRule['enabled'] == true) {
        chosenRule = Map<String, dynamic>.from(rawSvcRule);
        source = 'service';
      }
    }

    if (chosenRule == null && commissionConfig['defaultCommission'] is Map) {
      chosenRule = Map<String, dynamic>.from(
        commissionConfig['defaultCommission'] as Map,
      );
      source = 'default';
    }

    final type =
        (chosenRule?['type'] ?? 'percentage').toString().toLowerCase() ==
                'flat'
            ? 'flat'
            : 'percentage';
    final rawVal = _toDouble(chosenRule?['value']);
    final clampedVal = type == 'percentage'
        ? rawVal.clamp(0.0, 100.0)
        : rawVal.clamp(0.0, double.infinity);

    return {
      'planId': planId,
      'planName': planName,
      'type': type,
      'value': clampedVal,
      'source': clampedVal > 0 ? source : 'none',
    };
  }

  static double _computeCommissionAmount(
    double baseAmount,
    Map<String, dynamic> rule,
  ) {
    final value = _toDouble(rule['value']);
    if (baseAmount <= 0 || value <= 0) return 0.0;
    final type = (rule['type'] ?? 'percentage').toString();
    final raw = type == 'percentage' ? (baseAmount * value / 100.0) : value;
    return _round2(raw).clamp(0.0, baseAmount);
  }

  static String _formatRuleLabel(Map<String, dynamic> rule) {
    final type = (rule['type'] ?? 'percentage').toString();
    final val = _toDouble(rule['value']);
    return type == 'percentage'
        ? '${val.toStringAsFixed(1)}%'
        : '\$${val.toStringAsFixed(2)} flat';
  }

  /// Stage 1 settlement: credits/logs upfront Arrival (or Fix) payment and
  /// deducts Commission #1 on that upfront amount. Idempotent per job.
  static Future<void> settleUpfrontPayment({
    required String jobId,
    required String mechanicId,
    required double upfrontAmount,
    required String payMode,
    required bool isFixPrice,
    String currencyCode = 'USD',
    Map<String, dynamic>? jobData,
  }) async {
    final cleanJobId = jobId.replaceFirst(RegExp(r'^#'), '').trim();
    final roundedAmount = _round2(upfrontAmount);
    if (cleanJobId.isEmpty || mechanicId.trim().isEmpty || roundedAmount <= 0) {
      return;
    }

    try {
      final resolvedJobData = jobData ??
          (await _firestore.collection('jobs').doc(jobId).get()).data() ??
          <String, dynamic>{};

      final ownerId = await resolveMechanicOwnerId(mechanicId);
      if (ownerId.isEmpty) return;

      final selectedService =
          (resolvedJobData['selectedService'] ?? '').toString();
      final currency = currencyCode.trim().isNotEmpty
          ? currencyCode.trim().toUpperCase()
          : (resolvedJobData['currency'] ?? 'USD').toString().toUpperCase();
      final isOnline = payMode.trim().toLowerCase() == 'online';
      final stageKey = isFixPrice ? 'fix_upfront' : 'arrival_upfront';
      final stageTitle = isFixPrice ? 'Fix Charges' : 'Arrival Charges';

      final rule = await _loadMechanicCommissionRule(ownerId, selectedService);
      final commissionAmount = _computeCommissionAmount(roundedAmount, rule);
      final ruleType = (rule['type'] ?? 'percentage').toString();
      final ruleValue = _toDouble(rule['value']);

      final mechanicRef = _firestore.collection('Mechanics').doc(ownerId);
      final incTxId = 'inc_arr_$cleanJobId';
      final commTxId = 'comm_arr_$cleanJobId';
      final incWalletRef = mechanicRef.collection('wallets').doc(incTxId);
      final commWalletRef = mechanicRef.collection('wallets').doc(commTxId);
      final legacyCommRef =
          mechanicRef.collection('wallets').doc('comm_$cleanJobId');
      final globalIncRef =
          _firestore.collection('mechanicTransactions').doc(incTxId);
      final globalCommRef =
          _firestore.collection('mechanicTransactions').doc(commTxId);
      final settlementRef =
          _firestore.collection('jobSettlements').doc(cleanJobId);

      await _firestore.runTransaction((tx) async {
        final existingComm = await tx.get(commWalletRef);
        final existingLegacy = await tx.get(legacyCommRef);
        if (existingComm.exists || existingLegacy.exists) {
          return;
        }

        final mecSnap = await tx.get(mechanicRef);
        final mecData = mecSnap.data() ?? <String, dynamic>{};
        final mechanicName = (mecData['workshopName'] ??
                mecData['userName'] ??
                mecData['name'] ??
                '')
            .toString();
        final assignedMemberName =
            (resolvedJobData['assignedMemberName'] ?? '').toString().trim();
        final personalFallback =
            (mecData['name'] ?? mecData['userName'] ?? mechanicName).toString();
        final technicianPersonalName = assignedMemberName.isNotEmpty
            ? assignedMemberName
            : personalFallback;

        final currentWallet = _round2(_toDouble(mecData['wallet']));
        final currentTotalEarned = _round2(_toDouble(mecData['totalEarned']));
        final currentTotalCommission =
            _round2(_toDouble(mecData['totalCommissionPaid']));

        final afterIncomeWallet =
            isOnline ? _round2(currentWallet + roundedAmount) : currentWallet;
        final finalWallet = _round2(afterIncomeWallet - commissionAmount);

        final chargeDetails = {
          if (isFixPrice) 'fixCharges': roundedAmount else 'arrivalCharges': roundedAmount,
          'upfrontAmount': roundedAmount,
          'commissionBase': roundedAmount,
          'onlineCollectedAmount': isOnline ? roundedAmount : 0.0,
        };

        final ruleSnapshot = {
          'planId': rule['planId'] ?? '',
          'planName': rule['planName'] ?? '',
          'feeType': ruleType,
          'feeValue': ruleValue,
          'source': rule['source'] ?? 'none',
          'baseAmount': roundedAmount,
        };

        final orderId = (resolvedJobData['orderId'] ?? jobId).toString();
        final userId = (resolvedJobData['userId'] ?? '').toString();
        final userName = (resolvedJobData['userName'] ?? '').toString();

        final incPayload = <String, dynamic>{
          'txId': incTxId,
          'mechanicOwnerId': ownerId,
          'mechanicName': mechanicName,
          'performedById': mechanicId,
          'userId': userId,
          'userName': userName,
          'type': 'income',
          'paymentStage': stageKey,
          'direction': isOnline ? 'credit' : 'cash_collected',
          'amount': roundedAmount,
          'balanceBefore': currentWallet,
          'balanceAfter': afterIncomeWallet,
          'jobId': jobId,
          'orderId': orderId,
          'serviceName': selectedService,
          'payMode': payMode,
          'currency': currency,
          'status': isOnline ? 'completed' : 'collected_cash',
          'chargeBreakdown': chargeDetails,
          'note': isOnline
              ? 'Online $stageTitle received for Job #$cleanJobId'
              : 'Cash $stageTitle collected for Job #$cleanJobId',
          'createdAt': FieldValue.serverTimestamp(),
        };

        final commPayload = <String, dynamic>{
          'txId': commTxId,
          'mechanicOwnerId': ownerId,
          'mechanicName': mechanicName,
          'performedById': mechanicId,
          'userId': userId,
          'userName': userName,
          'type': 'commission',
          'paymentStage': stageKey,
          'direction': 'debit',
          'amount': commissionAmount,
          'balanceBefore': afterIncomeWallet,
          'balanceAfter': finalWallet,
          'jobId': jobId,
          'orderId': orderId,
          'serviceName': selectedService,
          'payMode': payMode,
          'currency': currency,
          'status': 'completed',
          'ruleSnapshot': ruleSnapshot,
          'chargeBreakdown': chargeDetails,
          'note': ruleValue > 0
              ? 'Admin Charges (${_formatRuleLabel(rule)}) on $stageTitle (\$${roundedAmount.toStringAsFixed(2)}) for Job #$cleanJobId'
              : '0% admin charges on $stageTitle for Job #$cleanJobId',
          'createdAt': FieldValue.serverTimestamp(),
        };

        tx.set(incWalletRef, incPayload);
        tx.set(commWalletRef, commPayload);
        tx.set(globalIncRef, incPayload);
        tx.set(globalCommRef, commPayload);

        tx.set(
          mechanicRef,
          {
            'wallet': finalWallet,
            'totalEarned': _round2(currentTotalEarned + roundedAmount),
            'totalCommissionPaid':
                _round2(currentTotalCommission + commissionAmount),
            'updated_at': FieldValue.serverTimestamp(),
          },
          SetOptions(merge: true),
        );

        final onlineAmt = isOnline ? roundedAmount : 0.0;
        final netOnlineVsComm = _round2(onlineAmt - commissionAmount);
        final direction = netOnlineVsComm >= 0
            ? 'platform_owes_mechanic'
            : 'mechanic_owes_platform';
        final balanceDue = netOnlineVsComm.abs();

        tx.set(
          settlementRef,
          {
            'id': cleanJobId,
            'jobId': jobId,
            'orderId': orderId,
            'selectedService': selectedService,
            'currency': currency,
            'customerId': userId,
            'customerName': userName,
            'workshopOwnerId': ownerId,
            'workshopName': mechanicName,
            'technicianId': mechanicId,
            'technicianName': technicianPersonalName,
            'upfrontSettled': true,
            'upfrontType': isFixPrice ? 'fix' : 'arrival',
            'upfrontAmount': roundedAmount,
            'upfrontPayMode': isOnline ? 'online' : 'cash',
            'upfrontCommission': commissionAmount,
            'upfrontCommissionRule': {
              'amount': commissionAmount,
              'type': ruleType,
              'rate': ruleValue,
              'source': rule['source'] ?? 'none',
              'planId': rule['planId'] ?? '',
              'planName': rule['planName'] ?? '',
            },
            'workOrderAmount': roundedAmount,
            'customerServiceFee': 0.0,
            'totalCharged': roundedAmount,
            'mechanicCommission': commissionAmount,
            'mechanicCommissionRule': {
              'amount': commissionAmount,
              'type': ruleType,
              'rate': ruleValue,
              'source': rule['source'] ?? 'none',
              'planId': rule['planId'] ?? '',
              'planName': rule['planName'] ?? '',
            },
            'mechanicNetEarning': _round2(roundedAmount - commissionAmount),
            'platformRevenue': commissionAmount,
            'payMode': isOnline ? 'online' : 'cash',
            'collectedBy': isOnline ? 'platform' : 'mechanic',
            'onlineCollectedAmount': onlineAmt,
            'cashCollectedAmount': isOnline ? 0.0 : roundedAmount,
            'direction': direction,
            'balanceDue': balanceDue,
            'status': isFixPrice ? (balanceDue > 0 ? 'pending' : 'settled') : 'upfront_settled',
            'chargeBreakdown': chargeDetails,
            'createdAt': FieldValue.serverTimestamp(),
            'updatedAt': FieldValue.serverTimestamp(),
          },
          SetOptions(merge: true),
        );
      });

      await _firestore.collection('jobs').doc(jobId).set(
        {
          'upfrontCommissionSettled': true,
          'settlementId': cleanJobId,
        },
        SetOptions(merge: true),
      );
    } catch (e) {
      log('JobSettlementService.settleUpfrontPayment error for $jobId: $e');
    }
  }

  /// Stage 2 settlement: settles remaining Per-Hour charges on customer
  /// satisfaction sign-off (`status == 5`) and deducts Commission #2.
  /// Also ensures Stage 1 is settled idempotently if missing.
  static Future<void> settleCompletedJob({
    required String jobId,
    required String mechanicId,
    required double fallbackArrivalCharges,
    required double fallbackFixCharges,
    required double fallbackPerHourCharges,
    String? finalPayModeOverride,
    double? finalPaidAmountOverride,
  }) async {
    final cleanJobId = jobId.replaceFirst(RegExp(r'^#'), '').trim();
    if (cleanJobId.isEmpty || mechanicId.trim().isEmpty) return;

    try {
      final jobSnap = await _firestore.collection('jobs').doc(jobId).get();
      final jobData = jobSnap.data() ?? <String, dynamic>{};

      final ownerId = await resolveMechanicOwnerId(mechanicId);
      if (ownerId.isEmpty) return;

      final selectedService = (jobData['selectedService'] ?? '').toString();
      final currency = (jobData['currency'] ?? 'USD').toString().toUpperCase();

      final rawBreakdown = jobData['chargeBreakdown'];
      final breakdown = rawBreakdown is Map
          ? Map<String, dynamic>.from(rawBreakdown)
          : <String, dynamic>{};

      final arrival = breakdown.containsKey('arrivalCharges')
          ? _toDouble(breakdown['arrivalCharges'])
          : fallbackArrivalCharges;
      final fix = breakdown.containsKey('fixCharges')
          ? _toDouble(breakdown['fixCharges'])
          : fallbackFixCharges;
      final perHour = breakdown.containsKey('perHourCharges')
          ? _toDouble(breakdown['perHourCharges'])
          : fallbackPerHourCharges;
      final hoursWorked = breakdown.containsKey('hoursWorked')
          ? _toDouble(breakdown['hoursWorked'], fallback: 1.0)
          : (perHour > 0 ? 1.0 : 0.0);
      final perHourTotal = breakdown.containsKey('perHourTotal')
          ? _round2(_toDouble(breakdown['perHourTotal']))
          : _round2(perHour * hoursWorked);

      final explicitTotal = _toDouble(breakdown['totalJobAmount']);
      final totalJobAmount = explicitTotal > 0
          ? _round2(explicitTotal)
          : _round2(arrival + perHourTotal + fix);

      final isFixJob = jobData['fixPriceEnabled'] == true ||
          (fix > 0 && arrival <= 0 && perHourTotal <= 0);

      final upfrontPayMode =
          (jobData['upfrontPayMode'] ?? jobData['payMode'] ?? 'COD').toString();
      final recordedUpfront = _toDouble(jobData['upfrontPaidAmount']);
      final upfrontAmount = recordedUpfront > 0
          ? _round2(recordedUpfront)
          : _round2(isFixJob ? fix : arrival);

      // Safety: ensure Stage 1 (arrival/fix) is settled first (idempotent guard).
      if (upfrontAmount > 0) {
        await settleUpfrontPayment(
          jobId: jobId,
          mechanicId: mechanicId,
          upfrontAmount: upfrontAmount,
          payMode: upfrontPayMode,
          isFixPrice: isFixJob,
          currencyCode: currency,
          jobData: jobData,
        );
      }

      // Compute Stage 2 remaining per-hour balance
      final recordedFinal = _toDouble(jobData['finalPaidAmount']);
      final finalAmount = finalPaidAmountOverride != null
          ? _round2(finalPaidAmountOverride)
          : (recordedFinal > 0
              ? _round2(recordedFinal)
              : (isFixJob
                  ? 0.0
                  : _round2(
                      (totalJobAmount - upfrontAmount)
                          .clamp(0.0, totalJobAmount),
                    )));

      if (finalAmount <= 0) {
        await _firestore.collection('jobs').doc(jobId).set(
          {
            'commissionSettled': true,
            'finalCommissionSettled': true,
            'settlementId': cleanJobId,
          },
          SetOptions(merge: true),
        );
        return;
      }

      final finalPayMode = (finalPayModeOverride ??
              jobData['finalPayMode'] ??
              jobData['payMode'] ??
              'COD')
          .toString();
      final isFinalOnline = finalPayMode.trim().toLowerCase() == 'online';

      final rule = await _loadMechanicCommissionRule(
        ownerId,
        selectedService,
        isLabourStage: true,
      );
      final ruleType = (rule['type'] ?? 'percentage').toString();
      final ruleValue = _toDouble(rule['value']);
      // Stage 2 policy: Charge Admin Charges ONLY on Online payments; COD is exempt (0.0).
      final finalCommission =
          isFinalOnline ? _computeCommissionAmount(finalAmount, rule) : 0.0;

      final mechanicRef = _firestore.collection('Mechanics').doc(ownerId);
      final incHrTxId = 'inc_hr_$cleanJobId';
      final commHrTxId = 'comm_hr_$cleanJobId';
      final incHrWalletRef = mechanicRef.collection('wallets').doc(incHrTxId);
      final commHrWalletRef = mechanicRef.collection('wallets').doc(commHrTxId);
      final legacyCommRef =
          mechanicRef.collection('wallets').doc('comm_$cleanJobId');
      final commArrWalletRef =
          mechanicRef.collection('wallets').doc('comm_arr_$cleanJobId');
      final globalIncHrRef =
          _firestore.collection('mechanicTransactions').doc(incHrTxId);
      final globalCommHrRef =
          _firestore.collection('mechanicTransactions').doc(commHrTxId);
      final settlementRef =
          _firestore.collection('jobSettlements').doc(cleanJobId);

      await _firestore.runTransaction((tx) async {
        final existingHrInc = await tx.get(incHrWalletRef);
        final existingHrComm = await tx.get(commHrWalletRef);
        final existingLegacy = await tx.get(legacyCommRef);
        if (existingHrInc.exists ||
            existingHrComm.exists ||
            existingLegacy.exists) {
          return;
        }

        final existingArrComm = await tx.get(commArrWalletRef);
        final settlementSnap = await tx.get(settlementRef);
        final settlementData = settlementSnap.data() ?? <String, dynamic>{};

        final mecSnap = await tx.get(mechanicRef);
        final mecData = mecSnap.data() ?? <String, dynamic>{};
        final mechanicName = (mecData['workshopName'] ??
                mecData['userName'] ??
                mecData['name'] ??
                '')
            .toString();
        final assignedMemberName =
            (jobData['assignedMemberName'] ?? '').toString().trim();
        final personalFallback =
            (mecData['name'] ?? mecData['userName'] ?? mechanicName).toString();
        final technicianPersonalName = assignedMemberName.isNotEmpty
            ? assignedMemberName
            : personalFallback;

        final currentWallet = _round2(_toDouble(mecData['wallet']));
        final currentTotalEarned = _round2(_toDouble(mecData['totalEarned']));
        final currentTotalCommission =
            _round2(_toDouble(mecData['totalCommissionPaid']));

        final afterIncomeWallet = isFinalOnline
            ? _round2(currentWallet + finalAmount)
            : currentWallet;
        final finalWallet = _round2(afterIncomeWallet - finalCommission);

        final chargeDetails = {
          'arrivalCharges': _round2(arrival),
          'perHourCharges': _round2(perHour),
          'hoursWorked': hoursWorked,
          'perHourTotal': _round2(perHourTotal),
          'fixCharges': _round2(fix),
          'upfrontAmount': upfrontAmount,
          'finalAmount': finalAmount,
          'agreedPerHourAmount': finalAmount,
          'commissionBase': isFinalOnline ? finalAmount : 0.0,
          'totalJobAmount': _round2(upfrontAmount + finalAmount),
        };

        final ruleSnapshot = {
          'planId': rule['planId'] ?? '',
          'planName': rule['planName'] ?? '',
          'feeType': ruleType,
          'feeValue': isFinalOnline ? ruleValue : 0.0,
          'source': isFinalOnline ? (rule['source'] ?? 'none') : 'cod_exempt',
          'baseAmount': isFinalOnline ? finalAmount : 0.0,
          'codNoAdminCharges': !isFinalOnline,
        };

        final orderId = (jobData['orderId'] ?? jobId).toString();
        final userId = (jobData['userId'] ?? '').toString();
        final userName = (jobData['userName'] ?? '').toString();

        final incPayload = <String, dynamic>{
          'txId': incHrTxId,
          'mechanicOwnerId': ownerId,
          'mechanicName': mechanicName,
          'performedById': mechanicId,
          'userId': userId,
          'userName': userName,
          'type': 'income',
          'paymentStage': 'per_hour_final',
          'direction': isFinalOnline ? 'credit' : 'cash_collected',
          'amount': finalAmount,
          'balanceBefore': currentWallet,
          'balanceAfter': afterIncomeWallet,
          'jobId': jobId,
          'orderId': orderId,
          'serviceName': selectedService,
          'payMode': finalPayMode,
          'currency': currency,
          'status': isFinalOnline ? 'completed' : 'collected_cash',
          'chargeBreakdown': chargeDetails,
          'note': isFinalOnline
              ? 'Online Per-Hour charges (${hoursWorked.toStringAsFixed(1)}h) received for Job #$cleanJobId'
              : 'Cash Per-Hour charges (${hoursWorked.toStringAsFixed(1)}h) collected for Job #$cleanJobId (No Admin Charges on COD)',
          'createdAt': FieldValue.serverTimestamp(),
        };

        tx.set(incHrWalletRef, incPayload);
        tx.set(globalIncHrRef, incPayload);

        if (isFinalOnline) {
          final commPayload = <String, dynamic>{
            'txId': commHrTxId,
            'mechanicOwnerId': ownerId,
            'mechanicName': mechanicName,
            'performedById': mechanicId,
            'userId': userId,
            'userName': userName,
            'type': 'commission',
            'paymentStage': 'per_hour_final',
            'direction': 'debit',
            'amount': finalCommission,
            'balanceBefore': afterIncomeWallet,
            'balanceAfter': finalWallet,
            'jobId': jobId,
            'orderId': orderId,
            'serviceName': selectedService,
            'payMode': finalPayMode,
            'currency': currency,
            'status': 'completed',
            'ruleSnapshot': ruleSnapshot,
            'chargeBreakdown': chargeDetails,
            'note': ruleValue > 0
                ? 'Admin Charges (${_formatRuleLabel(rule)}) on Per-Hour Charges (\$${finalAmount.toStringAsFixed(2)}) for Job #$cleanJobId'
                : '0% admin charges on Per-Hour Charges for Job #$cleanJobId',
            'createdAt': FieldValue.serverTimestamp(),
          };

          tx.set(commHrWalletRef, commPayload);
          tx.set(globalCommHrRef, commPayload);
        }

        tx.set(
          mechanicRef,
          {
            'wallet': finalWallet,
            'totalEarned': _round2(currentTotalEarned + finalAmount),
            'totalCommissionPaid':
                _round2(currentTotalCommission + finalCommission),
            'updated_at': FieldValue.serverTimestamp(),
          },
          SetOptions(merge: true),
        );

        final settledUpfrontAmt = settlementSnap.exists
            ? _round2(_toDouble(settlementData['upfrontAmount'],
                fallback: upfrontAmount))
            : upfrontAmount;
        final settledUpfrontComm = existingArrComm.exists
            ? _round2(_toDouble(settlementData['upfrontCommission']))
            : 0.0;
        final isUpfrontOnline =
            upfrontPayMode.trim().toLowerCase() == 'online';
        final upfrontOnlineAmt = settlementSnap.exists
            ? _round2(_toDouble(settlementData['onlineCollectedAmount'],
                fallback: isUpfrontOnline ? settledUpfrontAmt : 0.0))
            : (isUpfrontOnline ? settledUpfrontAmt : 0.0);

        final totalWorkOrder = _round2(settledUpfrontAmt + finalAmount);
        final totalCommission = _round2(settledUpfrontComm + finalCommission);
        final netEarning = _round2(totalWorkOrder - totalCommission);
        final totalOnlineCollected =
            _round2(upfrontOnlineAmt + (isFinalOnline ? finalAmount : 0.0));
        final totalCashCollected = _round2(totalWorkOrder - totalOnlineCollected);

        final netOnlineVsComm = _round2(totalOnlineCollected - totalCommission);
        final direction = netOnlineVsComm >= 0
            ? 'platform_owes_mechanic'
            : 'mechanic_owes_platform';
        final balanceDue = netOnlineVsComm.abs();

        final combinedPayMode = (isUpfrontOnline && isFinalOnline)
            ? 'online'
            : (!isUpfrontOnline && !isFinalOnline)
                ? 'cash'
                : 'mixed';

        tx.set(
          settlementRef,
          {
            'id': cleanJobId,
            'jobId': jobId,
            'orderId': orderId,
            'selectedService': selectedService,
            'currency': currency,
            'customerId': userId,
            'customerName': userName,
            'workshopOwnerId': ownerId,
            'workshopName': mechanicName,
            'technicianId': mechanicId,
            'technicianName': technicianPersonalName,
            'finalSettled': true,
            'finalAmount': finalAmount,
            'finalPayMode': isFinalOnline ? 'online' : 'cash',
            'finalCommission': finalCommission,
            'finalCommissionRule': {
              'amount': finalCommission,
              'type': ruleType,
              'rate': isFinalOnline ? ruleValue : 0.0,
              'source': isFinalOnline ? (rule['source'] ?? 'none') : 'cod_exempt',
              'codNoAdminCharges': !isFinalOnline,
              'planId': rule['planId'] ?? '',
              'planName': rule['planName'] ?? '',
            },
            'workOrderAmount': totalWorkOrder,
            'customerServiceFee': 0.0,
            'totalCharged': totalWorkOrder,
            'mechanicCommission': totalCommission,
            'mechanicCommissionRule': {
              'amount': totalCommission,
              'type': ruleType,
              'rate': ruleValue,
              'source': rule['source'] ?? 'none',
              'planId': rule['planId'] ?? '',
              'planName': rule['planName'] ?? '',
              'twoStageCommission': true,
            },
            'mechanicNetEarning': netEarning,
            'platformRevenue': totalCommission,
            'payMode': combinedPayMode,
            'collectedBy': combinedPayMode == 'online'
                ? 'platform'
                : (combinedPayMode == 'cash' ? 'mechanic' : 'mixed'),
            'onlineCollectedAmount': totalOnlineCollected,
            'cashCollectedAmount': totalCashCollected,
            'direction': direction,
            'balanceDue': balanceDue,
            'status': balanceDue > 0 ? 'pending' : 'settled',
            'chargeBreakdown': chargeDetails,
            'completedAt': DateTime.now().toIso8601String(),
            'updatedAt': FieldValue.serverTimestamp(),
          },
          SetOptions(merge: true),
        );
      });

      await _firestore.collection('jobs').doc(jobId).set(
        {
          'commissionSettled': true,
          'finalCommissionSettled': true,
          'settlementId': cleanJobId,
        },
        SetOptions(merge: true),
      );
    } catch (e) {
      log('JobSettlementService error for $jobId: $e');
    }
  }
}
