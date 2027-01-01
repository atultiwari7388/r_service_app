import 'dart:developer';
import 'dart:io';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:cloud_functions/cloud_functions.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_animate/flutter_animate.dart';
import 'package:get/get.dart';
import 'package:intl/intl.dart';
// import 'package:printing/printing.dart';
import 'package:regal_service_d_app/controllers/reports_controller.dart';
import 'package:regal_service_d_app/utils/app_styles.dart';
import 'package:regal_service_d_app/utils/constants.dart';
// import 'package:regal_service_d_app/utils/generate_pdf.dart';
import 'package:regal_service_d_app/utils/show_toast_msg.dart';
import 'package:regal_service_d_app/views/app/auth/registration_screen.dart';
// import 'package:regal_service_d_app/views/app/cloudNotiMsg/cloud_noti_msg.dart';
import 'package:regal_service_d_app/views/app/dashboard/widgets/add_vehicle_screen.dart';
import 'package:regal_service_d_app/views/app/profile/profile_screen.dart';
import 'package:regal_service_d_app/views/app/reports/widgets/miles_details_screen.dart';
import 'package:regal_service_d_app/views/app/reports/widgets/records_details_screen.dart';
import 'package:regal_service_d_app/widgets/custom_button.dart';
import 'package:multi_select_flutter/multi_select_flutter.dart';
import 'package:shared_preferences/shared_preferences.dart';

class ReportsScreen extends StatefulWidget {
  const ReportsScreen({super.key});

  @override
  State<ReportsScreen> createState() => _ReportsScreenState();
}

