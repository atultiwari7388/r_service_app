import 'dart:developer';
import 'package:flutter/material.dart';
import 'package:flutter_rating_bar/flutter_rating_bar.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import '../../utils/app_styles.dart';
import '../../utils/constants.dart';
import '../utils/show_toast_msg.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/foundation.dart';
import 'package:get/get.dart';
import 'package:intl/intl.dart';
import 'package:regal_service_d_app/services/job_settlement_service.dart';
import 'package:regal_service_d_app/services/stripe_backend_service.dart';
import 'package:regal_service_d_app/services/stripe_payment_service.dart';
import 'package:regal_service_d_app/services/subscription_service.dart';

class RequestAcceptHistoryCard extends StatefulWidget {
  const RequestAcceptHistoryCard({
    super.key,
    required this.shopName,
    this.time = "",
    this.distance = "",
    required this.rating,
    required this.arrivalCharges,
    this.fixCharges = "",
    this.perHourCharges = "",
    this.imagePath = '',
    this.isHidden = false,
    required this.jobId,
    required this.userId,
    required this.mId,
    this.onCallTap,
    this.languages = const [],
    required this.jobStatus, //job status
    required this.mStatus,
    required this.isImage,
    required this.isPriceEnabled,
    required this.reviewSubmitted,
    this.onDirectionTapButton,
    required this.description,
    this.repairCompletedByTechnician = false,
    this.customerSignOff = false,
    this.customerSignOffRejected = false,
    this.customerSignOffNote = '',
    this.jobStartedAt,
    this.mechanicCompletedAt,
    this.jobDurationMinutes,
    this.chargeBreakdown,
    this.upfrontPaidAmount,
    this.upfrontPayMode = '',
    this.finalPaymentPaid = false,
    this.assignedMemberName = '',
    this.assignedMemberPhone = '',
    this.assignmentStatus = '',
  });

  final String shopName;
  final String time;
  final String distance;
  final String rating;
  final String arrivalCharges;
  final String fixCharges;
  final String perHourCharges;
  final String imagePath;
  final bool isHidden;
  final String jobId;
  final String userId;
  final String mId;
  final void Function()? onCallTap;
  final List<dynamic> languages;
  final int jobStatus;
  final int mStatus;
  final bool isImage;
  final bool isPriceEnabled;
  final bool reviewSubmitted;
  final Future<void> Function()? onDirectionTapButton;
  final String description;
  final bool repairCompletedByTechnician;
  final bool customerSignOff;
  final bool customerSignOffRejected;
  final String customerSignOffNote;
  final dynamic jobStartedAt;
  final dynamic mechanicCompletedAt;
  final int? jobDurationMinutes;
  final Map<String, dynamic>? chargeBreakdown;
  final double? upfrontPaidAmount;
  final String upfrontPayMode;
  final bool finalPaymentPaid;
  final String assignedMemberName;
  final String assignedMemberPhone;
  final String assignmentStatus;

  @override
  State<RequestAcceptHistoryCard> createState() =>
      _RequestAcceptHistoryCardState();
}

class _RequestAcceptHistoryCardState extends State<RequestAcceptHistoryCard> {
  bool isStatusUpdating = false;
  bool _didShowSignOffModal = false;
  bool _isSignOffDialogOpen = false;

  @override
  void initState() {
    super.initState();
    _maybeTriggerSignOffModal();
  }

  @override
  void didUpdateWidget(covariant RequestAcceptHistoryCard oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (!oldWidget.repairCompletedByTechnician &&
        widget.repairCompletedByTechnician) {
      _didShowSignOffModal = false;
    }
    _maybeTriggerSignOffModal();
  }

