import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:intl/intl.dart';
import 'package:regal_service_d_app/services/device_id_service.dart';
import 'package:regal_service_d_app/utils/app_styles.dart';
import 'package:regal_service_d_app/utils/constants.dart';

/// Displays an active-device conflict dialog when single-device access is
/// enforced, letting the user remotely log out the other device.
Future<void> showMultiDeviceConflictDialog({
  required BuildContext context,
  required String? activeDeviceId,
  required Map<String, dynamic>? activeDeviceInfo,
  required dynamic lastLogin,
  required Future<bool> Function() onLogoutOtherDevice,
  required Future<void> Function() onCancel,
}) async {
  final deviceTitle = DeviceIdService.formatDeviceDisplayName(
    activeDeviceInfo,
    activeDeviceId,
  );
  final platform = (activeDeviceInfo?['platform'] ?? '').toString().trim();
  final osVersion = (activeDeviceInfo?['osVersion'] ?? '').toString().trim();

  String? lastLoginLabel;
  if (lastLogin is Timestamp) {
    lastLoginLabel = DateFormat('dd MMM yyyy, hh:mm a').format(
      lastLogin.toDate().toLocal(),
    );
  } else if (lastLogin is DateTime) {
    lastLoginLabel = DateFormat('dd MMM yyyy, hh:mm a').format(
      lastLogin.toLocal(),
    );
  }

  final bool isIos = platform.toLowerCase() == 'ios';
  final String subtitleParts = [
    if (platform.isNotEmpty) platform,
    if (osVersion.isNotEmpty &&
        !osVersion.toLowerCase().contains(platform.toLowerCase()))
      osVersion
    else if (osVersion.isNotEmpty && platform.isEmpty)
      osVersion,
  ].join(' • ');

  bool isProcessing = false;

  await showDialog<void>(
    context: context,
    barrierDismissible: false,
    builder: (dialogCtx) {
      return StatefulBuilder(
        builder: (stateCtx, setModalState) {
          return PopScope(
            canPop: false,
            child: AlertDialog(
              backgroundColor: kWhite,
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(18.r),
              ),
              contentPadding: EdgeInsets.fromLTRB(20.w, 22.h, 20.w, 18.h),
              content: SizedBox(
                width: double.maxFinite,
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Container(
                      padding: EdgeInsets.all(14.w),
                      decoration: BoxDecoration(
                        color: kPrimary.withValues(alpha: 0.12),
                        shape: BoxShape.circle,
                      ),
                      child: Icon(
                        Icons.devices_rounded,
                        color: kPrimary,
                        size: 30.sp,
                      ),
                    ),
                    SizedBox(height: 14.h),
                    Text(
                      'Already Logged In',
                      textAlign: TextAlign.center,
                      style: appStyle(18, kDark, FontWeight.bold),
                    ),
                    SizedBox(height: 6.h),
                    Text(
                      'Multi-device access is restricted for your account. Your credentials are currently active on another device:',
                      textAlign: TextAlign.center,
                      style: appStyle(12.5, kDarkGray, FontWeight.w400),
                    ),
                    SizedBox(height: 14.h),
                    Container(
                      width: double.infinity,
                      padding: EdgeInsets.all(12.w),
                      decoration: BoxDecoration(
                        color: kOffWhite,
                        borderRadius: BorderRadius.circular(12.r),
                        border: Border.all(
                          color: kPrimary.withValues(alpha: 0.25),
                        ),
                      ),
                      child: Row(
                        children: [
                          Container(
                            padding: EdgeInsets.all(9.w),
                            decoration: BoxDecoration(
                              color: kWhite,
                              borderRadius: BorderRadius.circular(10.r),
                            ),
                            child: Icon(
                              isIos
                                  ? Icons.phone_iphone_rounded
                                  : Icons.phone_android_rounded,
                              color: kPrimary,
                              size: 22.sp,
                            ),
                          ),
                          SizedBox(width: 10.w),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  deviceTitle,
                                  maxLines: 2,
                                  overflow: TextOverflow.ellipsis,
                                  style: appStyle(13.5, kDark, FontWeight.bold),
                                ),
                                if (subtitleParts.isNotEmpty) ...[
                                  SizedBox(height: 2.h),
                                  Text(
                                    subtitleParts,
                                    style: appStyle(
                                        11.5, kGray, FontWeight.w500),
                                  ),
                                ],
                                if (lastLoginLabel != null) ...[
                                  SizedBox(height: 2.h),
                                  Text(
                                    'Last active: $lastLoginLabel',
                                    style: appStyle(
                                        11, kDarkGray, FontWeight.w400),
                                  ),
                                ],
                              ],
                            ),
                          ),
                        ],
                      ),
                    ),
                    SizedBox(height: 12.h),
                    Text(
                      'Tap "Logout Device" to sign out that session so you can log in here.',
                      textAlign: TextAlign.center,
                      style: appStyle(11.5, kGray, FontWeight.w400),
                    ),
                    SizedBox(height: 18.h),
                    Row(
                      children: [
                        Expanded(
                          child: OutlinedButton(
                            onPressed: isProcessing
                                ? null
                                : () async {
                                    setModalState(() => isProcessing = true);
                                    try {
                                      await onCancel();
                                    } finally {
                                      if (dialogCtx.mounted) {
                                        Navigator.of(dialogCtx).pop();
                                      }
                                    }
                                  },
                            style: OutlinedButton.styleFrom(
                              foregroundColor: kDarkGray,
                              side: BorderSide(color: kGrayLight),
                              padding: EdgeInsets.symmetric(vertical: 12.h),
                              shape: RoundedRectangleBorder(
                                borderRadius: BorderRadius.circular(10.r),
                              ),
                            ),
                            child: Text(
                              'Cancel',
                              style: appStyle(13, kDarkGray, FontWeight.w600),
                            ),
                          ),
                        ),
                        SizedBox(width: 10.w),
                        Expanded(
                          child: ElevatedButton(
                            onPressed: isProcessing
                                ? null
                                : () async {
                                    setModalState(() => isProcessing = true);
                                    final ok = await onLogoutOtherDevice();
                                    if (ok) {
                                      if (dialogCtx.mounted) {
                                        Navigator.of(dialogCtx).pop();
                                      }
                                    } else if (stateCtx.mounted) {
                                      setModalState(() => isProcessing = false);
                                    }
                                  },
                            style: ElevatedButton.styleFrom(
                              backgroundColor: kPrimary,
                              foregroundColor: kWhite,
                              padding: EdgeInsets.symmetric(vertical: 12.h),
                              shape: RoundedRectangleBorder(
                                borderRadius: BorderRadius.circular(10.r),
                              ),
                            ),
                            child: isProcessing
                                ? SizedBox(
                                    width: 18.w,
                                    height: 18.w,
                                    child: const CircularProgressIndicator(
                                      strokeWidth: 2,
                                      color: kWhite,
                                    ),
                                  )
                                : Text(
                                    'Logout Device',
                                    style: appStyle(
                                        13, kWhite, FontWeight.bold),
                                  ),
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
            ),
          );
        },
      );
    },
  );
}
