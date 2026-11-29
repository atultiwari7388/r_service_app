import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:get/get.dart';

import '../services/commission.dart';
import '../services/job_customer_service.dart';
import '../services/job_workflow.dart';
import '../utils/app_styles.dart';
import '../utils/constants.dart';

/// Customer-side panel for an ACCEPTED job (status 2-4), driven by the job phase:
///   en route          → "Technician Dispatched • En Route" (no payment yet)
///   on site           → "Technician On-Site: Diagnosing Vehicle"
///   awaiting payment  → Authorized Final Work Order (+ plan service fee) → Cash / Online
///   repairing         → paid, repair in progress
///   awaiting sign-off → Vehicle Repair Quality Sign-Off & Release
class CustomerJobPanel extends StatefulWidget {
  const CustomerJobPanel({
    super.key,
    required this.job,
    required this.jobId,
    required this.mechanicId,
    this.onCallTap,
    this.onDirectionTap,
  });

  final Map<String, dynamic> job;
  final String jobId;
  final String mechanicId;
  final VoidCallback? onCallTap;
  final Future<void> Function()? onDirectionTap;

  @override
  State<CustomerJobPanel> createState() => _CustomerJobPanelState();
}

class _CustomerJobPanelState extends State<CustomerJobPanel> {
  bool _busy = false;
  String _payMode = '';
  AppliedCommission? _feePreview;
  bool _loadingFee = false;

  @override
  void initState() {
    super.initState();
    _maybeLoadFee();
  }

  @override
  void didUpdateWidget(covariant CustomerJobPanel oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (asDouble(oldWidget.job['finalDiagnosedAmount']) !=
            asDouble(widget.job['finalDiagnosedAmount']) ||
        oldWidget.job['status'] != widget.job['status']) {
      _maybeLoadFee();
    }
  }

  Future<void> _maybeLoadFee() async {
    if (jobPhase(widget.job) != JobPhase.awaitingPayment || _loadingFee) return;
    _loadingFee = true;
    try {
      final fee = await JobCustomerService.previewServiceFee(widget.job);
      if (mounted) setState(() => _feePreview = fee);
    } finally {
      _loadingFee = false;
    }
  }

