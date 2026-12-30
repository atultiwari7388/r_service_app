import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:get/get.dart';
import 'package:intl/intl.dart';
import 'package:regal_service_d_app/utils/app_styles.dart';
import 'package:regal_service_d_app/utils/constants.dart';
import 'package:regal_service_d_app/views/app/reports/widgets/records_details_screen.dart';

/// Unified mileage / hours history entry combining vehicle history arrays and service records.
class UnifiedReadingEntry {
  final int reading;
  final DateTime? parsedDate;
  final String formattedDate;
  final String source; // 'record' | 'update'
  final String? recordId;
  final Map<String, dynamic>? recordMap;
  final String servicesSummary;
  final String workshopName;
  final String invoice;
  final int originalOrder;

  const UnifiedReadingEntry({
    required this.reading,
    required this.parsedDate,
    required this.formattedDate,
    required this.source,
    required this.servicesSummary,
    required this.workshopName,
    required this.invoice,
    required this.originalOrder,
    this.recordId,
    this.recordMap,
  });
}

/// Safely parses any Firestore/ISO/US date value into a local [DateTime].
DateTime? parseSafeHistoryDate(dynamic dateVal) {
  if (dateVal == null) return null;
  if (dateVal is DateTime) return dateVal.toLocal();
  if (dateVal is Timestamp) return dateVal.toDate().toLocal();

  final str = dateVal.toString().trim();
  if (str.isEmpty ||
      str == 'null' ||
      str == 'N/A' ||
      str == '-' ||
      str == '—') {
    return null;
  }

  // Handle date-only yyyy-MM-dd (or yyyy/M/d) cleanly without UTC timezone shift
  final isoDateOnly = RegExp(r'^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$').firstMatch(str);
  if (isoDateOnly != null) {
    final y = int.tryParse(isoDateOnly.group(1)!) ?? 2000;
    final m = int.tryParse(isoDateOnly.group(2)!) ?? 1;
    final d = int.tryParse(isoDateOnly.group(3)!) ?? 1;
    return DateTime(y, m.clamp(1, 12), d.clamp(1, 31));
  }

  // Handle MM-dd-yyyy or MM/dd/yyyy
  final usMatch =
      RegExp(r'^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})$').firstMatch(str);
  if (usMatch != null) {
    int p1 = int.tryParse(usMatch.group(1)!) ?? 1;
    int p2 = int.tryParse(usMatch.group(2)!) ?? 1;
    int p3 = int.tryParse(usMatch.group(3)!) ?? 2000;
    if (p3 < 100) p3 += 2000;
    if (p1 > 12 && p2 <= 12) {
      final tmp = p1;
      p1 = p2;
      p2 = tmp;
    }
    return DateTime(p3, p1.clamp(1, 12), p2.clamp(1, 31));
  }

  try {
    return DateTime.parse(str).toLocal();
  } catch (_) {}

  for (final fmt in const [
    'yyyy-MM-dd',
    'MM-dd-yyyy',
    'MM/dd/yyyy',
    'dd-MM-yyyy',
    'dd/MM/yyyy',
    'MMM dd, yyyy',
  ]) {
    try {
      return DateFormat(fmt).parseLoose(str).toLocal();
    } catch (_) {}
  }
  return null;
}

int _parseReadingInt(dynamic raw) {
  if (raw == null) return 0;
  if (raw is int) return raw;
  if (raw is num) return raw.toInt();
  final clean =
      raw.toString().replaceAll(',', '').replaceAll(' ', '').trim();
  return int.tryParse(clean) ?? double.tryParse(clean)?.toInt() ?? 0;
}

/// Shared widget that renders Mileage / Hours History adjoined with Vehicle Service Records.
class VehicleMileageHistorySection extends StatelessWidget {
  final String ownerUserId;
  final String vehicleId;
  final Map<String, dynamic> vehicleData;
  final bool wrapInCard;

  const VehicleMileageHistorySection({
    super.key,
    required this.ownerUserId,
    required this.vehicleId,
    required this.vehicleData,
    this.wrapInCard = true,
  });

