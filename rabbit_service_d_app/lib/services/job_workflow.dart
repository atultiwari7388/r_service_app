// Roadside job state machine — Dart port of the web apps' jobWorkflow.ts.
// Keep identical in rabbit_shop_app and rabbit_service_d_app
// (lib/services/job_workflow.dart) and in sync with the web copies.
//
//  status 0  Open request (workshops quote → offer.status 1; job stays 0)
//  status 2  Dispatched / en route        (customer accepted; NO payment yet)
//  status 3  On site / diagnosing         (technician tapped "Arrived at Destination")
//  status 4  Work order issued            (inspection submitted with verified amount)
//              isPaid false → awaiting customer payment
//              isPaid true  → repair in progress
//              repairCompletedByTechnician → awaiting customer sign-off
//  status 5  Completed (customer quality sign-off)
//  status -1 Cancelled

class JobStatus {
  static const int open = 0;
  static const int quoted = 1;
  static const int dispatched = 2;
  static const int onSite = 3;
  static const int workOrder = 4;
  static const int completed = 5;
  static const int cancelled = -1;
}

enum JobPhase {
  open,
  enRoute,
  onSiteInspecting,
  awaitingPayment,
  repairing,
  awaitingSignoff,
  completed,
  cancelled,
}

/// "executor": does the job (assigned member, or owner who kept it)
/// "supervisor": workshop owner who delegated it to a team member
/// "bidder": owner whose quote is pending on an open request
enum JobRelation { executor, supervisor, bidder, none }

int asInt(dynamic v, [int fallback = 0]) {
  if (v is num) return v.toInt();
  return int.tryParse(v?.toString() ?? '') ?? fallback;
}

double asDouble(dynamic v, [double fallback = 0]) {
  if (v is num) return v.toDouble();
  return double.tryParse(v?.toString() ?? '') ?? fallback;
}

String asString(dynamic v) => v == null ? '' : v.toString();

List<Map<String, dynamic>> offersOf(Map<String, dynamic> job) {
  final raw = job['mechanicsOffer'];
  if (raw is! List) return <Map<String, dynamic>>[];
  return raw
      .whereType<Map>()
      .map((o) => Map<String, dynamic>.from(o))
      .toList();
}

/// True when the workshop owner delegated the offer to a team member.
bool isDelegatedOffer(Map<String, dynamic>? offer) {
  if (offer == null) return false;
  final memberId = asString(offer['assignedMemberId']).trim();
  return memberId.isNotEmpty &&
      memberId != 'self' &&
      memberId != asString(offer['mId']);
}

/// UID of the person physically doing the job for this offer.
String executingTechnicianId(Map<String, dynamic>? offer) {
  if (offer == null) return '';
  return isDelegatedOffer(offer)
      ? asString(offer['assignedMemberId'])
      : asString(offer['mId']);
}

/// Index of the offer the customer accepted (-1 if none). Losing bids keep status 1.
int acceptedOfferIndex(Map<String, dynamic> job) {
  final status = asInt(job['status']);
  if (status == JobStatus.open) return -1;
  final offers = offersOf(job);
  for (var i = 0; i < offers.length; i++) {
    if (asInt(offers[i]['status']) >= JobStatus.dispatched) return i;
  }
  if (status == JobStatus.cancelled) {
    for (var i = 0; i < offers.length; i++) {
      if (asInt(offers[i]['status']) == JobStatus.cancelled) return i;
    }
  }
  return -1;
}

Map<String, dynamic>? acceptedOffer(Map<String, dynamic> job) {
  final i = acceptedOfferIndex(job);
  return i < 0 ? null : offersOf(job)[i];
}

/// Lifecycle phase derived purely from persisted fields.
JobPhase jobPhase(Map<String, dynamic> job) {
  final status = asInt(job['status']);
  final isPaid = job['isPaid'] == true;
  final amount = asDouble(job['finalDiagnosedAmount']);
  switch (status) {
    case JobStatus.cancelled:
      return JobPhase.cancelled;
    case JobStatus.completed:
      return JobPhase.completed;
    case JobStatus.dispatched:
      return JobPhase.enRoute;
    case JobStatus.onSite:
      // Legacy: older payment code wrote status 3 after payment
      if (!(isPaid && amount > 0)) return JobPhase.onSiteInspecting;
      return job['repairCompletedByTechnician'] == true
          ? JobPhase.awaitingSignoff
          : JobPhase.repairing;
    case JobStatus.workOrder:
      if (job['customerSignOff'] == true) return JobPhase.completed;
      if (!isPaid) return JobPhase.awaitingPayment;
      return job['repairCompletedByTechnician'] == true
          ? JobPhase.awaitingSignoff
          : JobPhase.repairing;
    default:
      return JobPhase.open;
  }
}