  void _maybeTriggerSignOffModal() {
    if (widget.jobStatus == 4 &&
        widget.repairCompletedByTechnician &&
        !widget.customerSignOff &&
        !_didShowSignOffModal) {
      _didShowSignOffModal = true;
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) {
          _showCustomerCompletionSignOffDialog();
        }
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    if (widget.isHidden) return SizedBox.shrink();

    return isStatusUpdating
        ? SizedBox(
            height: MediaQuery.of(context).size.height,
            width: double.maxFinite,
            child: Center(child: CircularProgressIndicator()))
        : Container(
            padding: EdgeInsets.all(5.w),
            margin: EdgeInsets.all(2.h),
            decoration: BoxDecoration(
              color: kWhite,
              borderRadius: BorderRadius.circular(12.w),
              boxShadow: [
                BoxShadow(
                  color: kSecondary.withOpacity(0.1),
                  blurRadius: 6.w,
                  offset: Offset(0, 2.h),
                ),
              ],
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                // Job and Mechanic Details Row
                Row(
                  children: [
                    CircleAvatar(
                      radius: 24.w,
                      backgroundImage: NetworkImage(widget.imagePath),
                    ),
                    SizedBox(width: 12.w),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          FutureBuilder<DocumentSnapshot>(
                            future: widget.mId.isNotEmpty
                                ? FirebaseFirestore.instance
                                    .collection('Mechanics')
                                    .doc(widget.mId)
                                    .get()
                                : null,
                            builder: (context, snapshot) {
                              String displayName = widget.shopName;
                              if (snapshot.hasData &&
                                  snapshot.data != null &&
                                  snapshot.data!.exists) {
                                final mechanicData = snapshot.data!.data()
                                    as Map<String, dynamic>?;
                                final workshopName =
                                    mechanicData?['workshopName']
                                            ?.toString()
                                            .trim() ??
                                        '';
                                if (workshopName.isNotEmpty) {
                                  displayName = workshopName;
                                }
                              }
                              return Text(
                                displayName,
                                style: kIsWeb
                                    ? TextStyle(color: kDark)
                                    : appStyle(16.sp, kDark, FontWeight.w500),
                              );
                            },
                          ),
                          if (widget.assignedMemberName.trim().isNotEmpty &&
                              widget.jobStatus >= 3) ...[
                            SizedBox(height: 3.h),
                            Row(
                              children: [
                                Icon(Icons.engineering_rounded,
                                    size: 13.sp, color: kSecondary),
                                SizedBox(width: 4.w),
                                Expanded(
                                  child: Text(
                                    'Technician: ${widget.assignedMemberName.trim()}${widget.assignmentStatus == 'en_route' ? ' · En Route' : ''}',
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: appStyle(
                                        11.5, kSecondary, FontWeight.w600),
                                  ),
                                ),
                              ],
                            ),
                          ],
                          SizedBox(height: 4.h),
                          Row(
                            children: [
                              _buildInfoBox("${widget.time} mins", Colors.red),
                              SizedBox(width: 6.w),
                              _buildInfoBox(widget.distance, kPrimary),
                              SizedBox(width: 6.w),
                              _buildRatingBox(widget.rating),
                            ],
                          ),
                          SizedBox(height: 5.h),
                          SingleChildScrollView(
                            scrollDirection: Axis.horizontal,
                            child: Row(
                              children: [
                                for (var language in widget.languages) ...[
                                  Container(
                                    padding: EdgeInsets.symmetric(
                                        horizontal: 10.w, vertical: 4.h),
                                    margin: EdgeInsets.only(right: 4.w),
                                    decoration: BoxDecoration(
                                      color: kPrimary.withOpacity(0.1),
                                      borderRadius:
                                          BorderRadius.circular(8.0.r),
                                    ),
                                    child: Text(
                                      language.toString(),
                                      style: kIsWeb
                                          ? TextStyle(color: kPrimary)
                                          : appStyle(
                                              13.sp, kPrimary, FontWeight.bold),
                                    ),
                                  ),
                                ],
                              ],
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
                SizedBox(height: 12.h),
                // Charges Details Container
                Container(
                  padding:
                      EdgeInsets.symmetric(horizontal: 5.w, vertical: 12.h),
                  margin: EdgeInsets.symmetric(horizontal: 5.w, vertical: 5.h),
                  decoration: BoxDecoration(
                    color: kSecondary.withOpacity(0.1),
                    borderRadius: BorderRadius.circular(12.r),
                  ),
                  child: Column(
                    children: [
                      // Display Fix Charges or Arrival Charges
                      _isFixPriceJob
                          ? Row(
                              mainAxisAlignment: MainAxisAlignment.spaceEvenly,
                              children: [
                                SizedBox(
                                  width: 145.w,
                                  child: Text(
                                    "Fix Charges",
                                    style: kIsWeb
                                        ? TextStyle(color: kDark)
                                        : appStyle(
                                            16.sp, kDark, FontWeight.w500),
                                  ),
                                ),
                                Container(
                                  height: 20.h,
                                  width: 1.w,
                                  color: kDark,
                                  margin:
                                      EdgeInsets.symmetric(horizontal: 10.w),
                                ),
                                Text(
                                  "\$${widget.fixCharges}",
                                  style: kIsWeb
                                      ? TextStyle(color: kDark)
                                      : appStyle(16.sp, kDark, FontWeight.w500),
                                ),
                              ],
                            )
                          : Row(
                              mainAxisAlignment: MainAxisAlignment.spaceEvenly,
                              children: [
                                SizedBox(
                                  width: 145.w,
                                  child: Text(
                                    "Arrival Charges",
                                    style: kIsWeb
                                        ? TextStyle(color: kDark)
                                        : appStyle(
                                            16.sp, kDark, FontWeight.w500),
                                  ),
                                ),
                                Container(
                                  height: 20.h,
                                  width: 1.w,
                                  color: kDark,
                                  margin:
                                      EdgeInsets.symmetric(horizontal: 10.w),
                                ),
                                Text(
                                  "\$${widget.arrivalCharges}",
                                  style: kIsWeb
                                      ? TextStyle(color: kDark)
                                      : appStyle(16.sp, kDark, FontWeight.w500),
                                ),
                              ],
                            ),

                      Divider(),
                      //==============Per hour charges========================
                      _isFixPriceJob
                          ? Container()
                          : Row(
                              mainAxisAlignment: MainAxisAlignment.spaceEvenly,
                              children: [
                                SizedBox(
                                  width: 142.w,
                                  child: Text(
                                    "Per Hour Charges",
                                    style: kIsWeb
                                        ? TextStyle(color: kDark)
                                        : appStyle(
                                            16.sp, kDark, FontWeight.w500),
                                  ),
                                ),
                                Container(
                                  height: 20.h,
                                  width: 1.w,
                                  color: kDark,
                                  margin:
                                      EdgeInsets.symmetric(horizontal: 10.w),
                                ),
                                Text(
                                  "\$${widget.perHourCharges}",
                                  style: kIsWeb
                                      ? TextStyle(color: kDark)
                                      : appStyle(16.sp, kDark, FontWeight.w500),
                                ),
                              ],
                            ),

                      SizedBox(height: 15.h),
                      Row(
                        mainAxisAlignment: widget.mStatus == 1
                            ? MainAxisAlignment.center
                            : MainAxisAlignment.spaceEvenly,
                        children: [
                          // Accept Button (only if mStatus == 1)
                          if (widget.mStatus == 1)
                            buildButton(kSuccess, "Accept", () {
                              _showConfirmDialog(widget.mId);
                            }),

                          // Pay Button (only if mStatus == 2)
                          if (widget.jobStatus == 2)
                            Row(
                              mainAxisAlignment: MainAxisAlignment.spaceBetween,
                              children: [
                                buildButton(
                                    kPrimary, "Need to talk", widget.onCallTap),
                                SizedBox(width: 10.w),
                                buildButton(
                                  kSecondary,
                                  "Pay \$${_formatMoney(_computePayableAmount())}",
                                  () {
                                    _handleOnlineStripePayment(widget.mId);
                                  },
                                ),
                              ],
                            ),
                          // Ongoing Status or Customer Completion Sign-Off (status == 4)
                          if (widget.jobStatus == 4)
                            widget.repairCompletedByTechnician &&
                                    !widget.customerSignOff
                                ? _buildAwaitingSignOffBanner()
                                : Container(
                                    height: 40.h,
                                    width: 220.w,
                                    decoration: BoxDecoration(
                                      color: kSecondary.withOpacity(0.1),
                                      borderRadius: BorderRadius.circular(12.r),
                                    ),
                                    child: Center(
                                      child: Text(
                                        "Ongoing",
                                        textAlign: TextAlign.center,
                                        style: kIsWeb
                                            ? const TextStyle(color: kSecondary)
                                            : TextStyle(
                                                color: kSecondary,
                                                fontSize: 16.sp,
                                                fontWeight: FontWeight.w500),
                                      ),
                                    ),
                                  ),

                          if (widget.jobStatus == 5)
                            Row(
                              children: [
                                Container(
                                  height: 40.h,
                                  width: 120.w,
                                  decoration: BoxDecoration(
                                    color: kPrimary.withOpacity(0.1),
                                    borderRadius: BorderRadius.circular(12.r),
                                  ),
                                  child: Center(
                                    child: Text(
                                      "Completed",
                                      textAlign: TextAlign.center,
                                      style: kIsWeb
                                          ? TextStyle(color: kPrimary)
                                          : TextStyle(
                                              color: kPrimary,
                                              fontSize: 16.sp,
                                              fontWeight: FontWeight.w500),
                                    ),
                                  ),
                                ),
                                SizedBox(width: 15.w),
                                buildButton(
                                  widget.reviewSubmitted
                                      ? kSecondary
                                      : kSecondary,
                                  widget.reviewSubmitted
                                      ? "Edit Rating"
                                      : "Rate Now",
                                  () => showRatingDialog(
                                    context,
                                    widget.mId,
                                    widget.jobId,
                                    widget.reviewSubmitted,
                                    widget.userId,
                                  ),
                                ),
                              ],
                            ),
                        ],
                      ),
                      // Confirm to Start Button (only if mStatus == 3)
                      if (widget.jobStatus == 3)
                        Row(
                          mainAxisAlignment: MainAxisAlignment.center,
                          children: [
                            buildButton(
                                kPrimary, "Need to talk", widget.onCallTap),
                            SizedBox(width: 20.w),
                            GestureDetector(
                                onTap: widget.onDirectionTapButton,
                                child: CircleAvatar(
                                    radius: 25.r,
                                    backgroundColor: kSuccess,
                                    child:
                                        Icon(Icons.directions, color: kWhite))),
                          ],
                        ),
                    ],
                  ),
                ),
                if (widget.jobStatus == 3)
                  ElevatedButton(
                    style: ElevatedButton.styleFrom(
                      minimumSize: Size(double.maxFinite, 45),
                      backgroundColor: kSecondary,
                      foregroundColor: kWhite,
                    ),
                    onPressed: () {
                      _showConfirmStartDialog(widget.mId);
                    },
                    child: Text("Confirm to Start Job"),
                  ),
                SizedBox(height: 10.h),
                if (widget.jobStatus == 3)
                  Container(
                    padding:
                        EdgeInsets.only(left: 8, right: 8, top: 5, bottom: 5),
                    margin: EdgeInsets.only(left: 5, right: 5),
                    decoration: BoxDecoration(
                        color: kPrimary.withOpacity(0.1),
                        borderRadius: BorderRadius.circular(12.r)),
                    child: Center(
                      child: Text(
                        "*Mechanic accepted your Job. Wait for Mechanic*",
                        style: appStyle(11, kSecondary, FontWeight.normal),
                      ),
                    ),
                  )
              ],
            ),
          );
  }

  Widget buildButton(Color color, String text, void Function()? onTap) {
    return ElevatedButton(
      style: ElevatedButton.styleFrom(
        backgroundColor: color,
        minimumSize: Size(110.w, 40.h),
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(12.0.r),
        ),
      ),
      onPressed: onTap,
      child: Text(
        text,
        style: kIsWeb
            ? TextStyle(color: kWhite)
            : appStyle(13.sp, Colors.white, FontWeight.bold),
      ),
    );
  }

  void _showConfirmDialog(String mId) {
    Get.defaultDialog(
      title: "Confirm",
      middleText: "Are you sure you want to accept this offer?",
      textCancel: "No",
      textConfirm: "Yes",
      cancel: OutlinedButton(
        onPressed: () {
          Get.back(); // Close the dialog if "No" is pressed
        },
        child: Text(
          "No",
          style: TextStyle(color: kPrimary), // Custom color for "No" button
        ),
      ),
      confirm: ElevatedButton(
        onPressed: () {
          updateStatus(2, mId);
          Get.back();
        },
        style: ElevatedButton.styleFrom(
          backgroundColor: Colors.green, // Custom color for "Yes" button
        ),
        child: Text(
          "Yes",
          style: TextStyle(color: Colors.white),
        ),
      ),
    );
  }

  bool get _isFixPriceJob {
    if (widget.isPriceEnabled) return true;
    final arrival = double.tryParse(widget.arrivalCharges.trim()) ?? 0;
    final fix = double.tryParse(widget.fixCharges.trim()) ?? 0;
    return arrival <= 0 && fix > 0;
  }

  String _formatMoney(double value) {
    if (!value.isFinite) return '0';
    return value == value.roundToDouble()
        ? value.toStringAsFixed(0)
        : value.toStringAsFixed(2);
  }

  double _computePayableAmount() {
    if (_isFixPriceJob) {
      final fixParsed = double.tryParse(widget.fixCharges.trim()) ?? 0;
      if (fixParsed > 0) return fixParsed;
      return double.tryParse(widget.arrivalCharges.trim()) ?? 0;
    }
    final arrivalParsed = double.tryParse(widget.arrivalCharges.trim()) ?? 0;
    if (arrivalParsed > 0) return arrivalParsed;
    return double.tryParse(widget.fixCharges.trim()) ?? 0;
  }

  Future<Map<String, String>> _loadCustomerPaymentContext() async {
    String serviceName = '';
    String vehicleNumber = '';
    String customerName = '';
    String customerPhone = '';
    String customerEmail = FirebaseAuth.instance.currentUser?.email ?? '';
    String countryCode = 'USA';

    try {
      final jobSnap = await FirebaseFirestore.instance
          .collection('jobs')
          .doc(widget.jobId)
          .get();
      final jobData = jobSnap.data();
      if (jobData != null) {
        serviceName = (jobData['selectedService'] ?? '').toString();
        vehicleNumber = (jobData['vehicleNumber'] ?? '').toString();
        customerName = (jobData['userName'] ?? '').toString();
        customerPhone = (jobData['userPhoneNumber'] ?? '').toString();
      }
      if (widget.userId.isNotEmpty) {
        final userSnap = await FirebaseFirestore.instance
            .collection('Users')
            .doc(widget.userId)
            .get();
        final uData = userSnap.data();
        if (uData != null) {
          countryCode = normalizeCountryCode(uData['country']?.toString());
          if (customerEmail.isEmpty) {
            customerEmail = (uData['email'] ?? '').toString();
          }
          if (customerName.isEmpty) {
            customerName =
                (uData['userName'] ?? uData['name'] ?? '').toString();
          }
          if (customerPhone.isEmpty) {
            customerPhone = (uData['phoneNumber'] ?? '').toString();
          }
        }
      }
    } catch (_) {}

    return {
      'serviceName': serviceName,
      'vehicleNumber': vehicleNumber,
      'customerName': customerName,
      'customerPhone': customerPhone,
      'customerEmail': customerEmail,
      'countryCode': countryCode,
      'currencyCode': getCurrencyCodeForCountry(countryCode),
    };
  }

  Future<void> _handleOnlineStripePayment(String mId) async {
    final amount = _computePayableAmount();
    if (amount <= 0) {
      showToastMessage(
        'Invalid Amount',
        'Payable amount must be greater than \$0.00.',
        kRed,
      );
      return;
    }

    if (mounted) {
      setState(() {
        isStatusUpdating = true;
      });
    }

    try {
      final ctx = await _loadCustomerPaymentContext();
      final currencyCode = ctx['currencyCode'] ?? 'USD';

      final result = await StripePaymentService.processJobPayment(
        amount: amount,
        jobId: widget.jobId,
        userId: widget.userId,
        mechanicId: mId,
        mechanicName: widget.shopName,
        serviceName: ctx['serviceName'] ?? '',
        vehicleNumber: ctx['vehicleNumber'] ?? '',
        countryCode: ctx['countryCode'] ?? 'USA',
        currencyCode: currencyCode,
        customerName: ctx['customerName'] ?? '',
        customerEmail: ctx['customerEmail'] ?? '',
        customerPhone: ctx['customerPhone'] ?? '',
      );

      if (!result.success) {
        if (mounted) {
          setState(() {
            isStatusUpdating = false;
          });
        }
        showToastMessage(
          result.cancelled ? 'Payment Cancelled' : 'Payment Failed',
          result.errorMessage ?? 'Unable to complete payment.',
          result.cancelled ? kPrimary : kRed,
        );
        return;
      }

      await updatePaymentAndStatus(
        3,
        'Online',
        mId,
        paidAmount: amount,
        currencyCode: currencyCode,
        paymentIntentId: result.paymentIntentId,
        stripeCustomerId: result.customerId,
      );

      showToastMessage(
        'Payment Successful',
        'Online payment confirmed and job status updated.',
        kSecondary,
      );
    } catch (e) {
      if (mounted) {
        setState(() {
          isStatusUpdating = false;
        });
      }
      showToastMessage('Payment Error', e.toString(), kRed);
    }
  }

  void _showConfirmStartDialog(String mId) {
    Get.defaultDialog(
      title: "Start Job Confirmation ",
      middleText:
          "Are you sure the Mechanic has arrived and you want to start this job?",
      confirm: ElevatedButton(
        onPressed: () {
          updateStatus(4, mId);
          Get.back(); // Close the pay dialog
        },
        style: ElevatedButton.styleFrom(
          backgroundColor: kPrimary, // Custom color for "Pay" button
        ),
        child: Text(
          "Confirm",
          style: TextStyle(color: Colors.white),
        ),
      ),
    );
  }

  Future<void> updateStatus(int status, String mechanicId) async {
    if (mounted) {
      setState(() {
        isStatusUpdating = true;
      });
    }

    try {
      final now = DateTime.now();
      final statusFields = <String, dynamic>{
        'status': status,
        if (status == 2) ...{
          'acceptedAt': FieldValue.serverTimestamp(),
          'acceptedDate': DateFormat('MM-dd-yyyy').format(now),
          'acceptedTime': now.toIso8601String(),
        },
        if (status == 4) ...{
          'jobStartedAt': FieldValue.serverTimestamp(),
          'jobStartDate': DateFormat('MM-dd-yyyy').format(now),
          'jobStartTime': now.toIso8601String(),
          'repairCompletedByTechnician': false,
          'customerSignOff': false,
          'customerSignOffRejected': false,
        },
      };

      await _syncJobAndAllHistories(
        statusFields,
        mechanicIdForOffer: mechanicId,
        offerStatus: status,
        acceptedAtIso: status == 2 ? now.toIso8601String() : null,
      );
    } catch (e) {
      print('Error updating status: $e');
    } finally {
      if (mounted) {
        setState(() {
          isStatusUpdating = false;
        });
      }
    }
  }

  DateTime? _parseTimestamp(dynamic raw) {
    if (raw == null) return null;
    if (raw is Timestamp) return raw.toDate();
    if (raw is DateTime) return raw;
    if (raw is String) return DateTime.tryParse(raw);
    return null;
  }

  String _formatDurationLabel() {
    int? mins = widget.jobDurationMinutes;
    final start = _parseTimestamp(widget.jobStartedAt);
    final end = _parseTimestamp(widget.mechanicCompletedAt);
    if (mins == null && start != null && end != null) {
      mins = end.difference(start).inMinutes.clamp(0, 100000);
    }
    if (mins == null) return 'Tracked upon completion';
    final hours = mins ~/ 60;
    final rem = mins % 60;
    if (hours <= 0) return '$rem min';
    return '${hours}h ${rem}m';
  }

  Map<String, double> _resolveCompletionMetrics() {
    final bd = widget.chargeBreakdown ?? const <String, dynamic>{};
    double parseNum(dynamic val, [double fallback = 0.0]) {
      if (val is num) return val.toDouble();
      return double.tryParse(val?.toString().trim() ?? '') ?? fallback;
    }

    double r2(double v) => v.isFinite ? ((v * 100).round() / 100.0) : 0.0;

    final arrival = bd.containsKey('arrivalCharges')
        ? parseNum(bd['arrivalCharges'])
        : (double.tryParse(widget.arrivalCharges.trim()) ?? 0.0);
    final fix = bd.containsKey('fixCharges')
        ? parseNum(bd['fixCharges'])
        : (double.tryParse(widget.fixCharges.trim()) ?? 0.0);
    final perHour = bd.containsKey('perHourCharges')
        ? parseNum(bd['perHourCharges'])
        : (double.tryParse(widget.perHourCharges.trim()) ?? 0.0);

    double hoursWorked = parseNum(bd['hoursWorked']);
    if (hoursWorked <= 0 && perHour > 0 && !_isFixPriceJob) {
      final start = _parseTimestamp(widget.jobStartedAt);
      final end = _parseTimestamp(widget.mechanicCompletedAt);
      int? mins = widget.jobDurationMinutes;
      if (mins == null && start != null && end != null) {
        mins = end.difference(start).inMinutes.clamp(0, 100000);
      }
      hoursWorked = (mins != null && mins >= 30)
          ? r2((mins / 60.0).clamp(0.5, 99.0))
          : 1.0;
    }

    final perHourTotal = bd.containsKey('perHourTotal')
        ? r2(parseNum(bd['perHourTotal']))
        : r2(perHour * hoursWorked);

    final explicitTotal = parseNum(bd['totalJobAmount']);
    final totalJobAmount = explicitTotal > 0
        ? r2(explicitTotal)
        : r2(arrival + perHourTotal + fix);

    final upfrontPaid = (widget.upfrontPaidAmount != null &&
            widget.upfrontPaidAmount! > 0)
        ? r2(widget.upfrontPaidAmount!)
        : r2(_computePayableAmount());

    final balanceDue = widget.finalPaymentPaid || _isFixPriceJob
        ? 0.0
        : r2((totalJobAmount - upfrontPaid).clamp(0.0, totalJobAmount));

    return {
      'arrival': r2(arrival),
      'fix': r2(fix),
      'perHour': r2(perHour),
      'hoursWorked': hoursWorked,
      'perHourTotal': perHourTotal,
      'totalJobAmount': totalJobAmount,
      'upfrontPaid': upfrontPaid,
      'balanceDue': balanceDue,
    };
  }

  /// Atomically updates `jobs/{jobId}` (including `mechanicsOffer[i]['status']`)
  /// and safely syncs every existing `Users/{id}/history/{jobId}` copy without
  /// failing if one history copy does not exist.
  Future<Map<String, dynamic>?> _syncJobAndAllHistories(
    Map<String, dynamic> fields, {
    String? mechanicIdForOffer,
    int? offerStatus,
    String? acceptedAtIso,
  }) async {
    final jobRef =
        FirebaseFirestore.instance.collection('jobs').doc(widget.jobId);
    final jobSnapshot = await jobRef.get();
    final jobData = jobSnapshot.data();

    List<dynamic>? updatedOffers;
    if (jobData != null && mechanicIdForOffer != null && offerStatus != null) {
      final rawOffers = jobData['mechanicsOffer'] as List<dynamic>? ?? [];
      updatedOffers = rawOffers.map((offer) {
        if (offer is Map &&
            offer['mId']?.toString() == mechanicIdForOffer) {
          return {
            ...Map<String, dynamic>.from(offer),
            'status': offerStatus,
            if (acceptedAtIso != null) 'acceptedAt': acceptedAtIso,
          };
        }
        return offer;
      }).toList();
    }

    final payload = <String, dynamic>{
      ...fields,
      if (updatedOffers != null) 'mechanicsOffer': updatedOffers,
    };

    await jobRef.update(payload);

    final historyIds = <String?>{
      widget.userId,
      jobData?['ownerId']?.toString(),
      jobData?['userId']?.toString(),
      jobData?['createdBy']?.toString(),
      jobData?['creatorId']?.toString(),
    }..removeWhere((id) => id == null || id.isEmpty);

    for (final uid in historyIds) {
      final histRef = FirebaseFirestore.instance
          .collection('Users')
          .doc(uid)
          .collection('history')
          .doc(widget.jobId);
      final snap = await histRef.get();
      if (snap.exists) {
        await histRef.update(payload);
      }
    }

    if (jobData == null) return null;
    return {
      ...jobData,
      ...payload,
    };
  }

  Widget _buildAwaitingSignOffBanner() {
    final startDt = _parseTimestamp(widget.jobStartedAt);
    final endDt = _parseTimestamp(widget.mechanicCompletedAt);
    final fmt = DateFormat('MMM d, h:mm a');
    final metrics = _resolveCompletionMetrics();
    final total = metrics['totalJobAmount'] ?? 0.0;
    final perHour = metrics['perHour'] ?? 0.0;
    final hoursWorked = metrics['hoursWorked'] ?? 0.0;
    final perHourTotal = metrics['perHourTotal'] ?? 0.0;
    final upfrontPaid = metrics['upfrontPaid'] ?? 0.0;
    final balanceDue = metrics['balanceDue'] ?? 0.0;

    return Expanded(
      child: Container(
        padding: EdgeInsets.all(12.w),
        decoration: BoxDecoration(
          color: kSecondary.withOpacity(0.1),
          borderRadius: BorderRadius.circular(12.r),
          border: Border.all(color: kSecondary, width: 1.2),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Icon(Icons.verified_user_outlined,
                    color: kSecondary, size: 20.sp),
                SizedBox(width: 6.w),
                Expanded(
                  child: Text(
                    'Mechanic Marked Job Complete',
                    style: appStyle(13.5, kDark, FontWeight.w700),
                  ),
                ),
              ],
            ),
            SizedBox(height: 6.h),
            Text(
              balanceDue > 0
                  ? 'Please inspect the completed work, pay the per-hour balance (\$${balanceDue.toStringAsFixed(2)}), and confirm satisfaction.'
                  : 'Please inspect the completed work and confirm your satisfaction to close the job.',
              style: appStyle(11.5, kGray, FontWeight.w400),
            ),
            SizedBox(height: 8.h),
            if (startDt != null)
              Text(
                'Started: ${fmt.format(startDt)}',
                style: appStyle(11.5, kDarkGray, FontWeight.w500),
              ),
            if (endDt != null)
              Text(
                'Submitted: ${fmt.format(endDt)}',
                style: appStyle(11.5, kDarkGray, FontWeight.w500),
              ),
            Text(
              'Duration: ${_formatDurationLabel()}  •  Total: \$${total.toStringAsFixed(2)}',
              style: appStyle(11.5, kDarkGray, FontWeight.w600),
            ),
            if (balanceDue > 0) ...[
              SizedBox(height: 2.h),
              Text(
                'Paid Upfront: \$${upfrontPaid.toStringAsFixed(2)}  •  Hourly (${hoursWorked.toStringAsFixed(1)}h × \$${perHour.toStringAsFixed(0)}/hr): \$${perHourTotal.toStringAsFixed(2)}',
                style: appStyle(11, kGray, FontWeight.w500),
              ),
              SizedBox(height: 2.h),
              Text(
                'Balance Due Now: \$${balanceDue.toStringAsFixed(2)}',
                style: appStyle(12, kPrimary, FontWeight.w700),
              ),
            ],
            SizedBox(height: 10.h),
            Row(
              children: [
                Expanded(
                  child: OutlinedButton(
                    onPressed: _showRejectCompletionDialog,
                    style: OutlinedButton.styleFrom(
                      foregroundColor: kRed,
                      side: const BorderSide(color: kRed),
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(10.r),
                      ),
                    ),
                    child: Text(
                      'Not Satisfied',
                      style: appStyle(12, kRed, FontWeight.w600),
                    ),
                  ),
                ),
                SizedBox(width: 8.w),
                Expanded(
                  child: ElevatedButton(
                    onPressed: _showCustomerCompletionSignOffDialog,
                    style: ElevatedButton.styleFrom(
                      backgroundColor: kSecondary,
                      foregroundColor: kWhite,
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(10.r),
                      ),
                      elevation: 0,
                    ),
                    child: Text(
                      balanceDue > 0
                          ? 'Pay \$${_formatMoney(balanceDue)} & Close'
                          : 'Confirm & Close',
                      style: appStyle(12, kWhite, FontWeight.w700),
                    ),
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }

  Future<void> _showCustomerCompletionSignOffDialog() async {
    if (_isSignOffDialogOpen) return;
    _isSignOffDialogOpen = true;

    final startDt = _parseTimestamp(widget.jobStartedAt);
    final endDt = _parseTimestamp(widget.mechanicCompletedAt);
    final metrics = _resolveCompletionMetrics();
    final arrival = metrics['arrival'] ?? 0.0;
    final perHour = metrics['perHour'] ?? 0.0;
    final hoursWorked = metrics['hoursWorked'] ?? 0.0;
    final perHourTotal = metrics['perHourTotal'] ?? 0.0;
    final fix = metrics['fix'] ?? 0.0;
    final upfrontPaid = metrics['upfrontPaid'] ?? 0.0;
    final balanceDue = metrics['balanceDue'] ?? 0.0;

    Map<String, dynamic>? result;
    try {
      result = await showDialog<Map<String, dynamic>>(
        context: context,
        barrierDismissible: true,
        builder: (ctx) => _CustomerCompletionSignOffDialog(
          startDt: startDt,
          endDt: endDt,
          durationLabel: _formatDurationLabel(),
          isFixPriceJob: _isFixPriceJob,
          arrival: arrival,
          perHour: perHour,
          hoursWorked: hoursWorked,
          perHourTotal: perHourTotal,
          fix: fix,
          upfrontPaid: upfrontPaid,
          balanceDue: balanceDue,
          formatMoney: _formatMoney,
        ),
      );
    } finally {
      _isSignOffDialogOpen = false;
    }

    if (!mounted || result == null) return;
    final action = result['action']?.toString();
    if (action == 'reject') {
      _showRejectCompletionDialog();
    } else if (action == 'approve') {
      final payMode = (result['payMode'] ?? 'Online').toString();
      final amount = (result['amount'] as num?)?.toDouble() ?? 0.0;
      await _approveJobCompletion(
        finalPayMode: payMode,
        metrics: metrics,
        agreedFinalAmount: balanceDue > 0 ? amount : 0.0,
      );
    }
  }

  void _showRejectCompletionDialog() {
    final reasonController = TextEditingController();
    showDialog<void>(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: kWhite,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(16.r),
        ),
        title: Text(
          'Report Incomplete Service',
          style: appStyle(16, kDark, FontWeight.w700),
        ),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              'Let the mechanic know what still needs attention before closing the job.',
              style: appStyle(12.5, kGray, FontWeight.w400),
            ),
            SizedBox(height: 10.h),
            TextField(
              controller: reasonController,
              maxLines: 3,
              decoration: InputDecoration(
                hintText: 'e.g., Check engine light still on / leak remains',
                hintStyle: appStyle(12, kGray, FontWeight.w400),
                border: OutlineInputBorder(
                  borderRadius: BorderRadius.circular(10.r),
                ),
              ),
            ),
          ],
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(),
            child: Text('Cancel', style: appStyle(12.5, kGray, FontWeight.w600)),
          ),
          ElevatedButton(
            onPressed: () {
              final note = reasonController.text.trim();
              Navigator.of(ctx).pop();
              _rejectJobCompletion(
                note.isEmpty ? 'Customer requested additional inspection.' : note,
              );
            },
            style: ElevatedButton.styleFrom(
              backgroundColor: kRed,
              foregroundColor: kWhite,
            ),
            child: Text('Send Back to Mechanic',
                style: appStyle(12.5, kWhite, FontWeight.w600)),
          ),
        ],
      ),
    );
  }

  Future<void> _approveJobCompletion({
    required String finalPayMode,
    required Map<String, double> metrics,
    double? agreedFinalAmount,
  }) async {
    if (mounted) setState(() => isStatusUpdating = true);
    final now = DateTime.now();

    final calculatedBalance = metrics['balanceDue'] ?? 0.0;
    final finalAmount = calculatedBalance > 0
        ? (agreedFinalAmount ?? calculatedBalance)
        : 0.0;
    final upfrontPaid = metrics['upfrontPaid'] ?? 0.0;
    final hoursWorked = metrics['hoursWorked'] ?? 0.0;
    final perHour = metrics['perHour'] ?? 0.0;
    final perHourTotal = metrics['perHourTotal'] ?? 0.0;
    final arrival = metrics['arrival'] ?? 0.0;
    final fix = metrics['fix'] ?? 0.0;
    final isFinalOnline = finalPayMode.trim().toLowerCase() == 'online';

    String currencyCode = 'USD';
    String? finalPaymentIntentId;
    String? finalStripeCustomerId;

    try {
      if (finalAmount > 0 && isFinalOnline) {
        final ctx = await _loadCustomerPaymentContext();
        currencyCode = ctx['currencyCode'] ?? 'USD';
        final svcLabel = (ctx['serviceName'] ?? '').isNotEmpty
            ? '${ctx['serviceName']} (Per-Hour Balance)'
            : 'Per-Hour Balance';

        final stripeRes = await StripePaymentService.processJobPayment(
          amount: finalAmount,
          jobId: widget.jobId,
          userId: widget.userId,
          mechanicId: widget.mId,
          mechanicName: widget.shopName,
          serviceName: svcLabel,
          vehicleNumber: ctx['vehicleNumber'] ?? '',
          countryCode: ctx['countryCode'] ?? 'USA',
          currencyCode: currencyCode,
          customerName: ctx['customerName'] ?? '',
          customerEmail: ctx['customerEmail'] ?? '',
          customerPhone: ctx['customerPhone'] ?? '',
        );

        if (!stripeRes.success) {
          if (mounted) setState(() => isStatusUpdating = false);
          showToastMessage(
            stripeRes.cancelled ? 'Payment Cancelled' : 'Payment Failed',
            stripeRes.errorMessage ??
                'Please complete the remaining balance payment to close this job.',
            stripeRes.cancelled ? kPrimary : kRed,
          );
          return;
        }
        finalPaymentIntentId = stripeRes.paymentIntentId;
        finalStripeCustomerId = stripeRes.customerId;
      }

      final totalPaid = ((upfrontPaid + finalAmount) * 100).round() / 100.0;
      final isBargained =
          finalAmount > 0 && (finalAmount - calculatedBalance).abs() > 0.009;
      final completeFields = <String, dynamic>{
        'status': 5,
        'customerSignOff': true,
        'customerSignOffRejected': false,
        'customerSignOffAt': FieldValue.serverTimestamp(),
        'completedAt': FieldValue.serverTimestamp(),
        'jobEndDate': DateFormat('MM-dd-yyyy').format(now),
        'jobEndTime': now.toIso8601String(),
        if (finalAmount > 0) ...{
          'finalPayMode': finalPayMode,
          'finalPaymentMethod': isFinalOnline ? 'stripe' : 'cod',
          'finalPaymentStatus': isFinalOnline ? 'paid' : 'cod_pending',
          'finalPaidAmount': finalAmount,
          'finalCalculatedAmount': calculatedBalance,
          'finalBargained': isBargained,
          'finalPaymentPaid': true,
          'finalPaidAt': FieldValue.serverTimestamp(),
          'paidAmount': totalPaid,
          'totalPaidAmount': totalPaid,
          'finalDiagnosedAmount': totalPaid,
          'chargeBreakdown': {
            'arrivalCharges': arrival,
            'perHourCharges': perHour,
            'hoursWorked': hoursWorked,
            'perHourTotal': perHourTotal,
            'agreedPerHourAmount': finalAmount,
            'fixCharges': fix,
            'totalJobAmount': totalPaid,
          },
          if (finalPaymentIntentId != null && finalPaymentIntentId.isNotEmpty)
            'finalStripePaymentIntentId': finalPaymentIntentId,
          if (finalStripeCustomerId != null && finalStripeCustomerId.isNotEmpty)
            'finalStripeCustomerId': finalStripeCustomerId,
        },
      };

      await _syncJobAndAllHistories(
        completeFields,
        mechanicIdForOffer: widget.mId,
        offerStatus: 5,
      );

      if (finalAmount > 0) {
        await StripeBackendService.recordFinalJobPaymentTracking(
          jobId: widget.jobId,
          payMode: finalPayMode,
          finalAmount: finalAmount,
          upfrontAmount: upfrontPaid,
          hoursWorked: hoursWorked,
          perHourCharges: perHour,
          perHourTotal: perHourTotal,
          calculatedAmount: calculatedBalance,
          currencyCode: currencyCode,
          paymentIntentId: finalPaymentIntentId,
          stripeCustomerId: finalStripeCustomerId,
        );
      }

      // Trigger idempotent Stage 2 Admin Charges & wallet settlement on Per-Hour balance
      await JobSettlementService.settleCompletedJob(
        jobId: widget.jobId,
        mechanicId: widget.mId,
        fallbackArrivalCharges:
            double.tryParse(widget.arrivalCharges.trim()) ?? 0,
        fallbackFixCharges: double.tryParse(widget.fixCharges.trim()) ?? 0,
        fallbackPerHourCharges:
            double.tryParse(widget.perHourCharges.trim()) ?? 0,
        finalPayModeOverride: finalAmount > 0 ? finalPayMode : null,
        finalPaidAmountOverride: finalAmount,
      );

      showToastMessage(
        'Job Completed',
        finalAmount > 0
            ? 'Payment of \$${finalAmount.toStringAsFixed(2)} confirmed. Job #${widget.jobId} closed!'
            : 'Thank you for confirming! Job #${widget.jobId} is now closed.',
        kSecondary,
      );
    } catch (e) {
      showToastMessage('Completion Error', e.toString(), kRed);
    } finally {
      if (mounted) setState(() => isStatusUpdating = false);
    }
  }

  Future<void> _rejectJobCompletion(String note) async {
    if (mounted) setState(() => isStatusUpdating = true);

    try {
      final rejectFields = <String, dynamic>{
        'status': 4,
        'repairCompletedByTechnician': false,
        'customerSignOff': false,
        'customerSignOffRejected': true,
        'customerSignOffNote': note,
        'rejectedAt': FieldValue.serverTimestamp(),
      };

      await _syncJobAndAllHistories(rejectFields);

      showToastMessage(
        'Feedback Sent',
        'The mechanic has been notified to complete the remaining work.',
        kPrimary,
      );
    } catch (e) {
      showToastMessage('Error', e.toString(), kRed);
    } finally {
      if (mounted) setState(() => isStatusUpdating = false);
    }
  }