  List<UnifiedReadingEntry> _mergeEntries({
    required bool isTruck,
    required List<QueryDocumentSnapshot> recordDocs,
  }) {
    final List<UnifiedReadingEntry> recordEntries = [];
    final Set<String> recordDedupKeys = {};

    for (int i = 0; i < recordDocs.length; i++) {
      final doc = recordDocs[i];
      final data = doc.data() as Map<String, dynamic>? ?? {};
      if (data['active'] == false) continue;

      final int reading = isTruck
          ? _parseReadingInt(data['miles'] ?? data['totalMiles'])
          : _parseReadingInt(data['hours']);
      if (reading <= 0) continue;

      final rawDate = data['date'] ?? data['createdAt'] ?? data['updatedAt'];
      final parsedDate = parseSafeHistoryDate(rawDate);
      final formattedDate = parsedDate != null
          ? DateFormat('MM-dd-yyyy').format(parsedDate)
          : (rawDate?.toString().trim().isNotEmpty == true
              ? rawDate.toString().trim()
              : 'N/A');

      final rawServices = data['services'] as List<dynamic>? ?? [];
      final serviceNames = rawServices
          .map((s) => (s is Map ? s['serviceName'] : s)?.toString().trim() ?? '')
          .where((s) => s.isNotEmpty)
          .toList()
        ..sort((a, b) => a.toLowerCase().compareTo(b.toLowerCase()));

      final String calKey = parsedDate != null
          ? DateFormat('yyyy-MM-dd').format(parsedDate)
          : formattedDate;
      recordDedupKeys.add('$calKey|$reading');

      final fullRecord = <String, dynamic>{
        ...data,
        'id': doc.id,
        'vehicleDetails': data['vehicleDetails'] ?? vehicleData,
      };

      recordEntries.add(
        UnifiedReadingEntry(
          reading: reading,
          parsedDate: parsedDate,
          formattedDate: formattedDate,
          source: 'record',
          recordId: doc.id,
          recordMap: fullRecord,
          servicesSummary: serviceNames.join(', '),
          workshopName: (data['workshopName'] ?? '').toString().trim(),
          invoice: (data['invoice'] ?? '').toString().trim(),
          originalOrder: i,
        ),
      );
    }

    final rawArray = isTruck
        ? (vehicleData['currentMilesArray'] as List<dynamic>? ?? [])
        : ((vehicleData['hoursReadingArray'] as List<dynamic>?) ??
            (vehicleData['currentMilesArray'] as List<dynamic>? ?? []));

    final List<UnifiedReadingEntry> updateEntries = [];
    for (int i = 0; i < rawArray.length; i++) {
      final item = rawArray[i];
      if (item is! Map) continue;
      final map = Map<String, dynamic>.from(item);

      final int reading = _parseReadingInt(
        isTruck
            ? (map['miles'] ?? map['value'] ?? map['reading'])
            : (map['hours'] ?? map['value'] ?? map['reading'] ?? map['miles']),
      );
      if (reading <= 0) continue;

      final rawDate = map['date'] ?? map['createdAt'] ?? map['dateTime'];
      final parsedDate = parseSafeHistoryDate(rawDate);
      final formattedDate = parsedDate != null
          ? DateFormat('MM-dd-yyyy').format(parsedDate)
          : (rawDate?.toString().trim().isNotEmpty == true
              ? rawDate.toString().trim()
              : 'N/A');

      final String calKey = parsedDate != null
          ? DateFormat('yyyy-MM-dd').format(parsedDate)
          : formattedDate;

      // Avoid duplicating a reading already covered on the same day by a Service Record
      if (recordDedupKeys.contains('$calKey|$reading')) {
        continue;
      }

      updateEntries.add(
        UnifiedReadingEntry(
          reading: reading,
          parsedDate: parsedDate,
          formattedDate: formattedDate,
          source: 'update',
          servicesSummary: '',
          workshopName: '',
          invoice: '',
          originalOrder: i,
        ),
      );
    }

    final merged = [...recordEntries, ...updateEntries];
    merged.sort((a, b) {
      final da = a.parsedDate;
      final db = b.parsedDate;
      if (da != null && db != null) {
        final dayA = DateTime(da.year, da.month, da.day);
        final dayB = DateTime(db.year, db.month, db.day);
        final dayCmp = dayB.compareTo(dayA);
        if (dayCmp != 0) return dayCmp;
        final cmp = db.compareTo(da);
        if (cmp != 0) return cmp;
      } else if (da == null && db != null) {
        return 1;
      } else if (da != null && db == null) {
        return -1;
      }
      if (b.reading != a.reading) {
        return b.reading.compareTo(a.reading);
      }
      if (a.source != b.source) {
        return a.source == 'record' ? -1 : 1;
      }
      return b.originalOrder.compareTo(a.originalOrder);
    });

    return merged;
  }