class _ReportsScreenState extends State<ReportsScreen>
    with SingleTickerProviderStateMixin {
  late TabController _tabController;
  final ScrollController _scrollController = ScrollController();
  bool _isSavingMiles = false;
  bool _isMilesReminderDialogOpen = false;
  static const Duration _milesReminderInterval = Duration(hours: 12);

  String _milesReminderPrefsKey(ReportsController reController) {
    final uid = reController.currentUId.isNotEmpty
        ? reController.currentUId
        : reController.effectiveUserId;
    return 'miles_reminder_last_at_$uid';
  }

  Future<void> _recordMilesReminderTimestamp(
      ReportsController reController) async {
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setInt(
        _milesReminderPrefsKey(reController),
        DateTime.now().millisecondsSinceEpoch,
      );
    } catch (e) {
      debugPrint('Failed saving miles reminder timestamp: $e');
    }
  }

  Future<void> _showUpdateMilesDialog({
    required ReportsController reController,
    required bool isReminder,
    List<Map<String, dynamic>>? dueVehicles,
  }) async {
    if (!mounted) return;
    if (reController.selectableVehicles.isEmpty) {
      if (!isReminder) {
        showToastMessage(
          "No Vehicles",
          "Please add a vehicle first to update miles.",
          kPrimary,
        );
      }
      return;
    }

    FocusScope.of(context).unfocus();
    setState(() {
      reController.showAddMiles = false;
      reController.showSearchFilter = false;
      reController.showAddRecords = false;
    });

    final result = await showDialog<({bool hasNotifications, bool isTruck})>(
      context: context,
      barrierDismissible: true,
      builder: (_) => _UpdateMilesHoursDialog(
        reController: reController,
        isReminder: isReminder,
        dueVehicles: dueVehicles,
        onSaveReading: (vehicleId, vehicleData, enteredValue) =>
            _saveVehicleReadingValue(
          reController: reController,
          vehicleId: vehicleId,
          selectedVehicleSnapshot: vehicleData,
          enteredValue: enteredValue,
        ),
      ),
    );

    if (!mounted || result == null) return;
    setState(() {});
    if (!result.hasNotifications) {
      _showNoServiceDueDialog();
    } else {
      showToastMessage(
        "Success",
        "${result.isTruck ? 'Miles' : 'Hours'} saved successfully",
        kPrimary,
      );
    }
  }

  Future<({bool hasNotifications, bool isTruck})> _saveVehicleReadingValue({
    required ReportsController reController,
    required String vehicleId,
    required Map<String, dynamic> selectedVehicleSnapshot,
    required int enteredValue,
  }) async {
    final isTruck = selectedVehicleSnapshot['vehicleType'] == 'Truck';

    final dataServicesSnapshot = await FirebaseFirestore.instance
        .collection("Users")
        .doc(reController.effectiveUserId)
        .collection("DataServices")
        .where("vehicleId", isEqualTo: vehicleId)
        .get();

    final vehicleDoc = await FirebaseFirestore.instance
        .collection("Users")
        .doc(reController.effectiveUserId)
        .collection("Vehicles")
        .doc(vehicleId)
        .get();

    if (!vehicleDoc.exists) {
      throw 'Vehicle data not found';
    }

    final vehicleData = vehicleDoc.data() ?? {};
    final dynamic rawReading = isTruck
        ? (vehicleData['currentMiles'] ??
            vehicleData['miles'] ??
            vehicleData['prevMilesValue'] ??
            selectedVehicleSnapshot['currentMiles'] ??
            selectedVehicleSnapshot['miles'])
        : (vehicleData['hoursReading'] ??
            vehicleData['hours'] ??
            vehicleData['prevHoursReadingValue'] ??
            selectedVehicleSnapshot['hoursReading'] ??
            selectedVehicleSnapshot['hours']);

    final String cleanReadingStr = (rawReading ?? '0')
        .toString()
        .replaceAll(',', '')
        .replaceAll(' ', '')
        .trim();

    final int currentReading = int.tryParse(cleanReadingStr) ??
        double.tryParse(cleanReadingStr)?.toInt() ??
        0;

    final nowIso = DateTime.now().toIso8601String();
    final data = {
      "updatedAt": DateFormat('yyyy-MM-dd').format(DateTime.now()),
      "milesLastUpdatedAt": nowIso,
      isTruck ? "prevMilesValue" : "prevHoursReadingValue":
          currentReading.toString(),
      isTruck ? "currentMiles" : "hoursReading": enteredValue.toString(),
      isTruck ? "miles" : "hoursReading": enteredValue.toString(),
      isTruck ? 'currentMilesArray' : 'hoursReadingArray':
          FieldValue.arrayUnion([
        {
          isTruck ? "miles" : "hours": enteredValue,
          "date": nowIso,
        }
      ]),
    };

    final currentUserDoc = await FirebaseFirestore.instance
        .collection('Users')
        .doc(reController.effectiveUserId)
        .get();

    final isTeamMember = currentUserDoc.data()?['isTeamMember'] == true;
    final ownerUid = isTeamMember
        ? (currentUserDoc.data()?['createdBy'] ?? reController.effectiveUserId)
        : reController.effectiveUserId;

    await FirebaseFirestore.instance
        .collection("Users")
        .doc(ownerUid)
        .collection("Vehicles")
        .doc(vehicleId)
        .update(data);

    final teamMembersSnapshot = await FirebaseFirestore.instance
        .collection('Users')
        .where('createdBy', isEqualTo: ownerUid)
        .where('isTeamMember', isEqualTo: true)
        .get();

    for (final doc in teamMembersSnapshot.docs) {
      final teamMemberUid = doc.id;
      final teamMemberVehicleDoc = await FirebaseFirestore.instance
          .collection('Users')
          .doc(teamMemberUid)
          .collection('Vehicles')
          .doc(vehicleId)
          .get();

      if (teamMemberVehicleDoc.exists) {
        await FirebaseFirestore.instance
            .collection('Users')
            .doc(teamMemberUid)
            .collection("Vehicles")
            .doc(vehicleId)
            .update(data);
      }
    }

    if (isTeamMember && reController.effectiveUserId != ownerUid) {
      final currentUserVehicleDoc = await FirebaseFirestore.instance
          .collection('Users')
          .doc(reController.effectiveUserId)
          .collection('Vehicles')
          .doc(vehicleId)
          .get();

      if (currentUserVehicleDoc.exists) {
        await FirebaseFirestore.instance
            .collection('Users')
            .doc(reController.effectiveUserId)
            .collection("Vehicles")
            .doc(vehicleId)
            .update(data);
      }
    }

    debugPrint(
        '${isTruck ? 'Miles' : 'Hours'} updated successfully in Firestore!');

    bool hasNotifications = false;
    try {
      final Map<String, dynamic> milesCallPayload = {
        'userId': reController.currentUId,
        'vehicleId': vehicleId,
        'actionType': 'miles',
        'source': kIsWeb ? 'Web' : (Platform.isAndroid ? 'Android' : 'iOS'),
        'enteredMiles': isTruck ? enteredValue : null,
        'previousMiles': isTruck ? currentReading : null,
        'enteredHours': !isTruck ? enteredValue : null,
        'previousHours': !isTruck ? currentReading : null,
      };

      if (dataServicesSnapshot.docs.isEmpty) {
        final HttpsCallable callable = FirebaseFunctions.instance
            .httpsCallable('checkAndNotifyUserForVehicleService');
        final result = await callable.call(milesCallPayload);

        log('checkAndNotifyUserForVehicleService result: ${result.data}');
        if (result.data is Map) {
          final resMap = Map<String, dynamic>.from(result.data as Map);
          if (resMap.containsKey('hasNotifications')) {
            hasNotifications = resMap['hasNotifications'] == true;
          } else if (resMap['message'] != null) {
            final msg = resMap['message'].toString().toLowerCase();
            hasNotifications = msg.contains('notifications sent to') ||
                msg.contains('service reminder') ||
                msg.contains('needs attention');
          }
        }
      } else {
        final HttpsCallable callable = FirebaseFunctions.instance
            .httpsCallable('checkDataServicesAndNotify');
        final result = await callable.call(milesCallPayload);

        log('checkDataServicesAndNotify result: ${result.data}');
        if (result.data is Map) {
          final resMap = Map<String, dynamic>.from(result.data as Map);
          if (resMap.containsKey('hasNotifications')) {
            hasNotifications = resMap['hasNotifications'] == true;
          } else if (resMap['message'] != null) {
            final msg = resMap['message'].toString().toLowerCase();
            hasNotifications = msg.contains('notifications sent to') ||
                msg.contains('service reminder') ||
                msg.contains('needs attention');
          }
        }
      }
    } catch (cfErr) {
      debugPrint('Cloud Function execution note: $cfErr');
    }

    for (var v in reController.vehicles) {
      if (v['id'] == vehicleId) {
        v['milesLastUpdatedAt'] = nowIso;
        if (isTruck) {
          v['currentMiles'] = enteredValue.toString();
          v['miles'] = enteredValue.toString();
          v['prevMilesValue'] = currentReading.toString();
        } else {
          v['hoursReading'] = enteredValue.toString();
          v['hours'] = enteredValue.toString();
          v['prevHoursReadingValue'] = currentReading.toString();
        }
        break;
      }
    }

    await _recordMilesReminderTimestamp(reController);
    return (hasNotifications: hasNotifications, isTruck: isTruck);
  }

  Future<void> _checkAndPromptMilesReminder(
      ReportsController reController) async {
    if (reController.hasCheckedMilesReminder) return;
    reController.hasCheckedMilesReminder = true;

    final selectable = reController.selectableVehicles;
    if (selectable.isEmpty) return;

    final dueVehicles = reController.getVehiclesDueForMilesUpdate(
      threshold: _milesReminderInterval,
    );
    if (dueVehicles.isEmpty) return;

    try {
      final prefs = await SharedPreferences.getInstance();
      final key = _milesReminderPrefsKey(reController);
      final lastShownMs = prefs.getInt(key);
      final nowMs = DateTime.now().millisecondsSinceEpoch;

      if (lastShownMs != null &&
          (nowMs - lastShownMs) < _milesReminderInterval.inMilliseconds) {
        return;
      }

      if (!mounted || _isMilesReminderDialogOpen) return;
      _isMilesReminderDialogOpen = true;
      await prefs.setInt(key, nowMs);

      await _showUpdateMilesDialog(
        reController: reController,
        isReminder: true,
        dueVehicles: dueVehicles,
      );
    } catch (e) {
      debugPrint('Miles reminder check error: $e');
    } finally {
      _isMilesReminderDialogOpen = false;
    }
  }

  @override
  void initState() {
    super.initState();
    _tabController = TabController(length: 2, vsync: this);
  }

  @override
  void dispose() {
    _tabController.dispose();
    _scrollController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return GetBuilder<ReportsController>(
        init: Get.isRegistered<ReportsController>()
            ? Get.find<ReportsController>()
            : ReportsController(),
        autoRemove: false,
        builder: (reController) {
          if (reController.currentUser != null &&
              !reController.currentUser!.isAnonymous &&
              (reController.isAdd == true || reController.isView == true) &&
              reController.areVehiclesReady &&
              !reController.hasCheckedMilesReminder &&
              !_isMilesReminderDialogOpen &&
              !reController.showAddMiles) {
            WidgetsBinding.instance.addPostFrameCallback((_) {
              if (mounted) {
                _checkAndPromptMilesReminder(reController);
              }
            });
          }
          final filteredRecords = reController.getFilteredRecords();
          return Scaffold(
            appBar: AppBar(
              backgroundColor: kWhite,
              elevation: 1,
              centerTitle: true,
              title: Image.asset(
                'assets/logo-vertical.png',
                height: 50.h,
                width: 120.w,
              ),
              actions: [
                // Top notification icon moved to floating bottom navigation bar
                // if (reController.currentUser != null)
                //   buildNotificationBadge(reController.effectiveUserId),
                // if (reController.currentUser != null) SizedBox(width: 10.w),
                reController.currentUser == null
                    ? GestureDetector(
                        onTap: () => Get.to(() => const ProfileScreen()),
                        child: CircleAvatar(
                          radius: 19.r,
                          backgroundColor: kPrimary,
                          child: Icon(Icons.person, color: kWhite),
                        ),
                      )
                    : buildProfileAvatar(reController.currentUId),
                SizedBox(width: 20.w),
              ],
            ),
            body: reController.isView == true
                ? GestureDetector(
                    onTap: () => FocusScope.of(context).unfocus(),
                    behavior: HitTestBehavior.opaque,
                    child: RefreshIndicator(
                      onRefresh: () async {
                        // _refreshPage(reController);
                        reController.refreshPage(mounted, context);
                      },
                      child: SingleChildScrollView(
                        controller: _scrollController,
                        keyboardDismissBehavior:
                            ScrollViewKeyboardDismissBehavior.onDrag,
                        child: Padding(
                          padding: EdgeInsets.all(10.0.w),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.stretch,
                            children: [
                              // Focus-Mode Active Filters Bar OR Full Top Controls
                              if (reController.isSearchResultsFocused) ...[
                                _buildActiveFilterBar(context, reController,
                                    filteredRecords.length),
                                SizedBox(height: 8.h),
                              ] else ...[
                                // Search Record Add Miles Button Section
                                Row(
                                  mainAxisAlignment:
                                      MainAxisAlignment.spaceAround,
                                  children: [
                                    // Removed PopupMenuButton
                                    Expanded(
                                      child: buildCustomRowButton(
                                          Icons.search, "Search", kPrimary, () {
                                        FocusScope.of(context).unfocus();
                                        if (reController.currentUser == null) {
                                          showLoginPrompt();
                                          return;
                                        }

                                        setState(() {
                                          reController.showSearchFilter =
                                              !reController.showSearchFilter;
                                          reController.showAddRecords = false;
                                          reController.showAddMiles = false;
                                          if (reController.showSearchFilter) {
                                            reController.showCombinedSearch =
                                                false;
                                            reController.showVehicleSearch =
                                                true;
                                            reController
                                                    .showVehicleMakeSearch =
                                                true;
                                            reController.showServiceSearch =
                                                true;
                                            reController.showDateSearch = false;
                                            reController.showInvoiceSearch =
                                                false;
                                          }
                                        });
                                      }),
                                    ),
                                    SizedBox(width: 8.w),
                                    Expanded(
                                      child: buildCustomRowButton(
                                          Icons.add, "Record", kSecondary, () {
                                      FocusScope.of(context).unfocus();
                                      if (reController.currentUser == null) {
                                        showLoginPrompt();
                                        return;
                                      }
                                      //firstly clear the filters if any are applied
                                      reController.resetFilters();

                                      if (reController.isAdd == true) {
                                        setState(() {
                                          reController.showAddRecords =
                                              !reController.showAddRecords;
                                          reController.showSearchFilter = false;
                                          reController.showAddMiles = false;

                                          if (reController.showAddRecords) {
                                            final now = DateTime.now();
                                            reController.selectedDate = now;
                                            reController.dateController.text =
                                                DateFormat('MM-dd-yyyy')
                                                    .format(now);

                                            if (reController
                                                        .selectedVehicleData !=
                                                    null &&
                                                reController
                                                    .selectedVehicleData!
                                                    .isNotEmpty) {
                                              if (reController.isDryVanVehicle(
                                                  reController
                                                      .selectedVehicleData)) {
                                                reController.milesController
                                                    .clear();
                                                reController.hoursController
                                                    .clear();
                                              } else {
                                                final vType = (reController
                                                                .selectedVehicleData![
                                                            'vehicleType'] ??
                                                        '')
                                                    .toString();
                                                if (vType == 'Truck') {
                                                  final cMiles = reController
                                                      .selectedVehicleData![
                                                          'currentMiles']
                                                      ?.toString()
                                                      .trim();
                                                  reController.milesController
                                                      .text = (cMiles != null &&
                                                          cMiles.isNotEmpty &&
                                                          cMiles != '0')
                                                      ? cMiles
                                                      : '25000';
                                                } else if (vType == 'Trailer') {
                                                  final cHours = reController
                                                      .selectedVehicleData![
                                                          'hoursReading']
                                                      ?.toString()
                                                      .trim();
                                                  reController.hoursController
                                                      .text = (cHours != null &&
                                                          cHours.isNotEmpty &&
                                                          cHours != '0')
                                                      ? cHours
                                                      : '2500';
                                                }
                                              }
                                            } else {
                                              reController.milesController
                                                  .clear();
                                              reController.hoursController
                                                  .clear();
                                            }
                                          }
                                        });
                                      } else {
                                        showToastMessage(
                                            "Alert!",
                                            "Sorry you don't have access",
                                            kPrimary);
                                      }
                                      }),
                                    ),
                                    SizedBox(width: 8.w),
                                    Expanded(
                                      child: buildCustomRowButton(
                                          Icons.add, "Miles / Hours", kPrimary,
                                          () {
                                      FocusScope.of(context).unfocus();
                                      if (reController.currentUser == null) {
                                        showLoginPrompt();
                                        return;
                                      }

                                      if (reController.isAdd == true ||
                                          reController.isView == true) {
                                        _showUpdateMilesDialog(
                                          reController: reController,
                                          isReminder: false,
                                        );
                                      } else {
                                        showToastMessage(
                                            "Alert!",
                                            "Sorry you don't have access",
                                            kPrimary);
                                      }
                                      }),
                                    ),
                                  ],
                                ),

                                // Search & Filter Section
                                if (reController.showSearchFilter) ...[
                                  SizedBox(height: 10.h),
                                  buildSearchFilterMethod(
                                      context, reController),
                                ],

                                if (reController.showAddRecords) ...[
                                  SizedBox(height: 10.h),
                                  buildAddRecordMethod(reController, context),
                                ],

                                if (reController.showAddMiles) ...[
                                  SizedBox(height: 10.h),
                                  buildAddMilesMethod(reController, context),
                                ],

                                // Invoice Summary Box
                                (reController.role == "Owner" ||
                                        reController.isView == true)
                                    ? Card(
                                        elevation: 4,
                                        margin:
                                            EdgeInsets.symmetric(vertical: 8),
                                        child: Padding(
                                          padding: EdgeInsets.all(12),
                                          child: Column(
                                            crossAxisAlignment:
                                                CrossAxisAlignment.stretch,
                                            children: [
                                              Row(
                                                mainAxisAlignment:
                                                    MainAxisAlignment
                                                        .spaceBetween,
                                                children: [
                                                  Text(
                                                    'Invoice Summary',
                                                    style: TextStyle(
                                                      fontSize: 18,
                                                      fontWeight:
                                                          FontWeight.bold,
                                                      color: kDark,
                                                    ),
                                                  ),
                                                  Row(
                                                    children: [
                                                      IconButton(
                                                        icon: Icon(
                                                            Icons.filter_alt,
                                                            color: kPrimary),
                                                        onPressed: () {
                                                          setState(() {
                                                            reController
                                                                    .showVehicleFilter =
                                                                !reController
                                                                    .showVehicleFilter;
                                                          });
                                                        },
                                                      ),
                                                      IconButton(
                                                        icon: Icon(
                                                            Icons.date_range,
                                                            color: kPrimary),
                                                        onPressed: () async {
                                                          final DateTimeRange?
                                                              picked =
                                                              await showDateRangePicker(
                                                            context: context,
                                                            firstDate:
                                                                DateTime(2000),
                                                            lastDate:
                                                                DateTime(2100),
                                                            initialDateRange: reController
                                                                            .summaryStartDate !=
                                                                        null &&
                                                                    reController
                                                                            .summaryEndDate !=
                                                                        null
                                                                ? DateTimeRange(
                                                                    start: reController
                                                                        .summaryStartDate!,
                                                                    end: reController
                                                                        .summaryEndDate!)
                                                                : null,
                                                          );
                                                          if (picked != null) {
                                                            setState(() {
                                                              reController
                                                                      .summaryStartDate =
                                                                  picked.start;
                                                              reController
                                                                      .summaryEndDate =
                                                                  picked.end;
                                                            });
                                                          }
                                                        },
                                                      ),
                                                      if (reController
                                                                  .summaryStartDate !=
                                                              null ||
                                                          reController
                                                                  .summaryEndDate !=
                                                              null)
                                                        IconButton(
                                                          icon: Icon(
                                                              Icons.clear,
                                                              color:
                                                                  Colors.red),
                                                          onPressed: () {
                                                            setState(() {
                                                              reController
                                                                      .summaryStartDate =
                                                                  null;
                                                              reController
                                                                      .summaryEndDate =
                                                                  null;
                                                            });
                                                          },
                                                        ),
                                                    ],
                                                  ),
                                                ],
                                              ),

                                              // Show vehicle type filter only when showVehicleFilter is true
                                              if (reController
                                                  .showVehicleFilter) ...[
                                                SizedBox(height: 8),
                                                Row(
                                                  children: [
                                                    Expanded(
                                                      child:
                                                          DropdownButtonFormField<
                                                              String>(
                                                        value: reController
                                                            .summaryVehicleTypeFilter,
                                                        items: [
                                                          'All',
                                                          'Truck',
                                                          'Trailer'
                                                        ].map((String value) {
                                                          return DropdownMenuItem<
                                                              String>(
                                                            value: value,
                                                            child: Text(value),
                                                          );
                                                        }).toList(),
                                                        onChanged: (value) {
                                                          setState(() {
                                                            reController
                                                                    .summaryVehicleTypeFilter =
                                                                value!;
                                                            reController
                                                                .selectedSummaryVehicles
                                                                .clear();
                                                          });
                                                        },
                                                        decoration:
                                                            InputDecoration(
                                                          labelText:
                                                              'Vehicle Type',
                                                          border:
                                                              OutlineInputBorder(),
                                                        ),
                                                      ),
                                                    ),
                                                    SizedBox(width: 10),
                                                    IconButton(
                                                      icon: Icon(Icons.refresh,
                                                          color: kPrimary),
                                                      onPressed: () {
                                                        setState(() {
                                                          reController
                                                              .selectedSummaryVehicles
                                                              .clear();
                                                          reController
                                                                  .summaryVehicleTypeFilter =
                                                              'All';
                                                        });
                                                      },
                                                      tooltip: 'Clear Filters',
                                                    ),
                                                  ],
                                                ),

                                                // Vehicle Selection (only show if not 'All')
                                                if (reController
                                                        .summaryVehicleTypeFilter !=
                                                    'All')
                                                  Column(
                                                    crossAxisAlignment:
                                                        CrossAxisAlignment
                                                            .start,
                                                    children: [
                                                      SizedBox(height: 8),
                                                      Text('Select Vehicles:',
                                                          style: TextStyle(
                                                              fontWeight:
                                                                  FontWeight
                                                                      .bold)),
                                                      SizedBox(height: 8),
                                                      Container(
                                                        height: 150,
                                                        child: ListView.builder(
                                                          shrinkWrap: true,
                                                          itemCount: reController
                                                              .vehicles
                                                              .where((vehicle) {
                                                            return reController
                                                                        .summaryVehicleTypeFilter ==
                                                                    'All' ||
                                                                vehicle['vehicleType'] ==
                                                                    reController
                                                                        .summaryVehicleTypeFilter;
                                                          }).length,
                                                          itemBuilder:
                                                              (context, index) {
                                                            final filteredVehicles =
                                                                reController
                                                                    .vehicles
                                                                    .where(
                                                                        (vehicle) {
                                                              return reController
                                                                          .summaryVehicleTypeFilter ==
                                                                      'All' ||
                                                                  vehicle['vehicleType'] ==
                                                                      reController
                                                                          .summaryVehicleTypeFilter;
                                                            }).toList();

                                                            final vehicle =
                                                                filteredVehicles[
                                                                    index];
                                                            final isSelected =
                                                                reController
                                                                    .selectedSummaryVehicles
                                                                    .contains(
                                                                        vehicle[
                                                                            'id']);

                                                            return CheckboxListTile(
                                                              title: Text(
                                                                  '${vehicle['vehicleNumber']} (${vehicle['companyName']})'),
                                                              value: isSelected,
                                                              onChanged: (bool?
                                                                  value) {
                                                                setState(() {
                                                                  if (value ==
                                                                      true) {
                                                                    reController
                                                                        .selectedSummaryVehicles
                                                                        .add(vehicle[
                                                                            'id']);
                                                                  } else {
                                                                    reController
                                                                        .selectedSummaryVehicles
                                                                        .remove(
                                                                            vehicle['id']);
                                                                  }
                                                                });
                                                              },
                                                            );
                                                          },
                                                        ),
                                                      ),
                                                    ],
                                                  ),
                                                SizedBox(height: 8),
                                              ],

                                              Builder(
                                                builder: (_) {
                                                  final totals = reController
                                                      .calculateInvoiceTotals();
                                                  return Column(
                                                    children: [
                                                      Row(
                                                        children: [
                                                          _buildSummaryItem(
                                                              'Total',
                                                              totals['total'] ??
                                                                  0),
                                                          SizedBox(width: 8.w),
                                                          _buildSummaryItem(
                                                              'Trucks',
                                                              totals['truck'] ??
                                                                  0),
                                                        ],
                                                      ),
                                                      SizedBox(height: 6.h),
                                                      Row(
                                                        children: [
                                                          _buildSummaryItem(
                                                              'Trailers',
                                                              totals['trailer'] ??
                                                                  0),
                                                          SizedBox(width: 8.w),
                                                          _buildSummaryItem(
                                                              'Others',
                                                              totals['other'] ??
                                                                  0),
                                                        ],
                                                      ),
                                                    ],
                                                  );
                                                },
                                              ),
                                            ],
                                          ),
                                        ),
                                      )
                                    : SizedBox(),
                              ],

                              reController.currentUser == null
                                  ? AbsorbPointer(
                                      child: TabBar(
                                        controller: _tabController,
                                        tabs: [
                                          Tab(text: "My Records"),
                                          Tab(text: "Miles / Hours"),
                                        ],
                                      ),
                                    )
                                  : TabBar(
                                      controller: _tabController,
                                      tabs: [
                                        Tab(
                                          child: Text("My Records",
                                              style: appStyleUniverse(
                                                  20, kDark, FontWeight.w500)),
                                        ),
                                        Tab(
                                          child: Text("Miles / Hours",
                                              style: appStyleUniverse(
                                                  20, kDark, FontWeight.w500)),
                                        ),
                                      ],
                                    ),
                              // SizedBox(height: 10.h),

                              //my records section
                              Container(
                                // color: kPrimary,
                                height:
                                    MediaQuery.of(context).size.height * 0.7,
                                child: TabBarView(
                                  controller: _tabController,
                                  children: [
                                    // My Records Tab
                                    (reController.isAnonymous == true ||
                                            reController.isProfileComplete ==
                                                false)
                                        ? Center(
                                            child: Padding(
                                              padding:
                                                  const EdgeInsets.all(15.0),
                                              child: Column(
                                                mainAxisAlignment:
                                                    MainAxisAlignment.center,
                                                children: [
                                                  Icon(Icons.lock,
                                                      size: 50,
                                                      color: Colors.grey),
                                                  SizedBox(height: 20),
                                                  Text(
                                                      'Please Create an account to \nadd records and view records',
                                                      style: TextStyle(
                                                          color: Colors.grey)),
                                                  SizedBox(height: 20),
                                                  CustomButton(
                                                      text: "Register/Login",
                                                      onPress: () =>
                                                          showLoginPrompt(),
                                                      color: kSecondary)
                                                ],
                                              ),
                                            ),
                                          )
                                        : SingleChildScrollView(
                                            keyboardDismissBehavior:
                                                ScrollViewKeyboardDismissBehavior
                                                    .onDrag,
                                            child: Column(
                                              crossAxisAlignment:
                                                  CrossAxisAlignment.stretch,
                                              children: [
                                                if (filteredRecords.isEmpty)
                                                  Center(
                                                    child: Padding(
                                                      padding:
                                                          EdgeInsets.symmetric(
                                                              vertical: 24.h),
                                                      child: Column(
                                                        children: [
                                                          Icon(
                                                              Icons
                                                                  .note_alt_outlined,
                                                              size: 80,
                                                              color: kPrimary
                                                                  .withOpacity(
                                                                      0.5)),
                                                          const SizedBox(
                                                              height: 16),
                                                          Text(
                                                            reController
                                                                    .hasActiveRecordFilters
                                                                ? 'No records match your filters'
                                                                : 'No records found',
                                                            style:
                                                                appStyleUniverse(
                                                                    18,
                                                                    kDarkGray,
                                                                    FontWeight
                                                                        .w500),
                                                          ),
                                                          if (reController
                                                              .hasActiveRecordFilters) ...[
                                                            SizedBox(
                                                                height: 14.h),
                                                            Row(
                                                              mainAxisAlignment:
                                                                  MainAxisAlignment
                                                                      .center,
                                                              children: [
                                                                OutlinedButton
                                                                    .icon(
                                                                  onPressed:
                                                                      () {
                                                                    reController
                                                                        .editActiveFilters();
                                                                  },
                                                                  icon: Icon(
                                                                      Icons
                                                                          .tune,
                                                                      size: 16,
                                                                      color:
                                                                          kPrimary),
                                                                  label: Text(
                                                                    'Edit Filters',
                                                                    style: appStyleUniverse(
                                                                        13,
                                                                        kPrimary,
                                                                        FontWeight
                                                                            .w600),
                                                                  ),
                                                                  style: OutlinedButton
                                                                      .styleFrom(
                                                                    side: BorderSide(
                                                                        color:
                                                                            kPrimary),
                                                                  ),
                                                                ),
                                                                SizedBox(
                                                                    width:
                                                                        10.w),
                                                                ElevatedButton(
                                                                  onPressed:
                                                                      reController
                                                                          .resetFilters,
                                                                  style: ElevatedButton
                                                                      .styleFrom(
                                                                    backgroundColor:
                                                                        kPrimary,
                                                                    foregroundColor:
                                                                        kWhite,
                                                                  ),
                                                                  child: const Text(
                                                                      'Clear All'),
                                                                ),
                                                              ],
                                                            ),
                                                          ],
                                                        ],
                                                      ),
                                                    ),
                                                  )
                                                else
                                                  Column(
                                                    crossAxisAlignment:
                                                        CrossAxisAlignment.end,
                                                    children: [
                                                      // CircleAvatar(
                                                      //   backgroundColor:
                                                      //       kPrimary,
                                                      //   foregroundColor: kWhite,
                                                      //   radius: 20.r,
                                                      //   child: IconButton(
                                                      //     onPressed: () async {
                                                      //       try {
                                                      //         final pdfBytes =
                                                      //             await generateRecordPdf(
                                                      //                 filteredRecords);
                                                      //         await Printing
                                                      //             .layoutPdf(
                                                      //           onLayout:
                                                      //               (format) =>
                                                      //                   pdfBytes,
                                                      //         );
                                                      //       } catch (e) {
                                                      //         print(
                                                      //             'Printing error: $e');
                                                      //       }
                                                      //     },
                                                      //     icon:
                                                      //         Icon(Icons.print),
                                                      //   ),
                                                      // ),
                                                      ListView.builder(
                                                        shrinkWrap: true,
                                                        physics:
                                                            const NeverScrollableScrollPhysics(),
                                                        itemCount:
                                                            filteredRecords
                                                                .length,
                                                        itemBuilder:
                                                            (context, index) {
                                                          final record =
                                                              filteredRecords[
                                                                  index];
                                                          final services = (record[
                                                                      'services']
                                                                  as List<
                                                                      dynamic>?) ??
                                                              const [];
                                                          final date = reController
                                                              .formatDateSafe(
                                                                  record[
                                                                      'date']);
                                                          final invoiceStr =
                                                              (record['invoice'] ??
                                                                      '')
                                                                  .toString()
                                                                  .trim();
                                                          final shortInvoiceStr =
                                                              invoiceStr.length >
                                                                      4
                                                                  ? invoiceStr
                                                                      .substring(
                                                                          invoiceStr
                                                                                  .length -
                                                                              4)
                                                                  : invoiceStr;
                                                          final vehicleDetails =
                                                              record['vehicleDetails']
                                                                  as Map<String,
                                                                      dynamic>?;
                                                          final descStr =
                                                              (record['description'] ??
                                                                      '')
                                                                  .toString();
                                                          final invoiceAmountStr =
                                                              (record['invoiceAmount'] ??
                                                                      '')
                                                                  .toString();

                                                          return Container(
                                                            child:
                                                                GestureDetector(
                                                              onTap: () =>
                                                                  Get.to(() =>
                                                                      RecordsDetailsScreen(
                                                                        record:
                                                                            record,
                                                                        highlightedService:
                                                                            reController.filterService,
                                                                      )),
                                                              child: Card(
                                                                elevation: 0,
                                                                shape:
                                                                    RoundedRectangleBorder(
                                                                  borderRadius:
                                                                      BorderRadius
                                                                          .circular(
                                                                              15.r),
                                                                  side:
                                                                      BorderSide(
                                                                    color: kPrimary
                                                                        .withOpacity(
                                                                            0.2),
                                                                    width: 1,
                                                                  ),
                                                                ),
                                                                child:
                                                                    Container(
                                                                  decoration:
                                                                      BoxDecoration(
                                                                    borderRadius:
                                                                        BorderRadius.circular(
                                                                            15.r),
                                                                  ),
                                                                  child:
                                                                      Padding(
                                                                    padding: EdgeInsets
                                                                        .all(12
                                                                            .w),
                                                                    child:
                                                                        Column(
                                                                      crossAxisAlignment:
                                                                          CrossAxisAlignment
                                                                              .start,
                                                                      children: [
                                                                        Row(
                                                                          crossAxisAlignment:
                                                                              CrossAxisAlignment.center,
                                                                          children: [
                                                                            Expanded(
                                                                              child: Wrap(
                                                                                spacing: 6.w,
                                                                                runSpacing: 4.h,
                                                                                crossAxisAlignment: WrapCrossAlignment.center,
                                                                                children: [
                                                                                  if (shortInvoiceStr.isNotEmpty)
                                                                                    Container(
                                                                                      padding: EdgeInsets.symmetric(
                                                                                        horizontal: 9.w,
                                                                                        vertical: 5.h,
                                                                                      ),
                                                                                      decoration: BoxDecoration(
                                                                                        color: kPrimary.withOpacity(0.1),
                                                                                        borderRadius: BorderRadius.circular(20.r),
                                                                                      ),
                                                                                      child: Text(
                                                                                        "#$shortInvoiceStr",
                                                                                        style: appStyleUniverse(12, kDark, FontWeight.w500),
                                                                                      ),
                                                                                    ),
                                                                                  Container(
                                                                                    padding: EdgeInsets.symmetric(
                                                                                      horizontal: 9.w,
                                                                                      vertical: 5.h,
                                                                                    ),
                                                                                    decoration: BoxDecoration(
                                                                                      color: kSecondary.withOpacity(0.1),
                                                                                      borderRadius: BorderRadius.circular(20.r),
                                                                                    ),
                                                                                    child: Text(
                                                                                      date,
                                                                                      style: appStyleUniverse(12, kDark, FontWeight.w500),
                                                                                    ),
                                                                                  ),
                                                                                ],
                                                                              ),
                                                                            ),
                                                                            SizedBox(width: 6.w),
                                                                            Row(
                                                                              mainAxisSize: MainAxisSize.min,
                                                                              children: [
                                                                                // Duplicate Icon
                                                                                GestureDetector(
                                                                                  onTap: () {
                                                                                    if (reController.isEdit == true) {
                                                                                      showDialog(
                                                                                          context: context,
                                                                                          builder: (_) {
                                                                                            return AlertDialog(
                                                                                              title: const Text("Duplicate Record"),
                                                                                              content: const Text("Do you want to duplicate this record to create a new one?"),
                                                                                              actions: [
                                                                                                TextButton(
                                                                                                  onPressed: () {
                                                                                                    Navigator.pop(context);
                                                                                                    reController.handleDuplicateRecord(record);
                                                                                                    if (_scrollController.hasClients) {
                                                                                                      _scrollController.animateTo(
                                                                                                        0,
                                                                                                        duration: const Duration(milliseconds: 350),
                                                                                                        curve: Curves.easeOut,
                                                                                                      );
                                                                                                    }
                                                                                                  },
                                                                                                  child: Text(
                                                                                                    "Yes",
                                                                                                    style: appStyle(15, kSecondary, FontWeight.bold),
                                                                                                  ),
                                                                                                ),
                                                                                                TextButton(
                                                                                                  onPressed: () {
                                                                                                    Navigator.pop(context);
                                                                                                  },
                                                                                                  child: Text(
                                                                                                    "No",
                                                                                                    style: appStyle(15, kPrimary, FontWeight.bold),
                                                                                                  ),
                                                                                                ),
                                                                                              ],
                                                                                            );
                                                                                          });
                                                                                    } else {
                                                                                      showToastMessage("Sorry", "You don't have permission to duplicate record", kPrimary);
                                                                                    }
                                                                                  },
                                                                                  child: Container(
                                                                                    padding: EdgeInsets.symmetric(
                                                                                      horizontal: 9.w,
                                                                                      vertical: 5.h,
                                                                                    ),
                                                                                    decoration: BoxDecoration(
                                                                                      color: kSecondary,
                                                                                      borderRadius: BorderRadius.circular(20.r),
                                                                                    ),
                                                                                    child: Row(
                                                                                      mainAxisSize: MainAxisSize.min,
                                                                                      children: [
                                                                                        const Icon(Icons.copy, color: kWhite, size: 12),
                                                                                        SizedBox(width: 4.w),
                                                                                        Text("Clone", style: appStyle(11.5, kWhite, FontWeight.w500)),
                                                                                      ],
                                                                                    ),
                                                                                  ),
                                                                                ),
                                                                                SizedBox(width: 6.w),

                                                                                // Edit Icon
                                                                                GestureDetector(
                                                                                  onTap: () {
                                                                                    if (reController.isEdit == true) {
                                                                                      showDialog(
                                                                                          context: context,
                                                                                          builder: (_) {
                                                                                            return AlertDialog(
                                                                                              title: Text("Edit Record"),
                                                                                              content: Text("Are you sure you want to edit this record?"),
                                                                                              actions: [
                                                                                                TextButton(
                                                                                                  onPressed: () {
                                                                                                    reController.handleEditRecord(record);
                                                                                                    Navigator.pop(context);
                                                                                                  },
                                                                                                  child: Text(
                                                                                                    "Yes",
                                                                                                    style: appStyle(15, kSecondary, FontWeight.bold),
                                                                                                  ),
                                                                                                ),
                                                                                                TextButton(
                                                                                                  onPressed: () {
                                                                                                    Navigator.pop(context);
                                                                                                  },
                                                                                                  child: Text(
                                                                                                    "No",
                                                                                                    style: appStyle(15, kPrimary, FontWeight.bold),
                                                                                                  ),
                                                                                                ),
                                                                                              ],
                                                                                            );
                                                                                          });
                                                                                    } else {
                                                                                      showToastMessage("Sorry", "You don't have permission to edit record", kPrimary);
                                                                                    }
                                                                                  },
                                                                                  child: Container(
                                                                                    padding: EdgeInsets.symmetric(
                                                                                      horizontal: 10.w,
                                                                                      vertical: 5.h,
                                                                                    ),
                                                                                    decoration: BoxDecoration(
                                                                                      color: kPrimary,
                                                                                      borderRadius: BorderRadius.circular(20.r),
                                                                                    ),
                                                                                    child: Text(
                                                                                      "Edit",
                                                                                      style: appStyle(11.5, kWhite, FontWeight.w500),
                                                                                    ),
                                                                                  ),
                                                                                ),
                                                                              ],
                                                                            ),
                                                                          ],
                                                                        ),
                                                                        SizedBox(
                                                                            height:
                                                                                16.h),
                                                                        buildInfoRow(
                                                                          Icons
                                                                              .directions_car_outlined,
                                                                          '${vehicleDetails?['vehicleNumber'] ?? ''} (${vehicleDetails?['companyName'] ?? ''})',
                                                                        ),
                                                                        Divider(
                                                                            height:
                                                                                24.h),
                                                                        _buildServicesInfoRow(
                                                                          services,
                                                                          reController
                                                                              .filterService,
                                                                        ),
                                                                        Divider(
                                                                            height:
                                                                                24.h),
                                                                        buildInfoRow(
                                                                          Icons
                                                                              .store_outlined,
                                                                          (record['workshopName'] ?? 'N/A')
                                                                              .toString(),
                                                                        ),
                                                                        if (descStr
                                                                            .isNotEmpty) ...[
                                                                          Divider(
                                                                              height: 24.h),
                                                                          buildInfoRow(
                                                                            Icons.description_outlined,
                                                                            descStr,
                                                                          ),
                                                                        ],
                                                                        Divider(
                                                                            height:
                                                                                24.h),
                                                                        Row(
                                                                          mainAxisAlignment:
                                                                              MainAxisAlignment.spaceBetween,
                                                                          children: [
                                                                            if (invoiceAmountStr.isNotEmpty) ...[
                                                                              Row(
                                                                                children: [
                                                                                  Text("Invoice Amount :", style: appStyle(14, kDark, FontWeight.w500)),
                                                                                  SizedBox(width: 8.w),
                                                                                  Text(_formatAmountString(invoiceAmountStr), style: appStyleUniverse(14, kPrimary, FontWeight.bold)),
                                                                                ],
                                                                              ),
                                                                            ],
                                                                            if (!reController.isDryVanVehicle(
                                                                                    vehicleDetails) &&
                                                                                record.containsKey("miles") &&
                                                                                record['miles'] != 0)
                                                                              Row(
                                                                                children: [
                                                                                  Text("Miles :", style: appStyle(14, kDark, FontWeight.w500)),
                                                                                  SizedBox(width: 8.w),
                                                                                  Text('${record['miles']}', style: appStyleUniverse(14, kPrimary, FontWeight.bold)),
                                                                                ],
                                                                              ),
                                                                            if (!reController.isDryVanVehicle(
                                                                                    vehicleDetails) &&
                                                                                record.containsKey("hours") &&
                                                                                record['hours'] != 0)
                                                                              Row(
                                                                                children: [
                                                                                  Text("Hours :", style: appStyle(14, kDark, FontWeight.w500)),
                                                                                  SizedBox(width: 8.w),
                                                                                  Text('${record['hours']}', style: appStyleUniverse(14, kPrimary, FontWeight.bold)),
                                                                                ],
                                                                              ),
                                                                          ],
                                                                        ),
                                                                      ],
                                                                    ),
                                                                  ),
                                                                ),
                                                              ),
                                                            ),
                                                          )
                                                              .animate()
                                                              .fadeIn(
                                                                  duration:
                                                                      400.ms,
                                                                  delay: (index *
                                                                          100)
                                                                      .ms)
                                                              .slideX(
                                                                  begin: 0.2,
                                                                  end: 0);
                                                        },
                                                      ),
                                                    ],
                                                  ),
                                              ],
                                            ),
                                          ),

                                    // My Miles Tab (non-Dry Van, sorted latest-date-first)
                                    Builder(builder: (context) {
                                      final milesVehicles =
                                          reController.getMilesTabVehicles();
                                      if (reController.isAnonymous == true ||
                                          reController.isProfileComplete ==
                                              false) {
                                        return Center(
                                          child: Column(
                                            mainAxisAlignment:
                                                MainAxisAlignment.center,
                                            children: [
                                              Icon(Icons.lock,
                                                  size: 50, color: Colors.grey),
                                              SizedBox(height: 20),
                                              Text(
                                                  'Please Create an account to \nadd miles and view miles',
                                                  style: TextStyle(
                                                      color: Colors.grey)),
                                              SizedBox(height: 20),
                                              CustomButton(
                                                  text: "Register/Login",
                                                  onPress: () =>
                                                      showLoginPrompt(),
                                                  color: kPrimary)
                                            ],
                                          ),
                                        );
                                      }
                                      if (milesVehicles.isEmpty) {
                                        return Center(
                                          child: Padding(
                                            padding: const EdgeInsets.all(30.0),
                                            child: Column(
                                              mainAxisAlignment:
                                                  MainAxisAlignment.center,
                                              children: [
                                                Icon(
                                                    Icons
                                                        .directions_car_outlined,
                                                    size: 60,
                                                    color: Colors.grey),
                                                const SizedBox(height: 12),
                                                Text(
                                                  'No vehicles found',
                                                  style: appStyleUniverse(
                                                      16,
                                                      kDarkGray,
                                                      FontWeight.w500),
                                                ),
                                              ],
                                            ),
                                          ),
                                        );
                                      }
                                      return ListView.builder(
                                        itemCount: milesVehicles.length,
                                        itemBuilder: (context, index) {
                                          final vehicle = milesVehicles[index];
                                          final isTruck =
                                              (vehicle['vehicleType'] ?? '')
                                                      .toString()
                                                      .toLowerCase() ==
                                                  "truck";
                                          final lastDate = reController
                                              .getVehicleLastReadingDate(
                                                  vehicle);
                                          final dateSuffix = lastDate != null
                                              ? ' • Logged: $lastDate'
                                              : '';
                                          return GestureDetector(
                                            onTap: () => Get.to(() =>
                                                MilesDetailsScreen(
                                                    milesRecord: vehicle,
                                                    ownerUserId: reController
                                                        .effectiveUserId)),
                                            child: Card(
                                              margin: EdgeInsets.symmetric(
                                                  vertical: 8.h),
                                              child: ListTile(
                                                title: Text(
                                                  '${vehicle['vehicleNumber']} (${vehicle['companyName']})',
                                                  style: appStyleUniverse(16,
                                                      kDark, FontWeight.w500),
                                                ),
                                                subtitle: Text(
                                                  isTruck
                                                      ? 'Current Miles: ${vehicle['currentMiles'] ?? '0'}$dateSuffix'
                                                      : 'Hours Reading: ${vehicle['hoursReading'] ?? '0'}$dateSuffix',
                                                  style: appStyleUniverse(13,
                                                      kDarkGray, FontWeight.normal),
                                                ),
                                                trailing: Icon(
                                                    Icons
                                                        .directions_car_outlined,
                                                    color: kPrimary),
                                              ),
                                            ).animate().fadeIn(
                                                duration: 400.ms,
                                                delay: (index * 100).ms),
                                          );
                                        },
                                      );
                                    }),
                                  ],
                                ),
                              ),

                              // SizedBox(height: 20.h),
                            ],
                          ),
                        ),
                      ),
                    ))
                : Center(
                    child: Text(
                      'You don\'t have access to view this page',
                      style: appStyleUniverse(18, kDark, FontWeight.w500),
                    ),
                  ),
          );
        });
  }

