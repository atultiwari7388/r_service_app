import 'dart:convert';
import 'dart:developer';

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:http/http.dart' as http;
import 'package:url_launcher/url_launcher.dart';

import 'commission.dart';
import 'commission_service.dart';
import 'job_workflow.dart';

/// Base URL of the deployed rabbit-web-app (used for Stripe job checkout),
/// e.g. "https://app.trenoops.com". Leave empty to hide online payment.
const String kWebAppBaseUrl = '';

class JobFlowException implements Exception {
  final String message;
  JobFlowException(this.message);
  @override
  String toString() => message;
}

/// Customer-side job lifecycle (mirrors rabbit-web-app /my-jobs/[id]):
///  accept & dispatch → (technician arrives + inspects) → pay verified work order
///  (+ plan service fee) → (technician finishes) → quality sign-off → ledger entry.
class JobCustomerService {
  static final FirebaseFirestore _db = FirebaseFirestore.instance;

  static bool get onlinePaymentAvailable => kWebAppBaseUrl.trim().isNotEmpty;

  static Future<_Job> _load(String jobId) async {
    final raw = jobId.replaceFirst(RegExp(r'^#'), '');
    for (final c in <String>{jobId, '#$raw', raw}) {
      final ref = _db.collection('jobs').doc(c);
      final snap = await ref.get();
      if (snap.exists) return _Job(ref, snap.data() ?? <String, dynamic>{});
    }
    throw JobFlowException('Job not found.');
  }

  /// The fleet owner whose plan / history owns this job.
  static String customerIdOf(Map<String, dynamic> job) {
    final owner = asString(job['ownerId']);
    return owner.isNotEmpty ? owner : asString(job['userId']);
  }

  static Future<void> _writeEverywhere(_Job job, Map<String, dynamic> updates) async {
    await job.ref.update(updates);
    final uids = <String>{
      asString(job.data['userId']),
      asString(job.data['ownerId']),
      asString(job.data['createdBy']),
      asString(job.data['creatorId']),
    }..removeWhere((u) => u.isEmpty);
    for (final uid in uids) {
      for (final hId in <String>{'#${job.rawId}', job.rawId}) {
        try {
          final href = _db.collection('Users').doc(uid).collection('history').doc(hId);
          final hsnap = await href.get();
          if (hsnap.exists) await href.update(updates);
        } catch (e) {
          log('history $uid/$hId update skipped: $e');
        }
      }
    }
  }

  static List<Map<String, dynamic>> _patchAccepted(
      Map<String, dynamic> job, Map<String, dynamic> patch) {
    final offers = offersOf(job);
    final i = acceptedOfferIndex(job);
    if (i >= 0) offers[i] = {...offers[i], ...patch};
    return offers;
  }

  // ── Phase 2: accept offer & dispatch (NO payment here) ────────────────────
  static Future<void> acceptOffer(String jobId, String mechanicId) async {
    final job = await _load(jobId);
    if (jobPhase(job.data) != JobPhase.open) {
      throw JobFlowException('An offer has already been accepted for this job.');
    }
    final offers = offersOf(job.data);
    final idx = offers.indexWhere((o) =>
        asString(o['mId']) == mechanicId && asInt(o['status']) == JobStatus.quoted);
    if (idx < 0) throw JobFlowException('This offer is no longer available.');

    final selected = offers[idx];
    final delegated = isDelegatedOffer(selected);
    offers[idx] = {
      ...selected,
      'status': JobStatus.dispatched,
      'assignmentStatus': 'en_route',
    };

    await _writeEverywhere(job, {
      'status': JobStatus.dispatched,
      'assignmentStatus': 'en_route',
      'mechanicsOffer': offers,
      // Top-level dispatch fields always mirror the ACCEPTED offer
      'isAssignedByOwner': delegated,
      'assignedMemberId': delegated ? selected['assignedMemberId'] : FieldValue.delete(),
      'assignedMemberName':
          delegated ? asString(selected['assignedMemberName']) : FieldValue.delete(),
      'assignedMemberPhone':
          delegated ? asString(selected['assignedMemberPhone']) : FieldValue.delete(),
      'assignedMemberCity':
          delegated ? asString(selected['assignedMemberCity']) : FieldValue.delete(),
    });
  }

  /// Customer service fee for this job from the customer's plan (live preview).
  static Future<AppliedCommission> previewServiceFee(Map<String, dynamic> job) async {
    final config = await CommissionService.loadCustomerCommissionConfig(customerIdOf(job));
    return resolveCommission(
        config, asString(job['selectedService']), asDouble(job['finalDiagnosedAmount']));
  }

  /// Re-reads the job + plan and locks the fee on the job. Returns the total due.
  static Future<_PaymentContext> _prepare(String jobId, String mechanicId) async {
    final job = await _load(jobId);
    final accepted = acceptedOffer(job.data);
    if (accepted == null || asString(accepted['mId']) != mechanicId) {
      throw JobFlowException('This offer is not the accepted work order.');
    }
    if (!canPay(job.data)) {
      throw JobFlowException(job.data['isPaid'] == true
          ? 'This work order is already paid.'
          : 'Payment unlocks after the technician submits the on-site inspection.');
    }
    final workOrder = roundMoney(asDouble(job.data['finalDiagnosedAmount']));
    final feeRule = await previewServiceFee(job.data);
    final total = roundMoney(workOrder + feeRule.amount);
    return _PaymentContext(job, accepted, workOrder, feeRule, total);
  }

