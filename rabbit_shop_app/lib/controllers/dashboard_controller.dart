import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:get/get.dart';
import 'dart:developer';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:location/location.dart' as loc;
import 'package:location/location.dart';
import '../../services/collection_references.dart';
import '../../services/latlng_converter.dart';
import '../../services/push_notification.dart';
import 'package:regal_shop_app/services/job_workflow.dart';
import '../../utils/app_styles.dart';
import '../../utils/constants.dart';
import '../views/membership/membership_plans_screen.dart';

class DashboardController extends GetxController {
  bool online = false;
  bool isSubscribed = false;
  String appbarTitle = "";
  int totalJobs = 0;
  int ongoingJobs = 0;
  double mecLat = 0.0;
  double mecLng = 0.0;
  LocationData? currentLocation;
  String selectedSortOption = "Sort";
  String userName = "";
  String phoneNumber = "";
  String userPhoto = "";
  num perHourCharges = 0;
  num nearbyDistance = 0;
  Map<String, bool> languages = {};
  List<String> selectedLanguages = [];

// Remove or comment out the fetchNearByDistance method
  Future<List<num>> fetchNearByDistance() async {
    try {
      // Fetch all documents in the 'jobs' collection
      QuerySnapshot<Map<String, dynamic>> snapshot =
          await FirebaseFirestore.instance.collection('jobs').get();

      List<num> nearbyDistances = [];

      // Loop through each document and extract the 'nearByDistance' field
      for (var doc in snapshot.docs) {
        if (doc.exists) {
          nearbyDistance = doc.data()['nearByDistance'] ?? 0;
          nearbyDistances.add(nearbyDistance);

          // Log the nearbyDistance for each job
          log('Job ID: ${doc.id} - Nearby Distance: $nearbyDistance km');
        }
      }
      update();

      return nearbyDistances;
    } catch (e) {
      log('Error fetching nearbyDistances from jobs collection: $e');
      return [];
    }
  }

  Future<void> fetchLanguagesFromDatabase() async {
    // Fetch the document from Firestore
    DocumentSnapshot doc = await FirebaseFirestore.instance
        .collection('Mechanics')
        .doc(currentUId) // replace with the actual mechanic's ID
        .get();

    if (doc.exists) {
      // Ensure the data is a Map and cast it properly
      Map<String, dynamic> data = doc.data() as Map<String, dynamic>;

      // Extract the 'languages' field and cast it as Map<String, bool>
      Map<String, bool> languagesData =
          Map<String, bool>.from(data['languages']);

      // Update the state with the languages data

      languages = languagesData;
      selectedLanguages = languages.entries
          .where((entry) => entry.value) // Filter entries where value is true
          .map((entry) =>
              entry.key) // Map those entries to their keys (language names)
          .toList();
      print(selectedLanguages);
      update();
    }
  }

  void fetchJobData() {
    try {
      // Listen to real-time changes in the 'jobs' collection
      FirebaseFirestore.instance
          .collection('jobs')
          .snapshots()
          .listen((jobSnapshot) {
        // Retrieve all job documents
        var allJobs = jobSnapshot.docs;

        // Completed: signed-off jobs this mechanic executed or supervised
        totalJobs = allJobs.where((job) {
          final data = job.data();
          final rel = jobRelation(data, currentUId).relation;
          return (rel == JobRelation.executor || rel == JobRelation.supervisor) &&
              asInt(data['status']) == JobStatus.completed;
        }).length;

        // Ongoing: dispatched work (2-4) or the owner's quote awaiting the driver
        ongoingJobs = allJobs.where((job) {
          final data = job.data();
          final rel = jobRelation(data, currentUId);
          final status = asInt(data['status']);
          if (rel.relation == JobRelation.bidder) {
            return status == JobStatus.open &&
                asInt(rel.offer?['status']) == JobStatus.quoted;
          }
          return rel.relation != JobRelation.none && isActiveExecutionStatus(status);
        }).length;

        // Update the UI
        update();
      });
    } catch (e) {
      print('Error fetching job data: $e');
    }
  }

  void fetchOnlineStatus() async {
    try {
      DocumentSnapshot snapshot = await FirebaseFirestore.instance
          .collection('Mechanics')
          .doc(currentUId)
          .get();

      if (snapshot.exists) {
        final data = snapshot.data() as Map<String, dynamic>? ?? {};
        final role = data['role'] ?? 'Owner';
        final isMember = role == 'member' || data['isTeamMember'] == true;
        isSubscribed = data['isSubscriptionPurchase'] == true || isMember;

        if (!isSubscribed) {
          online = false;
          saveUserStatus(false);
        } else {
          online = data['active'] ?? false;
        }
        update();
      }
    } catch (e) {
      log("Error fetching online status: $e");
    }
  }