//MARK: Build Add Miles Method
  Widget buildAddMilesMethod(
      ReportsController reController, BuildContext context) {
    return Card(
      elevation: 4,
      child: Padding(
        padding: EdgeInsets.all(16.0.w),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            // Vehicle Dropdown
            reController.currentUser == null
                ? AbsorbPointer(
                    child: DropdownButtonFormField<String>(
                      hint: Text('Login to select vehicle'),
                      items: [],
                      onChanged: null,
                    ),
                  )
                : DropdownButtonFormField<String>(
                    isExpanded: true,
                    value: reController.selectedVehicle,
                    hint: const Text('Select Vehicle'),
                    items: (reController.selectableVehicles
                          .where((v) => !reController.isDryVanVehicle(v))
                          .toList()
                          ..sort((a, b) => a['vehicleNumber']
                              .toString()
                              .toLowerCase()
                              .compareTo(
                                  b['vehicleNumber'].toString().toLowerCase())))
                        .map((vehicle) {
                      final bool isAssigned =
                          vehicle['isAssignedToOther'] == true;
                      final sharedWith =
                          vehicle['sharedWith'] as Map<String, dynamic>?;
                      final borrower = (sharedWith?['borrowerCompanyName'] ??
                              sharedWith?['borrowerName'] ??
                              '')
                          .toString()
                          .trim();
                      final assignedTag = borrower.isNotEmpty
                          ? ' [Lent to $borrower]'
                          : ' [Lent Out]';
                      final String displayText = isAssigned
                          ? '${vehicle['vehicleNumber']} (${vehicle['companyName']})$assignedTag'
                          : '${vehicle['vehicleNumber']} (${vehicle['companyName']})';

                      return DropdownMenuItem<String>(
                        value: vehicle['id'],
                        enabled: true,
                        child: Text(
                          displayText,
                          style: appStyleUniverse(
                            13,
                            kDark,
                            FontWeight.normal,
                          ),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                        ),
                      );
                    }).toList(),
                    onChanged: (value) {
                      setState(() {
                        reController.handleVehicleChange(value);
                      });
                    },
                  ),

            SizedBox(height: 16.h),

            // Dynamically show input field based on vehicle type
            if (reController.selectedVehicle != null &&
                reController.selectedVehicleData?['vehicleType'] ==
                    'Truck') ...[
              TextField(
                controller: reController.todayMilesController,
                decoration: InputDecoration(
                  labelText: 'Enter Miles',
                  labelStyle: appStyleUniverse(14, kDark, FontWeight.normal),
                  border: OutlineInputBorder(),
                ),
                keyboardType: TextInputType.number,
              ),
            ] else if (reController.selectedVehicle != null &&
                reController.selectedVehicleData?['vehicleType'] ==
                    'Trailer') ...[
              if (!reController
                  .isDryVanVehicle(reController.selectedVehicleData))
                TextField(
                  controller: reController.hoursController,
                  decoration: InputDecoration(
                    labelText: 'Enter Hours',
                    labelStyle: appStyleUniverse(14, kDark, FontWeight.normal),
                    border: OutlineInputBorder(),
                  ),
                  keyboardType: TextInputType.number,
                ),
            ],

            if (reController.selectedVehicle != null &&
                reController.selectedVehicleData != null &&
                !reController
                    .isDryVanVehicle(reController.selectedVehicleData)) ...[
              Builder(builder: (context) {
                final isTruck =
                    reController.selectedVehicleData?['vehicleType'] == 'Truck';
                final rawReading = isTruck
                    ? (reController.selectedVehicleData?['currentMiles'] ??
                        reController.selectedVehicleData?['miles'])
                    : (reController.selectedVehicleData?['hoursReading'] ??
                        reController.selectedVehicleData?['hours']);
                final readingStr = (rawReading ?? '').toString().trim();
                final lastDate = reController.getVehicleLastReadingDate(
                    reController.selectedVehicleData);

                final int prevNumericReading = int.tryParse(
                        readingStr.replaceAll(',', '').replaceAll(' ', '')) ??
                    double.tryParse(
                            readingStr.replaceAll(',', '').replaceAll(' ', ''))
                        ?.toInt() ??
                    0;
                final activeReadingController = isTruck
                    ? reController.todayMilesController
                    : reController.hoursController;

                return Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    if (readingStr.isNotEmpty && readingStr != '0')
                      Container(
                        margin: EdgeInsets.only(top: 8.h, bottom: 4.h),
                        padding: EdgeInsets.symmetric(
                            horizontal: 12.w, vertical: 10.h),
                        decoration: BoxDecoration(
                          color: kSecondary.withOpacity(0.08),
                          borderRadius: BorderRadius.circular(8.r),
                          border:
                              Border.all(color: kSecondary.withOpacity(0.25)),
                        ),
                        child: Row(
                          children: [
                            Icon(Icons.history, size: 18.sp, color: kSecondary),
                            SizedBox(width: 8.w),
                            Expanded(
                              child: Text(
                                lastDate != null
                                    ? (isTruck
                                        ? "Last Mileage on $lastDate ($readingStr mi)"
                                        : "Last Hours on $lastDate ($readingStr hrs)")
                                    : "Previous reading: $readingStr ${isTruck ? 'miles' : 'hours'}",
                                style: appStyle(12, kDark, FontWeight.w500),
                              ),
                            ),
                          ],
                        ),
                      ),
                    ValueListenableBuilder<TextEditingValue>(
                      valueListenable: activeReadingController,
                      builder: (context, textVal, _) {
                        final clean = textVal.text
                            .replaceAll(',', '')
                            .replaceAll(' ', '')
                            .trim();
                        final entered = int.tryParse(clean) ??
                            double.tryParse(clean)?.toInt();
                        if (prevNumericReading <= 0 ||
                            entered == null ||
                            entered >= prevNumericReading) {
                          return const SizedBox.shrink();
                        }
                        final fmt = NumberFormat('#,###');
                        final unit = isTruck ? 'mi' : 'hrs';
                        return Container(
                          margin: EdgeInsets.only(top: 8.h),
                          padding: EdgeInsets.symmetric(
                              horizontal: 12.w, vertical: 10.h),
                          decoration: BoxDecoration(
                            color: Colors.amber.shade50,
                            borderRadius: BorderRadius.circular(8.r),
                            border: Border.all(color: Colors.amber.shade400),
                          ),
                          child: Row(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Icon(Icons.warning_amber_rounded,
                                  size: 18.sp, color: Colors.amber.shade800),
                              SizedBox(width: 8.w),
                              Expanded(
                                child: Text(
                                  "Warning: Entered reading (${fmt.format(entered)} $unit) is lower than the previous reading (${fmt.format(prevNumericReading)} $unit). You will be asked to confirm this correction before saving.",
                                  style: appStyle(11.5, Colors.amber.shade900,
                                      FontWeight.w600),
                                ),
                              ),
                            ],
                          ),
                        );
                      },
                    ),
                  ],
                );
              }),
            ],

            SizedBox(height: 16.h),
            //Save Miles Button

            if (reController.selectedVehicleData != null) ...[
              if (!reController.isDryVanVehicle(reController.selectedVehicleData))
                CustomButton(
                  onPress: _isSavingMiles
                      ? null
                      : () async {
                          // Check which controller to use based on vehicle type
                          final isTruck = reController
                                  .selectedVehicleData?['vehicleType'] ==
                              'Truck';
                          final controller = isTruck
                              ? reController.todayMilesController
                              : reController.hoursController;
                          final value = controller.text.trim();

                          if (reController.selectedVehicle == null ||
                              value.isEmpty) {
                            showToastMessage(
                              "Required",
                              "Please enter ${isTruck ? 'miles' : 'hours'}",
                              kPrimary,
                            );
                            return;
                          }

                          final cleanValue = value
                              .replaceAll(',', '')
                              .replaceAll(' ', '')
                              .trim();
                          final int? parsedEnteredValue =
                              int.tryParse(cleanValue) ??
                                  double.tryParse(cleanValue)?.toInt();

                          if (parsedEnteredValue == null) {
                            showToastMessage(
                              "Invalid Input",
                              "Please enter a valid number for ${isTruck ? 'miles' : 'hours'}",
                              kPrimary,
                            );
                            return;
                          }

                          final rawPrev = isTruck
                              ? (reController
                                      .selectedVehicleData?['currentMiles'] ??
                                  reController.selectedVehicleData?['miles'] ??
                                  reController
                                      .selectedVehicleData?['prevMilesValue'])
                              : (reController
                                      .selectedVehicleData?['hoursReading'] ??
                                  reController.selectedVehicleData?['hours'] ??
                                  reController.selectedVehicleData?[
                                      'prevHoursReadingValue']);
                          final cleanPrev = (rawPrev ?? '0')
                              .toString()
                              .replaceAll(',', '')
                              .replaceAll(' ', '')
                              .trim();
                          final int prevValue = int.tryParse(cleanPrev) ??
                              double.tryParse(cleanPrev)?.toInt() ??
                              0;

                          if (prevValue > 0 && parsedEnteredValue < prevValue) {
                            final vNum = (reController.selectedVehicleData?[
                                        'vehicleNumber'] ??
                                    'this vehicle')
                                .toString();
                            final confirmed = await _confirmLowerReadingDialog(
                              context,
                              vehicleLabel: vNum,
                              isTruck: isTruck,
                              previousReading: prevValue,
                              enteredReading: parsedEnteredValue,
                            );
                            if (!confirmed || !mounted) return;
                          }

                          setState(() {
                            _isSavingMiles = true;
                          });

                          try {
                            final outcome = await _saveVehicleReadingValue(
                              reController: reController,
                              vehicleId: reController.selectedVehicle!,
                              selectedVehicleSnapshot:
                                  reController.selectedVehicleData ?? const {},
                              enteredValue: parsedEnteredValue,
                            );

                            reController.todayMilesController.clear();
                            reController.hoursController.clear();

                            setState(() {
                              _isSavingMiles = false;
                              reController.selectedVehicle = null;
                              reController.selectedVehicleType = '';
                            });

                            if (!outcome.hasNotifications) {
                              _showNoServiceDueDialog();
                            } else {
                              showToastMessage(
                                "Success",
                                "${outcome.isTruck ? 'Miles' : 'Hours'} saved successfully",
                                kPrimary,
                              );
                            }
                          } catch (e) {
                            setState(() {
                              _isSavingMiles = false;
                            });
                            debugPrint(
                                'Error updating ${isTruck ? 'miles' : 'hours'}: $e');
                            showToastMessage(
                              "Error",
                              "Failed to save ${isTruck ? 'miles' : 'hours'}: $e",
                              kPrimary,
                            );
                          }
                        },
                  color: _isSavingMiles ? kGray : kPrimary,
                  text: _isSavingMiles
                      ? 'Saving & Checking Services...'
                      : 'Save ${reController.selectedVehicleData?['vehicleType'] == 'Truck' ? 'Miles' : 'Hours'}',
                ),
            ],
          ],
        ),
      ),
    );
  }

  // MARK: - No Service Due Dialog
  void _showNoServiceDueDialog() {
    Get.dialog(
      Dialog(
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(16.r),
        ),
        elevation: 6,
        child: Padding(
          padding: EdgeInsets.symmetric(horizontal: 20.w, vertical: 24.h),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.center,
            children: [
              Container(
                width: 56.w,
                height: 56.w,
                decoration: BoxDecoration(
                  color: Colors.green.shade50,
                  shape: BoxShape.circle,
                  border: Border.all(
                    color: Colors.green.shade200,
                    width: 2,
                  ),
                ),
                child: Icon(
                  Icons.check_circle_outline_rounded,
                  size: 32.sp,
                  color: Colors.green.shade700,
                ),
              ),
              SizedBox(height: 14.h),
              Text(
                "No Service Due",
                textAlign: TextAlign.center,
                style: appStyleUniverse(
                  17,
                  kDark,
                  FontWeight.bold,
                ),
              ),
              SizedBox(height: 8.h),
              Text(
                "You don't have any service due.",
                textAlign: TextAlign.center,
                style: appStyleUniverse(
                  13,
                  kDarkGray,
                  FontWeight.normal,
                ),
              ),
              SizedBox(height: 20.h),
              CustomButton(
                text: "OK",
                color: kPrimary,
                onPress: () => Get.back(),
                height: 40.h,
              ),
            ],
          ),
        ),
      ),
      barrierDismissible: true,
    );
  }

