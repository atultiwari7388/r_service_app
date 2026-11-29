import 'dart:developer';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:get/get.dart';
import '../../models/vehicle_model.dart';
import '../../utils/app_styles.dart';
import '../../utils/constants.dart';
import '../../utils/show_toast_msg.dart';
import 'add_edit_vehicle_screen.dart';

class MyVehiclesScreen extends StatefulWidget {
  const MyVehiclesScreen({Key? key}) : super(key: key);

  @override
  State<MyVehiclesScreen> createState() => _MyVehiclesScreenState();
}

class _MyVehiclesScreenState extends State<MyVehiclesScreen> {
  final FirebaseAuth _auth = FirebaseAuth.instance;
  String? _effectiveUid;
  bool _isOwner = true;
  bool _isLoadingRole = true;

  @override
  void initState() {
    super.initState();
    _loadUserContext();
  }

  Future<void> _loadUserContext() async {
    final user = _auth.currentUser;
    if (user == null) {
      setState(() => _isLoadingRole = false);
      return;
    }

    try {
      final doc = await FirebaseFirestore.instance
          .collection("Mechanics")
          .doc(user.uid)
          .get();

      final data = doc.data() ?? {};
      final isMember = data['role'] == 'member' ||
          data['isTeamMember'] == true ||
          (data['ownerId'] != null && (data['ownerId'] as String).isNotEmpty);

      setState(() {
        _isOwner = !isMember;
        _effectiveUid =
            isMember && data['ownerId'] != null ? data['ownerId'] : user.uid;
        _isLoadingRole = false;
      });
    } catch (e) {
      log("Error loading user context: $e");
      setState(() {
        _effectiveUid = user.uid;
        _isLoadingRole = false;
      });
    }
  }

  Future<void> _toggleActiveStatus(VehicleModel vehicle, bool newValue) async {
    if (_effectiveUid == null) return;
    try {
      await FirebaseFirestore.instance
          .collection("Mechanics")
          .doc(_effectiveUid)
          .collection("Vehicles")
          .doc(vehicle.id)
          .update({'active': newValue});

      // If assigned to a team member, keep active state in sync
      if (vehicle.assignedTo != null && vehicle.assignedTo!.isNotEmpty) {
        try {
          await FirebaseFirestore.instance
              .collection("Mechanics")
              .doc(vehicle.assignedTo)
              .collection("Vehicles")
              .doc(vehicle.id)
              .update({'active': newValue});
        } catch (_) {}
      }

      showToastMessage(
        "Updated",
        "${vehicle.vehicleNumber} marked as ${newValue ? 'Active' : 'Inactive'}",
        newValue ? kSecondary : Colors.grey,
      );
    } catch (e) {
      log("Error toggling vehicle status: $e");
      showToastMessage("Error", e.toString(), Colors.red);
    }
  }