// Firestore update function
  Future<void> updatePaymentAndStatus(
    int status,
    String selectedPaymentMode,
    String mId, {
    double? paidAmount,
    String currencyCode = 'USD',
    String? paymentIntentId,
    String? stripeCustomerId,
  }) async {
    if (mounted) {
      setState(() {
        isStatusUpdating = true;
      });
    }

    try {
      final resolvedAmount = paidAmount ?? _computePayableAmount();
      final isOnline = selectedPaymentMode.trim().toLowerCase() == 'online';
      final paymentFields = <String, dynamic>{
        'status': status,
        'payMode': selectedPaymentMode,
        'paymentStatus': isOnline ? 'paid' : 'cod_pending',
        'paidAmount': resolvedAmount,
        'upfrontPaidAmount': resolvedAmount,
        'upfrontPayMode': selectedPaymentMode,
        'upfrontPaymentStatus': isOnline ? 'paid' : 'cod_pending',
        'currency': currencyCode.toUpperCase(),
        if (paymentIntentId != null && paymentIntentId.isNotEmpty)
          'stripePaymentIntentId': paymentIntentId,
        if (stripeCustomerId != null && stripeCustomerId.isNotEmpty)
          'stripeCustomerId': stripeCustomerId,
        'paidAt': FieldValue.serverTimestamp(),
      };

      // Step 1-3: Atomically update `jobs/{jobId}` (including `mechanicsOffer`) and all history docs
      final jobData = await _syncJobAndAllHistories(
        paymentFields,
        mechanicIdForOffer: mId,
        offerStatus: status,
      );

      // Step 4: Record unified tracking entry in global `trackjobspayment` collection
      await StripeBackendService.recordJobPaymentTracking(
        jobId: widget.jobId,
        userId: widget.userId,
        mechanicId: mId,
        mechanicFallbackName: widget.shopName,
        payMode: selectedPaymentMode,
        amount: resolvedAmount,
        arrivalCharges: double.tryParse(widget.arrivalCharges.trim()) ?? 0,
        fixCharges: double.tryParse(widget.fixCharges.trim()) ?? 0,
        perHourCharges: double.tryParse(widget.perHourCharges.trim()) ?? 0,
        isImage: widget.isImage,
        isPriceEnabled: _isFixPriceJob,
        jobData: jobData,
        currencyCode: currencyCode,
        paymentIntentId: paymentIntentId,
        stripeCustomerId: stripeCustomerId,
      );

      // Step 5: Settle Stage 1 Commission (#1) on Arrival / Fix Charges
      await JobSettlementService.settleUpfrontPayment(
        jobId: widget.jobId,
        mechanicId: mId,
        upfrontAmount: resolvedAmount,
        payMode: selectedPaymentMode,
        isFixPrice: _isFixPriceJob,
        currencyCode: currencyCode,
        jobData: jobData,
      );
    } catch (e) {
      print('Error updating status: $e');
      showToastMessage(
        'Update Error',
        'Could not update job payment status: $e',
        kRed,
      );
    } finally {
      if (mounted) {
        setState(() {
          isStatusUpdating = false;
        });
      }
    }
  }

  Widget _buildInfoBox(String text, Color color) {
    return Container(
      padding: EdgeInsets.symmetric(horizontal: 8.w, vertical: 4.h),
      decoration: BoxDecoration(
        color: color.withOpacity(0.1),
        borderRadius: BorderRadius.circular(8.0.r),
      ),
      child: Text(
        text,
        style: kIsWeb
            ? TextStyle(color: color)
            : appStyle(13.sp, color, FontWeight.bold),
      ),
    );
  }

  Widget _buildRatingBox(String rating) {
    return Container(
      padding: EdgeInsets.symmetric(horizontal: 8.w, vertical: 4.h),
      decoration: BoxDecoration(
        color: Colors.green.withOpacity(0.1),
        borderRadius: BorderRadius.circular(8.0.r),
      ),
      child: Row(
        children: [
          Icon(Icons.star, color: Colors.green, size: 16.w),
          SizedBox(width: 4.w),
          Text(
            rating,
            style: kIsWeb
                ? TextStyle(color: kDark)
                : appStyle(13.sp, kDark, FontWeight.bold),
          ),
        ],
      ),
    );
  }

  void showRatingDialog(BuildContext context, String mId, String orderId,
      bool isEdit, String uId) async {
    double _rating = 0;
    String _review = 'Write a review';

    if (isEdit) {
      // Fetch existing rating and review from Firestore
      DocumentSnapshot jobSnapshot = await FirebaseFirestore.instance
          .collection('jobs')
          .doc(widget.jobId)
          .get();

      _rating = jobSnapshot.get('rating')?.toDouble() ?? 0;
      _review = jobSnapshot.get('review')?.toString() ?? '';
    }

    showDialog(
      context: context,
      builder: (BuildContext context) {
        return AlertDialog(
          title: Text('Please Rate to Driver'),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              RatingBar.builder(
                initialRating: _rating,
                minRating: 1,
                direction: Axis.horizontal,
                allowHalfRating: false,
                itemCount: 5,
                itemSize: 30,
                itemBuilder: (context, _) => Icon(
                  Icons.star,
                  color: Colors.amber,
                ),
                onRatingUpdate: (rating) {
                  _rating = rating; // Update rating when it changes
                },
              ),
              TextField(
                decoration: InputDecoration(hintText: _review.toString()),
                onChanged: (value) {
                  _review = value; // Update review when it changes
                },
              ),
            ],
          ),
          actions: [
            ElevatedButton(
              onPressed: () {
                Navigator.of(context).pop();
              },
              child: Text('Cancel'),
              style: ElevatedButton.styleFrom(
                backgroundColor: kPrimary,
                foregroundColor: Colors.white,
              ),
            ),
            ElevatedButton(
              onPressed: () async {
                await _updateRatingAndReview(
                    mId, _rating, _review, orderId.toString(), uId);
                Navigator.of(context).pop();
              },
              child: Text('Submit'),
              style: ElevatedButton.styleFrom(
                backgroundColor: kSecondary,
                foregroundColor: Colors.white,
              ),
            ),
          ],
        );
      },
    );
  }

  Future<void> _updateRatingAndReview(String mId, double rating, String review,
      String orderId, String uId) async {
    try {
      await FirebaseFirestore.instance
          .collection('jobs')
          .doc(widget.jobId)
          .update({
        'rating': rating,
        'review': review,
        "reviewSubmitted": true,
      });
      await FirebaseFirestore.instance
          .collection('Mechanics')
          .doc(mId)
          .collection('ratings')
          .doc(orderId)
          .set({
        'rating': rating,
        'review': review,
        "uId": FirebaseAuth.instance.currentUser!.uid,
        "timestamp": DateTime.now(),
        "orderId": orderId.toString(),
      });

      await FirebaseFirestore.instance
          .collection('Users')
          .doc(uId)
          .collection("history")
          .doc(orderId)
          .update({
        'rating': rating,
        'review': review,
        "reviewSubmitted": true,
      });

// Check if the history document exists
      await FirebaseFirestore.instance
          .collection('Mechanics')
          .doc(mId)
          .collection('ratings')
          .doc(orderId)
          .update({
        'rating': rating,
        'review': review,
        "uId": FirebaseAuth.instance.currentUser!.uid,
        "timestamp": DateTime.now(),
        "orderId": orderId.toString(),
      });
      showToastMessage('Rating', 'Review Submitted.', kSecondary);
      log('Rating and review updated successfully.');
    } catch (error) {
      log('Error updating rating and review: $error');
      showToastMessage(
          'Error', 'Failed to submit rating and review.', Colors.red);
    }
  }
}

