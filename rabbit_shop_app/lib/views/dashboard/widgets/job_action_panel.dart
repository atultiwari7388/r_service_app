import 'dart:io' show Platform;

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:get/get.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../../services/commission.dart';
import '../../../services/job_actions_service.dart';
import '../../../services/job_workflow.dart';
import '../../../utils/app_styles.dart';
import '../../../utils/constants.dart';

/// Role + phase driven actions for an accepted (dispatched) job.
///
///  Executor (assigned member, or owner who kept the job):
///    en route  → Call Driver, Map Direction, Handover, Arrived at Destination
///    on site   → Inspection & Final Amount (opens automatically after arrival)
///    awaiting payment → banner (no repair before payment)
///    repairing → Mark Repair Finished (+ Handover)
///    awaiting sign-off → banner
///  Supervisor (owner who delegated): Call Driver, Call Tech, status line, Reassign Tech
class JobActionPanel extends StatefulWidget {
  const JobActionPanel({
    super.key,
    required this.job,
    required this.uid,
  });

  /// Raw jobs document data (must include mechanicsOffer, status, etc.)
  final Map<String, dynamic> job;
  final String uid;

  @override
  State<JobActionPanel> createState() => _JobActionPanelState();
}

class _JobActionPanelState extends State<JobActionPanel> {
  bool _busy = false;

  String get _jobId => asString(widget.job['orderId']).isNotEmpty
      ? asString(widget.job['orderId'])
      : asString(widget.job['id']);