  Future<void> _confirmDeleteVehicle(VehicleModel vehicle) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) {
        return AlertDialog(
          backgroundColor: kLightWhite,
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16.r)),
          title: Row(
            children: [
              Container(
                padding: EdgeInsets.all(8.w),
                decoration: BoxDecoration(
                  color: kPrimary.withOpacity(0.1),
                  shape: BoxShape.circle,
                ),
                child: Icon(Icons.delete_outline_rounded, color: kPrimary, size: 22.sp),
              ),
              SizedBox(width: 10.w),
              Text("Delete Vehicle", style: appStyle(18, kDark, FontWeight.bold)),
            ],
          ),
          content: Text(
            "Are you sure you want to remove ${vehicle.vehicleNumber} from your fleet? Any active technician assignment will be cleared.",
            style: appStyle(13, kDark, FontWeight.normal),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(context, false),
              child: Text("Cancel", style: appStyle(14, kGray, FontWeight.w600)),
            ),
            ElevatedButton(
              style: ElevatedButton.styleFrom(
                backgroundColor: kPrimary,
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8.r)),
                elevation: 0,
              ),
              onPressed: () => Navigator.pop(context, true),
              child: Text("Delete", style: appStyle(14, kWhite, FontWeight.w600)),
            ),
          ],
        );
      },
    );

    if (confirmed != true || _effectiveUid == null) return;

    try {
      // 1. Delete from owner fleet
      await FirebaseFirestore.instance
          .collection("Mechanics")
          .doc(_effectiveUid)
          .collection("Vehicles")
          .doc(vehicle.id)
          .delete();

      // 2. If assigned to member, remove from member's Vehicles subcollection
      if (vehicle.assignedTo != null && vehicle.assignedTo!.isNotEmpty) {
        try {
          await FirebaseFirestore.instance
              .collection("Mechanics")
              .doc(vehicle.assignedTo)
              .collection("Vehicles")
              .doc(vehicle.id)
              .delete();
        } catch (_) {}
      }

      showToastMessage("Deleted", "${vehicle.vehicleNumber} removed from fleet", kSecondary);
    } catch (e) {
      log("Error deleting vehicle: $e");
      showToastMessage("Error", e.toString(), Colors.red);
    }
  }

  Widget _buildVehicleCard(VehicleModel vehicle) {
    final hasAssignment =
        vehicle.assignedTo != null && vehicle.assignedTo!.isNotEmpty;

    return Container(
      margin: EdgeInsets.only(bottom: 14.h),
      padding: EdgeInsets.all(14.w),
      decoration: BoxDecoration(
        color: kWhite,
        borderRadius: BorderRadius.circular(14.r),
        border: Border.all(
          color: vehicle.active ? Colors.grey.shade200 : Colors.grey.shade300,
          width: 1.0,
        ),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withOpacity(0.04),
            blurRadius: 6,
            offset: const Offset(0, 2),
          ),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          // Header Row
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Container(
                padding: EdgeInsets.all(10.w),
                decoration: BoxDecoration(
                  color: vehicle.active
                      ? kSecondary.withOpacity(0.12)
                      : Colors.grey.shade200,
                  borderRadius: BorderRadius.circular(10.r),
                ),
                child: Icon(
                  Icons.local_shipping_rounded,
                  color: vehicle.active ? kSecondary : kGray,
                  size: 26.sp,
                ),
              ),
              SizedBox(width: 12.w),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Expanded(
                          child: Text(
                            vehicle.vehicleNumber,
                            style: appStyle(16, kDark, FontWeight.bold),
                          ),
                        ),
                        Container(
                          padding: EdgeInsets.symmetric(horizontal: 8.w, vertical: 3.h),
                          decoration: BoxDecoration(
                            color: kOffWhite,
                            borderRadius: BorderRadius.circular(6.r),
                            border: Border.all(color: Colors.grey.shade300),
                          ),
                          child: Text(
                            vehicle.vehicleType,
                            style: appStyle(11, kDark, FontWeight.w600),
                          ),
                        ),
                      ],
                    ),
                    if (vehicle.companyName.isNotEmpty) ...[
                      SizedBox(height: 3.h),
                      Row(
                        children: [
                          Icon(Icons.apartment_rounded, size: 13.sp, color: kGray),
                          SizedBox(width: 4.w),
                          Expanded(
                            child: Text(
                              vehicle.companyName,
                              style: appStyle(12, kGray, FontWeight.normal),
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                            ),
                          ),
                        ],
                      ),
                    ],
                    if (vehicle.engineName.isNotEmpty) ...[
                      SizedBox(height: 2.h),
                      Text(
                        vehicle.engineName,
                        style: appStyle(12, kDark, FontWeight.w500),
                      ),
                    ],
                  ],
                ),
              ),
            ],
          ),

          SizedBox(height: 12.h),

          // Specs Badges Row
          Wrap(
            spacing: 8.w,
            runSpacing: 6.h,
            children: [
              if (vehicle.year.isNotEmpty)
                _buildSpecChip(Icons.calendar_today_outlined, "Year: ${vehicle.year}"),
              if (vehicle.licensePlate.isNotEmpty)
                _buildSpecChip(Icons.badge_outlined, "Plate: ${vehicle.licensePlate}"),
              if (vehicle.currentReading.isNotEmpty)
                _buildSpecChip(Icons.speed_rounded, "${vehicle.currentReading}"),
              if (vehicle.vin.isNotEmpty)
                _buildSpecChip(Icons.fingerprint_rounded, "VIN: ${vehicle.vin}"),
            ],
          ),

          SizedBox(height: 10.h),

          // Assigned Technician Pill
          Container(
            padding: EdgeInsets.symmetric(horizontal: 10.w, vertical: 6.h),
            decoration: BoxDecoration(
              color: hasAssignment
                  ? kSecondary.withOpacity(0.1)
                  : Colors.amber.shade50,
              borderRadius: BorderRadius.circular(8.r),
              border: Border.all(
                color: hasAssignment
                    ? kSecondary.withOpacity(0.3)
                    : Colors.amber.shade200,
              ),
            ),
            child: Row(
              children: [
                Icon(
                  hasAssignment ? Icons.person_rounded : Icons.person_off_outlined,
                  size: 16.sp,
                  color: hasAssignment ? kSecondary : Colors.amber.shade800,
                ),
                SizedBox(width: 6.w),
                Expanded(
                  child: Text(
                    hasAssignment
                        ? "Assigned to: ${vehicle.assignedMemberName ?? 'Technician'}"
                        : "Unassigned (Available for Team)",
                    style: appStyle(
                      12,
                      hasAssignment ? kSecondary : Colors.amber.shade900,
                      FontWeight.w600,
                    ),
                  ),
                ),
              ],
            ),
          ),

          const Divider(height: 18),

          // Actions Row
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Row(
                children: [
                  Switch(
                    value: vehicle.active,
                    activeColor: kSecondary,
                    onChanged: (val) => _toggleActiveStatus(vehicle, val),
                  ),
                  Text(
                    vehicle.active ? "Available" : "Maintenance / Inactive",
                    style: appStyle(
                      12,
                      vehicle.active ? kSecondary : kGray,
                      FontWeight.w600,
                    ),
                  ),
                ],
              ),
              Row(
                children: [
                  if (_isOwner)
                    IconButton(
                      icon: Icon(Icons.edit_outlined, color: kDark, size: 20.sp),
                      tooltip: "Edit Vehicle",
                      onPressed: () {
                        Get.to(() => AddEditVehicleScreen(vehicle: vehicle));
                      },
                    ),
                  if (_isOwner)
                    IconButton(
                      icon: Icon(Icons.delete_outline_rounded, color: kRed, size: 20.sp),
                      tooltip: "Delete Vehicle",
                      onPressed: () => _confirmDeleteVehicle(vehicle),
                    ),
                ],
              ),
            ],
          ),
        ],
      ),
    );
  }

  Widget _buildSpecChip(IconData icon, String text) {
    return Container(
      padding: EdgeInsets.symmetric(horizontal: 8.w, vertical: 4.h),
      decoration: BoxDecoration(
        color: kOffWhite,
        borderRadius: BorderRadius.circular(6.r),
        border: Border.all(color: Colors.grey.shade300),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, size: 12.sp, color: kGray),
          SizedBox(width: 4.w),
          Text(text, style: appStyle(11, kDark, FontWeight.w500)),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    if (_isLoadingRole) {
      return const Scaffold(
        body: Center(child: CircularProgressIndicator(color: kPrimary)),
      );
    }

    if (_effectiveUid == null) {
      return Scaffold(
        appBar: AppBar(
          backgroundColor: kLightWhite,
          elevation: 0,
          leading: IconButton(
            icon: const Icon(Icons.arrow_back_ios_new, color: kDark, size: 20),
            onPressed: () => Get.back(),
          ),
          title: Text("My Vehicles", style: appStyle(18, kDark, FontWeight.bold)),
        ),
        body: const Center(child: Text("Please login to view vehicles")),
      );
    }

    return Scaffold(
      backgroundColor: kOffWhite,
      appBar: AppBar(
        backgroundColor: kLightWhite,
        elevation: 0,
        leading: IconButton(
          icon: const Icon(Icons.arrow_back_ios_new, color: kDark, size: 20),
          onPressed: () => Get.back(),
        ),
        title: Text("My Vehicles", style: appStyle(18, kDark, FontWeight.bold)),
        actions: [
          if (_isOwner)
            IconButton(
              icon: Icon(Icons.add_circle_outline_rounded, color: kPrimary, size: 24.sp),
              tooltip: "Add Vehicle",
              onPressed: () => Get.to(() => const AddEditVehicleScreen()),
            ),
        ],
      ),
      floatingActionButton: _isOwner
          ? FloatingActionButton.extended(
              backgroundColor: kPrimary,
              elevation: 3,
              icon: const Icon(Icons.add, color: kWhite),
              label: Text("Add Vehicle", style: appStyle(14, kWhite, FontWeight.bold)),
              onPressed: () => Get.to(() => const AddEditVehicleScreen()),
            )
          : null,
      body: StreamBuilder<QuerySnapshot>(
        stream: FirebaseFirestore.instance
            .collection("Mechanics")
            .doc(_effectiveUid)
            .collection("Vehicles")
            .snapshots(),
        builder: (context, snapshot) {
          if (snapshot.connectionState == ConnectionState.waiting) {
            return const Center(child: CircularProgressIndicator(color: kPrimary));
          }

          if (snapshot.hasError) {
            return Center(
              child: Text(
                "Error loading vehicles: ${snapshot.error}",
                style: appStyle(14, Colors.red, FontWeight.normal),
              ),
            );
          }

          final docs = snapshot.data?.docs ?? [];

          if (docs.isEmpty) {
            return Center(
              child: Padding(
                padding: EdgeInsets.symmetric(horizontal: 24.w),
                child: Column(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    Container(
                      padding: EdgeInsets.all(20.w),
                      decoration: BoxDecoration(
                        color: kPrimary.withOpacity(0.08),
                        shape: BoxShape.circle,
                      ),
                      child: Icon(
                        Icons.local_shipping_rounded,
                        color: kPrimary,
                        size: 48.sp,
                      ),
                    ),
                    SizedBox(height: 16.h),
                    Text(
                      "No Vehicles in Fleet",
                      style: appStyle(16, kDark, FontWeight.bold),
                    ),
                    SizedBox(height: 8.h),
                    Text(
                      "Add your service trucks, vans, trailers, and wreckers to dispatch roadside repairs and assign them to workshop technicians.",
                      textAlign: TextAlign.center,
                      style: appStyle(13, kGray, FontWeight.normal),
                    ),
                    SizedBox(height: 20.h),
                    if (_isOwner)
                      ElevatedButton.icon(
                        style: ElevatedButton.styleFrom(
                          backgroundColor: kPrimary,
                          shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(10.r),
                          ),
                          padding: EdgeInsets.symmetric(horizontal: 20.w, vertical: 12.h),
                        ),
                        icon: const Icon(Icons.add, color: kWhite),
                        label: Text("Add First Vehicle", style: appStyle(14, kWhite, FontWeight.bold)),
                        onPressed: () => Get.to(() => const AddEditVehicleScreen()),
                      ),
                  ],
                ),
              ),
            );
          }

          final vehicles = docs.map((d) => VehicleModel.fromFirestore(d)).toList();

          return ListView.builder(
            padding: EdgeInsets.only(
              left: 14.w,
              right: 14.w,
              top: 14.h,
              bottom: 80.h,
            ),
            itemCount: vehicles.length,
            itemBuilder: (context, index) {
              return _buildVehicleCard(vehicles[index]);
            },
          );
        },
      ),
    );
  }
}