  // ── Phase 4a: cash (COD) — work order + fee recorded as paid ──────────────
  static Future<double> payCash(String jobId, String mechanicId) async {
    final ctx = await _prepare(jobId, mechanicId);
    await _writeEverywhere(ctx.job, {
      'customerServiceFee': ctx.feeRule.amount,
      'customerServiceFeeRule': ctx.feeRule.toMap(),
      'totalAmountDue': ctx.total,
      'payMode': 'cash',
      'isPaid': true,
      'paidAmount': ctx.total,
      'paidAt': DateTime.now().toUtc().toIso8601String(),
      'assignmentStatus': 'repairing',
      'activeJobStartedAt': Timestamp.now(),
      'mechanicsOffer': _patchAccepted(ctx.job.data, {
        'isPaid': true,
        'paidAmount': ctx.total,
        'assignmentStatus': 'repairing',
      }),
    });
    return ctx.total;
  }

  // ── Phase 4b: online — Stripe Checkout hosted by rabbit-web-app ───────────
  // The web webhook marks the job paid; the app updates from the job stream.
  static Future<void> startOnlineCheckout(String jobId, String mechanicId) async {
    if (!onlinePaymentAvailable) {
      throw JobFlowException('Online payment is not configured in this app version.');
    }
    final ctx = await _prepare(jobId, mechanicId);

    // Lock the fee first; the checkout route charges work order + this fee
    await _writeEverywhere(ctx.job, {
      'customerServiceFee': ctx.feeRule.amount,
      'customerServiceFeeRule': ctx.feeRule.toMap(),
      'totalAmountDue': ctx.total,
    });

    final base = kWebAppBaseUrl.trim().replaceAll(RegExp(r'/+$'), '');
    final res = await http.post(
      Uri.parse('$base/api/stripe/job-checkout-session'),
      headers: {'Content-Type': 'application/json'},
      body: jsonEncode({
        'jobId': ctx.job.rawId,
        'effectiveUserId': customerIdOf(ctx.job.data),
        'mechanicId': mechanicId,
        'mechanicName': asString(ctx.accepted['workshopName']).isNotEmpty
            ? asString(ctx.accepted['workshopName'])
            : asString(ctx.accepted['mName']),
        'serviceName': asString(ctx.job.data['selectedService']),
        'amount': ctx.total,
        'workOrderAmount': ctx.workOrder,
        'serviceFee': ctx.feeRule.amount,
        'currency': 'USD',
        'userEmail': FirebaseAuth.instance.currentUser?.email ?? '',
        'originUrl': base,
      }),
    );
    Map<String, dynamic> data = {};
    try {
      data = jsonDecode(res.body) as Map<String, dynamic>;
    } catch (_) {}
    final url = asString(data['url']);
    if (res.statusCode >= 300 || url.isEmpty) {
      throw JobFlowException(asString(data['error']).isNotEmpty
          ? asString(data['error'])
          : 'Failed to start online checkout.');
    }
    final launched = await launchUrl(Uri.parse(url), mode: LaunchMode.externalApplication);
    if (!launched) throw JobFlowException('Could not open the payment page.');
  }

  // ── Phase 6: quality sign-off → completed + commission ledger entry ───────
  static Future<void> signOff(String jobId) async {
    final job = await _load(jobId);
    if (!canCustomerSignOff(job.data)) {
      throw JobFlowException(
          'Sign-off is available once the work order is paid and the technician has finished the repair.');
    }
    final now = Timestamp.now();
    await _writeEverywhere(job, {
      'status': JobStatus.completed,
      'assignmentStatus': 'completed',
      'customerSignOff': true,
      'customerSignOffAt': now,
      'mechanicsOffer': _patchAccepted(job.data, {
        'status': JobStatus.completed,
        'assignmentStatus': 'completed',
        'customerSignOff': true,
        'customerSignOffAt': now,
      }),
    });

    // Ledger entry; sign-off stands even if this fails (admin can regenerate)
    try {
      final completed = {...job.data, 'status': JobStatus.completed};
      final settlement = await CommissionService.recordJobSettlement(
        jobId: job.rawId,
        job: completed,
        customerId: customerIdOf(job.data),
        completedAt: now.toDate().toUtc().toIso8601String(),
      );
      if (settlement != null) {
        await _writeEverywhere(job, {'settlementId': job.rawId});
      }
    } catch (e) {
      log('Settlement record failed: $e');
    }
  }
}

class _Job {
  final DocumentReference<Map<String, dynamic>> ref;
  final Map<String, dynamic> data;
  _Job(this.ref, this.data);
  String get rawId => ref.id.replaceFirst(RegExp(r'^#'), '');
}

class _PaymentContext {
  final _Job job;
  final Map<String, dynamic> accepted;
  final double workOrder;
  final AppliedCommission feeRule;
  final double total;
  _PaymentContext(this.job, this.accepted, this.workOrder, this.feeRule, this.total);
}