//MARK: - Add Record Method
  Widget buildAddRecordMethod(
      ReportsController reController, BuildContext context) {
    return Card(
      elevation: 4,
      child: Padding(
        padding: EdgeInsets.all(8.0.w),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            // Vehicle Dropdown
            Row(
              children: [
                Expanded(
                  child: DropdownButtonFormField<String>(
                    isExpanded: true,
                    value: reController.selectedVehicle,
                    hint: const Text('Select Vehicle'),
                    items: (reController.selectableVehicles
                          ..sort((a, b) => a['vehicleNumber']
                              .toString()
                              .toLowerCase()
                              .compareTo(
                                  b['vehicleNumber'].toString().toLowerCase())))
                        .map((vehicle) {
                      final bool isAssigned =
                          vehicle['isAssignedToOther'] == true;
                      final sharedWith =
                          vehicle['sharedWith'] as Map<String, dynamic>?;
                      final borrower = (sharedWith?['borrowerCompanyName'] ??
                              sharedWith?['borrowerName'] ??
                              '')
                          .toString()
                          .trim();
                      final assignedTag = borrower.isNotEmpty
                          ? ' [Lent to $borrower]'
                          : ' [Lent Out]';
                      final String displayText = isAssigned
                          ? '${vehicle['vehicleNumber']} (${vehicle['companyName']})$assignedTag'
                          : '${vehicle['vehicleNumber']} (${vehicle['companyName']})';

                      return DropdownMenuItem<String>(
                        value: vehicle['id'],
                        enabled: true,
                        child: Text(
                          displayText,
                          style: appStyleUniverse(
                            14,
                            kDark,
                            FontWeight.normal,
                          ),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                        ),
                      );
                    }).toList(),
                    onChanged: (value) {
                      setState(() {
                        reController.handleVehicleChange(value);
                      });
                    },
                  ),
                ),
                if (reController.role == "Owner" ||
                    reController.role == "SubOwner")
                  Padding(
                    padding: const EdgeInsets.only(left: 8.0),
                    child: InkWell(
                      onTap: () {
                        if (reController.isAnonymous == true ||
                            reController.isProfileComplete == false) {
                          showToastMessage(
                              "Incomplete Profile",
                              "Please Create an account or login with existing account",
                              kRed);
                        } else {
                          // showDialog(
                          //   context: context,
                          //   builder: (BuildContext context) {
                          //     return AlertDialog(
                          //       title: Text("Choose an option"),
                          //       content: Column(
                          //         mainAxisSize: MainAxisSize.min,
                          //         children: [
                          //           ListTile(
                          //             leading: Icon(Icons.directions_car),
                          //             title: Text("Add Vehicle"),
                          //             onTap: () {
                          //               Navigator.push(
                          //                 context,
                          //                 MaterialPageRoute(
                          //                   builder: (context) =>
                          //                       AddVehicleScreen(
                          //                           currentUId: reController
                          //                               .currentUId),
                          //                 ),
                          //               );
                          //             },
                          //           ),
                          //           ListTile(
                          //             leading: Icon(Icons.upload_file),
                          //             title: Text("Import Vehicle"),
                          //             onTap: () {
                          //               Navigator.pop(context);
                          //               Navigator.push(
                          //                 context,
                          //                 MaterialPageRoute(
                          //                   builder: (context) =>
                          //                       AddVehicleViaExcelScreen(
                          //                     currentUId:
                          //                         reController.currentUId,
                          //                   ),
                          //                 ),
                          //               );
                          //             },
                          //           ),
                          //         ],
                          //       ),
                          //     );
                          //   },
                          // );

                          Navigator.push(
                              context,
                              MaterialPageRoute(
                                  builder: (context) => AddVehicleScreen(
                                      currentUId: reController.currentUId)));
                        }
                      },
                      child: CircleAvatar(
                        backgroundColor: kWhite,
                        child: Icon(Icons.add, color: kPrimary),
                      ),
                    ),
                  )
              ],
            ),

            SizedBox(height: 10.h),
            // Select Package (Multiple Selection)

            if (reController.selectedVehicle != null &&
                reController.selectedVehicleData?['vehicleType'] ==
                    'Truck') ...[
              Text("Select Packages",
                  style: appStyleUniverse(16, kDark, FontWeight.normal)),
              MultiSelectDialogField(
                dialogHeight: 300,
                items: reController.packages.where((package) {
                  List<String> vehicleTypes =
                      (reController.selectedVehicleData?['vehicleType'] ?? '')
                          .toString()
                          .toLowerCase()
                          .split('/');

                  List<String> packageTypes =
                      List<String>.from(package['type'] ?? const [])
                          .map((t) => t.toLowerCase())
                          .toList(); // Convert package types to lowercase

                  return packageTypes.any((type) =>
                      vehicleTypes.contains(type)); // Check if any type matches
                }).map((package) {
                  return MultiSelectItem<String>(
                    package['name'], // Display the package name
                    package['name'], // Label in dropdown
                  );
                }).toList(),
                initialValue: reController.selectedPackages.toList(),
                title: Text("Select Packages"),
                selectedColor: kSecondary,
                decoration: BoxDecoration(
                  borderRadius: BorderRadius.circular(8),
                  border: Border.all(color: Colors.grey),
                ),
                buttonIcon: Icon(Icons.arrow_drop_down),
                buttonText: Text("Choose Packages"),
                separateSelectedItems: false,
                onConfirm: (values) {
                  setState(() {
                    reController.selectedPackages = Set<String>.from(values);
                    reController.selectedServices.clear();

                    for (var selectedPackage in reController.selectedPackages) {
                      String normalizedPackage =
                          reController.normalizeString(selectedPackage);

                      for (var service in reController.services) {
                        if (service['pName'] != null &&
                            service['pName'].isNotEmpty) {
                          for (var packageName in service['pName']) {
                            if (reController.normalizeString(packageName) ==
                                normalizedPackage) {
                              reController.selectedServices.add(service['sId']);

                              // Automatically select subservices if they exist
                              if (service['subServices'] != null) {
                                for (var subService in service['subServices']) {
                                  List<String> subServiceNames =
                                      List<String>.from(
                                          subService['sName'] ?? []);
                                  for (var subServiceName in subServiceNames) {
                                    if (subServiceName.isNotEmpty) {
                                      reController.selectedSubServices[
                                          service['sId']] ??= [];
                                      reController
                                          .selectedSubServices[service['sId']]!
                                          .add(subServiceName);
                                    }
                                  }
                                }
                              }
                            }
                          }
                        }
                      }
                    }
                    reController.updateSelectedVehicleAndService();
                  });
                },
              ),
            ],

            SizedBox(height: 10.h),

            // Services Selection with Search
            Text('Select Services',
                style: appStyleUniverse(16, kDark, FontWeight.w500)),
            SizedBox(height: 8.h),

            // Search Bar for Services
            SizedBox(
              height: 40.h,
              child: TextField(
                controller: reController.serviceSearchController,
                decoration: InputDecoration(
                  labelText: 'Search Services',
                  border: OutlineInputBorder(
                    borderRadius: BorderRadius.circular(15),
                  ),
                  enabledBorder: OutlineInputBorder(
                    borderRadius: BorderRadius.circular(15),
                    borderSide: BorderSide(color: Colors.grey.shade400),
                  ),
                  focusedBorder: OutlineInputBorder(
                    borderRadius: BorderRadius.circular(15),
                    borderSide: BorderSide(color: kPrimary, width: 1),
                  ),
                  prefixIcon: Icon(Icons.search, color: kPrimary),
                  filled: true,
                  fillColor: Colors.grey.shade50,
                ),
                onChanged: (value) {
                  setState(() {});
                },
              ),
            ),
            SizedBox(height: 8.h),

            Wrap(
              spacing: 4.w,
              runSpacing: 4.h,
              children: [
                ...reController.services.where((service) {
                  final searchTerm =
                      reController.serviceSearchController.text.toLowerCase();
                  final matchesSearch = searchTerm.isEmpty ||
                      service['sName']
                          .toString()
                          .toLowerCase()
                          .contains(searchTerm);
                  final matchesVehicleType = reController.selectedVehicleData ==
                          null ||
                      (service['vType'] ?? '').toString().toLowerCase() ==
                          (reController.selectedVehicleData?['vehicleType'] ??
                                  '')
                              .toString()
                              .toLowerCase();

                  return matchesSearch && matchesVehicleType;
                }).map((service) {
                  bool isSelected =
                      reController.selectedServices.contains(service['sId']);
                  return reController.buildServiceChip(
                      service, isSelected, context);
                }).toList(),
                ChoiceChip(
                  label: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      const Text('Other Service'),
                      if (reController.isOtherServiceSelected)
                        reController.buildCustomTickBox(),
                    ],
                  ),
                  selected: reController.isOtherServiceSelected,
                  selectedColor: kPrimary,
                  backgroundColor: kPrimary.withOpacity(0.1),
                  labelStyle: appStyleUniverse(14, kDark, FontWeight.normal),
                  onSelected: (bool selected) {
                    setState(() {
                      reController.isOtherServiceSelected = selected;
                      if (!selected) {
                        reController.otherServiceController.clear();
                      }
                    });
                  },
                ),
              ],
            ),

            if (reController.isOtherServiceSelected) ...[
              SizedBox(height: 8.h),
              SizedBox(
                height: 42.h,
                child: TextField(
                  controller: reController.otherServiceController,
                  decoration: InputDecoration(
                    labelText: 'Custom Service Name *',
                    hintText: 'Enter custom service name',
                    labelStyle: appStyleUniverse(14, kDark, FontWeight.normal),
                    border: const OutlineInputBorder(),
                    contentPadding:
                        EdgeInsets.symmetric(horizontal: 10.w, vertical: 8.h),
                  ),
                ),
              ),
            ],

            SizedBox(height: 10.h),

            if (reController.selectedVehicleData?['vehicleType'] ==
                "Truck") ...[
              SizedBox(
                height: 40.h,
                child: TextField(
                  controller: reController.milesController,
                  decoration: const InputDecoration(
                    labelText: 'Miles (Optional)',
                    border: OutlineInputBorder(),
                  ),
                  keyboardType: TextInputType.number,
                ),
              ),
              Builder(builder: (context) {
                final rawReading =
                    reController.selectedVehicleData?['currentMiles'] ??
                        reController.selectedVehicleData?['miles'];
                final readingStr = (rawReading ?? '').toString().trim();
                final lastDate = reController.getVehicleLastReadingDate(
                    reController.selectedVehicleData);

                if (readingStr.isEmpty || readingStr == '0') {
                  return const SizedBox.shrink();
                }

                return Container(
                  margin: EdgeInsets.only(top: 6.h, bottom: 4.h),
                  padding:
                      EdgeInsets.symmetric(horizontal: 10.w, vertical: 6.h),
                  decoration: BoxDecoration(
                    color: kSecondary.withOpacity(0.08),
                    borderRadius: BorderRadius.circular(6.r),
                    border: Border.all(color: kSecondary.withOpacity(0.25)),
                  ),
                  child: Row(
                    children: [
                      Icon(Icons.history, size: 15.sp, color: kSecondary),
                      SizedBox(width: 6.w),
                      Expanded(
                        child: Text(
                          lastDate != null
                              ? "Last Mileage on $lastDate"
                              : "Last Mileage: $readingStr miles",
                          style: appStyle(11, kDark, FontWeight.w500),
                        ),
                      ),
                    ],
                  ),
                );
              }),
            ],

            if (reController.selectedVehicleData?['vehicleType'] ==
                    "Trailer" &&
                !reController
                    .isDryVanVehicle(reController.selectedVehicleData)) ...[
              SizedBox(
                height: 40.h,
                child: TextField(
                  controller: reController.hoursController,
                  decoration: const InputDecoration(
                    labelText: 'Hours (Optional)',
                    border: OutlineInputBorder(),
                  ),
                  keyboardType: TextInputType.number,
                ),
              ),
              Builder(builder: (context) {
                final rawReading =
                    reController.selectedVehicleData?['hoursReading'] ??
                        reController.selectedVehicleData?['hours'];
                final readingStr = (rawReading ?? '').toString().trim();
                final lastDate = reController.getVehicleLastReadingDate(
                    reController.selectedVehicleData);

                if (readingStr.isEmpty || readingStr == '0') {
                  return const SizedBox.shrink();
                }

                return Container(
                  margin: EdgeInsets.only(top: 6.h, bottom: 4.h),
                  padding:
                      EdgeInsets.symmetric(horizontal: 10.w, vertical: 6.h),
                  decoration: BoxDecoration(
                    color: kSecondary.withOpacity(0.08),
                    borderRadius: BorderRadius.circular(6.r),
                    border: Border.all(color: kSecondary.withOpacity(0.25)),
                  ),
                  child: Row(
                    children: [
                      Icon(Icons.history, size: 15.sp, color: kSecondary),
                      SizedBox(width: 6.w),
                      Expanded(
                        child: Text(
                          lastDate != null
                              ? "Last Hours on $lastDate"
                              : "Last Hours: $readingStr hours",
                          style: appStyle(11, kDark, FontWeight.w500),
                        ),
                      ),
                    ],
                  ),
                );
              }),
              SizedBox(height: 10.h),
            ],
            SizedBox(height: 10.h),

            SizedBox(
              height: 40.h,
              child: TextField(
                controller: reController.dateController,
                keyboardType: TextInputType.datetime,
                decoration: InputDecoration(
                  labelText: 'Date (MM-DD-YYYY)',
                  hintText: 'MM-DD-YYYY',
                  labelStyle: appStyleUniverse(14, kDark, FontWeight.normal),
                  border: const OutlineInputBorder(),
                  contentPadding:
                      EdgeInsets.symmetric(horizontal: 10.w, vertical: 8.h),
                  suffixIcon: IconButton(
                    padding: EdgeInsets.zero,
                    constraints: const BoxConstraints(),
                    icon: const Icon(Icons.calendar_today,
                        size: 18, color: kPrimary),
                    onPressed: () async {
                      DateTime initial = reController.selectedDate ??
                          (reController.dateController.text.trim().isNotEmpty
                              ? reController.parseDateSafe(reController
                                      .dateController.text
                                      .trim()) ??
                                  DateTime.now()
                              : DateTime.now());
                      if (initial.isAfter(DateTime.now())) {
                        initial = DateTime.now();
                      }
                      final DateTime? picked = await showDatePicker(
                        context: context,
                        initialDate: initial,
                        firstDate: DateTime(2000),
                        lastDate: DateTime.now(),
                      );
                      if (picked != null) {
                        setState(() {
                          reController.selectedDate = picked;
                          reController.dateController.text =
                              DateFormat('MM-dd-yyyy').format(picked);
                        });
                      }
                    },
                  ),
                ),
                onChanged: (value) {
                  final parsed = reController.parseDateSafe(value.trim());
                  if (parsed != null) {
                    reController.selectedDate = parsed;
                  }
                },
              ),
            ),

            SizedBox(height: 10.h),

            // Workshop Name (Autocomplete with suggestions)
            SizedBox(
              height: 42.h,
              child: LayoutBuilder(
                builder: (context, constraints) {
                  return Autocomplete<String>(
                    initialValue: TextEditingValue(
                        text: reController.workshopController.text),
                    optionsBuilder: (TextEditingValue textEditingValue) {
                      if (reController.workshopList.isEmpty) {
                        return const Iterable<String>.empty();
                      }
                      if (textEditingValue.text.isEmpty) {
                        return reController.workshopList;
                      }
                      return reController.workshopList.where((String option) {
                        return option
                            .toLowerCase()
                            .contains(textEditingValue.text.toLowerCase());
                      });
                    },
                    onSelected: (String selection) {
                      reController.workshopController.text = selection;
                    },
                    fieldViewBuilder: (context, textEditingController,
                        focusNode, onFieldSubmitted) {
                      if (textEditingController.text !=
                              reController.workshopController.text &&
                          reController.workshopController.text.isNotEmpty) {
                        textEditingController.text =
                            reController.workshopController.text;
                      }
                      return TextField(
                        controller: textEditingController,
                        focusNode: focusNode,
                        onChanged: (val) {
                          reController.workshopController.text = val;
                        },
                        decoration: InputDecoration(
                          labelText: 'Workshop Name (Optional)',
                          hintText: 'Select or type workshop name',
                          labelStyle:
                              appStyleUniverse(14, kDark, FontWeight.normal),
                          border: const OutlineInputBorder(),
                          contentPadding: EdgeInsets.symmetric(
                              horizontal: 10.w, vertical: 8.h),
                          suffixIcon: reController.workshopList.isNotEmpty
                              ? const Icon(Icons.arrow_drop_down,
                                  color: kPrimary)
                              : null,
                        ),
                      );
                    },
                    optionsViewBuilder: (context, onSelected, options) {
                      return Align(
                        alignment: Alignment.topLeft,
                        child: Material(
                          elevation: 4.0,
                          child: SizedBox(
                            width: constraints.maxWidth,
                            height: 150.h,
                            child: ListView.builder(
                              padding: EdgeInsets.zero,
                              itemCount: options.length,
                              itemBuilder: (BuildContext context, int index) {
                                final String option = options.elementAt(index);
                                return ListTile(
                                  dense: true,
                                  title: Text(option,
                                      style: appStyle(
                                          14, kDark, FontWeight.normal)),
                                  onTap: () {
                                    onSelected(option);
                                  },
                                );
                              },
                            ),
                          ),
                        ),
                      );
                    },
                  );
                },
              ),
            ),
            SizedBox(height: 10.h),
            SizedBox(
              height: 60.h,
              child: TextField(
                controller: reController.invoiceController,
                decoration: InputDecoration(
                  labelText: 'Invoice Number (Optional)',
                  labelStyle: appStyleUniverse(14, kDark, FontWeight.normal),
                  border: OutlineInputBorder(),
                ),
                maxLength: 15,
                keyboardType: TextInputType.text,
                inputFormatters: [
                  FilteringTextInputFormatter.allow(RegExp(r'[a-zA-Z0-9]')),
                ],
              ),
            ),
            SizedBox(height: 10.h),

            TextField(
              controller: reController.invoiceAmountController,
              style: appStyleUniverse(14, kDark, FontWeight.normal),
              decoration: InputDecoration(
                labelText: 'Invoice Amount (Optional)',
                labelStyle: appStyleUniverse(14, kDark, FontWeight.normal),
                contentPadding:
                    EdgeInsets.symmetric(horizontal: 12.w, vertical: 12.h),
                border: const OutlineInputBorder(),
              ),
              keyboardType:
                  const TextInputType.numberWithOptions(decimal: true),
            ),
            SizedBox(height: 10.h),
            TextField(
              controller: reController.descriptionController,
              minLines: 2,
              maxLines: 5,
              keyboardType: TextInputType.multiline,
              textInputAction: TextInputAction.newline,
              style: appStyleUniverse(14, kDark, FontWeight.normal),
              decoration: InputDecoration(
                labelText: 'Description (Optional)',
                labelStyle: appStyleUniverse(14, kDark, FontWeight.normal),
                alignLabelWithHint: true,
                contentPadding:
                    EdgeInsets.symmetric(horizontal: 12.w, vertical: 12.h),
                border: const OutlineInputBorder(),
              ),
            ),
            SizedBox(height: 10.h),
            GestureDetector(
              onTap: () {
                FocusScope.of(context).unfocus();
                reController.showImageSourceDialog(context);
              },
              child: Container(
                height: 40.h,
                width: double.maxFinite,
                alignment: Alignment.centerLeft,
                decoration: BoxDecoration(
                    border: Border.all(color: kSecondary.withOpacity(0.1)),
                    color: kWhite,
                    borderRadius: BorderRadius.circular(12.r)),
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    Text(
                      reController.documentFile != null ||
                              reController.image != null ||
                              reController.existingImageUrl != null
                          ? "Change Document / Image"
                          : "Upload Document (PDF / Image)",
                      style: appStyle(14, kDark, FontWeight.w500),
                    ),
                    SizedBox(width: 20.w),
                    Icon(Icons.upload_file, color: kDark),
                  ],
                ),
              ),
            ),
            SizedBox(height: 10.h),

            // Document / image section preview
            if (reController.isPdfFile &&
                (reController.documentFile != null ||
                    (reController.existingImageUrl != null &&
                        reController.existingImageUrl!
                            .toLowerCase()
                            .contains('.pdf'))))
              Container(
                padding: EdgeInsets.all(10.r),
                decoration: BoxDecoration(
                  color: Colors.red.shade50,
                  borderRadius: BorderRadius.circular(12.r),
                  border: Border.all(color: Colors.red.shade200),
                ),
                child: Row(
                  children: [
                    const Icon(Icons.picture_as_pdf,
                        color: Colors.red, size: 36),
                    SizedBox(width: 10.w),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            reController.documentName ?? 'PDF Document',
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(
                                fontWeight: FontWeight.bold, color: Colors.red),
                          ),
                          const Text('PDF Document selected',
                              style:
                                  TextStyle(fontSize: 12, color: Colors.grey)),
                        ],
                      ),
                    ),
                    IconButton(
                      icon: const Icon(Icons.close, color: Colors.red),
                      onPressed: () {
                        setState(() {
                          reController.documentFile = null;
                          reController.documentName = null;
                          reController.isPdfFile = false;
                          reController.existingImageUrl = null;
                        });
                      },
                    ),
                  ],
                ),
              )
            else if (reController.image != null)
              Stack(
                children: [
                  Container(
                    width: 80.w,
                    height: 80.h,
                    decoration: BoxDecoration(
                      borderRadius: BorderRadius.circular(12.r),
                      image: DecorationImage(
                        image: FileImage(reController.image!),
                        fit: BoxFit.cover,
                      ),
                    ),
                  ),
                  Positioned(
                    top: 0,
                    right: 0,
                    child: GestureDetector(
                      onTap: () {
                        setState(() {
                          reController.image = null;
                          reController.documentFile = null;
                        });
                      },
                      child: Container(
                        decoration: const BoxDecoration(
                            color: Colors.red, shape: BoxShape.circle),
                        child: const Icon(Icons.close,
                            color: Colors.white, size: 18),
                      ),
                    ),
                  ),
                ],
              )
            else if (reController.existingImageUrl != null)
              Stack(
                children: [
                  Container(
                    width: 80.w,
                    height: 80.h,
                    decoration: BoxDecoration(
                      borderRadius: BorderRadius.circular(12.r),
                      image: DecorationImage(
                        image: NetworkImage(reController.existingImageUrl!),
                        fit: BoxFit.cover,
                      ),
                    ),
                  ),
                  Positioned(
                    top: 0,
                    right: 0,
                    child: GestureDetector(
                      onTap: () {
                        setState(() {
                          reController.existingImageUrl = null;
                        });
                      },
                      child: Container(
                        decoration: const BoxDecoration(
                            color: Colors.red, shape: BoxShape.circle),
                        child: const Icon(Icons.close,
                            color: Colors.white, size: 18),
                      ),
                    ),
                  ),
                ],
              ),

            // Save Button
            Row(
              mainAxisAlignment: reController.isEditing
                  ? MainAxisAlignment.spaceBetween
                  : MainAxisAlignment.center,
              children: [
                CustomButton(
                  height: reController.isEditing ? 45 : 45,
                  width: reController.isEditing
                      ? (reController.isRecordSaving ? 120 : 100)
                      : 220.w,
                  onPress: reController.isRecordSaving
                      ? null
                      : () {
                          FocusScope.of(context).unfocus();
                          if (reController.isAdd == true) {
                            reController.handleSaveRecords(mounted, context);
                          } else {
                            showToastMessage("Alert!",
                                "Sorry you don't have access", kPrimary);
                          }
                        },
                  color: reController.isRecordSaving ? kGray : kSecondary,
                  text: reController.isEditing
                      ? (reController.isRecordSaving
                          ? 'Updating...'
                          : 'Update Record')
                      : (reController.isRecordSaving
                          ? 'Saving...'
                          : 'Save Record'),
                ),
                reController.isEditing
                    ? CustomButton(
                        width: 80,
                        text: "Cancel",
                        onPress: reController.isRecordSaving
                            ? null
                            : () {
                                FocusScope.of(context).unfocus();
                                reController.resetForm();
                              },
                        color: reController.isRecordSaving ? kGray : kPrimary)
                    : SizedBox(),
              ],
            ),
          ],
        ),
      ),
    );
  }