  Future<void> _run(Future<void> Function() action) async {
    if (_busy) return;
    setState(() => _busy = true);
    try {
      await action();
    } catch (e) {
      Get.snackbar('Error', e.toString(),
          backgroundColor: kRed, colorText: kWhite, snackPosition: SnackPosition.BOTTOM);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _pay() async {
    if (_payMode == 'cash') {
      await _run(() async {
        final total = await JobCustomerService.payCash(widget.jobId, widget.mechanicId);
        Get.snackbar('Payment confirmed',
            'Cash payment of \$${total.toStringAsFixed(2)} recorded. The technician can start the repair.',
            backgroundColor: kSecondary, colorText: kWhite, snackPosition: SnackPosition.BOTTOM);
      });
    } else if (_payMode == 'online') {
      await _run(() async {
        await JobCustomerService.startOnlineCheckout(widget.jobId, widget.mechanicId);
        Get.snackbar('Complete payment in your browser',
            'This screen updates automatically once Stripe confirms the payment.',
            backgroundColor: kTertiary, colorText: kWhite, snackPosition: SnackPosition.BOTTOM);
      });
    }
  }

  Future<void> _signOff() async {
    await _run(() async {
      await JobCustomerService.signOff(widget.jobId);
      Get.snackbar('Job completed', 'Work order signed off. You can now rate the technician.',
          backgroundColor: kSecondary, colorText: kWhite, snackPosition: SnackPosition.BOTTOM);
    });
  }

  Widget _status(String title, String body, Color color, IconData icon) {
    return Container(
      width: double.infinity,
      padding: EdgeInsets.all(12.w),
      decoration: BoxDecoration(
        color: color.withOpacity(0.08),
        border: Border.all(color: color.withOpacity(0.4)),
        borderRadius: BorderRadius.circular(12.r),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(children: [
            Icon(icon, color: color, size: 18),
            SizedBox(width: 6.w),
            Expanded(child: Text(title, style: appStyle(14, color, FontWeight.bold))),
          ]),
          SizedBox(height: 4.h),
          Text(body, style: appStyle(12, kDark, FontWeight.w400)),
        ],
      ),
    );
  }

  Widget _line(String l, String v, {bool bold = false, Color? c}) => Padding(
        padding: EdgeInsets.symmetric(vertical: 2.h),
        child: Row(children: [
          Expanded(child: Text(l, style: appStyle(12.5, kGray, FontWeight.w500))),
          Text(v, style: appStyle(bold ? 15 : 12.5, c ?? kDark, bold ? FontWeight.bold : FontWeight.w600)),
        ]),
      );

  /// Verified work order + diagnostic notes + fee + total.
  Widget _workOrder({required bool paid}) {
    final amount = asDouble(widget.job['finalDiagnosedAmount']);
    final feeRule = paid
        ? AppliedCommission.fromMap(widget.job['customerServiceFeeRule'])
        : _feePreview;
    final fee = paid ? asDouble(widget.job['customerServiceFee']) : (_feePreview?.amount ?? 0);
    final total = roundMoney(amount + fee);
    final notes = asString(widget.job['inspectionNotes']);
    final minutes = asInt(widget.job['estimatedRepairMinutes']);

    return Container(
      width: double.infinity,
      padding: EdgeInsets.all(12.w),
      margin: EdgeInsets.only(bottom: 10.h),
      decoration: BoxDecoration(
        color: kLightWhite,
        borderRadius: BorderRadius.circular(12.r),
        border: Border.all(color: kGrayLight.withOpacity(0.7)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text('AUTHORIZED FINAL WORK ORDER', style: appStyle(11, kGray, FontWeight.bold)),
          SizedBox(height: 6.h),
          _line('Verified amount (parts + labor)', '\$${amount.toStringAsFixed(2)}',
              c: kSecondary),
          if (fee > 0)
            _line(
                'Platform service fee (${feeRule?.describe() ?? ''}${feeRule?.planName != null ? ' · ${feeRule!.planName}' : ''})',
                '+\$${fee.toStringAsFixed(2)}'),
          if (fee > 0) const Divider(),
          if (fee > 0) _line(paid ? 'Total paid' : 'Total due', '\$${total.toStringAsFixed(2)}', bold: true),
          if (minutes > 0) _line('Estimated repair time', '$minutes min'),
          if (notes.isNotEmpty) ...[
            SizedBox(height: 6.h),
            Text('Diagnostic findings:', style: appStyle(12, kDark, FontWeight.bold)),
            Text(notes, style: appStyle(12, kDark, FontWeight.normal)),
          ],
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final phase = jobPhase(widget.job);
    final offer = acceptedOffer(widget.job);
    final techName = asString(offer?['assignedMemberName']).isNotEmpty
        ? asString(offer?['assignedMemberName'])
        : asString(offer?['mName']).isNotEmpty
            ? asString(offer?['mName'])
            : 'your technician';

    final contactRow = Row(
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        if (widget.onCallTap != null)
          ElevatedButton.icon(
            style: ElevatedButton.styleFrom(backgroundColor: kPrimary),
            onPressed: widget.onCallTap,
            icon: const Icon(Icons.phone, color: kWhite, size: 16),
            label: Text('Need to talk', style: appStyle(12, kWhite, FontWeight.w600)),
          ),
        if (widget.onDirectionTap != null) ...[
          SizedBox(width: 12.w),
          GestureDetector(
            onTap: widget.onDirectionTap,
            child: CircleAvatar(
              radius: 20.r,
              backgroundColor: kSuccess,
              child: const Icon(Icons.directions, color: kWhite),
            ),
          ),
        ],
      ],
    );

    switch (phase) {
      case JobPhase.enRoute:
        return Column(children: [
          _status('Technician Dispatched • En Route',
              '$techName is on the way to your breakdown location. Payment unlocks after the on-site inspection.',
              kTertiary, Icons.local_shipping),
          SizedBox(height: 10.h),
          contactRow,
        ]);

      case JobPhase.onSiteInspecting:
        return Column(children: [
          _status('Technician On-Site: Diagnosing Vehicle',
              '$techName is inspecting your vehicle. The verified final work order will appear here shortly.',
              kOrange, Icons.search),
          SizedBox(height: 10.h),
          contactRow,
        ]);

      case JobPhase.awaitingPayment:
        final online = JobCustomerService.onlinePaymentAvailable;
        final fee = _feePreview?.amount ?? 0;
        final total = roundMoney(asDouble(widget.job['finalDiagnosedAmount']) + fee);
        return Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            _workOrder(paid: false),
            Text('Authorize & pay final work order', style: appStyle(13, kDark, FontWeight.bold)),
            RadioListTile<String>(
              value: 'cash',
              groupValue: _payMode,
              title: const Text('Cash (COD)'),
              dense: true,
              onChanged: (v) => setState(() => _payMode = v ?? ''),
            ),
            if (online)
              RadioListTile<String>(
                value: 'online',
                groupValue: _payMode,
                title: const Text('Online (Card via Stripe)'),
                dense: true,
                onChanged: (v) => setState(() => _payMode = v ?? ''),
              ),
            ElevatedButton(
              style: ElevatedButton.styleFrom(
                backgroundColor: _payMode == 'online' ? kPrimary : kSecondary,
                minimumSize: Size(double.infinity, 44.h),
              ),
              onPressed: (_busy || _payMode.isEmpty || _loadingFee) ? null : _pay,
              child: Text(
                _busy
                    ? 'Processing...'
                    : _payMode == 'online'
                        ? 'Pay Online \$${total.toStringAsFixed(2)}'
                        : 'Confirm Cash \$${total.toStringAsFixed(2)}',
                style: appStyle(14, kWhite, FontWeight.bold),
              ),
            ),
          ],
        );

      case JobPhase.repairing:
        return Column(children: [
          _workOrder(paid: true),
          _status(
              'Paid \$${asDouble(widget.job['paidAmount']).toStringAsFixed(2)} (${asString(widget.job['payMode']).toUpperCase()})',
              'Repair in progress. You will be asked to sign off once the technician finishes.',
              kSecondary, Icons.build),
          SizedBox(height: 10.h),
          contactRow,
        ]);

      case JobPhase.awaitingSignoff:
        return Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            _workOrder(paid: true),
            _status(
                'Vehicle Repair Quality Sign-Off & Release',
                'Has the technician successfully completed all requested repairs to your '
                    'satisfaction and is the vehicle roadworthy?',
                kSuccess,
                Icons.verified),
            SizedBox(height: 10.h),
            ElevatedButton.icon(
              style: ElevatedButton.styleFrom(
                backgroundColor: kSuccess,
                minimumSize: Size(double.infinity, 44.h),
              ),
              onPressed: _busy ? null : _signOff,
              icon: const Icon(Icons.check_circle, color: kWhite),
              label: Text(_busy ? 'Signing off...' : 'Yes, Approve & Sign Off Work Order',
                  style: appStyle(13, kWhite, FontWeight.bold)),
            ),
          ],
        );

      default:
        return const SizedBox.shrink();
    }
  }
}
