import 'dart:developer';

import 'package:cloud_firestore/cloud_firestore.dart';

import 'commission.dart';
import 'commission_service.dart';
import 'job_workflow.dart';

class JobActionException implements Exception {
  final String message;
  JobActionException(this.message);
  @override
  String toString() => message;
}

class LoadedJob {
  final DocumentReference<Map<String, dynamic>> ref;
  final Map<String, dynamic> data;
  LoadedJob(this.ref, this.data);
  String get rawId => ref.id.replaceFirst(RegExp(r'^#'), '');
}

/// Mechanic-side job lifecycle actions. Mirrors the web app's useMechanicDashboard:
/// every action re-reads the job, checks role + phase, touches ONLY the accepted
/// offer, and syncs the jobs doc plus every customer-side history copy.
class JobActionsService {
  static final FirebaseFirestore _db = FirebaseFirestore.instance;

  static Future<LoadedJob> loadJob(String jobId) async {
    final raw = jobId.replaceFirst(RegExp(r'^#'), '');
    for (final candidate in <String>{jobId, '#$raw', raw}) {
      final ref = _db.collection('jobs').doc(candidate);
      final snap = await ref.get();
      if (snap.exists) return LoadedJob(ref, snap.data() ?? <String, dynamic>{});
    }
    throw JobActionException('Job not found. It may have been removed by the customer.');
  }