//MARK: - Search & Filter Method
  Widget buildSearchFilterMethod(
      BuildContext context, ReportsController reController) {
    final makeSeen = <String>{};
    final vehicleMakes = <String>[];
    for (final v in reController.displayVehicles) {
      final make = (v['companyName'] ?? '').toString().trim();
      if (make.isNotEmpty && makeSeen.add(make.toLowerCase())) {
        vehicleMakes.add(make);
      }
    }
    vehicleMakes.sort((a, b) => a.toLowerCase().compareTo(b.toLowerCase()));
    final currentVehicleMakeValue = (reController.filterVehicleMake.isNotEmpty &&
            vehicleMakes.any((m) =>
                m.toLowerCase() ==
                reController.filterVehicleMake.toLowerCase().trim()))
        ? vehicleMakes.firstWhere((m) =>
            m.toLowerCase() ==
            reController.filterVehicleMake.toLowerCase().trim())
        : null;

    var sortedVehicles =
        List<Map<String, dynamic>>.from(reController.displayVehicles);
    if (currentVehicleMakeValue != null) {
      final targetMakeLower = currentVehicleMakeValue.toLowerCase().trim();
      sortedVehicles = sortedVehicles
          .where((v) =>
              (v['companyName'] ?? '').toString().trim().toLowerCase() ==
              targetMakeLower)
          .toList();
    }
    sortedVehicles.sort((a, b) => a['vehicleNumber']
        .toString()
        .toLowerCase()
        .compareTo(b['vehicleNumber'].toString().toLowerCase()));
    final vehicleIds = sortedVehicles
        .map((v) => v['id']?.toString())
        .whereType<String>()
        .toSet();
    final currentVehicleValue = (reController.selectedVehicle != null &&
            vehicleIds.contains(reController.selectedVehicle))
        ? reController.selectedVehicle
        : null;

    final serviceNames = reController.services
        .map((s) => (s['sName'] ?? '').toString().trim())
        .where((s) => s.isNotEmpty)
        .toSet()
        .toList()
      ..sort((a, b) => a.toLowerCase().compareTo(b.toLowerCase()));
    final currentServiceValue = (reController.filterService.isNotEmpty &&
            serviceNames.contains(reController.filterService))
        ? reController.filterService
        : null;

    return Card(
      elevation: 4,
      child: Padding(
        padding: EdgeInsets.all(16.0.w),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Text('Search & Filter',
                    style: appStyleUniverse(18, kDark, FontWeight.normal)),

                // Advanced Search Button
                OutlinedButton.icon(
                  onPressed: () {
                    showDialog(
                      context: context,
                      builder: (context) {
                        return AlertDialog(
                          title: const Text('Advanced Search'),
                          content: Column(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              ListTile(
                                title:
                                    const Text('Search by Vehicle & Service'),
                                onTap: () {
                                  setState(() {
                                    reController.showCombinedSearch = false;
                                    reController.showVehicleSearch = true;
                                    reController.showVehicleMakeSearch = true;
                                    reController.showServiceSearch = true;
                                    reController.showDateSearch = false;
                                    reController.showInvoiceSearch = false;
                                    reController.filterInvoice = '';
                                    reController.invoiceSearchController
                                        .clear();
                                    reController.startDate = null;
                                    reController.endDate = null;
                                  });
                                  Navigator.of(context).pop();
                                },
                              ),
                              ListTile(
                                title: const Text('Search by Vehicle'),
                                onTap: () {
                                  setState(() {
                                    reController.showCombinedSearch = false;
                                    reController.showVehicleSearch = true;
                                    reController.showVehicleMakeSearch = false;
                                    reController.showServiceSearch = false;
                                    reController.showDateSearch = false;
                                    reController.showInvoiceSearch = false;
                                    reController.filterVehicleMake = '';
                                    reController.filterService = '';
                                    reController.filterInvoice = '';
                                    reController.invoiceSearchController
                                        .clear();
                                    reController.startDate = null;
                                    reController.endDate = null;
                                  });
                                  Navigator.of(context).pop();
                                },
                              ),
                              ListTile(
                                title: const Text('Search by Vehicle Make'),
                                onTap: () {
                                  setState(() {
                                    reController.showCombinedSearch = false;
                                    reController.showVehicleSearch = false;
                                    reController.showVehicleMakeSearch = true;
                                    reController.showServiceSearch = false;
                                    reController.showDateSearch = false;
                                    reController.showInvoiceSearch = false;
                                    reController.selectedVehicle = null;
                                    reController.selectedVehicleData = null;
                                    reController.filterVehicle = '';
                                    reController.filterService = '';
                                    reController.filterInvoice = '';
                                    reController.invoiceSearchController
                                        .clear();
                                    reController.startDate = null;
                                    reController.endDate = null;
                                  });
                                  Navigator.of(context).pop();
                                },
                              ),
                              ListTile(
                                title: const Text('Search by Service'),
                                onTap: () {
                                  setState(() {
                                    reController.showCombinedSearch = false;
                                    reController.showVehicleSearch = false;
                                    reController.showVehicleMakeSearch = false;
                                    reController.showServiceSearch = true;
                                    reController.showDateSearch = false;
                                    reController.showInvoiceSearch = false;
                                    reController.selectedVehicle = null;
                                    reController.selectedVehicleData = null;
                                    reController.filterVehicle = '';
                                    reController.filterVehicleMake = '';
                                    reController.filterInvoice = '';
                                    reController.invoiceSearchController
                                        .clear();
                                    reController.startDate = null;
                                    reController.endDate = null;
                                  });
                                  Navigator.of(context).pop();
                                },
                              ),
                              ListTile(
                                title: const Text('Search by Date'),
                                onTap: () {
                                  setState(() {
                                    reController.showCombinedSearch = false;
                                    reController.showVehicleSearch = false;
                                    reController.showVehicleMakeSearch = false;
                                    reController.showServiceSearch = false;
                                    reController.showDateSearch = true;
                                    reController.showInvoiceSearch = false;
                                    reController.selectedVehicle = null;
                                    reController.selectedVehicleData = null;
                                    reController.filterVehicle = '';
                                    reController.filterVehicleMake = '';
                                    reController.filterService = '';
                                    reController.filterInvoice = '';
                                    reController.invoiceSearchController
                                        .clear();
                                  });
                                  Navigator.of(context).pop();
                                },
                              ),
                              ListTile(
                                  title: const Text('Search by Invoice'),
                                  onTap: () {
                                    setState(() {
                                      reController.showCombinedSearch = false;
                                      reController.showVehicleSearch = false;
                                      reController.showVehicleMakeSearch =
                                          false;
                                      reController.showServiceSearch = false;
                                      reController.showDateSearch = false;
                                      reController.showInvoiceSearch = true;
                                      reController.selectedVehicle = null;
                                      reController.selectedVehicleData = null;
                                      reController.filterVehicle = '';
                                      reController.filterVehicleMake = '';
                                      reController.filterService = '';
                                      reController.startDate = null;
                                      reController.endDate = null;
                                    });
                                    Navigator.of(context).pop();
                                  }),
                              ListTile(
                                  title: const Text('Search All'),
                                  onTap: () {
                                    setState(() {
                                      reController.showCombinedSearch = true;
                                      reController.showVehicleSearch = false;
                                      reController.showVehicleMakeSearch =
                                          false;
                                      reController.showServiceSearch = false;
                                      reController.showDateSearch = false;
                                      reController.showInvoiceSearch = false;
                                      reController.selectedVehicle = null;
                                      reController.selectedVehicleData = null;
                                      reController.filterVehicle = '';
                                      reController.filterVehicleMake = '';
                                      reController.filterService = '';
                                      reController.filterInvoice = '';
                                      reController.invoiceSearchController
                                          .clear();
                                      reController.startDate = null;
                                      reController.endDate = null;
                                    });
                                    Navigator.of(context).pop();
                                  }),
                            ],
                          ),
                          actions: [
                            TextButton(
                              onPressed: () {
                                Navigator.of(context).pop();
                              },
                              child: const Text('Close'),
                            ),
                          ],
                        );
                      },
                    );
                  },
                  icon: Icon(Icons.tune, size: 16.sp, color: kPrimary),
                  label: Text(
                    'Advanced Search',
                    style: appStyleUniverse(12, kPrimary, FontWeight.w600),
                  ),
                  style: OutlinedButton.styleFrom(
                    side: BorderSide(color: kPrimary),
                    padding:
                        EdgeInsets.symmetric(horizontal: 10.w, vertical: 6.h),
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(8.r),
                    ),
                    minimumSize: Size.zero,
                    tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                  ),
                ),
              ],
            ),
            SizedBox(height: 14.h),
            if (reController.showVehicleMakeSearch ||
                reController.showCombinedSearch) ...[
              _SearchablePickerField<String>(
                labelText: 'Search by Vehicle Make',
                hintText: 'Select Vehicle Make',
                prefixIcon: Icons.directions_car_filled_rounded,
                value: currentVehicleMakeValue,
                items: vehicleMakes
                    .map((make) => _SearchablePickerItem<String>(
                          value: make,
                          label: make,
                        ))
                    .toList(),
                onChanged: (value) {
                  setState(() {
                    reController.filterVehicleMake = value ?? '';
                    if (reController.selectedVehicle != null &&
                        reController.filterVehicleMake.isNotEmpty) {
                      final selectedVeh = reController.displayVehicles
                          .firstWhere(
                              (v) =>
                                  v['id'].toString() ==
                                  reController.selectedVehicle,
                              orElse: () => <String, dynamic>{});
                      final vMake = (selectedVeh['companyName'] ?? '')
                          .toString()
                          .trim()
                          .toLowerCase();
                      if (vMake !=
                          reController.filterVehicleMake.toLowerCase().trim()) {
                        reController.selectedVehicle = null;
                        reController.selectedVehicleData = null;
                      }
                    }
                  });
                },
              ),
              SizedBox(height: 12.h),
            ],
            if (reController.showVehicleSearch ||
                reController.showCombinedSearch) ...[
              _SearchablePickerField<String>(
                labelText: 'Search by Vehicle',
                hintText: 'Select Vehicle',
                prefixIcon: Icons.local_shipping,
                value: currentVehicleValue,
                items: sortedVehicles
                    .map((vehicle) => _SearchablePickerItem<String>(
                          value: vehicle['id'].toString(),
                          label:
                              '${vehicle['vehicleNumber']} (${vehicle['companyName']})',
                        ))
                    .toList(),
                onChanged: (value) {
                  setState(() {
                    reController.selectedVehicle = value;
                    reController.selectedServices.clear();
                    reController.updateSelectedVehicleAndService();
                  });
                },
              ),
              SizedBox(height: 12.h),
            ],
            if (reController.showServiceSearch ||
                reController.showCombinedSearch) ...[
              _SearchablePickerField<String>(
                labelText: 'Search by Service',
                hintText: 'Select Service',
                prefixIcon: Icons.build,
                value: currentServiceValue,
                items: serviceNames
                    .map((serviceName) => _SearchablePickerItem<String>(
                          value: serviceName,
                          label: serviceName,
                        ))
                    .toList(),
                onChanged: (value) {
                  setState(() {
                    reController.filterService = value ?? '';
                  });
                },
              ),
              SizedBox(height: 12.h),
            ],
            if (reController.showInvoiceSearch ||
                reController.showCombinedSearch) ...[
              TextField(
                controller: reController.invoiceSearchController,
                decoration: InputDecoration(
                  labelText: 'Search by Invoice',
                  labelStyle: appStyleUniverse(14, kDark, FontWeight.normal),
                  border: OutlineInputBorder(
                    borderRadius: BorderRadius.circular(8),
                  ),
                  prefixIcon: Icon(Icons.receipt, color: kPrimary),
                ),
                onChanged: (value) {
                  setState(() {
                    reController.filterInvoice = value;
                  });
                },
              ),
              SizedBox(height: 12.h),
            ],
            if (reController.showDateSearch ||
                reController.showCombinedSearch) ...[
              Row(
                children: [
                  Expanded(
                    child: InkWell(
                      onTap: () async {
                        final DateTime? picked = await showDatePicker(
                          context: context,
                          initialDate: reController.startDate ?? DateTime.now(),
                          firstDate: DateTime(2000),
                          lastDate: DateTime(2100),
                        );
                        if (picked != null) {
                          setState(() {
                            reController.startDate = picked;
                          });
                        }
                      },
                      child: InputDecorator(
                        decoration: InputDecoration(
                          labelText: 'Start Date',
                          labelStyle:
                              appStyleUniverse(14, kDark, FontWeight.normal),
                          border: OutlineInputBorder(
                            borderRadius: BorderRadius.circular(8),
                          ),
                          prefixIcon:
                              Icon(Icons.calendar_today, color: kPrimary),
                        ),
                        child: Text(
                          reController.startDate != null
                              ? DateFormat('MM-dd-yyyy')
                                  .format(reController.startDate!)
                              : 'Select Start Date',
                        ),
                      ),
                    ),
                  ),
                  SizedBox(width: 16.w),
                  Expanded(
                    child: InkWell(
                      onTap: () async {
                        final DateTime? picked = await showDatePicker(
                          context: context,
                          initialDate: reController.endDate ?? DateTime.now(),
                          firstDate: DateTime(2000),
                          lastDate: DateTime(2100),
                        );
                        if (picked != null) {
                          setState(() {
                            reController.endDate = picked;
                          });
                        }
                      },
                      child: InputDecorator(
                        decoration: InputDecoration(
                          labelText: 'End Date',
                          labelStyle:
                              appStyleUniverse(14, kDark, FontWeight.normal),
                          border: OutlineInputBorder(
                            borderRadius: BorderRadius.circular(8),
                          ),
                          prefixIcon:
                              Icon(Icons.calendar_today, color: kPrimary),
                        ),
                        child: Text(
                          reController.endDate != null
                              ? DateFormat('MM-dd-yyyy')
                                  .format(reController.endDate!)
                              : 'Select End Date',
                        ),
                      ),
                    ),
                  ),
                ],
              ),
            ],
            SizedBox(height: 16.h),
            Builder(
              builder: (context) {
                final matchCount = reController.getFilteredRecords().length;
                final hasDraft = reController.hasAnyFilterDraft;
                return Row(
                  children: [
                    Expanded(
                      child: OutlinedButton(
                        onPressed: reController.resetFilters,
                        style: OutlinedButton.styleFrom(
                          side: BorderSide(color: kPrimary),
                          padding: EdgeInsets.symmetric(vertical: 12.h),
                          shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(10.r),
                          ),
                        ),
                        child: Text(
                          'Clear',
                          style:
                              appStyleUniverse(14, kPrimary, FontWeight.w600),
                        ),
                      ),
                    ),
                    SizedBox(width: 12.w),
                    Expanded(
                      flex: 2,
                      child: ElevatedButton.icon(
                        onPressed: () {
                          if (!hasDraft) {
                            showToastMessage(
                              'Select Filter',
                              'Please select a vehicle, service, invoice, or date.',
                              kPrimary,
                            );
                            return;
                          }
                          if (reController.startDate != null &&
                              reController.endDate == null) {
                            showToastMessage(
                              'Select End Date',
                              'Please select an end date to apply date filter.',
                              kPrimary,
                            );
                            return;
                          }
                          if (reController.endDate != null &&
                              reController.startDate == null) {
                            showToastMessage(
                              'Select Start Date',
                              'Please select a start date to apply date filter.',
                              kPrimary,
                            );
                            return;
                          }
                          FocusScope.of(context).unfocus();
                          if (_tabController.index != 0) {
                            _tabController.animateTo(0);
                          }
                          reController.enterSearchFocusMode();
                          if (_scrollController.hasClients) {
                            _scrollController.animateTo(
                              0,
                              duration: const Duration(milliseconds: 250),
                              curve: Curves.easeOut,
                            );
                          }
                        },
                        icon: Icon(Icons.search, size: 17.sp, color: kWhite),
                        label: Text(
                          'Show $matchCount ${matchCount == 1 ? 'Record' : 'Records'}',
                          style: appStyleUniverse(14, kWhite, FontWeight.w600),
                        ),
                        style: ElevatedButton.styleFrom(
                          backgroundColor: kPrimary,
                          foregroundColor: kWhite,
                          padding: EdgeInsets.symmetric(vertical: 12.h),
                          shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(10.r),
                          ),
                        ),
                      ),
                    ),
                  ],
                );
              },
            ),
            SizedBox(height: 8.h),
          ],
        ),
      ),
    );
  }

  static final NumberFormat _usdCurrencyFormat = NumberFormat.currency(
    locale: 'en_US',
    symbol: '\$',
    decimalDigits: 2,
  );

  String _formatCurrency(double amount) {
    return _usdCurrencyFormat.format(amount);
  }

  String _formatAmountString(String raw) {
    final cleaned = raw.replaceAll(RegExp(r'[^0-9.-]'), '').trim();
    final parsed = double.tryParse(cleaned);
    if (parsed == null) return raw;
    return _formatCurrency(parsed);
  }

  Widget _buildSummaryItem(String label, double amount) {
    return Expanded(
      child: Container(
        padding: EdgeInsets.symmetric(horizontal: 8.w, vertical: 6.h),
        decoration: BoxDecoration(
          color: kLightWhite,
          borderRadius: BorderRadius.circular(8.r),
          border: Border.all(color: kGrayLight.withOpacity(0.5)),
        ),
        child: Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Text(
              label,
              style: appStyle(
                11,
                kDarkGray,
                FontWeight.w500,
              ),
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
            ),
            SizedBox(width: 6.w),
            Flexible(
              child: FittedBox(
                fit: BoxFit.scaleDown,
                alignment: Alignment.centerRight,
                child: Text(
                  _formatCurrency(amount),
                  style: appStyle(
                    11.5,
                    kPrimary,
                    FontWeight.bold,
                  ),
                  maxLines: 1,
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  void showLoginPrompt() {
    showDialog(
      context: context,
      builder: (context) => AlertDialog(
        title: Text('Confirmation Required'),
        content: Text('You need to create an account to access this feature'),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context),
            child: Text('Cancel'),
          ),
          TextButton(
            onPressed: () {
              Navigator.pop(context);
              Get.to(() => RegistrationScreen());
            },
            child: Text('Register'),
          ),
        ],
      ),
    );
  }

  GestureDetector buildProfileAvatar(currentUId) {
    final uid = (currentUId ?? '').toString().trim();
    return GestureDetector(
      onTap: () => Get.to(() => const ProfileScreen(),
          transition: Transition.cupertino,
          duration: const Duration(milliseconds: 900)),
      child: CircleAvatar(
        radius: 19.r,
        backgroundColor: kPrimary,
        child: uid.isEmpty
            ? const Icon(Icons.person, color: kWhite)
            : StreamBuilder<DocumentSnapshot>(
                stream: FirebaseFirestore.instance
                    .collection('Users')
                    .doc(uid)
                    .snapshots(),
                builder: (BuildContext context,
                    AsyncSnapshot<DocumentSnapshot> snapshot) {
                  if (snapshot.hasError) {
                    return const Icon(Icons.person, color: kWhite);
                  }

                  if (snapshot.connectionState == ConnectionState.waiting) {
                    return const CircularProgressIndicator(
                      color: kWhite,
                      strokeWidth: 2,
                    );
                  }

                  if (!snapshot.hasData ||
                      snapshot.data == null ||
                      !snapshot.data!.exists ||
                      snapshot.data!.data() == null) {
                    return const Icon(Icons.person, color: kWhite);
                  }

                  final data = snapshot.data!.data() as Map<String, dynamic>;
                  final userPhoto = (data['profilePicture'] ?? '').toString();
                  final userName = (data['userName'] ?? '').toString();

                  if (userPhoto.isEmpty) {
                    return Text(
                      userName.isNotEmpty ? userName[0] : '',
                      style: kIsWeb
                          ? const TextStyle(color: kWhite)
                          : appStyle(20, kWhite, FontWeight.w500),
                    );
                  } else {
                    return ClipOval(
                      child: Image.network(
                        userPhoto,
                        width: 38.r, // Set appropriate size for the image
                        height: 35.r,
                        fit: BoxFit.cover,
                      ),
                    );
                  }
                },
              ),
      ),
    );
  }

  // Top notification helper commented out (moved to floating bottom nav icon)
  // Widget buildNotificationBadge(currentUId) {
  //   final uid = (currentUId ?? '').toString().trim();
  //   if (uid.isEmpty) return const SizedBox.shrink();
  //
  //   return StreamBuilder<QuerySnapshot>(
  //     stream: FirebaseFirestore.instance
  //         .collection('Users')
  //         .doc(uid)
  //         .collection('UserNotifications')
  //         .where('isRead', isEqualTo: false)
  //         .snapshots(),
  //     builder: (context, snapshot) {
  //       if (!snapshot.hasData || snapshot.data == null) {
  //         return Container();
  //       }
  //       int unreadCount = snapshot.data!.docs.length;
  //       return unreadCount > 0
  //           ? Badge(
  //               backgroundColor: kSecondary,
  //               label: Text(unreadCount.toString(),
  //                   style: appStyle(12, kWhite, FontWeight.normal)),
  //               child: GestureDetector(
  //                 onTap: () => Get.to(() =>
  //                     CloudNotificationMessageCenter(currentUId: currentUId)),
  //                 child: CircleAvatar(
  //                     backgroundColor: kPrimary,
  //                     radius: 17.r,
  //                     child: Icon(Icons.notifications,
  //                         size: 25.sp, color: kWhite)),
  //               ),
  //             )
  //           : Badge(
  //               backgroundColor: kSecondary,
  //               label: Text(unreadCount.toString(),
  //                   style: appStyle(12, kWhite, FontWeight.normal)),
  //               child: GestureDetector(
  //                 onTap: () => Get.to(() =>
  //                     CloudNotificationMessageCenter(currentUId: currentUId)),
  //                 child: CircleAvatar(
  //                     backgroundColor: kPrimary,
  //                     radius: 17.r,
  //                     child: Icon(Icons.notifications,
  //                         size: 25.sp, color: kWhite)),
  //               ),
  //             );
  //     },
  //   );
  // }

  Widget _buildActiveFilterBar(
    BuildContext context,
    ReportsController reController,
    int resultCount,
  ) {
    final List<Widget> chips = [];

    if (reController.selectedVehicle != null) {
      final matchedVehicle = reController.displayVehicles.firstWhere(
        (v) => v['id'] == reController.selectedVehicle,
        orElse: () => <String, dynamic>{},
      );
      final vehLabel =
          (matchedVehicle['vehicleNumber'] ?? '').toString().trim();
      chips.add(
        _buildFilterChip(
          label: 'Vehicle: ${vehLabel.isNotEmpty ? vehLabel : 'Selected'}',
          onRemove: () {
            reController.selectedVehicle = null;
            reController.selectedVehicleData = null;
            reController.filterVehicle = '';
            if (!reController.hasAnyFilterDraft) {
              reController.resetFilters();
            } else {
              reController.update();
            }
          },
        ),
      );
    }

    if (reController.filterVehicleMake.trim().isNotEmpty) {
      chips.add(
        _buildFilterChip(
          label: 'Vehicle Make: ${reController.filterVehicleMake.trim()}',
          onRemove: () {
            reController.filterVehicleMake = '';
            if (!reController.hasAnyFilterDraft) {
              reController.resetFilters();
            } else {
              reController.update();
            }
          },
        ),
      );
    }

    if (reController.filterService.trim().isNotEmpty) {
      chips.add(
        _buildFilterChip(
          label: 'Service: ${reController.filterService.trim()}',
          backgroundColor: const Color(0xFFFFF176),
          borderColor: const Color(0xFFFBC02D),
          onRemove: () {
            reController.filterService = '';
            if (!reController.hasAnyFilterDraft) {
              reController.resetFilters();
            } else {
              reController.update();
            }
          },
        ),
      );
    }

    if (reController.filterInvoice.trim().isNotEmpty) {
      chips.add(
        _buildFilterChip(
          label: 'Invoice: ${reController.filterInvoice.trim()}',
          onRemove: () {
            reController.filterInvoice = '';
            reController.invoiceSearchController.clear();
            if (!reController.hasAnyFilterDraft) {
              reController.resetFilters();
            } else {
              reController.update();
            }
          },
        ),
      );
    }

    if (reController.startDate != null && reController.endDate != null) {
      final rangeLabel =
          '${DateFormat('MM/dd/yy').format(reController.startDate!)} - ${DateFormat('MM/dd/yy').format(reController.endDate!)}';
      chips.add(
        _buildFilterChip(
          label: 'Date: $rangeLabel',
          onRemove: () {
            reController.startDate = null;
            reController.endDate = null;
            if (!reController.hasAnyFilterDraft) {
              reController.resetFilters();
            } else {
              reController.update();
            }
          },
        ),
      );
    }

    return Container(
      padding: EdgeInsets.symmetric(horizontal: 12.w, vertical: 10.h),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(12.r),
        border: Border.all(color: kPrimary.withValues(alpha: 0.28)),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withValues(alpha: 0.05),
            blurRadius: 6,
            offset: const Offset(0, 2),
          ),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Container(
                padding: EdgeInsets.symmetric(horizontal: 8.w, vertical: 4.h),
                decoration: BoxDecoration(
                  color: kPrimary.withValues(alpha: 0.1),
                  borderRadius: BorderRadius.circular(6.r),
                ),
                child: Text(
                  '$resultCount ${resultCount == 1 ? 'Record' : 'Records'} Found',
                  style: appStyleUniverse(12, kPrimary, FontWeight.w700),
                ),
              ),
              const Spacer(),
              TextButton.icon(
                onPressed: reController.editActiveFilters,
                icon: Icon(Icons.tune, size: 15.sp, color: kSecondary),
                label: Text(
                  'Edit',
                  style: appStyleUniverse(12, kSecondary, FontWeight.w600),
                ),
                style: TextButton.styleFrom(
                  padding: EdgeInsets.symmetric(horizontal: 8.w, vertical: 4.h),
                  minimumSize: Size.zero,
                  tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                ),
              ),
              SizedBox(width: 6.w),
              ElevatedButton.icon(
                onPressed: reController.resetFilters,
                icon: Icon(Icons.close, size: 14.sp, color: kWhite),
                label: Text(
                  'Clear',
                  style: appStyleUniverse(12, kWhite, FontWeight.w600),
                ),
                style: ElevatedButton.styleFrom(
                  backgroundColor: kPrimary,
                  foregroundColor: kWhite,
                  elevation: 0,
                  padding:
                      EdgeInsets.symmetric(horizontal: 10.w, vertical: 6.h),
                  minimumSize: Size.zero,
                  tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(8.r),
                  ),
                ),
              ),
            ],
          ),
          if (chips.isNotEmpty) ...[
            SizedBox(height: 8.h),
            Wrap(
              spacing: 6.w,
              runSpacing: 6.h,
              children: chips,
            ),
          ],
        ],
      ),
    );
  }

  Widget _buildFilterChip({
    required String label,
    required VoidCallback onRemove,
    Color? backgroundColor,
    Color? borderColor,
  }) {
    return Container(
      padding: EdgeInsets.symmetric(horizontal: 8.w, vertical: 4.h),
      decoration: BoxDecoration(
        color: backgroundColor ?? kLightWhite,
        borderRadius: BorderRadius.circular(16.r),
        border: Border.all(
          color: borderColor ?? kGrayLight.withValues(alpha: 0.7),
          width: 0.8,
        ),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Flexible(
            child: Text(
              label,
              style: appStyleUniverse(12, kDark, FontWeight.w600),
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
            ),
          ),
          SizedBox(width: 4.w),
          GestureDetector(
            onTap: onRemove,
            child: Icon(Icons.cancel, size: 15.sp, color: kDarkGray),
          ),
        ],
      ),
    );
  }

  Widget _buildServicesInfoRow(
    List<dynamic> services,
    String activeServiceFilter,
  ) {
    final List<String> serviceNames = services
        .map((service) => (service['serviceName'] ?? '').toString().trim())
        .where((name) => name.isNotEmpty)
        .toList()
      ..sort((a, b) => a.toLowerCase().compareTo(b.toLowerCase()));

    final String query = activeServiceFilter.trim().toLowerCase();
    if (query.isEmpty) {
      return buildInfoRow(Icons.build_outlined, serviceNames.join(", "));
    }

    final List<InlineSpan> spans = [];
    for (int i = 0; i < serviceNames.length; i++) {
      final name = serviceNames[i];
      final isMatch = name.toLowerCase().contains(query);
      if (isMatch) {
        spans.add(
          WidgetSpan(
            alignment: PlaceholderAlignment.middle,
            child: Container(
              padding: EdgeInsets.symmetric(horizontal: 6.w, vertical: 2.h),
              decoration: BoxDecoration(
                color: const Color(0xFFFFF176),
                borderRadius: BorderRadius.circular(5.r),
                border: Border.all(color: const Color(0xFFFBC02D), width: 0.8),
              ),
              child: Text(
                name,
                style: appStyleUniverse(14, kDark, FontWeight.w700),
              ),
            ),
          ),
        );
      } else {
        spans.add(
          TextSpan(
            text: name,
            style: appStyleUniverse(16, kDarkGray, FontWeight.w400),
          ),
        );
      }
      if (i < serviceNames.length - 1) {
        spans.add(
          TextSpan(
            text: ', ',
            style: appStyleUniverse(16, kDarkGray, FontWeight.w400),
          ),
        );
      }
    }

    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Padding(
          padding: EdgeInsets.only(top: 2.h),
          child: Icon(Icons.build_outlined, size: 20, color: kSecondary),
        ),
        SizedBox(width: 8.w),
        Expanded(
          child: Text.rich(
            TextSpan(children: spans),
            maxLines: 5,
            overflow: TextOverflow.ellipsis,
          ),
        ),
      ],
    );
  }

  Widget buildInfoRow(IconData icon, String vText) {
    return Row(
      children: [
        Icon(icon, size: 20, color: kSecondary),
        SizedBox(width: 8.w),
        // Text(hText, style: appStyle(16, kDark, FontWeight.w500)),
        // SizedBox(width: 8.w),
        Expanded(
          child: Text(
            vText,
            style: appStyleUniverse(16, kDarkGray, FontWeight.w400),
            maxLines: 5,
            overflow: TextOverflow.ellipsis,
          ),
        ),
      ],
    );
  }

  Widget buildReusableRowTextWidget(String hText, String vText) {
    return Row(
      children: [
        Text(hText, style: appStyle(15, kDark, FontWeight.w500)),
        SizedBox(
          width: 250.w,
          child: Text(vText,
              maxLines: 3,
              overflow: TextOverflow.ellipsis,
              style: appStyle(15, kDarkGray, FontWeight.w400)),
        ),
      ],
    );
  }

  Widget buildCustomRowButton(
      IconData iconName, String text, Color boxColor, void Function()? onTap) {
    return InkWell(
      onTap: onTap,
      child: Container(
        height: 38.h,
        padding: EdgeInsets.symmetric(horizontal: 8.w),
        decoration: BoxDecoration(
            color: boxColor, borderRadius: BorderRadius.circular(10.r)),
        child: FittedBox(
          fit: BoxFit.scaleDown,
          child: Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Icon(iconName, color: kWhite, size: 18.sp),
              SizedBox(width: 4.w),
              Text(text, style: appStyleUniverse(13.5, kWhite, FontWeight.w500)),
            ],
          ),
        ),
      ),
    );
  }

  // Future<void> _refreshPage(reController) async {
  //   try {
  //     reController.resetForm();
  //     reController.resetFilters();
  //     reController.initializeStreams();

  //     setState(() {
  //       reController.showAddRecords = false;
  //       reController.showSearchFilter = false;
  //       reController.showAddMiles = false;
  //       reController.showVehicleSearch = false;
  //       reController.showServiceSearch = false;
  //       reController.showDateSearch = false;
  //       reController.showCombinedSearch = false;
  //     });

  //     if (mounted) setState(() {});

  //     await Future.delayed(Duration(milliseconds: 500));

  //     ScaffoldMessenger.of(context).showSnackBar(
  //       SnackBar(
  //         content: Text('Page refreshed'),
  //         duration: Duration(seconds: 1),
  //       ),
  //     );
  //   } catch (e) {
  //     debugPrint('Refresh error: $e');
  //     ScaffoldMessenger.of(context).showSnackBar(
  //       SnackBar(
  //         content: Text('Refresh failed'),
  //         duration: Duration(seconds: 1),
  //       ),
  //     );
  //   }
  // }
}