  @override
  Widget build(BuildContext context) {
    final String vehicleType =
        (vehicleData['vehicleType'] ?? 'Truck').toString().trim();
    final String companyName =
        (vehicleData['companyName'] ?? '').toString().trim();
    final String engineName =
        (vehicleData['engineName'] ?? '').toString().trim();
    final bool isTrailer = vehicleType.toLowerCase() == 'trailer';
    final bool isDryVan = companyName.toUpperCase() == 'DRY VAN' ||
        engineName.toUpperCase() == 'DRY VAN';

    if (isDryVan) {
      return const SizedBox.shrink();
    }

    final bool isTruck = !isTrailer;
    final String title =
        isTruck ? 'Current Miles History' : 'Current Hours History';
    final String unitLabel = isTruck ? 'Miles' : 'Hours';
    final numFmt = NumberFormat('#,###');

    final Stream<QuerySnapshot>? recordsStream =
        (ownerUserId.trim().isNotEmpty && vehicleId.trim().isNotEmpty)
            ? FirebaseFirestore.instance
                .collection('Users')
                .doc(ownerUserId.trim())
                .collection('DataServices')
                .where('vehicleId', isEqualTo: vehicleId.trim())
                .snapshots()
            : null;

    Widget buildWithDocs(List<QueryDocumentSnapshot> recordDocs) {
      final entries = _mergeEntries(isTruck: isTruck, recordDocs: recordDocs);

      final Widget body = Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Expanded(
                child: Row(
                  children: [
                    Flexible(
                      child: Text(
                        title,
                        style: wrapInCard
                            ? appStyle(18, kPrimary, FontWeight.bold)
                            : appStyle(16, kDark, FontWeight.bold),
                      ),
                    ),
                    SizedBox(width: 8.w),
                    Container(
                      padding: EdgeInsets.symmetric(
                          horizontal: 8.w, vertical: 2.h),
                      decoration: BoxDecoration(
                        color: kPrimary.withValues(alpha: 0.1),
                        borderRadius: BorderRadius.circular(12.r),
                      ),
                      child: Text(
                        '${entries.length}',
                        style: appStyle(12, kPrimary, FontWeight.w600),
                      ),
                    ),
                  ],
                ),
              ),
              Text(
                'Latest first',
                style: appStyle(11.5, kGray, FontWeight.w500),
              ),
            ],
          ),
          SizedBox(height: 10.h),
          if (entries.isEmpty)
            Container(
              width: double.infinity,
              padding: EdgeInsets.symmetric(vertical: 28.h, horizontal: 16.w),
              decoration: BoxDecoration(
                color: kLightWhite,
                borderRadius: BorderRadius.circular(12.r),
                border: Border.all(color: kGrayLight.withValues(alpha: 0.35)),
              ),
              child: Column(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  Icon(Icons.history_toggle_off_rounded,
                      size: 40.sp, color: kGrayLight),
                  SizedBox(height: 8.h),
                  Text(
                    isTruck
                        ? 'No miles or service history recorded yet'
                        : 'No hours or service history recorded yet',
                    textAlign: TextAlign.center,
                    style: appStyle(13, kGray, FontWeight.w500),
                  ),
                ],
              ),
            )
          else
            ListView.separated(
              shrinkWrap: true,
              physics: const NeverScrollableScrollPhysics(),
              itemCount: entries.length,
              separatorBuilder: (_, __) => SizedBox(height: 8.h),
              itemBuilder: (context, index) {
                final entry = entries[index];
                final bool isLatest = index == 0;
                final bool isFromRecord = entry.source == 'record';

                return InkWell(
                  borderRadius: BorderRadius.circular(12.r),
                  onTap: isFromRecord && entry.recordMap != null
                      ? () => Get.to(
                            () => RecordsDetailsScreen(
                                record: entry.recordMap!),
                          )
                      : null,
                  child: Container(
                    padding: EdgeInsets.symmetric(
                        horizontal: 12.w, vertical: 11.h),
                    decoration: BoxDecoration(
                      color: isLatest
                          ? kSecondary.withValues(alpha: 0.05)
                          : kLightWhite,
                      borderRadius: BorderRadius.circular(12.r),
                      border: Border.all(
                        color: isLatest
                            ? kSecondary.withValues(alpha: 0.45)
                            : (isFromRecord
                                ? kPrimary.withValues(alpha: 0.3)
                                : kGrayLight.withValues(alpha: 0.35)),
                        width: isLatest ? 1.3 : 1,
                      ),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            Container(
                              padding: EdgeInsets.all(7.r),
                              decoration: BoxDecoration(
                                color: (isFromRecord ? kPrimary : kSecondary)
                                    .withValues(alpha: 0.12),
                                borderRadius: BorderRadius.circular(9.r),
                              ),
                              child: Icon(
                                isFromRecord
                                    ? Icons.build_circle_outlined
                                    : Icons.speed_rounded,
                                size: 17.sp,
                                color: isFromRecord ? kPrimary : kSecondary,
                              ),
                            ),
                            SizedBox(width: 10.w),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Wrap(
                                    spacing: 6.w,
                                    runSpacing: 4.h,
                                    crossAxisAlignment:
                                        WrapCrossAlignment.center,
                                    children: [
                                      Text(
                                        entry.formattedDate,
                                        style: appStyle(
                                          13.5,
                                          kDark,
                                          isLatest
                                              ? FontWeight.w700
                                              : FontWeight.w600,
                                        ),
                                      ),
                                      Container(
                                        padding: EdgeInsets.symmetric(
                                            horizontal: 6.w, vertical: 2.h),
                                        decoration: BoxDecoration(
                                          color: (isFromRecord
                                                  ? kPrimary
                                                  : kSecondary)
                                              .withValues(alpha: 0.12),
                                          borderRadius:
                                              BorderRadius.circular(6.r),
                                        ),
                                        child: Text(
                                          isFromRecord
                                              ? 'Service Record'
                                              : (isTruck
                                                  ? 'Miles Update'
                                                  : 'Hours Update'),
                                          style: appStyle(
                                            9.5,
                                            isFromRecord
                                                ? kPrimary
                                                : kSecondary,
                                            FontWeight.w700,
                                          ),
                                        ),
                                      ),
                                      if (isLatest)
                                        Container(
                                          padding: EdgeInsets.symmetric(
                                              horizontal: 6.w, vertical: 2.h),
                                          decoration: BoxDecoration(
                                            color: kSecondary,
                                            borderRadius:
                                                BorderRadius.circular(6.r),
                                          ),
                                          child: Text(
                                            'LATEST',
                                            style: TextStyle(
                                              color: kWhite,
                                              fontSize: 9.sp,
                                              fontWeight: FontWeight.bold,
                                            ),
                                          ),
                                        ),
                                    ],
                                  ),
                                  SizedBox(height: 2.h),
                                  Text(
                                    'Entry #${entries.length - index}',
                                    style: appStyle(
                                        11, kGray, FontWeight.w500),
                                  ),
                                ],
                              ),
                            ),
                            Column(
                              crossAxisAlignment: CrossAxisAlignment.end,
                              children: [
                                Text(
                                  numFmt.format(entry.reading),
                                  style: appStyle(
                                    15,
                                    isLatest ? kSecondary : kDark,
                                    FontWeight.w700,
                                  ),
                                ),
                                Text(
                                  unitLabel,
                                  style: appStyle(
                                      10.5, kGray, FontWeight.w500),
                                ),
                              ],
                            ),
                          ],
                        ),
                        if (isFromRecord &&
                            (entry.servicesSummary.isNotEmpty ||
                                entry.workshopName.isNotEmpty ||
                                entry.invoice.isNotEmpty)) ...[
                          SizedBox(height: 7.h),
                          Container(
                            width: double.infinity,
                            padding: EdgeInsets.symmetric(
                                horizontal: 9.w, vertical: 6.h),
                            decoration: BoxDecoration(
                              color: kWhite,
                              borderRadius: BorderRadius.circular(8.r),
                              border: Border.all(
                                  color: kPrimary.withValues(alpha: 0.16)),
                            ),
                            child: Row(
                              children: [
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: [
                                      if (entry.servicesSummary.isNotEmpty)
                                        Text(
                                          entry.servicesSummary,
                                          maxLines: 2,
                                          overflow: TextOverflow.ellipsis,
                                          style: appStyle(11.5, kDark,
                                              FontWeight.w600),
                                        ),
                                      if (entry.workshopName.isNotEmpty ||
                                          entry.invoice.isNotEmpty)
                                        Text(
                                          [
                                            if (entry.workshopName.isNotEmpty)
                                              entry.workshopName,
                                            if (entry.invoice.isNotEmpty)
                                              'Inv #${entry.invoice}',
                                          ].join(' • '),
                                          maxLines: 1,
                                          overflow: TextOverflow.ellipsis,
                                          style: appStyle(10.5, kGray,
                                              FontWeight.w500),
                                        ),
                                    ],
                                  ),
                                ),
                                Icon(Icons.chevron_right_rounded,
                                    color: kPrimary, size: 18.sp),
                              ],
                            ),
                          ),
                        ],
                      ],
                    ),
                  ),
                );
              },
            ),
        ],
      );

      if (!wrapInCard) return body;

      return Container(
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(15),
          boxShadow: [
            BoxShadow(
              color: Colors.grey.withValues(alpha: 0.2),
              spreadRadius: 2,
              blurRadius: 5,
              offset: const Offset(0, 3),
            ),
          ],
        ),
        child: body,
      );
    }

    if (recordsStream == null) {
      return buildWithDocs(const []);
    }

    return StreamBuilder<QuerySnapshot>(
      stream: recordsStream,
      builder: (context, recSnap) {
        final docs = recSnap.data?.docs ?? const [];
        return buildWithDocs(docs);
      },
    );
  }
}