/// Dedicated StatefulWidget dialog so `TextEditingController` is disposed
/// only after the dialog route has completely unmounted from the widget tree.
class _CustomerCompletionSignOffDialog extends StatefulWidget {
  const _CustomerCompletionSignOffDialog({
    required this.startDt,
    required this.endDt,
    required this.durationLabel,
    required this.isFixPriceJob,
    required this.arrival,
    required this.perHour,
    required this.hoursWorked,
    required this.perHourTotal,
    required this.fix,
    required this.upfrontPaid,
    required this.balanceDue,
    required this.formatMoney,
  });

  final DateTime? startDt;
  final DateTime? endDt;
  final String durationLabel;
  final bool isFixPriceJob;
  final double arrival;
  final double perHour;
  final double hoursWorked;
  final double perHourTotal;
  final double fix;
  final double upfrontPaid;
  final double balanceDue;
  final String Function(double) formatMoney;

  @override
  State<_CustomerCompletionSignOffDialog> createState() =>
      _CustomerCompletionSignOffDialogState();
}

class _CustomerCompletionSignOffDialogState
    extends State<_CustomerCompletionSignOffDialog> {
  TextEditingController? _amountController;
  String _selectedFinalPayMode = 'Online';

  @override
  void initState() {
    super.initState();
    if (widget.balanceDue > 0) {
      _amountController = TextEditingController(
        text: widget.balanceDue.toStringAsFixed(2),
      );
    }
  }

  @override
  void dispose() {
    _amountController?.dispose();
    super.dispose();
  }

  Widget _breakdownRow(String label, String value,
      {bool bold = false, Color? valueColor}) {
    return Padding(
      padding: EdgeInsets.symmetric(vertical: 2.h),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Expanded(
            child: Text(
              label,
              style: appStyle(
                bold ? 12.5 : 11.5,
                bold ? kDark : kDarkGray,
                bold ? FontWeight.w700 : FontWeight.w500,
              ),
            ),
          ),
          Text(
            value,
            style: appStyle(
              bold ? 12.5 : 11.5,
              valueColor ?? (bold ? kPrimary : kDark),
              bold ? FontWeight.w700 : FontWeight.w600,
            ),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final fmt = DateFormat('MMM d, yyyy • h:mm a');
    double resolvedBalance = widget.balanceDue;
    bool isAmountValid = true;
    if (widget.balanceDue > 0 && _amountController != null) {
      final parsed = double.tryParse(_amountController!.text.trim());
      if (parsed == null || !parsed.isFinite || parsed <= 0) {
        resolvedBalance = 0.0;
        isAmountValid = false;
      } else {
        resolvedBalance = ((parsed * 100).round()) / 100.0;
      }
    }
    final liveTotal =
        (((widget.upfrontPaid + resolvedBalance) * 100).round()) / 100.0;

    return AlertDialog(
      backgroundColor: kWhite,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(16.r),
      ),
      title: Row(
        children: [
          Icon(Icons.task_alt_rounded, color: kSecondary, size: 24.sp),
          SizedBox(width: 8.w),
          Expanded(
            child: Text(
              'Confirm Service Completion',
              style: appStyle(16, kDark, FontWeight.w700),
            ),
          ),
        ],
      ),
      content: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              widget.balanceDue > 0
                  ? 'Your technician has marked this job finished. Review or adjust the agreed per-hour amount below, choose Online or COD, and confirm satisfaction.'
                  : 'Your technician has marked this job as finished. Are you satisfied with the service performed and ready to close the work order?',
              style: appStyle(12.5, kDarkGray, FontWeight.w400),
            ),
            SizedBox(height: 12.h),
            Container(
              width: double.infinity,
              padding: EdgeInsets.all(10.w),
              decoration: BoxDecoration(
                color: kLightWhite,
                borderRadius: BorderRadius.circular(10.r),
                border: Border.all(color: kGrayLight.withOpacity(0.5)),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  if (widget.startDt != null)
                    _breakdownRow('Start', fmt.format(widget.startDt!)),
                  if (widget.endDt != null)
                    _breakdownRow('Completed', fmt.format(widget.endDt!)),
                  _breakdownRow('Duration', widget.durationLabel),
                  const Divider(),
                  if (widget.isFixPriceJob)
                    _breakdownRow(
                      'Fix Charges (Paid)',
                      '\$${widget.fix.toStringAsFixed(2)}',
                    )
                  else ...[
                    _breakdownRow(
                      'Arrival Charges (Paid)',
                      '\$${widget.arrival.toStringAsFixed(2)}',
                    ),
                    _breakdownRow(
                      'Hourly (${widget.hoursWorked.toStringAsFixed(1)} hrs × \$${widget.perHour.toStringAsFixed(2)}/hr)',
                      '\$${widget.perHourTotal.toStringAsFixed(2)}',
                    ),
                  ],
                  _breakdownRow(
                    'Already Paid (Upfront)',
                    '-\$${widget.upfrontPaid.toStringAsFixed(2)}',
                    valueColor: kSecondary,
                  ),
                  const Divider(),
                  _breakdownRow(
                    'Total Job Value',
                    '\$${liveTotal.toStringAsFixed(2)}',
                    bold: true,
                  ),
                  if (widget.balanceDue > 0)
                    _breakdownRow(
                      'Final Balance Due Now',
                      isAmountValid
                          ? '\$${resolvedBalance.toStringAsFixed(2)}'
                          : '--',
                      bold: true,
                      valueColor: kPrimary,
                    ),
                ],
              ),
            ),
            if (widget.balanceDue > 0 && _amountController != null) ...[
              SizedBox(height: 12.h),
              Text(
                'Agreed Per-Hour Amount (\$)',
                style: appStyle(12.5, kDark, FontWeight.w700),
              ),
              SizedBox(height: 6.h),
              TextField(
                controller: _amountController,
                keyboardType:
                    const TextInputType.numberWithOptions(decimal: true),
                onChanged: (_) => setState(() {}),
                decoration: InputDecoration(
                  prefixText: '\$ ',
                  filled: true,
                  fillColor: kLightWhite,
                  hintText: 'Enter agreed amount',
                  helperText:
                      'Calculated rate: \$${widget.perHourTotal.toStringAsFixed(2)} (editable if agreed with mechanic)',
                  helperMaxLines: 2,
                  errorText: isAmountValid
                      ? null
                      : 'Enter a valid amount greater than \$0.00',
                  contentPadding: EdgeInsets.symmetric(
                    horizontal: 12.w,
                    vertical: 10.h,
                  ),
                  border: OutlineInputBorder(
                    borderRadius: BorderRadius.circular(10.r),
                  ),
                ),
              ),
              SizedBox(height: 10.h),
              Text(
                'Select Payment Mode',
                style: appStyle(12.5, kDark, FontWeight.w700),
              ),
              SizedBox(height: 2.h),
              RadioListTile<String>(
                dense: true,
                contentPadding: EdgeInsets.zero,
                activeColor: kPrimary,
                title: Text('Online (Stripe)',
                    style: appStyle(12.5, kDark, FontWeight.w600)),
                subtitle: Text('Card / Apple Pay / Google Pay',
                    style: appStyle(11, kGray, FontWeight.w400)),
                value: 'Online',
                groupValue: _selectedFinalPayMode,
                onChanged: (val) {
                  if (val != null) {
                    setState(() => _selectedFinalPayMode = val);
                  }
                },
              ),
              RadioListTile<String>(
                dense: true,
                contentPadding: EdgeInsets.zero,
                activeColor: kSecondary,
                title: Text('COD (Cash)',
                    style: appStyle(12.5, kDark, FontWeight.w600)),
                subtitle: Text('Pay cash directly to mechanic',
                    style: appStyle(11, kGray, FontWeight.w400)),
                value: 'COD',
                groupValue: _selectedFinalPayMode,
                onChanged: (val) {
                  if (val != null) {
                    setState(() => _selectedFinalPayMode = val);
                  }
                },
              ),
            ],
          ],
        ),
      ),
      actions: [
        OutlinedButton(
          onPressed: () {
            Navigator.of(context).pop({'action': 'reject'});
          },
          style: OutlinedButton.styleFrom(
            foregroundColor: kRed,
            side: const BorderSide(color: kRed),
          ),
          child: Text('No, Needs Work',
              style: appStyle(12, kRed, FontWeight.w600)),
        ),
        ElevatedButton(
          onPressed: isAmountValid
              ? () {
                  Navigator.of(context).pop({
                    'action': 'approve',
                    'payMode': _selectedFinalPayMode,
                    'amount': widget.balanceDue > 0 ? resolvedBalance : 0.0,
                  });
                }
              : null,
          style: ElevatedButton.styleFrom(
            backgroundColor: kSecondary,
            foregroundColor: kWhite,
          ),
          child: Text(
            widget.balanceDue > 0
                ? (_selectedFinalPayMode == 'Online'
                    ? 'Pay \$${widget.formatMoney(resolvedBalance)} & Approve'
                    : 'Confirm Cash (\$${widget.formatMoney(resolvedBalance)}) & Approve')
                : 'Yes, Satisfied',
            style: appStyle(12.5, kWhite, FontWeight.w700),
          ),
        ),
      ],
    );
  }
}