Future<bool> _confirmLowerReadingDialog(
  BuildContext context, {
  required String vehicleLabel,
  required bool isTruck,
  required int previousReading,
  required int enteredReading,
}) async {
  final fmt = NumberFormat('#,###');
  final unit = isTruck ? 'mi' : 'hrs';
  final result = await showDialog<bool>(
    context: context,
    barrierDismissible: false,
    builder: (dialogCtx) {
      return AlertDialog(
        backgroundColor: kWhite,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(18.r),
        ),
        titlePadding: EdgeInsets.zero,
        title: Container(
          padding: EdgeInsets.symmetric(horizontal: 18.w, vertical: 14.h),
          decoration: BoxDecoration(
            color: Colors.amber.shade700,
            borderRadius: BorderRadius.vertical(top: Radius.circular(18.r)),
          ),
          child: Row(
            children: [
              Icon(Icons.warning_amber_rounded, color: kWhite, size: 22.sp),
              SizedBox(width: 8.w),
              Expanded(
                child: Text(
                  'Confirm Lower Reading',
                  style: appStyle(16, kWhite, FontWeight.w700),
                ),
              ),
            ],
          ),
        ),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              'The reading entered for $vehicleLabel is lower than the previous recorded reading.',
              style: appStyle(13, kDark, FontWeight.w500),
            ),
            SizedBox(height: 12.h),
            Container(
              padding: EdgeInsets.all(12.r),
              decoration: BoxDecoration(
                color: Colors.amber.shade50,
                borderRadius: BorderRadius.circular(10.r),
                border: Border.all(color: Colors.amber.shade200),
              ),
              child: Column(
                children: [
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Text('Previous Reading:',
                          style: appStyle(12, kDarkGray, FontWeight.w500)),
                      Text('${fmt.format(previousReading)} $unit',
                          style: appStyle(12.5, kDark, FontWeight.w700)),
                    ],
                  ),
                  SizedBox(height: 6.h),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Text('Entered Reading:',
                          style: appStyle(12, kDarkGray, FontWeight.w500)),
                      Text('${fmt.format(enteredReading)} $unit',
                          style: appStyle(
                              12.5, Colors.amber.shade900, FontWeight.w700)),
                    ],
                  ),
                ],
              ),
            ),
            SizedBox(height: 10.h),
            Text(
              'Please double-check for typos, or confirm if this is an intentional ${isTruck ? "odometer" : "hour-meter"} correction.',
              style: appStyle(11.5, kGray, FontWeight.w500),
            ),
          ],
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(dialogCtx).pop(false),
            child: Text(
              'Edit Reading',
              style: appStyle(13, kDarkGray, FontWeight.w600),
            ),
          ),
          ElevatedButton(
            onPressed: () => Navigator.of(dialogCtx).pop(true),
            style: ElevatedButton.styleFrom(
              backgroundColor: Colors.amber.shade700,
              foregroundColor: kWhite,
              elevation: 0,
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(10.r),
              ),
            ),
            child: Text(
              'Confirm Correction',
              style: appStyle(13, kWhite, FontWeight.w700),
            ),
          ),
        ],
      );
    },
  );
  return result == true;
}