bool canMarkArrived(Map<String, dynamic> job) => jobPhase(job) == JobPhase.enRoute;
bool canSubmitInspection(Map<String, dynamic> job) =>
    jobPhase(job) == JobPhase.onSiteInspecting;
bool canPay(Map<String, dynamic> job) =>
    jobPhase(job) == JobPhase.awaitingPayment &&
    asDouble(job['finalDiagnosedAmount']) > 0;
bool canMarkRepairFinished(Map<String, dynamic> job) =>
    jobPhase(job) == JobPhase.repairing;
bool canCustomerSignOff(Map<String, dynamic> job) =>
    jobPhase(job) == JobPhase.awaitingSignoff;

/// Statuses in which a dispatched technician is working the job.
bool isActiveExecutionStatus(int status) =>
    status == JobStatus.dispatched ||
    status == JobStatus.onSite ||
    status == JobStatus.workOrder;

/// Normalised team-member detection ("member"/"Member", ownerId, isTeamMember).
bool isTeamMemberProfile(Map<String, dynamic>? profile) {
  if (profile == null) return false;
  final role = asString(profile['role']).trim().toLowerCase();
  final ownerId = asString(profile['ownerId']).trim();
  return role == 'member' || ownerId.isNotEmpty || profile['isTeamMember'] == true;
}

class JobRelationResult {
  final JobRelation relation;
  final Map<String, dynamic>? offer;
  final int offerIndex;
  const JobRelationResult(this.relation, this.offer, this.offerIndex);
}

JobRelationResult jobRelation(Map<String, dynamic> job, String uid) {
  if (uid.isEmpty) return const JobRelationResult(JobRelation.none, null, -1);
  final offers = offersOf(job);
  final ai = acceptedOfferIndex(job);
  if (ai >= 0) {
    final accepted = offers[ai];
    if (executingTechnicianId(accepted) == uid) {
      return JobRelationResult(JobRelation.executor, accepted, ai);
    }
    if (asString(accepted['mId']) == uid) {
      return JobRelationResult(JobRelation.supervisor, accepted, ai);
    }
    return const JobRelationResult(JobRelation.none, null, -1);
  }
  final status = asInt(job['status']);
  for (var i = 0; i < offers.length; i++) {
    if (asString(offers[i]['mId']) == uid &&
        (status == JobStatus.open || status == JobStatus.cancelled)) {
      return JobRelationResult(JobRelation.bidder, offers[i], i);
    }
  }
  return const JobRelationResult(JobRelation.none, null, -1);
}

String mechanicPhaseLabel(Map<String, dynamic> job) {
  switch (jobPhase(job)) {
    case JobPhase.open:
      return 'Quote Submitted • Waiting for Driver';
    case JobPhase.enRoute:
      return 'Technician En Route';
    case JobPhase.onSiteInspecting:
      return 'On-Site • Diagnosing Vehicle';
    case JobPhase.awaitingPayment:
      return 'Awaiting Customer Payment Authorization';
    case JobPhase.repairing:
      return 'Repair in Progress';
    case JobPhase.awaitingSignoff:
      return 'Repair Finished • Awaiting Customer Sign-Off';
    case JobPhase.completed:
      return 'Completed & Signed Off';
    case JobPhase.cancelled:
      return 'Cancelled';
  }
}

String customerPhaseLabel(Map<String, dynamic> job) {
  switch (jobPhase(job)) {
    case JobPhase.open:
      return offersOf(job).isNotEmpty
          ? 'Quotes Received • Review & Accept'
          : 'Searching for Workshops';
    case JobPhase.enRoute:
      return 'Technician Dispatched • En Route';
    case JobPhase.onSiteInspecting:
      return 'Technician On-Site: Diagnosing Vehicle';
    case JobPhase.awaitingPayment:
      return 'Final Work Order Ready • Payment Required';
    case JobPhase.repairing:
      return 'Repair in Progress';
    case JobPhase.awaitingSignoff:
      return 'Repair Finished • Your Sign-Off Required';
    case JobPhase.completed:
      return 'Completed & Signed Off';
    case JobPhase.cancelled:
      return 'Cancelled';
  }
}
