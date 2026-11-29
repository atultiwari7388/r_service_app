import 'dart:developer';
import 'dart:io' show Platform;

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:get/get.dart';
import 'package:regal_shop_app/views/dashboard/widgets/upcoming_request_card.dart';
import 'package:url_launcher/url_launcher.dart';
import '../../services/calculate_distance.dart';
import '../../services/collection_references.dart';
import '../../services/job_actions_service.dart';
import '../../services/job_workflow.dart';
import '../../services/get_month_string.dart';
import '../../utils/app_styles.dart';
import '../../utils/constants.dart';
import '../../widgets/reusable_text.dart';

class UpcomingAndCompletedJobsScreen extends StatefulWidget {
  const UpcomingAndCompletedJobsScreen({super.key, required this.setTab});

  final Function? setTab;

  @override
  State<UpcomingAndCompletedJobsScreen> createState() =>
      _UpcomingAndCompletedJobsScreenState();
}

class _UpcomingAndCompletedJobsScreenState
    extends State<UpcomingAndCompletedJobsScreen>
    with SingleTickerProviderStateMixin {
  late TextEditingController searchController;
  // late Stream<QuerySnapshot> jobsStream;
  late Stream<List<QueryDocumentSnapshot<Map<String, dynamic>>>> jobsStream;
  bool isVendorActive = true;
  final GlobalKey<ScaffoldState> _scaffoldKey = GlobalKey<ScaffoldState>();
  late TabController _tabsController;

  void switchTab(int index) {
    _tabsController.animateTo(index);
  }

  @override
  void initState() {
    super.initState();
    searchController = TextEditingController();
    _tabsController = TabController(length: 2, vsync: this);
    jobsStream = FirebaseFirestore.instance
        .collection('jobs')
        .orderBy("orderDate", descending: true)
        .snapshots()
        .map((snapshot) {
      // Jobs this mechanic relates to: executing technician (team member or
      // self-assigned owner), supervising owner, or an owner's pending quote.
      // Losing bids drop out once the customer accepts another workshop.
      final filteredDocs = snapshot.docs.where((doc) {
        return jobRelation(doc.data(), currentUId).relation != JobRelation.none;
      }).toList();
      // Return the filtered list of documents
      return filteredDocs;
    });
  }

  @override
  Widget build(BuildContext context) {
    return DefaultTabController(
      length: 2,
      child: Scaffold(
        key: _scaffoldKey,
        appBar: AppBar(
          backgroundColor: kLightWhite,
          title: ReusableText(
            text: "Jobs",
            style: appStyle(20, kDark, FontWeight.normal),
          ),
        ),
        body: isVendorActive
            ? buildOrderStreamSection()
            : buildInactiveDriverScreen(),
      ),
    );
  }

  StreamBuilder<List<QueryDocumentSnapshot<Map<String, dynamic>>>>
      buildOrderStreamSection() {
    return StreamBuilder<List<QueryDocumentSnapshot<Map<String, dynamic>>>>(
      stream: jobsStream,
      builder: (BuildContext context,
          AsyncSnapshot<List<QueryDocumentSnapshot<Map<String, dynamic>>>>
              snapshot) {
        if (snapshot.connectionState == ConnectionState.waiting) {
          return const Center(child: CircularProgressIndicator());
        }
        if (snapshot.hasError) {
          return Text('Error: ${snapshot.error}');
        }
        if (!snapshot.hasData || snapshot.data!.isEmpty) {
          return Center(
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                const SizedBox(height: 20),
                ReusableText(
                  text: "No Jobs Found",
                  style: appStyle(20, kSecondary, FontWeight.bold),
                ),
              ],
            ),
          );
        }

        // Extract orders data from the snapshot
        List<Map<String, dynamic>> orders =
            snapshot.data!.map((doc) => doc.data()).toList();

        // Ongoing: dispatched work (status 2-4) or a quote still awaiting the driver
        List<Map<String, dynamic>> ongoingOrders = orders.where((order) {
          final rel = jobRelation(order, currentUId);
          final status = asInt(order['status']);
          if (rel.relation == JobRelation.bidder) {
            return status == JobStatus.open &&
                asInt(rel.offer?['status']) == JobStatus.quoted;
          }
          return isActiveExecutionStatus(status);
        }).toList();

        // Completed / cancelled, including withdrawn quotes
        List<Map<String, dynamic>> completedAndCancelOrders = orders.where((order) {
          final rel = jobRelation(order, currentUId);
          final status = asInt(order['status']);
          if (rel.relation == JobRelation.bidder) {
            return status == JobStatus.cancelled ||
                asInt(rel.offer?['status']) == JobStatus.cancelled;
          }
          return status == JobStatus.completed || status == JobStatus.cancelled;
        }).toList();

        return DefaultTabController(
          length: 2,
          child: Column(
            children: [
              TabBar(
                controller: _tabsController,
                labelColor: kSecondary,
                unselectedLabelColor: kGray,
                tabAlignment: TabAlignment.center,
                padding: EdgeInsets.zero,
                isScrollable: true,
                labelStyle: appStyle(16, kDark, FontWeight.normal),
                indicator: UnderlineTabIndicator(
                  borderSide: BorderSide(
                      width: 2.w, color: kPrimary), // Set your color here
                  insets: EdgeInsets.symmetric(horizontal: 20.w),
                ),
                tabs: const [
                  Tab(text: "Ongoing"),
                  Tab(text: "Completed/Cancelled"),
                ],
              ),
              Expanded(
                child: TabBarView(
                  controller: _tabsController,
                  children: [
                    _buildOrdersList(ongoingOrders, 1),
                    _buildOrdersList(completedAndCancelOrders, 2),
                  ],
                ),
              ),
            ],
          ),
        );
      },
    );
  }

  Widget buildInactiveDriverScreen() {
    return Padding(
      padding: EdgeInsets.all(28.sp),
      child: Center(
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            const Icon(
              Icons.warning,
              size: 100,
              color: kPrimary,
            ),
            const SizedBox(height: 20),
            ReusableText(
              text: "Please activate the online button.",
              style: appStyle(17, kSecondary, FontWeight.normal),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildOrdersList(List<Map<String, dynamic>> orders, int status) {
    // Get the search query from the text controller
    final searchQuery = searchController.text.toLowerCase();

    // Filter orders based on orderId containing the search query
    final filteredOrders = orders.where((order) {
      final orderId = order["orderId"].toLowerCase();
      return orderId.contains(searchQuery);
    }).toList();

    return SingleChildScrollView(
      child: Column(
        children: [
          //filter and search bar section
          Container(
            margin: const EdgeInsets.only(left: 10, right: 10),
            child: Row(
              children: [
                Expanded(child: buildTopSearchBar()),
                SizedBox(width: 5.w),
              ],
            ),
          ),

          ListView.builder(
            padding: EdgeInsets.symmetric(horizontal: 12.w, vertical: 10.h),
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            itemCount: filteredOrders.length,
            itemBuilder: (ctx, index) {
              final jobs = filteredOrders[index];
              final userPhoneNumber = jobs['userPhoneNumber'] ?? "N/A";
              final imagePath = jobs['userPhoto'] ?? "";
              final dId = jobs["userId"];
              final bool isImage = jobs["isImageSelected"] ?? false;
              final List<dynamic> images = jobs['images'] ?? [];
              final vehicleNumber = jobs['vehicleNumber'] ?? "N/A";

              String dateString = '';
              if (jobs['date'] is Timestamp) {
                DateTime dateTime = (jobs['date'] as Timestamp).toDate();
                dateString =
                    "${dateTime.day} ${getMonthName(dateTime.month)} ${dateTime.year}";
              }
              final payMode = jobs["payMode"].toString();
              final userLat = (jobs["userLat"] as num?)?.toDouble() ?? 0.0;
              final userLng = (jobs["userLong"] as num?)?.toDouble() ?? 0.0;

              // Retrieve mecLatitude and mecLongitude from mechanicsOffer array
              double mecLatitude = 0.0;
              double mecLongitude = 0.0;
              int mechanicStatus = 0;
              String arrivalCharges = "";
              String fixCharges = "";
              String perHourCharges = "";

              final mechanicsOffer =
                  jobs["mechanicsOffer"] as List<dynamic>? ?? [];

              // The offer that ties this mechanic to the job: the ACCEPTED offer
              // (executor / supervisor) or the owner's own pending quote.
              final relation = jobRelation(jobs, currentUId);
              final mechanic = relation.offer;
              final hasAcceptedOffer = mechanicsOffer.isNotEmpty &&
                  acceptedOfferIndex(jobs) >= 0;

              if (mechanic != null) {
                mecLatitude = asDouble(mechanic['latitude']);
                mecLongitude = asDouble(mechanic['longitude']);
                // Dispatched jobs follow the job status; quotes follow the offer
                mechanicStatus = relation.relation == JobRelation.bidder
                    ? asInt(mechanic["status"])
                    : asInt(jobs["status"]);
                arrivalCharges = mechanic["arrivalCharges"].toString();
                fixCharges = mechanic["fixPrice"].toString();
                perHourCharges = mechanic["perHourCharges"].toString();
              }

              // Print to check values
              print('User Latitude: $userLat, User Longitude: $userLng');
              print(
                  'Mechanic Latitude: $mecLatitude, Mechanic Longitude: $mecLongitude');

              double distance = calculateDistance(
                  userLat, userLng, mecLatitude, mecLongitude);
              print('Calculated Distance: $distance');

              if (distance < 1) {
                distance = 1;
              }

              // Accepted jobs are only shown to the executing / supervising side
              if (hasAcceptedOffer && relation.relation == JobRelation.bidder) {
                return SizedBox.shrink();
              }

              return UpcomingRequestCard(
                orderId: jobs["orderId"].toString(),
                userName: jobs["userName"],
                myCompany: jobs["myCompany"]?.toString() ?? "",
                vehicleName: vehicleNumber,
                address: jobs['userDeliveryAddress'] ?? "N/A",
                serviceName: jobs['selectedService'] ?? "N/A",
                jobId: jobs['orderId'] ?? "#Unknown",
                imagePath: imagePath.isEmpty
                    ? "https://firebasestorage.googleapis.com/v0/b/rabbit-service-d3d90.appspot.com/o/profile.png?alt=media&token=43b149e9-b4ee-458f-8271-5946b77ff658"
                    : imagePath,
                date: dateString,
                // buttonName: "Start ",
                buttonName: "Start Job",
                onButtonTap: _showStartDialog,
                onCancelBtnTap: () {
                  showDialog(
                    context: context,
                    builder: (context) {
                      return AlertDialog(
                        title: Text("Are you sure to cancel this job?"),
                        actions: [
                          TextButton(
                            onPressed: () {
                              // If "No" is pressed, close the dialog
                              Navigator.pop(context);
                            },
                            child: Text("No"),
                          ),
                          TextButton(
                            onPressed: () {
                              // If "Yes" is pressed, proceed to select the reason
                              Navigator.pop(context); // Close the first dialog
                              _showReasonDialog(
                                  jobs['orderId'], jobs["userId"]);
                            },
                            child: Text("Yes"),
                          ),
                        ],
                      );
                    },
                  );
                },
                onPhoneCallTap: () async {
                  final Uri launchUri = Uri(
                    scheme: 'tel',
                    path: userPhoneNumber,
                  );
                  await launchUrl(launchUri);
                },
                onDirectionTapButton: () async {
                  log("Direction button tapped");
                  if (userLat == 0.0 && userLng == 0.0) {
                    log("Invalid or missing destination coordinates: lat=$userLat, lng=$userLng");
                    return;
                  }

                  try {
                    if (Platform.isIOS) {
                      final Uri appleMapsUri = Uri.parse(
                          'https://maps.apple.com/?daddr=$userLat,$userLng&dirflg=d');
                      if (await canLaunchUrl(appleMapsUri)) {
                        await launchUrl(appleMapsUri,
                            mode: LaunchMode.externalApplication);
                      } else {
                        log('Could not launch Apple Maps');
                      }
                    } else {
                      final Uri googleMapsUri = Uri.parse(
                          'https://www.google.com/maps/dir/?api=1&destination=$userLat,$userLng');
                      if (await canLaunchUrl(googleMapsUri)) {
                        await launchUrl(googleMapsUri,
                            mode: LaunchMode.externalApplication);
                      } else {
                        print('Could not launch Google Maps');
                      }
                    }
                  } catch (e) {
                    log("Error launching navigation: $e");
                  }
                },
                currentStatus: mechanicStatus,
                companyNameAndVehicleName: "${vehicleNumber}",
                onCompletedButtonTap: () {},
                rating: jobs["mRating"].toString(),
                arrivalCharges: arrivalCharges,
                fixCharge: fixCharges,
                km: "${distance.toStringAsFixed(0)} miles",
                dId: dId.toString(),
                isImage: isImage,
                isPriceEnabled: jobs["fixPriceEnabled"] ?? false,
                images: images,
                payMode: payMode,
                reviewSubmitted: jobs["mReviewSubmitted"] ?? false,
                dateTime: jobs["orderDate"].toDate(),
                cancelationReason: jobs["cancelReason"].toString(),
                description: jobs["description"].toString(),
                perHourCharges: perHourCharges,
                orderDate: jobs['orderDate'] as Timestamp,
                jobData: jobs,
                viewerUid: currentUId,
              );
            },
          ),

          SizedBox(height: 80.h),
        ],
      ),
    );
  }

  void _showStartDialog() {
    Get.defaultDialog(
      title: "Start Job Confirmation ",
      middleText: "Wait for Driver Confirmation",
      confirm: ElevatedButton(
        onPressed: () {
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

  void _showReasonDialog(String orderId, String userId) async {
    // Fetch the reasons from Firestore first
    List<String> reasons = [];

    try {
      DocumentSnapshot doc = await FirebaseFirestore.instance
          .collection('metadata')
          .doc('mechanicJobCancelReasons')
          .get();

      if (doc.exists && doc.data() != null) {
        reasons = List<String>.from(doc['list']);
      }
    } catch (e) {
      print("Failed to fetch cancel reasons: $e");
      reasons = [
        'Driver Late',
        'Mis-Communication',
        'Language Problem',
        'Others'
      ]; // Fallback reasons in case of error
    }

    String? selectedReason;

    // Show the dialog with dynamic reasons
    showDialog(
      context: context,
      builder: (context) {
        return AlertDialog(
          title: Text("Select Reason:"),
          content: reasons.isNotEmpty
              ? Column(
                  mainAxisSize: MainAxisSize.min,
                  children: reasons.map((reason) {
                    return RadioListTile<String>(
                      title: Text(reason),
                      value: reason,
                      groupValue: selectedReason,
                      onChanged: (value) {
                        setState(() {
                          selectedReason = value!;
                        });
                        Navigator.pop(context); // Close the dialog
                        _updateJobStatus(orderId, userId,
                            selectedReason!); // Update the job status
                      },
                    );
                  }).toList(),
                )
              : Center(
                  child: Text("No reasons available"),
                ),
        );
      },
    );
  }

  void _updateJobStatus(String orderId, String userId, String reason) async {
    // Open request → withdraws only this workshop's quote (the driver's request
    // stays open for other workshops). Accepted job → owner cancels before payment.
    try {
      await JobActionsService.cancelOrWithdraw(orderId, currentUId, reason);
      Get.snackbar("Cancelled", "Reason: $reason",
          snackPosition: SnackPosition.BOTTOM,
          backgroundColor: Colors.green,
          colorText: Colors.white);
    } catch (error) {
      Get.snackbar("Error", error.toString(),
          snackPosition: SnackPosition.BOTTOM,
          backgroundColor: Colors.red,
          colorText: Colors.white);
    }
  }

  /**-------------------------- Build Top Search Bar ----------------------------------**/
  Widget buildTopSearchBar() {
    return Padding(
      padding: EdgeInsets.symmetric(horizontal: 5.0.w, vertical: 8.h),
      child: Container(
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(18.h),
          // border: Border.all(color: kPrimary.withOpacity(0.1)),
          boxShadow: const [
            BoxShadow(
              color: kLightWhite,
              spreadRadius: 0.2,
              blurRadius: 1,
              offset: Offset(0, 3),
            ),
          ],
        ),
        child: TextFormField(
          controller: searchController,
          onChanged: (value) {
            setState(() {});
          },
          decoration: InputDecoration(
            border: InputBorder.none,
            hintText: "Search by #RMS00001",
            prefixIcon: Icon(Icons.search, color: kPrimary.withOpacity(0.5)),
            prefixStyle:
                appStyle(14, kPrimary.withOpacity(0.1), FontWeight.w200),
          ),
        ),
      ),
    );
  }
}