  /// Update the jobs doc and the customer / fleet owner / creator history copies.
  static Future<void> syncJobAndHistories(LoadedJob job, Map<String, dynamic> updates) async {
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

  static Future<void> _setTechnicianActiveJob(String techUid, String? jobId,
      [int? minutes]) async {
    if (techUid.isEmpty) return;
    try {
      await _db.collection('Mechanics').doc(techUid).update({
        'currentActiveJobId': jobId,
        'activeJobStartedAt': jobId == null ? null : Timestamp.now(),
        'activeJobEstimatedMinutes': jobId == null ? null : (minutes ?? 45),
      });
    } catch (e) {
      log('Could not update technician active job: $e');
    }
  }

  static Future<LoadedJob> _fieldTransition(
    String jobId,
    String uid, {
    required bool Function(Map<String, dynamic> job) guard,
    required String guardMessage,
    required Map<String, dynamic> jobPatch,
    Map<String, dynamic> offerPatch = const {},
  }) async {
    final job = await loadJob(jobId);
    final rel = jobRelation(job.data, uid);
    if (rel.relation != JobRelation.executor) {
      throw JobActionException('Only the technician assigned to this job can do that.');
    }
    if (!guard(job.data)) throw JobActionException(guardMessage);

    final offers = offersOf(job.data);
    final ai = acceptedOfferIndex(job.data);
    if (ai >= 0) offers[ai] = {...offers[ai], ...offerPatch};
    await syncJobAndHistories(job, {...jobPatch, 'mechanicsOffer': offers});
    return job;
  }

  // ── Phase 3: arrived on site (status 2 → 3) ───────────────────────────────
  static Future<void> markArrived(String jobId, String uid) async {
    final now = Timestamp.now();
    await _fieldTransition(
      jobId,
      uid,
      guard: canMarkArrived,
      guardMessage: 'Arrival can only be recorded while the job is en route.',
      jobPatch: {
        'status': JobStatus.onSite,
        'assignmentStatus': 'inspecting',
        'arrivedAtLocation': true,
        'arrivedAt': now,
      },
      offerPatch: {'status': JobStatus.onSite, 'assignmentStatus': 'inspecting'},
    );
  }

  // ── Phase 3 → 4: inspection with verified final amount ────────────────────
  static Future<void> submitInspection(
    String jobId,
    String uid, {
    required double finalAmount,
    required String notes,
    required int estimatedMinutes,
  }) async {
    final amount = roundMoney(finalAmount);
    final cleanNotes = notes.trim();
    if (amount <= 0) throw JobActionException('Enter a verified final amount greater than \$0.');
    if (cleanNotes.isEmpty) throw JobActionException('Diagnostic notes are required.');
    if (estimatedMinutes <= 0) {
      throw JobActionException('Enter the estimated repair time in minutes.');
    }

    // Lock the workshop owner's plan commission now (members use their owner's plan)
    var commissionRule = AppliedCommission.zero;
    try {
      final current = await loadJob(jobId);
      final ownerId = asString(acceptedOffer(current.data)?['mId']);
      final config = await CommissionService.loadWorkshopCommissionConfig(ownerId);
      commissionRule = resolveCommission(
          config, asString(current.data['selectedService']), amount,
          capAtBase: true);
    } catch (e) {
      log('Commission lookup failed; resolved at sign-off instead: $e');
    }

    final now = Timestamp.now();
    final job = await _fieldTransition(
      jobId,
      uid,
      guard: canSubmitInspection,
      guardMessage: 'Inspection can only be submitted after arriving on site.',
      jobPatch: {
        'status': JobStatus.workOrder,
        'assignmentStatus': 'awaiting_payment',
        'finalDiagnosedAmount': amount,
        'inspectionNotes': cleanNotes,
        'inspectionCompletedAt': now,
        'estimatedRepairMinutes': estimatedMinutes,
        'isPaid': false,
        'mechanicCommission': commissionRule.amount,
        'mechanicCommissionRule': commissionRule.toMap(),
        'mechanicNetEarning': roundMoney(amount - commissionRule.amount),
      },
      offerPatch: {
        'status': JobStatus.workOrder,
        'assignmentStatus': 'awaiting_payment',
        'finalDiagnosedAmount': amount,
        'inspectionNotes': cleanNotes,
        'inspectionCompletedAt': now,
      },
    );
    await _setTechnicianActiveJob(
        executingTechnicianId(acceptedOffer(job.data)), job.ref.id, estimatedMinutes);
  }

  // ── Phase 5: repair finished (requires payment) ───────────────────────────
  static Future<void> markRepairFinished(String jobId, String uid) async {
    final now = Timestamp.now();
    final job = await _fieldTransition(
      jobId,
      uid,
      guard: canMarkRepairFinished,
      guardMessage: 'The repair can only be finished after the customer has paid.',
      jobPatch: {'repairCompletedByTechnician': true, 'repairFinishedAt': now},
      offerPatch: {'repairCompletedByTechnician': true, 'repairFinishedAt': now},
    );
    await _setTechnicianActiveJob(executingTechnicianId(acceptedOffer(job.data)), null);
  }

  // ── Emergency handover (executing technician) ─────────────────────────────
  static Future<void> requestHandover(String jobId, String uid, String reason) async {
    await _fieldTransition(
      jobId,
      uid,
      guard: (job) => isActiveExecutionStatus(asInt(job['status'])),
      guardMessage: 'Handover is only possible on an active job.',
      jobPatch: {
        'handoverRequested': true,
        'handoverReason': reason,
        'handoverRequestedAt': Timestamp.now(),
      },
    );
  }

  /// Workshop owner changes the technician. [member] null → owner takes it back ("Self").
  /// member = {id, name, phone, city}
  static Future<void> reassign(String jobId, String ownerUid, Map<String, String>? member) async {
    final job = await loadJob(jobId);
    final rel = jobRelation(job.data, ownerUid);
    final offer = rel.offer;
    if (offer == null || asString(offer['mId']) != ownerUid) {
      throw JobActionException('Only the workshop owner can reassign this job.');
    }
    final status = asInt(job.data['status']);
    final isOpenBid = rel.relation == JobRelation.bidder && status == JobStatus.open;
    if (!isOpenBid && !isActiveExecutionStatus(status)) {
      throw JobActionException('This job can no longer be reassigned.');
    }
    if (job.data['isPaid'] == true && job.data['repairCompletedByTechnician'] == true) {
      throw JobActionException('Repair is already finished; reassignment is not needed.');
    }

    final previousTech = executingTechnicianId(offer);
    final delegate = (member != null && member['id'] != ownerUid) ? member : null;

    final nextOffer = Map<String, dynamic>.from(offer)
      ..remove('assignedMemberId')
      ..remove('assignedMemberName')
      ..remove('assignedMemberPhone')
      ..remove('assignedMemberCity');
    if (delegate != null) {
      nextOffer.addAll({
        'assignedMemberId': delegate['id'],
        'assignedMemberName': delegate['name'] ?? 'Technician',
        'assignedMemberPhone': delegate['phone'] ?? '',
        'assignedMemberCity': delegate['city'] ?? '',
        'isAssignedByOwner': true,
      });
    } else {
      nextOffer['isAssignedByOwner'] = false;
    }

    final offers = offersOf(job.data);
    offers[rel.offerIndex] = nextOffer;
    final updates = <String, dynamic>{'mechanicsOffer': offers};
    if (!isOpenBid) {
      updates.addAll({
        'assignedMemberId': delegate != null ? delegate['id'] : FieldValue.delete(),
        'assignedMemberName': delegate != null ? delegate['name'] : FieldValue.delete(),
        'assignedMemberPhone':
            delegate != null ? (delegate['phone'] ?? '') : FieldValue.delete(),
        'assignedMemberCity': delegate != null ? (delegate['city'] ?? '') : FieldValue.delete(),
        'isAssignedByOwner': delegate != null,
        'handoverRequested': false,
        'reassignedFromMemberId': previousTech.isEmpty ? null : previousTech,
        'reassignedAt': Timestamp.now(),
      });
    }
    await syncJobAndHistories(job, updates);

    if (!isOpenBid) {
      final nextTech = delegate != null ? delegate['id']! : ownerUid;
      if (previousTech.isNotEmpty && previousTech != nextTech) {
        await _setTechnicianActiveJob(previousTech, null);
      }
      if (status == JobStatus.workOrder) {
        await _setTechnicianActiveJob(
            nextTech, job.ref.id, asInt(job.data['estimatedRepairMinutes'], 45));
      }
    }
  }

  /// Open request: withdraw ONLY this workshop's quote (request stays open).
  /// Accepted job: workshop owner cancels before payment is captured.
  static Future<void> cancelOrWithdraw(String jobId, String uid, String reason) async {
    final job = await loadJob(jobId);
    final rel = jobRelation(job.data, uid);
    final status = asInt(job.data['status']);
    final offers = offersOf(job.data);

    if (rel.relation == JobRelation.bidder && status == JobStatus.open && rel.offer != null) {
      offers[rel.offerIndex] = {
        ...rel.offer!,
        'status': JobStatus.cancelled,
        'cancelReason': reason,
      };
      await syncJobAndHistories(job, {'mechanicsOffer': offers});
      return;
    }

    if (rel.offer == null || asString(rel.offer!['mId']) != uid) {
      throw JobActionException(
          'Only the workshop owner can cancel an accepted job. Use Handover instead.');
    }
    if (!isActiveExecutionStatus(status)) {
      throw JobActionException('This job can no longer be cancelled.');
    }
    if (job.data['isPaid'] == true) {
      throw JobActionException(
          'The customer has already paid for this work order. Contact support to cancel and refund.');
    }
    offers[rel.offerIndex] = {...rel.offer!, 'status': JobStatus.cancelled};
    await syncJobAndHistories(job, {
      'status': JobStatus.cancelled,
      'cancelReason': reason,
      'cancelBy': 'Mechanic',
      'mechanicsOffer': offers,
    });
    await _setTechnicianActiveJob(executingTechnicianId(rel.offer), null);
  }
}
