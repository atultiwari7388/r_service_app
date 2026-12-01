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
import 'package:printing/printing.dart';
import 'package:regal_service_d_app/controllers/reports_controller.dart';
import 'package:regal_service_d_app/utils/app_styles.dart';
import 'package:regal_service_d_app/utils/constants.dart';
import 'package:regal_service_d_app/utils/generate_pdf.dart';
import 'package:regal_service_d_app/utils/show_toast_msg.dart';
import 'package:regal_service_d_app/views/app/auth/registration_screen.dart';
import 'package:regal_service_d_app/views/app/cloudNotiMsg/cloud_noti_msg.dart';
import 'package:regal_service_d_app/views/app/dashboard/widgets/add_vehicle_screen.dart';
import 'package:regal_service_d_app/views/app/profile/profile_screen.dart';
import 'package:regal_service_d_app/views/app/reports/widgets/miles_details_screen.dart';
import 'package:regal_service_d_app/views/app/reports/widgets/records_details_screen.dart';
import 'package:regal_service_d_app/widgets/custom_button.dart';
import 'package:multi_select_flutter/multi_select_flutter.dart';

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
        autoRemove: false,
        builder: (reController) {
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
                if (reController.currentUser != null)
                  buildNotificationBadge(reController.effectiveUserId),
                if (reController.currentUser != null) SizedBox(width: 10.w),
                reController.currentUser == null
                    ? CircleAvatar(
                        radius: 19.r,
                        backgroundColor: kPrimary,
                        child: Icon(Icons.person, color: kWhite),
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
                              // Search Record Add Miles Button Section

                              Row(
                                mainAxisAlignment:
                                    MainAxisAlignment.spaceAround,
                                children: [
                                  // Removed PopupMenuButton
                                  buildCustomRowButton(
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
                                      reController.showVehicleSearch = true;
                                    });
                                  }),
                                  buildCustomRowButton(
                                      Icons.add, "Records", kSecondary, () {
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
                                              reController.selectedVehicleData!
                                                  .isNotEmpty) {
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
                                          } else {
                                            reController.milesController.text =
                                                '25000';
                                            reController.hoursController.text =
                                                '2500';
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
                                  buildCustomRowButton(
                                      Icons.add, "Miles", kPrimary, () {
                                    FocusScope.of(context).unfocus();
                                    if (reController.currentUser == null) {
                                      showLoginPrompt();
                                      return;
                                    }

                                    if (reController.isAdd == true ||
                                        reController.isView == true) {
                                      setState(() {
                                        reController.showAddMiles =
                                            !reController.showAddMiles;
                                        reController.showSearchFilter = false;
                                        reController.showAddRecords = false;

                                        if (reController.showAddMiles &&
                                            reController.selectedVehicleData !=
                                                null) {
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
                                            reController.todayMilesController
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
                                            reController.hoursController.text =
                                                (cHours != null &&
                                                        cHours.isNotEmpty &&
                                                        cHours != '0')
                                                    ? cHours
                                                    : '2500';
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
                                ],
                              ),

                              // Search & Filter Section
                              if (reController.showSearchFilter) ...[
                                SizedBox(height: 10.h),
                                buildSearchFilterMethod(context, reController),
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
                                      reController.role == "SubOwner" ||
                                      reController.role == "Accountant")
                                  ? Card(
                                      elevation: 4,
                                      margin: EdgeInsets.symmetric(vertical: 8),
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
                                                    fontWeight: FontWeight.bold,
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
                                                        icon: Icon(Icons.clear,
                                                            color: Colors.red),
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
                                                      CrossAxisAlignment.start,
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
                                                            onChanged:
                                                                (bool? value) {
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
                                                                      .remove(vehicle[
                                                                          'id']);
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

                                            Row(
                                              mainAxisAlignment:
                                                  MainAxisAlignment
                                                      .spaceBetween,
                                              children: [
                                                _buildSummaryItem(
                                                    'Total',
                                                    reController
                                                            .calculateInvoiceTotals()[
                                                        'total']!),
                                                _buildSummaryItem(
                                                    'Trucks',
                                                    reController
                                                            .calculateInvoiceTotals()[
                                                        'truck']!),
                                                _buildSummaryItem(
                                                    'Trailers',
                                                    reController
                                                            .calculateInvoiceTotals()[
                                                        'trailer']!),
                                                _buildSummaryItem(
                                                    'Others',
                                                    reController
                                                            .calculateInvoiceTotals()[
                                                        'other']!),
                                              ],
                                            ),
                                          ],
                                        ),
                                      ),
                                    )
                                  : SizedBox(),

                              reController.currentUser == null
                                  ? AbsorbPointer(
                                      child: TabBar(
                                        controller: _tabController,
                                        tabs: [
                                          Tab(text: "My Records"),
                                          Tab(text: "My Miles"),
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
                                          child: Text("My Miles",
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
                                                        Text('No records found',
                                                            style:
                                                                appStyleUniverse(
                                                                    18,
                                                                    kDarkGray,
                                                                    FontWeight
                                                                        .w500)),
                                                      ],
                                                    ),
                                                  )
                                                else
                                                  Column(
                                                    crossAxisAlignment:
                                                        CrossAxisAlignment.end,
                                                    children: [
                                                      CircleAvatar(
                                                        backgroundColor:
                                                            kPrimary,
                                                        foregroundColor: kWhite,
                                                        radius: 20.r,
                                                        child: IconButton(
                                                          onPressed: () async {
                                                            try {
                                                              final pdfBytes =
                                                                  await generateRecordPdf(
                                                                      filteredRecords);
                                                              await Printing
                                                                  .layoutPdf(
                                                                onLayout:
                                                                    (format) =>
                                                                        pdfBytes,
                                                              );
                                                            } catch (e) {
                                                              print(
                                                                  'Printing error: $e');
                                                            }
                                                          },
                                                          icon:
                                                              Icon(Icons.print),
                                                        ),
                                                      ),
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
                                                          final services =
                                                              record['services']
                                                                  as List<
                                                                      dynamic>;
                                                          final date = reController
                                                              .formatDateSafe(
                                                                  record[
                                                                      'date']);

                                                          return Container(
                                                            child:
                                                                GestureDetector(
                                                              onTap: () => Get.to(() =>
                                                                  RecordsDetailsScreen(
                                                                      record:
                                                                          record)),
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
                                                                        SingleChildScrollView(
                                                                          physics:
                                                                              BouncingScrollPhysics(),
                                                                          scrollDirection:
                                                                              Axis.horizontal,
                                                                          child:
                                                                              Row(
                                                                            mainAxisAlignment:
                                                                                MainAxisAlignment.spaceBetween,
                                                                            children: [
                                                                              if (record['invoice'].isNotEmpty)
                                                                                Container(
                                                                                  padding: EdgeInsets.symmetric(
                                                                                    horizontal: 12.w,
                                                                                    vertical: 6.h,
                                                                                  ),
                                                                                  decoration: BoxDecoration(
                                                                                    color: kPrimary.withOpacity(0.1),
                                                                                    borderRadius: BorderRadius.circular(20.r),
                                                                                  ),
                                                                                  child: Row(
                                                                                    children: [
                                                                                      // Icon(Icons.receipt_outlined, size: 20, color: kPrimary),
                                                                                      // SizedBox(width: 8.w),
                                                                                      SizedBox(
                                                                                        width: 50.w,
                                                                                        child: Text("#${record['invoice']}", overflow: TextOverflow.ellipsis, style: appStyleUniverse(13, kDark, FontWeight.w500)),
                                                                                      ),
                                                                                    ],
                                                                                  ),
                                                                                ),
                                                                              SizedBox(width: 8.w),

                                                                              Container(
                                                                                padding: EdgeInsets.symmetric(
                                                                                  horizontal: 12.w,
                                                                                  vertical: 6.h,
                                                                                ),
                                                                                decoration: BoxDecoration(
                                                                                  color: kSecondary.withOpacity(0.1),
                                                                                  borderRadius: BorderRadius.circular(20.r),
                                                                                ),
                                                                                child: Row(
                                                                                  children: [
                                                                                    // Icon(Icons.calendar_today, size: 18, color: kSecondary),
                                                                                    // SizedBox(width: 8.w),
                                                                                    Text(date, style: appStyleUniverse(13, kDark, FontWeight.w500)),
                                                                                  ],
                                                                                ),
                                                                              ),
                                                                              SizedBox(width: 8.w),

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
                                                                                    horizontal: 10.w,
                                                                                    vertical: 6.h,
                                                                                  ),
                                                                                  decoration: BoxDecoration(
                                                                                    color: kSecondary,
                                                                                    borderRadius: BorderRadius.circular(20.r),
                                                                                  ),
                                                                                  child: Row(
                                                                                    mainAxisSize: MainAxisSize.min,
                                                                                    children: [
                                                                                      const Icon(Icons.copy, color: kWhite, size: 13),
                                                                                      SizedBox(width: 4.w),
                                                                                      Text("Clone", style: appStyle(12, kWhite, FontWeight.w500)),
                                                                                    ],
                                                                                  ),
                                                                                ),
                                                                              ),
                                                                              SizedBox(width: 8.w),

                                                                              //Edit Icon
                                                                              GestureDetector(
                                                                                onTap: () {
                                                                                  if (reController.isEdit!) {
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
                                                                                    horizontal: 12.w,
                                                                                    vertical: 6.h,
                                                                                  ),
                                                                                  decoration: BoxDecoration(
                                                                                    color: kPrimary,
                                                                                    borderRadius: BorderRadius.circular(20.r),
                                                                                  ),
                                                                                  child: Text(
                                                                                    "Edit",
                                                                                    style: appStyle(12, kWhite, FontWeight.w500),
                                                                                  ),
                                                                                ),
                                                                              ),
                                                                            ],
                                                                          ),
                                                                        ),
                                                                        SizedBox(
                                                                            height:
                                                                                16.h),
                                                                        buildInfoRow(
                                                                          Icons
                                                                              .directions_car_outlined,
                                                                          '${record['vehicleDetails']['vehicleNumber']} (${record['vehicleDetails']['companyName']})',
                                                                        ),
                                                                        Divider(
                                                                            height:
                                                                                24.h),
                                                                        buildInfoRow(
                                                                          Icons
                                                                              .build_outlined,
                                                                          () {
                                                                            List<String>
                                                                                serviceNames =
                                                                                services.map((service) => service['serviceName'].toString()).toList();
                                                                            serviceNames.sort();
                                                                            return serviceNames.join(", ");
                                                                          }(),
                                                                        ),
                                                                        Divider(
                                                                            height:
                                                                                24.h),
                                                                        buildInfoRow(
                                                                          Icons
                                                                              .store_outlined,
                                                                          record['workshopName'] ??
                                                                              'N/A',
                                                                        ),
                                                                        if (record["description"]
                                                                            .isNotEmpty) ...[
                                                                          Divider(
                                                                              height: 24.h),
                                                                          buildInfoRow(
                                                                            Icons.description_outlined,
                                                                            record['description'],
                                                                          ),
                                                                        ],
                                                                        Divider(
                                                                            height:
                                                                                24.h),
                                                                        Row(
                                                                          mainAxisAlignment:
                                                                              MainAxisAlignment.spaceBetween,
                                                                          children: [
                                                                            if (record["invoiceAmount"].isNotEmpty) ...[
                                                                              Row(
                                                                                children: [
                                                                                  Text("Invoice Amount :", style: appStyle(14, kDark, FontWeight.w500)),
                                                                                  SizedBox(width: 8.w),
                                                                                  Text('${record['invoiceAmount']}', style: appStyleUniverse(14, kPrimary, FontWeight.bold)),
                                                                                ],
                                                                              ),
                                                                            ],
                                                                            if (record.containsKey("miles") &&
                                                                                record['miles'] != 0)
                                                                              Row(
                                                                                children: [
                                                                                  Text("Miles :", style: appStyle(14, kDark, FontWeight.w500)),
                                                                                  SizedBox(width: 8.w),
                                                                                  Text('${record['miles']}', style: appStyleUniverse(14, kPrimary, FontWeight.bold)),
                                                                                ],
                                                                              ),
                                                                            if (record.containsKey("hours") &&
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

                                    // My Miles Tab
                                    (reController.isAnonymous == true ||
                                            reController.isProfileComplete ==
                                                false)
                                        ? Center(
                                            child: Column(
                                              mainAxisAlignment:
                                                  MainAxisAlignment.center,
                                              children: [
                                                Icon(Icons.lock,
                                                    size: 50,
                                                    color: Colors.grey),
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
                                          )
                                        : reController.displayVehicles.isEmpty
                                            ? Center(
                                                child: Padding(
                                                  padding: const EdgeInsets.all(
                                                      30.0),
                                                  child: Column(
                                                    mainAxisAlignment:
                                                        MainAxisAlignment
                                                            .center,
                                                    children: [
                                                      Icon(
                                                          Icons
                                                              .directions_car_outlined,
                                                          size: 60,
                                                          color: Colors.grey),
                                                      const SizedBox(
                                                          height: 12),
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
                                              )
                                            : ListView.builder(
                                                itemCount: reController
                                                    .displayVehicles.length,
                                                itemBuilder: (context, index) {
                                                  final vehicle = reController
                                                      .displayVehicles[index];
                                                  final isTruck =
                                                      (vehicle['vehicleType'] ??
                                                                  '')
                                                              .toString()
                                                              .toLowerCase() ==
                                                          "truck";
                                                  final lastDate = reController
                                                      .getVehicleLastReadingDate(
                                                          vehicle);
                                                  final dateSuffix = lastDate !=
                                                          null
                                                      ? ' • Logged: $lastDate'
                                                      : '';
                                                  return GestureDetector(
                                                    onTap: () => Get.to(() =>
                                                        MilesDetailsScreen(
                                                            milesRecord:
                                                                vehicle)),
                                                    child: Card(
                                                      margin:
                                                          EdgeInsets.symmetric(
                                                              vertical: 8.h),
                                                      child: ListTile(
                                                        title: Text(
                                                          '${vehicle['vehicleNumber']} (${vehicle['companyName']})',
                                                          style:
                                                              appStyleUniverse(
                                                                  16,
                                                                  kDark,
                                                                  FontWeight
                                                                      .w500),
                                                        ),
                                                        subtitle: Text(
                                                          isTruck
                                                              ? 'Current Miles: ${vehicle['currentMiles'] ?? '0'}$dateSuffix'
                                                              : 'Hours Reading: ${vehicle['hoursReading'] ?? '0'}$dateSuffix',
                                                          style:
                                                              appStyleUniverse(
                                                                  13,
                                                                  kDarkGray,
                                                                  FontWeight
                                                                      .normal),
                                                        ),
                                                        trailing: Icon(
                                                            Icons
                                                                .directions_car_outlined,
                                                            color: kPrimary),
                                                      ),
                                                    ).animate().fadeIn(
                                                        duration: 400.ms,
                                                        delay:
                                                            (index * 100).ms),
                                                  );
                                                },
                                              ),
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
                        enabled: !isAssigned,
                        child: Text(
                          displayText,
                          style: appStyleUniverse(
                            13,
                            isAssigned ? kGray : kDark,
                            isAssigned ? FontWeight.w300 : FontWeight.normal,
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
              if (reController.selectedVehicleData?['companyName'] != "DRY VAN")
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
                reController.selectedVehicleData != null) ...[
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

                if (readingStr.isEmpty || readingStr == '0') {
                  return const SizedBox.shrink();
                }

                return Container(
                  margin: EdgeInsets.only(top: 8.h, bottom: 4.h),
                  padding:
                      EdgeInsets.symmetric(horizontal: 12.w, vertical: 10.h),
                  decoration: BoxDecoration(
                    color: kSecondary.withOpacity(0.08),
                    borderRadius: BorderRadius.circular(8.r),
                    border: Border.all(color: kSecondary.withOpacity(0.25)),
                  ),
                  child: Row(
                    children: [
                      Icon(Icons.history, size: 18.sp, color: kSecondary),
                      SizedBox(width: 8.w),
                      Expanded(
                        child: Text(
                          lastDate != null
                              ? (isTruck
                                  ? "Last Mileage on $lastDate"
                                  : "Last Hours on $lastDate")
                              : "Previous reading: $readingStr ${isTruck ? 'miles' : 'hours'}",
                          style: appStyle(12, kDark, FontWeight.w500),
                        ),
                      ),
                    ],
                  ),
                );
              }),
            ],

            SizedBox(height: 16.h),
            //Save Miles Button

            if (reController.selectedVehicleData != null) ...[
              if (reController.selectedVehicleData?['vehicleType'] == 'Truck' ||
                  (reController.selectedVehicleData?['vehicleType'] ==
                          'Trailer' &&
                      reController.selectedVehicleData?['companyName'] !=
                          'DRY VAN'))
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

                          if (reController
                                  .selectedVehicleData?['isAssignedToOther'] ==
                              true) {
                            showToastMessage(
                              "Vehicle Lent Out",
                              "This vehicle is currently assigned to another fleet under Fleet Sharing and miles cannot be logged.",
                              kRed,
                            );
                            return;
                          }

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

                          setState(() {
                            _isSavingMiles = true;
                          });

                          try {
                            final int enteredValue = parsedEnteredValue;
                            final vehicleId = reController.selectedVehicle!;
                            final vehicleNumber =
                                (reController.selectedVehicleData?[
                                            'vehicleNumber'] ??
                                        'Vehicle')
                                    .toString();
                            final companyName = (reController
                                        .selectedVehicleData?['companyName'] ??
                                    '')
                                .toString();
                            final vehicleType = (reController
                                        .selectedVehicleData?['vehicleType'] ??
                                    (isTruck ? 'Truck' : 'Trailer'))
                                .toString();

                            // Temporarily commented out DataServices query used for cloud function checks
                            // // Check if DataServices subcollection exists and is not empty
                            // final dataServicesSnapshot = await FirebaseFirestore
                            //     .instance
                            //     .collection("Users")
                            //     .doc(reController.effectiveUserId)
                            //     .collection("DataServices")
                            //     .where("vehicleId", isEqualTo: vehicleId)
                            //     .get();

                            // Fetch current reading (Miles/Hours) for the selected vehicle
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
                                    reController
                                        .selectedVehicleData?['currentMiles'] ??
                                    reController.selectedVehicleData?['miles'])
                                : (vehicleData['hoursReading'] ??
                                    vehicleData['hours'] ??
                                    vehicleData['prevHoursReadingValue'] ??
                                    reController
                                        .selectedVehicleData?['hoursReading'] ??
                                    reController.selectedVehicleData?['hours']);

                            final String cleanReadingStr = (rawReading ?? '0')
                                .toString()
                                .replaceAll(',', '')
                                .replaceAll(' ', '')
                                .trim();

                            final int currentReading =
                                int.tryParse(cleanReadingStr) ??
                                    double.tryParse(cleanReadingStr)?.toInt() ??
                                    0;

                            final data = {
                              "updatedAt": DateFormat('yyyy-MM-dd')
                                  .format(DateTime.now()),
                              isTruck
                                      ? "prevMilesValue"
                                      : "prevHoursReadingValue":
                                  currentReading.toString(),
                              isTruck ? "currentMiles" : "hoursReading":
                                  enteredValue.toString(),
                              isTruck ? "miles" : "hoursReading":
                                  enteredValue.toString(),
                              isTruck
                                  ? 'currentMilesArray'
                                  : 'hoursReadingArray': FieldValue.arrayUnion([
                                {
                                  isTruck ? "miles" : "hours": enteredValue,
                                  "date": DateTime.now().toIso8601String(),
                                }
                              ]),
                            };

                            // Get current user data to determine if we're a team member
                            final currentUserDoc = await FirebaseFirestore
                                .instance
                                .collection('Users')
                                .doc(reController.effectiveUserId)
                                .get();

                            final isTeamMember =
                                currentUserDoc.data()?['isTeamMember'] == true;
                            final ownerUid = isTeamMember
                                ? (currentUserDoc.data()?['createdBy'] ??
                                    reController.effectiveUserId)
                                : reController.effectiveUserId;

                            // Update owner's vehicle first
                            await FirebaseFirestore.instance
                                .collection("Users")
                                .doc(ownerUid)
                                .collection("Vehicles")
                                .doc(vehicleId)
                                .update(data);

                            // Query all team members under this owner
                            final teamMembersSnapshot = await FirebaseFirestore
                                .instance
                                .collection('Users')
                                .where('createdBy', isEqualTo: ownerUid)
                                .where('isTeamMember', isEqualTo: true)
                                .get();

                            // Save to all team members who have this vehicle
                            for (final doc in teamMembersSnapshot.docs) {
                              final teamMemberUid = doc.id;

                              final teamMemberVehicleDoc =
                                  await FirebaseFirestore.instance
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

                            // If current user is team member, also update their own vehicle
                            if (isTeamMember &&
                                reController.effectiveUserId != ownerUid) {
                              final currentUserVehicleDoc =
                                  await FirebaseFirestore.instance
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

                            // Temporarily commented out Cloud Function calls on miles/hours update
                            // // Call the appropriate cloud function to evaluate service intervals
                            // bool hasNotifications = false;
                            // bool isFirstTime = false;
                            // List<dynamic> serviceNotifications = [];
                            // String functionMessage = '';

                            // try {
                            //   final Map<String, dynamic> milesCallPayload = {
                            //     'userId': reController.currentUId,
                            //     'vehicleId': vehicleId,
                            //     'actionType': 'miles',
                            //     'source': kIsWeb
                            //         ? 'Web'
                            //         : (Platform.isAndroid ? 'Android' : 'iOS'),
                            //     'enteredMiles': isTruck ? enteredValue : null,
                            //     'previousMiles': isTruck ? currentReading : null,
                            //     'enteredHours': !isTruck ? enteredValue : null,
                            //     'previousHours': !isTruck ? currentReading : null,
                            //   };

                            //   if (dataServicesSnapshot.docs.isEmpty) {
                            //     final HttpsCallable callable =
                            //         FirebaseFunctions.instance.httpsCallable(
                            //             'checkAndNotifyUserForVehicleService');

                            //     final result =
                            //         await callable.call(milesCallPayload);

                            //     log('checkAndNotifyUserForVehicleService result: ${result.data}');
                            //     if (result.data is Map) {
                            //       final resMap = Map<String, dynamic>.from(
                            //           result.data as Map);
                            //       if (resMap.containsKey('hasNotifications')) {
                            //         hasNotifications =
                            //             resMap['hasNotifications'] == true;
                            //       } else if (resMap['message'] != null) {
                            //         final msg = resMap['message']
                            //             .toString()
                            //             .toLowerCase();
                            //         hasNotifications =
                            //             msg.contains('notifications sent to') ||
                            //                 msg.contains('service reminder') ||
                            //                 msg.contains('needs attention');
                            //       }
                            //       isFirstTime = resMap['isFirstTime'] == true;
                            //       if (resMap['serviceNotifications'] is List) {
                            //         serviceNotifications = List.from(
                            //             resMap['serviceNotifications']);
                            //       }
                            //       functionMessage =
                            //           resMap['message']?.toString() ?? '';
                            //     }
                            //   } else {
                            //     final HttpsCallable callable =
                            //         FirebaseFunctions.instance.httpsCallable(
                            //             'checkDataServicesAndNotify');

                            //     final result =
                            //         await callable.call(milesCallPayload);

                            //     log('checkDataServicesAndNotify result: ${result.data}');
                            //     if (result.data is Map) {
                            //       final resMap = Map<String, dynamic>.from(
                            //           result.data as Map);
                            //       if (resMap.containsKey('hasNotifications')) {
                            //         hasNotifications =
                            //             resMap['hasNotifications'] == true;
                            //       } else if (resMap['message'] != null) {
                            //         final msg = resMap['message']
                            //             .toString()
                            //             .toLowerCase();
                            //         hasNotifications =
                            //             msg.contains('notifications sent to') ||
                            //                 msg.contains('service reminder') ||
                            //                 msg.contains('needs attention');
                            //       }
                            //       isFirstTime = resMap['isFirstTime'] == true;
                            //       if (resMap['serviceNotifications'] is List) {
                            //         serviceNotifications = List.from(
                            //             resMap['serviceNotifications']);
                            //       }
                            //       functionMessage =
                            //           resMap['message']?.toString() ?? '';
                            //     }
                            //   }
                            // } catch (cfErr) {
                            //   debugPrint(
                            //       'Cloud Function execution note: $cfErr');
                            // }

                            // Update local vehicle data so old vehicles immediately reflect the updated reading
                            for (var v in reController.vehicles) {
                              if (v['id'] == vehicleId) {
                                if (isTruck) {
                                  v['currentMiles'] = enteredValue.toString();
                                  v['miles'] = enteredValue.toString();
                                  v['prevMilesValue'] =
                                      currentReading.toString();
                                } else {
                                  v['hoursReading'] = enteredValue.toString();
                                  v['hours'] = enteredValue.toString();
                                  v['prevHoursReadingValue'] =
                                      currentReading.toString();
                                }
                                break;
                              }
                            }

                            // Clear form fields
                            reController.todayMilesController.clear();
                            reController.hoursController.clear();

                            setState(() {
                              _isSavingMiles = false;
                              reController.selectedVehicle = null;
                              reController.selectedVehicleType = '';
                            });

                            // Temporarily commented out notification check dialog while cloud functions are disabled
                            // if (!hasNotifications) {
                            //   _showNoServiceDueDialog();
                            // } else {
                            //   showToastMessage(
                            //     "Success",
                            //     "${isTruck ? 'Miles' : 'Hours'} saved successfully",
                            //     kPrimary,
                            //   );
                            // }
                            showToastMessage(
                              "Success",
                              "${isTruck ? 'Miles' : 'Hours'} saved successfully",
                              kPrimary,
                            );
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
                        enabled: !isAssigned,
                        child: Text(
                          displayText,
                          style: appStyleUniverse(
                            14,
                            isAssigned ? kGray : kDark,
                            isAssigned ? FontWeight.w300 : FontWeight.normal,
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
                  List<String>? vehicleTypes = reController
                      .selectedVehicleData?['vehicleType']
                      .toString()
                      .toLowerCase()
                      .split('/');

                  List<String> packageTypes = List<String>.from(package['type'])
                      .map((t) => t.toLowerCase())
                      .toList(); // Convert package types to lowercase

                  return packageTypes.any((type) => vehicleTypes!
                      .contains(type)); // Check if any type matches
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
                "Trailer") ...[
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

            SizedBox(
              height: 40.h,
              child: TextField(
                controller: reController.invoiceAmountController,
                decoration: InputDecoration(
                  labelText: 'Invoice Amount (Optional)',
                  labelStyle: appStyleUniverse(14, kDark, FontWeight.normal),
                  border: OutlineInputBorder(),
                ),
                keyboardType:
                    const TextInputType.numberWithOptions(decimal: true),
              ),
            ),
            SizedBox(height: 10.h),
            SizedBox(
              height: 40.h,
              child: TextField(
                controller: reController.descriptionController,
                decoration: InputDecoration(
                  labelText: 'Description (Optional)',
                  labelStyle: appStyleUniverse(14, kDark, FontWeight.normal),
                  border: OutlineInputBorder(),
                ),
                keyboardType: TextInputType.text,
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

                // Filter Icon
                IconButton(
                  icon: Icon(Icons.filter_list, color: kPrimary),
                  onPressed: () {
                    // Show popup with options for filtering
                    showDialog(
                      context: context,
                      builder: (context) {
                        return AlertDialog(
                          title: Text('Filter Options'),
                          content: Column(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              ListTile(
                                title: Text('Search by Vehicle'),
                                onTap: () {
                                  // Handle search by vehicle

                                  setState(() {
                                    reController.showCombinedSearch = false;
                                    reController.showVehicleSearch = true;
                                    reController.showServiceSearch = false;
                                    reController.showDateSearch = false;
                                    reController.showInvoiceSearch = false;
                                    reController.filterService = '';
                                    reController.startDate = null;
                                    reController.endDate = null;
                                  });
                                  Navigator.of(context).pop();
                                },
                              ),
                              ListTile(
                                title: Text('Search by Service'),
                                onTap: () {
                                  setState(() {});
                                  // Handle search by service
                                  setState(() {
                                    reController.showCombinedSearch = false;
                                    reController.showVehicleSearch = false;
                                    reController.showServiceSearch = true;
                                    reController.showDateSearch = false;
                                    reController.showInvoiceSearch = false;
                                    reController.filterVehicle = '';
                                    reController.startDate = null;
                                    reController.endDate = null;
                                  });
                                  Navigator.of(context).pop();
                                },
                              ),
                              ListTile(
                                title: Text('Search by Date'),
                                onTap: () {
                                  setState(() {
                                    reController.showCombinedSearch = false;
                                    reController.showVehicleSearch = false;
                                    reController.showServiceSearch = false;
                                    reController.showDateSearch = true;
                                    reController.showInvoiceSearch = false;
                                    reController.filterVehicle = '';
                                    reController.filterService = '';
                                  });
                                  // Handle search by date
                                  Navigator.of(context).pop();
                                },
                              ),
                              ListTile(
                                  title: Text('Search by Invoice'),
                                  onTap: () {
                                    setState(() {
                                      reController.showCombinedSearch = false;
                                      reController.showVehicleSearch = false;
                                      reController.showServiceSearch = false;
                                      reController.showDateSearch = false;
                                      reController.showInvoiceSearch = true;
                                      reController.filterVehicle = '';
                                      reController.filterService = '';
                                      reController.startDate = null;
                                      reController.endDate = null;
                                    });
                                    Navigator.of(context).pop();
                                  }),
                              ListTile(
                                  title: Text('Search All'),
                                  onTap: () {
                                    setState(() {
                                      reController.showCombinedSearch = true;
                                      reController.showVehicleSearch = false;
                                      reController.showServiceSearch = false;
                                      reController.showDateSearch = false;
                                      reController.showInvoiceSearch = false;
                                      reController.filterVehicle = '';
                                      reController.filterService = '';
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
                              child: Text('Close'),
                            ),
                          ],
                        );
                      },
                    );
                  },
                ),
              ],
            ),
            SizedBox(height: 16.h),
            if (reController.showVehicleSearch ||
                reController.showCombinedSearch)
              DropdownButtonFormField<String>(
                isExpanded: true,
                hint: const Text('Select Vehicle'),
                items: (List<Map<String, dynamic>>.from(
                        reController.displayVehicles)
                      ..sort((a, b) => a['vehicleNumber']
                          .toString()
                          .toLowerCase()
                          .compareTo(
                              b['vehicleNumber'].toString().toLowerCase())))
                    .map((vehicle) {
                  // final String myCompany =
                  //     (vehicle['myCompany'] ?? '').toString().trim();
                  // final String displayText = myCompany.isNotEmpty
                  //     ? '${vehicle['vehicleNumber']} (${vehicle['companyName']}) ($myCompany)'
                  //     : '${vehicle['vehicleNumber']} (${vehicle['companyName']})';
                  final String displayText =
                      '${vehicle['vehicleNumber']} (${vehicle['companyName']})';
                  return DropdownMenuItem<String>(
                    value: vehicle['id'],
                    child: Text(
                      displayText,
                      style: appStyleUniverse(13, kDark, FontWeight.normal),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                    ),
                  );
                }).toList(),
                onChanged: (value) {
                  setState(() {
                    reController.selectedVehicle = value;
                    reController.selectedServices.clear();
                    reController.updateSelectedVehicleAndService();
                  });
                },
              ),
            SizedBox(height: 16.h),
            if (reController.showInvoiceSearch ||
                reController.showCombinedSearch)
              TextField(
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
            SizedBox(height: 16.h),
            if ((reController.showVehicleSearch ||
                    reController.showCombinedSearch) &&
                (reController.showServiceSearch || reController.showDateSearch))
              SizedBox(height: 16.h),
            if (reController.showServiceSearch ||
                reController.showCombinedSearch)
              DropdownButtonFormField<String>(
                decoration: InputDecoration(
                  labelText: 'Search by Service',
                  labelStyle: appStyleUniverse(14, kDark, FontWeight.normal),
                  border: OutlineInputBorder(
                    borderRadius: BorderRadius.circular(8),
                  ),
                  prefixIcon: Icon(Icons.build, color: kPrimary),
                ),
                items: reController.services.map((service) {
                  return DropdownMenuItem<String>(
                    value: service['sName'],
                    child: Text(
                      service['sName'],
                      style: appStyleUniverse(14, kDark, FontWeight.normal),
                    ),
                  );
                }).toList(),
                onChanged: (value) {
                  setState(() {
                    reController.filterService = value ?? '';
                  });
                },
                value: reController.filterService.isEmpty
                    ? null
                    : reController.filterService,
                hint: Text(
                  'Select Service',
                  style: appStyleUniverse(14, kDark, FontWeight.normal),
                ),
              ),
            SizedBox(height: 16.h),
            if ((reController.showServiceSearch ||
                    reController.showCombinedSearch) &&
                reController.showDateSearch)
              SizedBox(height: 16.h),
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
            CustomButton(
                text: "Clear",
                onPress: reController.resetFilters,
                color: kPrimary),
            SizedBox(height: 16.h),
          ],
        ),
      ),
    );
  }

  Widget _buildSummaryItem(String label, double amount) {
    return Column(
      children: [
        Text(
          label,
          style: appStyle(
            14,
            kDarkGray,
            FontWeight.w500,
          ),
        ),
        SizedBox(height: 4),
        Text(
          '\$${amount.toStringAsFixed(0)}',
          style: appStyle(
            12,
            kPrimary,
            FontWeight.bold,
          ),
        ),
      ],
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
    return GestureDetector(
      onTap: () => Get.to(() => const ProfileScreen(),
          transition: Transition.cupertino,
          duration: const Duration(milliseconds: 900)),
      child: CircleAvatar(
        radius: 19.r,
        backgroundColor: kPrimary,
        child: StreamBuilder<DocumentSnapshot>(
          stream: FirebaseFirestore.instance
              .collection('Users')
              .doc(currentUId)
              .snapshots(),
          builder:
              (BuildContext context, AsyncSnapshot<DocumentSnapshot> snapshot) {
            if (snapshot.hasError) {
              return Text('Error: ${snapshot.error}');
            }

            if (snapshot.connectionState == ConnectionState.waiting) {
              return const CircularProgressIndicator();
            }

            final data = snapshot.data!.data() as Map<String, dynamic>;
            final userPhoto = data['profilePicture'] ?? '';
            final userName = data['userName'] ?? '';

            if (userPhoto.isEmpty) {
              return Text(
                userName.isNotEmpty ? userName[0] : '',
                style: kIsWeb
                    ? TextStyle(color: kWhite)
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

  StreamBuilder<QuerySnapshot<Object?>> buildNotificationBadge(currentUId) {
    return StreamBuilder<QuerySnapshot>(
      stream: FirebaseFirestore.instance
          .collection('Users')
          .doc(currentUId)
          .collection('UserNotifications')
          .where('isRead', isEqualTo: false)
          .snapshots(),
      builder: (context, snapshot) {
        if (!snapshot.hasData) {
          return Container();
        }
        int unreadCount = snapshot.data!.docs.length;
        return unreadCount > 0
            ? Badge(
                backgroundColor: kSecondary,
                label: Text(unreadCount.toString(),
                    style: appStyle(12, kWhite, FontWeight.normal)),
                child: GestureDetector(
                  onTap: () => Get.to(() =>
                      CloudNotificationMessageCenter(currentUId: currentUId)),
                  child: CircleAvatar(
                      backgroundColor: kPrimary,
                      radius: 17.r,
                      child: Icon(Icons.notifications,
                          size: 25.sp, color: kWhite)),
                ),
              )
            : Badge(
                backgroundColor: kSecondary,
                label: Text(unreadCount.toString(),
                    style: appStyle(12, kWhite, FontWeight.normal)),
                child: GestureDetector(
                  onTap: () => Get.to(() =>
                      CloudNotificationMessageCenter(currentUId: currentUId)),
                  child: CircleAvatar(
                      backgroundColor: kPrimary,
                      radius: 17.r,
                      child: Icon(Icons.notifications,
                          size: 25.sp, color: kWhite)),
                ),
              );
      },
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
        width: 90.w,
        decoration: BoxDecoration(
            color: boxColor, borderRadius: BorderRadius.circular(10.r)),
        child: Row(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Icon(iconName, color: kWhite),
            Text(text, style: appStyleUniverse(14, kWhite, FontWeight.w500)),
          ],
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