  void fetchUserCurrentLocationAndUpdateToFirebase() async {
    loc.Location location = loc.Location();
    bool serviceEnabled;
    PermissionStatus permissionGranted;

    // Check if location services are enabled
    serviceEnabled = await location.serviceEnabled();
    if (!serviceEnabled) {
      // showToastMessage(
      //     "Location Error", "Please enable location Services", kRed);
      serviceEnabled = await location.requestService();
      if (!serviceEnabled) {
        return;
      }
    }

    // Check if location permissions are granted
    permissionGranted = await location.hasPermission();
    if (permissionGranted == loc.PermissionStatus.denied) {
      await loc.Location().requestPermission();
      permissionGranted = await location.hasPermission();
      permissionGranted = await location.requestPermission();
      if (permissionGranted != loc.PermissionStatus.granted) {
        return;
      }
    }

    // Get the current location
    loc.LocationData locationData = await location.getLocation();

    // Get the address from latitude and longitude
    String address = await getAddressFromLtLng(
        "LatLng(${locationData.latitude}, ${locationData.longitude})");
    print(address);

    // Update the app bar with the current address

    appbarTitle = address;
    mecLat = locationData.latitude!;
    mecLng = locationData.longitude!;
    log(appbarTitle);
    log(locationData.latitude.toString());
    log(locationData.longitude.toString());
    // Update the Firestore document with the current location
    saveUserLocation(
        locationData.latitude!, locationData.longitude!, appbarTitle);
    saveUserStatus(online);
    update();
  }

  void saveUserLocation(double latitude, double longitude, String userAddress) {
    FirebaseFirestore.instance.collection('Mechanics').doc(currentUId).update({
      'address': userAddress,
      "location": {
        'latitude': latitude,
        'longitude': longitude,
      }
    });
  }

  // Toggle active status with subscription gate
  void toggleActive(bool value, [BuildContext? context]) {
    if (value && !isSubscribed) {
      online = false;
      saveUserStatus(false);
      update();
      if (context != null) {
        showSubscriptionRequiredDialog(context);
      } else {
        Get.dialog(_buildSubscriptionDialog());
      }
      return;
    }

    online = value;
    saveUserStatus(value);
    update();
  }

  void showSubscriptionRequiredDialog(BuildContext context) {
    showDialog(
      context: context,
      builder: (context) => _buildSubscriptionDialog(),
    );
  }

  Widget _buildSubscriptionDialog() {
    return AlertDialog(
      backgroundColor: kLightWhite,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16.r)),
      title: Row(
        children: [
          Container(
            padding: EdgeInsets.all(8.w),
            decoration: BoxDecoration(
              color: kPrimary.withOpacity(0.12),
              shape: BoxShape.circle,
            ),
            child: Icon(Icons.lock_rounded, color: kPrimary, size: 22.sp),
          ),
          SizedBox(width: 10.w),
          Expanded(
            child: Text(
              "Subscription Required",
              style: appStyle(17, kDark, FontWeight.bold),
            ),
          ),
        ],
      ),
      content: Text(
        "You must have an active workshop subscription to go online, accept highway repair requests, and dispatch fleet units.",
        style: appStyle(13, kDark, FontWeight.normal),
      ),
      actions: [
        TextButton(
          onPressed: () => Get.back(),
          child: Text("Not Now", style: appStyle(13, kGray, FontWeight.w600)),
        ),
        ElevatedButton(
          style: ElevatedButton.styleFrom(
            backgroundColor: kPrimary,
            elevation: 0,
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8.r)),
          ),
          onPressed: () {
            Get.back();
            Get.to(() => const MembershipPlansScreen());
          },
          child: Text("View Plans", style: appStyle(13, kWhite, FontWeight.bold)),
        ),
      ],
    );
  }

  // Save active status in Firestore
  void saveUserStatus(bool active) {
    FirebaseFirestore.instance.collection('Mechanics').doc(currentUId).update({
      'active': active,
    });
  }

  void syncFCMToken() async {
    try {
      final token = await PushNotification.getDeviceToken();
      if (token != null && token.isNotEmpty && currentUId.isNotEmpty) {
        await FirebaseFirestore.instance.collection('Mechanics').doc(currentUId).update({
          'fcmToken': token,
        });
        print("🔥 Synced Mechanic FCM Token in Dashboard: $token");
      }
    } catch (e) {
      print("Error syncing FCM token: $e");
    }
  }

  @override
  void onInit() {
    super.onInit();
    syncFCMToken();
    fetchOnlineStatus();
    fetchUserCurrentLocationAndUpdateToFirebase();
    fetchJobData();
    fetchLanguagesFromDatabase();
    fetchNearByDistance();
  }
}