class _UpdateMilesHoursDialog extends StatefulWidget {
  final ReportsController reController;
  final bool isReminder;
  final List<Map<String, dynamic>>? dueVehicles;
  final Future<({bool hasNotifications, bool isTruck})> Function(
    String vehicleId,
    Map<String, dynamic> vehicleData,
    int enteredValue,
  ) onSaveReading;

  const _UpdateMilesHoursDialog({
    required this.reController,
    required this.isReminder,
    this.dueVehicles,
    required this.onSaveReading,
  });

  @override
  State<_UpdateMilesHoursDialog> createState() =>
      _UpdateMilesHoursDialogState();
}

class _UpdateMilesHoursDialogState extends State<_UpdateMilesHoursDialog> {
  final TextEditingController _readingController = TextEditingController();
  late final List<Map<String, dynamic>> _sortedVehicles;
  String? _selectedVehicleId;
  bool _isSaving = false;

  @override
  void initState() {
    super.initState();
    _sortedVehicles = [...widget.reController.selectableVehicles]..sort(
        (a, b) => (a['vehicleNumber'] ?? '')
            .toString()
            .toLowerCase()
            .compareTo((b['vehicleNumber'] ?? '').toString().toLowerCase()));

    _selectedVehicleId = _resolveInitialVehicleId();
  }

  @override
  void dispose() {
    _readingController.dispose();
    super.dispose();
  }

  String? _resolveInitialVehicleId() {
    if (_sortedVehicles.isEmpty) return null;

    if (widget.isReminder &&
        widget.dueVehicles != null &&
        widget.dueVehicles!.isNotEmpty) {
      final eligibleDue = widget.dueVehicles!.firstWhere(
        (v) =>
            !widget.reController.isDryVanVehicle(v) &&
            _sortedVehicles.any((sv) => sv['id'] == v['id']),
        orElse: () => widget.dueVehicles!.first,
      );
      final dueId = eligibleDue['id']?.toString();
      if (dueId != null && _sortedVehicles.any((v) => v['id'] == dueId)) {
        return dueId;
      }
    }

    final controllerSelected = widget.reController.selectedVehicle;
    if (controllerSelected != null &&
        _sortedVehicles.any((v) => v['id'] == controllerSelected)) {
      return controllerSelected;
    }

    final firstTrackable = _sortedVehicles.firstWhere(
      (v) => !widget.reController.isDryVanVehicle(v),
      orElse: () => _sortedVehicles.first,
    );
    return firstTrackable['id']?.toString();
  }