  Future<void> _run(Future<void> Function() action, String success) async {
    if (_busy) return;
    setState(() => _busy = true);
    try {
      await action();
      Get.snackbar('Success', success,
          backgroundColor: kSecondary, colorText: kWhite, snackPosition: SnackPosition.BOTTOM);
    } catch (e) {
      Get.snackbar('Error', e.toString(),
          backgroundColor: kRed, colorText: kWhite, snackPosition: SnackPosition.BOTTOM);
      rethrow;
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  // ── external launchers ────────────────────────────────────────────────────
  Future<void> _call(String phone) async {
    if (phone.trim().isEmpty) return;
    await launchUrl(Uri(scheme: 'tel', path: phone.trim()));
  }

  Future<void> _openMap() async {
    final lat = asDouble(widget.job['userLat']);
    final lng = asDouble(widget.job['userLong']);
    Uri uri;
    if (lat != 0 && lng != 0) {
      uri = (!kIsWeb && Platform.isIOS)
          ? Uri.parse('https://maps.apple.com/?daddr=$lat,$lng&dirflg=d')
          : Uri.parse('https://www.google.com/maps/dir/?api=1&destination=$lat,$lng');
    } else {
      final address = asString(widget.job['userDeliveryAddress']);
      if (address.isEmpty) return;
      uri = Uri.parse(
          'https://www.google.com/maps/search/?api=1&query=${Uri.encodeComponent(address)}');
    }
    await launchUrl(uri, mode: LaunchMode.externalApplication);
  }

  // ── actions ───────────────────────────────────────────────────────────────
  Future<void> _arrived() async {
    try {
      await _run(() => JobActionsService.markArrived(_jobId, widget.uid),
          'Arrival recorded. Complete the on-site inspection.');
    } catch (_) {
      return;
    }
    if (mounted) await _openInspectionDialog();
  }

  Future<void> _openInspectionDialog() async {
    final notesCtrl = TextEditingController(text: asString(widget.job['inspectionNotes']));
    final minutesCtrl = TextEditingController(
        text: asInt(widget.job['estimatedRepairMinutes'], 45).toString());
    final amountCtrl = TextEditingController();
    final offer = acceptedOffer(widget.job);
    final quoteRef = offer == null
        ? ''
        : asDouble(offer['fixPrice']) > 0
            ? '\$${offer['fixPrice']} flat'
            : '\$${offer['arrivalCharges']} arrival + \$${offer['perHourCharges']}/hr';
    String? error;

    await showDialog<void>(
      context: context,
      barrierDismissible: false,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDialog) => AlertDialog(
          title: const Text('On-Site Inspection & Final Amount'),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                TextField(
                  controller: notesCtrl,
                  maxLines: 3,
                  decoration: const InputDecoration(
                    labelText: 'Diagnostic Notes: fault discovered *',
                    border: OutlineInputBorder(),
                  ),
                ),
                SizedBox(height: 10.h),
                TextField(
                  controller: minutesCtrl,
                  keyboardType: TextInputType.number,
                  decoration: const InputDecoration(
                    labelText: 'Estimated Repair Minutes *',
                    border: OutlineInputBorder(),
                  ),
                ),
                SizedBox(height: 10.h),
                TextField(
                  controller: amountCtrl,
                  keyboardType: const TextInputType.numberWithOptions(decimal: true),
                  decoration: const InputDecoration(
                    labelText: 'Verified Final Amount (\$) *',
                    helperText: 'Exact final bill for parts + labor',
                    border: OutlineInputBorder(),
                  ),
                ),
                if (quoteRef.isNotEmpty) ...[
                  SizedBox(height: 6.h),
                  Text('Original quote: $quoteRef',
                      style: appStyle(11, kGray, FontWeight.normal)),
                ],
                if (error != null) ...[
                  SizedBox(height: 8.h),
                  Text(error!, style: appStyle(12, kRed, FontWeight.w600)),
                ],
              ],
            ),
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Later')),
            ElevatedButton(
              style: ElevatedButton.styleFrom(backgroundColor: kSecondary),
              onPressed: _busy
                  ? null
                  : () async {
                      final notes = notesCtrl.text.trim();
                      final minutes = int.tryParse(minutesCtrl.text.trim()) ?? 0;
                      final amount = double.tryParse(amountCtrl.text.trim()) ?? 0;
                      if (notes.isEmpty) {
                        setDialog(() => error = 'Diagnostic notes are required.');
                        return;
                      }
                      if (minutes <= 0) {
                        setDialog(() => error = 'Enter the estimated repair minutes.');
                        return;
                      }
                      if (amount <= 0) {
                        setDialog(() => error = 'Enter the verified final amount (> \$0).');
                        return;
                      }
                      try {
                        await _run(
                          () => JobActionsService.submitInspection(_jobId, widget.uid,
                              finalAmount: amount, notes: notes, estimatedMinutes: minutes),
                          'Work order sent to the customer for payment.',
                        );
                        if (ctx.mounted) Navigator.pop(ctx);
                      } catch (_) {}
                    },
              child: const Text('Submit Work Order', style: TextStyle(color: kWhite)),
            ),
          ],
        ),
      ),
    );
  }

  Future<void> _handover() async {
    final reasonCtrl = TextEditingController();
    final reason = await showDialog<String>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Request Emergency Handover'),
        content: TextField(
          controller: reasonCtrl,
          maxLines: 3,
          decoration: const InputDecoration(
            labelText: 'Reason (e.g. parts unavailable, vehicle issue)',
            border: OutlineInputBorder(),
          ),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          ElevatedButton(
            style: ElevatedButton.styleFrom(backgroundColor: kOrange),
            onPressed: () => Navigator.pop(ctx, reasonCtrl.text.trim()),
            child: const Text('Request', style: TextStyle(color: kWhite)),
          ),
        ],
      ),
    );
    if (reason == null || reason.isEmpty) return;
    try {
      await _run(() => JobActionsService.requestHandover(_jobId, widget.uid, reason),
          'Handover requested. Workshop owner notified.');
    } catch (_) {}
  }

  Future<void> _reassign() async {
    final picked = await showTeamMemberPicker(context, ownerUid: widget.uid,
        title: 'Reassign Technician');
    if (picked == null) return;
    try {
      await _run(
        () => JobActionsService.reassign(_jobId, widget.uid, picked.isSelf ? null : picked.toMap()),
        picked.isSelf ? 'Job reassigned to you (Self).' : 'Job reassigned to ${picked.name}.',
      );
    } catch (_) {}
  }

  // ── UI ────────────────────────────────────────────────────────────────────
  Widget _btn(String label, Color color, VoidCallback? onTap, {IconData? icon}) {
    return ElevatedButton.icon(
      style: ElevatedButton.styleFrom(
        backgroundColor: color,
        padding: EdgeInsets.symmetric(horizontal: 10.w, vertical: 8.h),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12.r)),
      ),
      onPressed: _busy ? null : onTap,
      icon: Icon(icon ?? Icons.check, size: 16, color: kWhite),
      label: Text(label, style: appStyle(12, kWhite, FontWeight.w600)),
    );
  }

  Widget _banner(String text, Color color, {IconData icon = Icons.info_outline}) {
    return Container(
      width: double.infinity,
      padding: EdgeInsets.all(10.w),
      decoration: BoxDecoration(
        color: color.withOpacity(0.08),
        border: Border.all(color: color.withOpacity(0.4)),
        borderRadius: BorderRadius.circular(12.r),
      ),
      child: Row(
        children: [
          Icon(icon, color: color, size: 18),
          SizedBox(width: 8.w),
          Expanded(child: Text(text, style: appStyle(12, kDark, FontWeight.w500))),
        ],
      ),
    );
  }

  Widget _row(String label, String value, {Color? valueColor, bool bold = false}) {
    return Padding(
      padding: EdgeInsets.symmetric(vertical: 2.h),
      child: Row(
        children: [
          Expanded(child: Text(label, style: appStyle(12, kGray, FontWeight.w500))),
          Text(value,
              style: appStyle(12, valueColor ?? kDark, bold ? FontWeight.bold : FontWeight.w600)),
        ],
      ),
    );
  }

  /// Verified work order, plan commission and net earning (locked at inspection).
  Widget _moneyBreakdown() {
    final amount = asDouble(widget.job['finalDiagnosedAmount']);
    if (amount <= 0) return const SizedBox.shrink();
    final rule = AppliedCommission.fromMap(widget.job['mechanicCommissionRule']);
    final commission = asDouble(widget.job['mechanicCommission']);
    final hasCommission = widget.job.containsKey('mechanicCommission');
    final fee = asDouble(widget.job['customerServiceFee']);
    final isPaid = widget.job['isPaid'] == true;
    final payMode = asString(widget.job['payMode']).toLowerCase();

    return Container(
      margin: EdgeInsets.only(bottom: 8.h),
      padding: EdgeInsets.all(10.w),
      decoration: BoxDecoration(
        color: kLightWhite,
        borderRadius: BorderRadius.circular(12.r),
        border: Border.all(color: kGrayLight.withOpacity(0.6)),
      ),
      child: Column(
        children: [
          _row('Verified work order', '\$${amount.toStringAsFixed(2)}', bold: true),
          if (hasCommission) ...[
            _row(
              'Platform commission (${rule?.describe() ?? 'none'}${rule?.planName != null ? ' · ${rule!.planName}' : ''})',
              '−\$${commission.toStringAsFixed(2)}',
              valueColor: kRed,
            ),
            _row('Workshop net earning',
                '\$${asDouble(widget.job['mechanicNetEarning'], amount - commission).toStringAsFixed(2)}',
                valueColor: kSecondary, bold: true),
          ],
          if (isPaid && fee > 0)
            _row('Customer service fee (platform)', '\$${fee.toStringAsFixed(2)}'),
          if (isPaid && payMode != 'online' && (fee > 0 || commission > 0))
            Padding(
              padding: EdgeInsets.only(top: 4.h),
              child: Text(
                'Cash collected \$${asDouble(widget.job['paidAmount']).toStringAsFixed(2)} includes the '
                'platform service fee and commission; this balance appears under Earnings & Settlements.',
                style: appStyle(10.5, kOrange, FontWeight.w500),
              ),
            ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final rel = jobRelation(widget.job, widget.uid);
    final phase = jobPhase(widget.job);
    final offer = rel.offer;
    final driverPhone = asString(widget.job['userPhoneNumber']);
    final techName = isDelegatedOffer(offer)
        ? asString(offer?['assignedMemberName']).isEmpty
            ? 'Technician'
            : asString(offer?['assignedMemberName'])
        : 'Technician';
    final techPhone = isDelegatedOffer(offer) ? asString(offer?['assignedMemberPhone']) : '';
    final handoverActive = widget.job['handoverRequested'] == true;

    final children = <Widget>[
      // Phase badge
      Align(
        alignment: Alignment.centerLeft,
        child: Container(
          padding: EdgeInsets.symmetric(horizontal: 10.w, vertical: 4.h),
          margin: EdgeInsets.only(bottom: 8.h),
          decoration: BoxDecoration(
            color: kSecondary.withOpacity(0.12),
            borderRadius: BorderRadius.circular(20.r),
          ),
          child: Text(mechanicPhaseLabel(widget.job),
              style: appStyle(12, kSecondary, FontWeight.bold)),
        ),
      ),
      if (isDelegatedOffer(offer))
        Padding(
          padding: EdgeInsets.only(bottom: 6.h),
          child: _row('Assigned technician', techName),
        ),
      _moneyBreakdown(),
    ];

    if (handoverActive && phase != JobPhase.completed && phase != JobPhase.cancelled) {
      children.add(_banner(
          'Emergency handover requested: ${asString(widget.job['handoverReason'])}',
          kOrange,
          icon: Icons.warning_amber_rounded));
      if (offer != null && asString(offer['mId']) == widget.uid) {
        children.add(Padding(
          padding: EdgeInsets.only(top: 6.h),
          child: _btn('Reassign Now', kOrange, _reassign, icon: Icons.swap_horiz),
        ));
      }
      children.add(SizedBox(height: 8.h));
    }

    if (rel.relation == JobRelation.executor) {
      final canHandover = !handoverActive &&
          (phase == JobPhase.enRoute ||
              phase == JobPhase.onSiteInspecting ||
              phase == JobPhase.repairing);
      final actions = <Widget>[
        if (driverPhone.isNotEmpty)
          _btn('Call Driver', kPrimary, () => _call(driverPhone), icon: Icons.phone),
        if (phase == JobPhase.enRoute)
          _btn('Map Direction', kTertiary, _openMap, icon: Icons.directions),
        if (canHandover)
          _btn('Handover', kOrange, _handover, icon: Icons.warning_amber_rounded),
        if (phase == JobPhase.enRoute)
          _btn('Arrived at Destination', kSuccess, _arrived, icon: Icons.location_on),
        if (phase == JobPhase.onSiteInspecting)
          _btn('Inspection & Final Amount', kSecondary, _openInspectionDialog,
              icon: Icons.build),
        if (phase == JobPhase.repairing)
          _btn('Mark Repair Finished', kSecondary, () async {
            try {
              await _run(() => JobActionsService.markRepairFinished(_jobId, widget.uid),
                  "Repair finished. Waiting for the customer's sign-off.");
            } catch (_) {}
          }, icon: Icons.check_circle),
      ];
      if (phase == JobPhase.awaitingPayment) {
        children.add(_banner(
            'Awaiting Customer Payment Authorization. Do not start repairs until payment is confirmed.',
            kOrange,
            icon: Icons.hourglass_top));
        children.add(SizedBox(height: 6.h));
      }
      if (phase == JobPhase.awaitingSignoff) {
        children.add(_banner('Repair finished • Awaiting customer quality sign-off',
            kTertiary,
            icon: Icons.verified_outlined));
        children.add(SizedBox(height: 6.h));
      }
      children.add(Wrap(spacing: 8.w, runSpacing: 8.h, children: actions));
    } else if (rel.relation == JobRelation.supervisor) {
      final statusLine = {
            JobPhase.enRoute: 'Technician en route to vehicle site ($techName)',
            JobPhase.onSiteInspecting: '$techName on-site • diagnosing vehicle',
            JobPhase.awaitingPayment: 'Awaiting Customer Payment Authorization',
            JobPhase.repairing: 'Repair in progress by $techName',
            JobPhase.awaitingSignoff: 'Repair finished • Awaiting customer sign-off',
          }[phase] ??
          '';
      final canReassign = phase == JobPhase.enRoute ||
          phase == JobPhase.onSiteInspecting ||
          phase == JobPhase.awaitingPayment ||
          phase == JobPhase.repairing;
      if (statusLine.isNotEmpty) {
        children.add(_banner(statusLine, kSecondary, icon: Icons.schedule));
        children.add(SizedBox(height: 8.h));
      }
      children.add(Wrap(spacing: 8.w, runSpacing: 8.h, children: [
        if (driverPhone.isNotEmpty)
          _btn('Call Driver', kPrimary, () => _call(driverPhone), icon: Icons.phone),
        if (techPhone.isNotEmpty)
          _btn('Call Tech', kTertiary, () => _call(techPhone), icon: Icons.support_agent),
        if (canReassign && !handoverActive)
          _btn('Reassign Tech', kDarkGray, _reassign, icon: Icons.swap_horiz),
      ]));
    }

    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: children);
  }
}

// ── Team member picker (quote delegation + reassignment) ────────────────────

class TeamAssignee {
  final bool isSelf;
  final String id;
  final String name;
  final String phone;
  final String city;
  const TeamAssignee.self()
      : isSelf = true,
        id = '',
        name = 'Self',
        phone = '',
        city = '';
  const TeamAssignee.member(this.id, this.name, this.phone, this.city) : isSelf = false;

  Map<String, String> toMap() => {'id': id, 'name': name, 'phone': phone, 'city': city};

  /// Fields merged into a new quote (offer) when the owner delegates it.
  Map<String, dynamic> toOfferFields() => isSelf
      ? {'isAssignedByOwner': false}
      : {
          'assignedMemberId': id,
          'assignedMemberName': name,
          'assignedMemberPhone': phone,
          'assignedMemberCity': city,
          'isAssignedByOwner': true,
        };
}

Future<List<TeamAssignee>> loadTeamMembers(String ownerUid) async {
  final snap = await FirebaseFirestore.instance
      .collection('Mechanics')
      .where('ownerId', isEqualTo: ownerUid)
      .where('isTeamMember', isEqualTo: true)
      .get();
  return snap.docs.map((d) {
    final m = d.data();
    final name = asString(m['name']).isNotEmpty ? asString(m['name']) : asString(m['userName']);
    final phone =
        asString(m['cellPhone']).isNotEmpty ? asString(m['cellPhone']) : asString(m['phoneNumber']);
    final city = asString(m['baseCity']).isNotEmpty ? asString(m['baseCity']) : asString(m['city']);
    return TeamAssignee.member(d.id, name.isEmpty ? 'Technician' : name, phone, city);
  }).toList();
}

/// Bottom sheet: "Self" or one of the owner's team members.
/// Returns null when dismissed. With [skipWhenNoTeam], owners without a team
/// get `Self` immediately (no sheet).
Future<TeamAssignee?> showTeamMemberPicker(
  BuildContext context, {
  required String ownerUid,
  String title = 'Who will do this job?',
  bool skipWhenNoTeam = false,
}) async {
  List<TeamAssignee> members;
  try {
    members = await loadTeamMembers(ownerUid);
  } catch (_) {
    members = const [];
  }
  if (members.isEmpty && skipWhenNoTeam) return const TeamAssignee.self();
  if (!context.mounted) return null;

  return showModalBottomSheet<TeamAssignee>(
    context: context,
    shape: RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(18.r))),
    builder: (ctx) => SafeArea(
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Padding(
            padding: EdgeInsets.all(14.w),
            child: Text(title, style: appStyle(16, kDark, FontWeight.bold)),
          ),
          ListTile(
            leading: const Icon(Icons.person, color: kPrimary),
            title: const Text('Self (I will do this job)'),
            onTap: () => Navigator.pop(ctx, const TeamAssignee.self()),
          ),
          if (members.isEmpty)
            Padding(
              padding: EdgeInsets.all(12.w),
              child: Text('No team members yet. Add technicians from Team Management.',
                  style: appStyle(12, kGray, FontWeight.normal)),
            ),
          ...members.map((m) => ListTile(
                leading: const Icon(Icons.engineering, color: kSecondary),
                title: Text(m.name),
                subtitle: Text([m.city, m.phone].where((s) => s.isNotEmpty).join(' • ')),
                onTap: () => Navigator.pop(ctx, m),
              )),
          SizedBox(height: 10.h),
        ],
      ),
    ),
  );
}
