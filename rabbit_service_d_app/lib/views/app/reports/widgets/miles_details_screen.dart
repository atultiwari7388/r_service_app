import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:regal_service_d_app/utils/app_styles.dart';
import 'package:regal_service_d_app/utils/constants.dart';
import 'package:regal_service_d_app/views/app/myVehicles/widgets/vehicle_mileage_history_section.dart';

class MilesDetailsScreen extends StatelessWidget {
  const MilesDetailsScreen({
    super.key,
    required this.milesRecord,
    this.ownerUserId,
  });

  final Map<String, dynamic> milesRecord;
  final String? ownerUserId;

  @override
  Widget build(BuildContext context) {
    final vehicleType = (milesRecord['vehicleType'] ?? 'Truck').toString();
    final isTruck = vehicleType.toLowerCase() == "truck";
    final vehicleNumber = (milesRecord['vehicleNumber'] ?? 'N/A').toString();
    final companyName = (milesRecord['companyName'] ?? '').toString();
    final engineName = (milesRecord['engineName'] ?? 'N/A').toString();
    final isDryVan = companyName.trim().toUpperCase() == 'DRY VAN' ||
        engineName.trim().toUpperCase() == 'DRY VAN';
    final totalReading = isTruck
        ? (milesRecord['currentMiles'] ?? '0').toString()
        : (milesRecord['hoursReading'] ?? '0').toString();

    final String vehicleId =
        (milesRecord['id'] ?? milesRecord['vehicleId'] ?? '').toString();
    final String effectiveOwnerUid = (ownerUserId ??
            milesRecord['ownerUserId'] ??
            FirebaseAuth.instance.currentUser?.uid ??
            '')
        .toString();

    return Scaffold(
      backgroundColor: kLightWhite,
      appBar: AppBar(
        backgroundColor: kWhite,
        elevation: 0.5,
        centerTitle: true,
        leading: IconButton(
          icon: const Icon(Icons.arrow_back_ios_new, color: kDark, size: 20),
          onPressed: () => Navigator.of(context).pop(),
        ),
        title: Text(
          isTruck ? "Miles Record" : "Hours Record",
          style: appStyle(18, kDark, FontWeight.w600),
        ),
      ),
      body: SingleChildScrollView(
        padding: EdgeInsets.symmetric(horizontal: 16.w, vertical: 16.h),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            // Vehicle Overview Card
            Container(
              width: double.infinity,
              padding: EdgeInsets.all(16.w),
              decoration: BoxDecoration(
                color: kWhite,
                borderRadius: BorderRadius.circular(16.r),
                boxShadow: [
                  BoxShadow(
                    color: Colors.black.withValues(alpha: 0.04),
                    blurRadius: 10,
                    offset: const Offset(0, 4),
                  ),
                ],
                border: Border.all(color: kGrayLight.withValues(alpha: 0.3)),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Container(
                        padding: EdgeInsets.all(10.r),
                        decoration: BoxDecoration(
                          color: kPrimary.withValues(alpha: 0.1),
                          borderRadius: BorderRadius.circular(12.r),
                        ),
                        child: Icon(
                          isTruck
                              ? Icons.local_shipping_rounded
                              : Icons.build_circle_rounded,
                          color: kPrimary,
                          size: 26.sp,
                        ),
                      ),
                      SizedBox(width: 12.w),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              vehicleNumber,
                              style: appStyle(18, kDark, FontWeight.bold),
                            ),
                            if (companyName.isNotEmpty) ...[
                              SizedBox(height: 2.h),
                              Text(
                                companyName,
                                style:
                                    appStyle(13, kDarkGray, FontWeight.normal),
                              ),
                            ],
                          ],
                        ),
                      ),
                      Container(
                        padding: EdgeInsets.symmetric(
                            horizontal: 10.w, vertical: 4.h),
                        decoration: BoxDecoration(
                          color: kSecondary.withValues(alpha: 0.12),
                          borderRadius: BorderRadius.circular(20.r),
                        ),
                        child: Text(
                          vehicleType,
                          style: appStyle(12, kSecondary, FontWeight.w600),
                        ),
                      ),
                    ],
                  ),
                  SizedBox(height: 14.h),
                  const Divider(height: 1, color: Color(0xFFEEEEEE)),
                  SizedBox(height: 14.h),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              "Engine",
                              style: appStyle(12, kGray, FontWeight.w500),
                            ),
                            SizedBox(height: 4.h),
                            Text(
                              engineName,
                              style: appStyle(14, kDark, FontWeight.w600),
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                            ),
                          ],
                        ),
                      ),
                      if (!isDryVan)
                        Column(
                          crossAxisAlignment: CrossAxisAlignment.end,
                          children: [
                            Text(
                              isTruck ? "Total Miles" : "Total Hours",
                              style: appStyle(12, kGray, FontWeight.w500),
                            ),
                            SizedBox(height: 4.h),
                            Row(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                Icon(
                                  Icons.speed_rounded,
                                  size: 16.sp,
                                  color: kSecondary,
                                ),
                                SizedBox(width: 4.w),
                                Text(
                                  totalReading,
                                  style:
                                      appStyle(16, kSecondary, FontWeight.bold),
                                ),
                              ],
                            ),
                          ],
                        ),
                    ],
                  ),
                ],
              ),
            ),
            SizedBox(height: 22.h),

            // Shared Mileage/Hours History adjoined with Service Records
            VehicleMileageHistorySection(
              ownerUserId: effectiveOwnerUid,
              vehicleId: vehicleId,
              vehicleData: milesRecord,
              wrapInCard: false,
            ),
            SizedBox(height: 24.h),
          ],
        ),
      ),
    );
  }
}