  Map<String, dynamic>? get _selectedVehicleData {
    if (_selectedVehicleId == null) return null;
    for (final v in _sortedVehicles) {
      if (v['id']?.toString() == _selectedVehicleId) {
        return v;
      }
    }
    return null;
  }

  int _extractCurrentReading(Map<String, dynamic>? vehicle, bool isTruck) {
    if (vehicle == null) return 0;
    final dynamic raw = isTruck
        ? (vehicle['currentMiles'] ??
            vehicle['miles'] ??
            vehicle['prevMilesValue'])
        : (vehicle['hoursReading'] ??
            vehicle['hours'] ??
            vehicle['prevHoursReadingValue']);
    final clean =
        (raw ?? '0').toString().replaceAll(',', '').replaceAll(' ', '').trim();
    return int.tryParse(clean) ?? double.tryParse(clean)?.toInt() ?? 0;
  }

  Future<void> _handleSave() async {
    final vehicle = _selectedVehicleData;
    final vehicleId = _selectedVehicleId;
    if (vehicle == null || vehicleId == null) {
      showToastMessage("Required", "Please select a vehicle", kPrimary);
      return;
    }

    if (widget.reController.isDryVanVehicle(vehicle)) {
      showToastMessage(
        "Not Applicable",
        "Dry Van trailers do not require miles or hours readings.",
        kPrimary,
      );
      return;
    }

    final isTruck = vehicle['vehicleType'] == 'Truck';
    final rawText =
        _readingController.text.replaceAll(',', '').replaceAll(' ', '').trim();

    if (rawText.isEmpty) {
      showToastMessage(
        "Required",
        "Please enter current ${isTruck ? 'odometer reading' : 'hours reading'}",
        kPrimary,
      );
      return;
    }

    final parsedValue =
        int.tryParse(rawText) ?? double.tryParse(rawText)?.toInt();
    if (parsedValue == null) {
      showToastMessage(
        "Invalid Input",
        "Please enter a valid number for ${isTruck ? 'miles' : 'hours'}",
        kPrimary,
      );
      return;
    }

    final int lastReading = _extractCurrentReading(vehicle, isTruck);
    if (lastReading > 0 && parsedValue < lastReading) {
      final vehicleLabel =
          (vehicle['vehicleNumber'] ?? 'this vehicle').toString();
      final confirmed = await _confirmLowerReadingDialog(
        context,
        vehicleLabel: vehicleLabel,
        isTruck: isTruck,
        previousReading: lastReading,
        enteredReading: parsedValue,
      );
      if (!confirmed || !mounted) return;
    }

    setState(() => _isSaving = true);
    try {
      final outcome = await widget.onSaveReading(
        vehicleId,
        vehicle,
        parsedValue,
      );
      if (!mounted) return;
      Navigator.of(context).pop(outcome);
    } catch (e) {
      if (!mounted) return;
      setState(() => _isSaving = false);
      showToastMessage(
        "Error",
        "Failed to save ${isTruck ? 'miles' : 'hours'}: $e",
        kPrimary,
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final vehicle = _selectedVehicleData;
    final bool isTruck = vehicle?['vehicleType'] == 'Truck';
    final bool isDryVanTrailer = widget.reController.isDryVanVehicle(vehicle);
    final int lastReading = _extractCurrentReading(vehicle, isTruck);
    final String formattedLast = NumberFormat('#,###').format(lastReading);
    final String? lastDate =
        widget.reController.getVehicleLastReadingDate(vehicle);

    return Dialog(
      backgroundColor: kWhite,
      insetPadding: EdgeInsets.symmetric(horizontal: 24.w, vertical: 24.h),
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(22.r),
      ),
      child: SingleChildScrollView(
        child: Padding(
          padding: EdgeInsets.symmetric(horizontal: 20.w, vertical: 22.h),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(
                'Update Miles / Hours',
                textAlign: TextAlign.center,
                style: appStyle(20, kDark, FontWeight.w800),
              ),
              SizedBox(height: 5.h),
              Text(
                'Keep your maintenance reminders accurate.',
                textAlign: TextAlign.center,
                style: appStyle(12.5, kGray, FontWeight.w500),
              ),
              SizedBox(height: 18.h),
              Text(
                'Vehicle',
                style: appStyle(13, kDark, FontWeight.w700),
              ),
              SizedBox(height: 6.h),
              DropdownButtonFormField<String>(
                isExpanded: true,
                value: _selectedVehicleId,
                icon: Icon(
                  Icons.arrow_drop_down_rounded,
                  color: kDarkGray,
                  size: 24.sp,
                ),
                decoration: InputDecoration(
                  filled: true,
                  fillColor: kWhite,
                  contentPadding: EdgeInsets.symmetric(
                    horizontal: 12.w,
                    vertical: 11.h,
                  ),
                  border: OutlineInputBorder(
                    borderRadius: BorderRadius.circular(10.r),
                    borderSide: BorderSide(color: Colors.grey.shade300),
                  ),
                  enabledBorder: OutlineInputBorder(
                    borderRadius: BorderRadius.circular(10.r),
                    borderSide: BorderSide(color: Colors.grey.shade300),
                  ),
                  focusedBorder: OutlineInputBorder(
                    borderRadius: BorderRadius.circular(10.r),
                    borderSide: BorderSide(color: kSecondary, width: 1.4),
                  ),
                ),
                items: _sortedVehicles.map((v) {
                  final bool isAssigned = v['isAssignedToOther'] == true;
                  final sharedWith = v['sharedWith'] as Map<String, dynamic>?;
                  final borrower = (sharedWith?['borrowerCompanyName'] ??
                          sharedWith?['borrowerName'] ??
                          '')
                      .toString()
                      .trim();
                  final assignedTag = borrower.isNotEmpty
                      ? ' [Lent to $borrower]'
                      : ' [Lent Out]';
                  final String displayText = isAssigned
                      ? '${v['vehicleNumber']} (${v['companyName']})$assignedTag'
                      : '${v['vehicleNumber']} (${v['companyName']})';

                  return DropdownMenuItem<String>(
                    value: v['id']?.toString(),
                    child: Text(
                      displayText,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: appStyle(13.5, kDark, FontWeight.w600),
                    ),
                  );
                }).toList(),
                onChanged: _isSaving
                    ? null
                    : (value) {
                        setState(() {
                          _selectedVehicleId = value;
                          _readingController.clear();
                        });
                      },
              ),
              if (vehicle != null && !isDryVanTrailer) ...[
                SizedBox(height: 12.h),
                Container(
                  padding: EdgeInsets.symmetric(
                    horizontal: 12.w,
                    vertical: 10.h,
                  ),
                  decoration: BoxDecoration(
                    color: kSecondary.withValues(alpha: 0.14),
                    borderRadius: BorderRadius.circular(10.r),
                  ),
                  child: Row(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      Icon(
                        Icons.speed_rounded,
                        color: kSecondary,
                        size: 19.sp,
                      ),
                      SizedBox(width: 8.w),
                      Flexible(
                        child: Column(
                          mainAxisSize: MainAxisSize.min,
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              'Last recorded: $formattedLast ${isTruck ? 'mi' : 'hrs'}',
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: appStyle(13.5, kDark, FontWeight.w700),
                            ),
                            if (lastDate != null && lastDate.isNotEmpty) ...[
                              SizedBox(height: 2.h),
                              Text(
                                'Last updated: $lastDate',
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style:
                                    appStyle(11.5, kDarkGray, FontWeight.w500),
                              ),
                            ],
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
                SizedBox(height: 14.h),
                Text(
                  isTruck ? 'Current Odometer (mi)' : 'Current Hours (hrs)',
                  style: appStyle(13, kDark, FontWeight.w700),
                ),
                SizedBox(height: 6.h),
                TextField(
                  controller: _readingController,
                  enabled: !_isSaving,
                  keyboardType: TextInputType.number,
                  inputFormatters: [FilteringTextInputFormatter.digitsOnly],
                  onChanged: (_) => setState(() {}),
                  style: appStyle(14, kDark, FontWeight.w600),
                  decoration: InputDecoration(
                    hintText: 'Enter current reading',
                    hintStyle: appStyle(13.5, kGray, FontWeight.w400),
                    filled: true,
                    fillColor: kWhite,
                    contentPadding: EdgeInsets.symmetric(
                      horizontal: 12.w,
                      vertical: 12.h,
                    ),
                    border: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(10.r),
                      borderSide: BorderSide(color: Colors.grey.shade300),
                    ),
                    enabledBorder: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(10.r),
                      borderSide: BorderSide(color: Colors.grey.shade300),
                    ),
                    focusedBorder: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(10.r),
                      borderSide: BorderSide(color: kSecondary, width: 1.4),
                    ),
                  ),
                ),
                SizedBox(height: 5.h),
                Text(
                  "Enter the total reading, not today's usage.",
                  style: appStyle(11, kGray, FontWeight.w500),
                ),
                Builder(builder: (context) {
                  final rawLive = _readingController.text
                      .replaceAll(',', '')
                      .replaceAll(' ', '')
                      .trim();
                  final liveVal = int.tryParse(rawLive) ??
                      double.tryParse(rawLive)?.toInt();
                  if (lastReading <= 0 ||
                      liveVal == null ||
                      liveVal >= lastReading) {
                    return const SizedBox.shrink();
                  }
                  final unit = isTruck ? 'mi' : 'hrs';
                  return Container(
                    margin: EdgeInsets.only(top: 10.h),
                    padding:
                        EdgeInsets.symmetric(horizontal: 10.w, vertical: 8.h),
                    decoration: BoxDecoration(
                      color: Colors.amber.shade50,
                      borderRadius: BorderRadius.circular(10.r),
                      border: Border.all(color: Colors.amber.shade400),
                    ),
                    child: Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Icon(Icons.warning_amber_rounded,
                            color: Colors.amber.shade800, size: 17.sp),
                        SizedBox(width: 6.w),
                        Expanded(
                          child: Text(
                            "Warning: Entered reading (${NumberFormat('#,###').format(liveVal)} $unit) is lower than the previous reading ($formattedLast $unit). You will be asked to confirm this correction before saving.",
                            style: appStyle(
                                11, Colors.amber.shade900, FontWeight.w600),
                          ),
                        ),
                      ],
                    ),
                  );
                }),
                SizedBox(height: 16.h),
                SizedBox(
                  height: 46.h,
                  child: ElevatedButton(
                    onPressed: _isSaving ? null : _handleSave,
                    style: ElevatedButton.styleFrom(
                      backgroundColor: kSecondary,
                      foregroundColor: kWhite,
                      disabledBackgroundColor:
                          kSecondary.withValues(alpha: 0.6),
                      elevation: 0,
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(10.r),
                      ),
                    ),
                    child: _isSaving
                        ? SizedBox(
                            height: 20.w,
                            width: 20.w,
                            child: const CircularProgressIndicator(
                              color: kWhite,
                              strokeWidth: 2.2,
                            ),
                          )
                        : Text(
                            'Save Reading',
                            style: appStyle(15, kWhite, FontWeight.w700),
                          ),
                  ),
                ),
              ] else if (vehicle != null && isDryVanTrailer) ...[
                SizedBox(height: 12.h),
                Container(
                  padding: EdgeInsets.symmetric(
                    horizontal: 12.w,
                    vertical: 10.h,
                  ),
                  decoration: BoxDecoration(
                    color: kOffWhite,
                    borderRadius: BorderRadius.circular(10.r),
                    border: Border.all(color: Colors.grey.shade300),
                  ),
                  child: Text(
                    'Dry Van trailers do not require miles/hours reading. Please select another vehicle.',
                    textAlign: TextAlign.center,
                    style: appStyle(12, kDarkGray, FontWeight.w500),
                  ),
                ),
                SizedBox(height: 12.h),
              ],
              if (widget.isReminder) ...[
                SizedBox(height: 6.h),
                TextButton(
                  onPressed:
                      _isSaving ? null : () => Navigator.of(context).pop(),
                  child: Text(
                    'Skip Today',
                    style: appStyle(14.5, kPrimary, FontWeight.w700),
                  ),
                ),
              ] else
                SizedBox(height: 12.h),
              Text(
                'You can update miles / hours anytime.',
                textAlign: TextAlign.center,
                style: appStyle(11, kGray, FontWeight.w400),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _SearchablePickerItem<T> {
  final T value;
  final String label;

  const _SearchablePickerItem({
    required this.value,
    required this.label,
  });
}

class _SearchablePickerField<T> extends StatelessWidget {
  final String labelText;
  final String hintText;
  final IconData prefixIcon;
  final T? value;
  final List<_SearchablePickerItem<T>> items;
  final ValueChanged<T?> onChanged;

  const _SearchablePickerField({
    required this.labelText,
    required this.hintText,
    required this.prefixIcon,
    required this.value,
    required this.items,
    required this.onChanged,
  });

  String? _selectedLabel() {
    if (value == null) return null;
    for (final item in items) {
      if (item.value == value) return item.label;
    }
    return null;
  }

  Future<void> _openPickerDialog(BuildContext context) async {
    final searchController = TextEditingController();
    final selected = await showDialog<T?>(
      context: context,
      builder: (dialogContext) {
        String query = '';
        return StatefulBuilder(
          builder: (context, setDialogState) {
            final filtered = query.isEmpty
                ? items
                : items
                    .where((item) =>
                        item.label.toLowerCase().contains(query.toLowerCase()))
                    .toList();
            return Dialog(
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(14.r),
              ),
              insetPadding:
                  EdgeInsets.symmetric(horizontal: 20.w, vertical: 24.h),
              child: ConstrainedBox(
                constraints: BoxConstraints(
                  maxHeight: MediaQuery.of(context).size.height * 0.65,
                ),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Padding(
                      padding: EdgeInsets.fromLTRB(16.w, 14.h, 8.w, 8.h),
                      child: Row(
                        children: [
                          Icon(prefixIcon, color: kPrimary, size: 20.sp),
                          SizedBox(width: 8.w),
                          Expanded(
                            child: Text(
                              labelText,
                              style: appStyleUniverse(
                                  16, kDark, FontWeight.w600),
                            ),
                          ),
                          IconButton(
                            icon: const Icon(Icons.close),
                            onPressed: () => Navigator.of(dialogContext).pop(),
                          ),
                        ],
                      ),
                    ),
                    Padding(
                      padding: EdgeInsets.symmetric(horizontal: 16.w),
                      child: TextField(
                        controller: searchController,
                        autofocus: true,
                        decoration: InputDecoration(
                          hintText: 'Type to search...',
                          prefixIcon: const Icon(Icons.search),
                          suffixIcon: query.isNotEmpty
                              ? IconButton(
                                  icon: const Icon(Icons.clear),
                                  onPressed: () {
                                    searchController.clear();
                                    setDialogState(() => query = '');
                                  },
                                )
                              : null,
                          border: OutlineInputBorder(
                            borderRadius: BorderRadius.circular(10.r),
                          ),
                          contentPadding: EdgeInsets.symmetric(
                            horizontal: 12.w,
                            vertical: 10.h,
                          ),
                        ),
                        onChanged: (val) {
                          setDialogState(() => query = val.trim());
                        },
                      ),
                    ),
                    SizedBox(height: 8.h),
                    Flexible(
                      child: filtered.isEmpty
                          ? Padding(
                              padding: EdgeInsets.all(24.h),
                              child: Text(
                                'No matching results',
                                style: appStyleUniverse(
                                    13, kGray, FontWeight.normal),
                              ),
                            )
                          : ListView.separated(
                              shrinkWrap: true,
                              itemCount: filtered.length,
                              separatorBuilder: (_, __) =>
                                  const Divider(height: 1),
                              itemBuilder: (_, index) {
                                final item = filtered[index];
                                final isSelected = item.value == value;
                                return ListTile(
                                  dense: true,
                                  title: Text(
                                    item.label,
                                    style: appStyleUniverse(
                                      13.5,
                                      isSelected ? kPrimary : kDark,
                                      isSelected
                                          ? FontWeight.w600
                                          : FontWeight.normal,
                                    ),
                                  ),
                                  trailing: isSelected
                                      ? Icon(Icons.check,
                                          color: kPrimary, size: 18.sp)
                                      : null,
                                  onTap: () =>
                                      Navigator.of(dialogContext).pop(item.value),
                                );
                              },
                            ),
                    ),
                  ],
                ),
              ),
            );
          },
        );
      },
    );
    searchController.dispose();
    if (selected != null) {
      onChanged(selected);
    }
  }

  @override
  Widget build(BuildContext context) {
    final selectedLabel = _selectedLabel();
    return InkWell(
      onTap: () => _openPickerDialog(context),
      borderRadius: BorderRadius.circular(8),
      child: InputDecorator(
        decoration: InputDecoration(
          labelText: labelText,
          labelStyle: appStyleUniverse(14, kDark, FontWeight.normal),
          border: OutlineInputBorder(
            borderRadius: BorderRadius.circular(8),
          ),
          prefixIcon: Icon(prefixIcon, color: kPrimary),
          suffixIcon: selectedLabel != null
              ? IconButton(
                  icon: const Icon(Icons.clear, size: 18),
                  onPressed: () => onChanged(null),
                )
              : const Icon(Icons.arrow_drop_down),
        ),
        child: Text(
          selectedLabel ?? hintText,
          style: appStyleUniverse(
            13.5,
            selectedLabel != null ? kDark : kGray,
            FontWeight.normal,
          ),
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
        ),
      ),
    );
  }
}
