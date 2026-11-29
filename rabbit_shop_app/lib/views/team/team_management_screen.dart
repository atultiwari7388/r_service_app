import 'dart:developer';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:get/get.dart';
import '../../models/team_member_model.dart';
import '../../models/vehicle_model.dart';
import '../../services/team_service.dart';
import '../../utils/app_styles.dart';
import '../../utils/constants.dart';
import '../../utils/show_toast_msg.dart';
import 'add_team_member_screen.dart';
import 'edit_team_member_screen.dart';

class TeamManagementScreen extends StatefulWidget {
  const TeamManagementScreen({Key? key}) : super(key: key);

  @override
  State<TeamManagementScreen> createState() => _TeamManagementScreenState();
}

class _TeamManagementScreenState extends State<TeamManagementScreen> {
  final FirebaseAuth _auth = FirebaseAuth.instance;
  Map<String, String> _vehicleNumberMap = {};

  @override
  void initState() {
    super.initState();
    _fetchVehicleMap();
  }

  Future<void> _fetchVehicleMap() async {
    final user = _auth.currentUser;
    if (user == null) return;

    try {
      final snap = await FirebaseFirestore.instance
          .collection("Mechanics")
          .doc(user.uid)
          .collection("Vehicles")
          .get();

      final map = <String, String>{};
      for (var d in snap.docs) {
        final data = d.data();
        map[d.id] = data['vehicleNumber'] ?? 'Vehicle';
      }
      if (mounted) setState(() => _vehicleNumberMap = map);
    } catch (e) {
      log("Error fetching vehicle map: $e");
    }
  }

  Future<void> _toggleMemberStatus(TeamMemberModel member, bool newValue) async {
    try {
      await FirebaseFirestore.instance
          .collection("Mechanics")
          .doc(member.uid)
          .update({
        'active': newValue,
        'isEnabled': newValue,
        'updated_at': FieldValue.serverTimestamp(),
      });

      showToastMessage(
        "Updated",
        "${member.userName} marked as ${newValue ? 'Active' : 'Inactive'}",
        newValue ? kSecondary : Colors.grey,
      );
    } catch (e) {
      log("Error toggling member status: $e");
      showToastMessage("Error", e.toString(), Colors.red);
    }
  }

  Future<void> _confirmDeleteMember(TeamMemberModel member) async {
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
              Text("Remove Member", style: appStyle(18, kDark, FontWeight.bold)),
            ],
          ),
          content: Text(
            "Are you sure you want to remove ${member.userName} from your workshop team? Any assigned fleet vehicles will automatically be released.",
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
              child: Text("Remove", style: appStyle(14, kWhite, FontWeight.w600)),
            ),
          ],
        );
      },
    );

    if (confirmed != true) return;

    try {
      final res = await TeamService.deleteMember(member.uid);
      if (res['success'] == true) {
        showToastMessage("Removed", "${member.userName} removed from team", kSecondary);
        _fetchVehicleMap();
      } else {
        showToastMessage("Error", res['message'] ?? "Failed to delete member", Colors.red);
      }
    } catch (e) {
      log("Error deleting member: $e");
      showToastMessage("Error", e.toString(), Colors.red);
    }
  }

  Widget _buildMemberCard(TeamMemberModel member) {
    return Container(
      margin: EdgeInsets.only(bottom: 14.h),
      padding: EdgeInsets.all(14.w),
      decoration: BoxDecoration(
        color: kWhite,
        borderRadius: BorderRadius.circular(14.r),
        border: Border.all(
          color: member.active ? Colors.grey.shade200 : Colors.grey.shade300,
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
              CircleAvatar(
                radius: 24.r,
                backgroundColor: kPrimary.withOpacity(0.12),
                child: Text(
                  member.userName.isNotEmpty
                      ? member.userName[0].toUpperCase()
                      : "T",
                  style: appStyle(18, kPrimary, FontWeight.bold),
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
                            member.userName,
                            style: appStyle(16, kDark, FontWeight.bold),
                          ),
                        ),
                        if (member.perHCharge > 0)
                          Container(
                            padding: EdgeInsets.symmetric(horizontal: 8.w, vertical: 3.h),
                            decoration: BoxDecoration(
                              color: kSecondary.withOpacity(0.12),
                              borderRadius: BorderRadius.circular(6.r),
                            ),
                            child: Text(
                              "\$${member.perHCharge.toStringAsFixed(0)}/hr",
                              style: appStyle(12, kSecondary, FontWeight.bold),
                            ),
                          ),
                      ],
                    ),
                    SizedBox(height: 3.h),
                    Row(
                      children: [
                        Icon(Icons.email_outlined, size: 12.sp, color: kGray),
                        SizedBox(width: 4.w),
                        Expanded(
                          child: Text(
                            member.email,
                            style: appStyle(12, kGray, FontWeight.normal),
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                          ),
                        ),
                      ],
                    ),
                    if (member.cellPhone.isNotEmpty) ...[
                      SizedBox(height: 2.h),
                      Row(
                        children: [
                          Icon(Icons.phone_outlined, size: 12.sp, color: kGray),
                          SizedBox(width: 4.w),
                          Text(
                            member.cellPhone,
                            style: appStyle(12, kDark, FontWeight.w500),
                          ),
                        ],
                      ),
                    ],
                    if (member.city.isNotEmpty || member.state.isNotEmpty) ...[
                      SizedBox(height: 2.h),
                      Row(
                        children: [
                          Icon(Icons.place_outlined, size: 12.sp, color: kGray),
                          SizedBox(width: 4.w),
                          Text(
                            "${member.city}, ${member.state}",
                            style: appStyle(11, kGray, FontWeight.normal),
                          ),
                        ],
                      ),
                    ],
                  ],
                ),
              ),
            ],
          ),

          SizedBox(height: 10.h),

          // Autonomous Acceptance Badge
          if (member.allowDirectJobAcceptance)
            Container(
              margin: EdgeInsets.only(bottom: 8.h),
              padding: EdgeInsets.symmetric(horizontal: 8.w, vertical: 4.h),
              decoration: BoxDecoration(
                color: kSecondary.withOpacity(0.1),
                borderRadius: BorderRadius.circular(6.r),
              ),
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Icon(Icons.flash_on_rounded, color: kSecondary, size: 14.sp),
                  SizedBox(width: 4.w),
                  Text(
                    "Autonomous Job Acceptance Enabled",
                    style: appStyle(11, kSecondary, FontWeight.bold),
                  ),
                ],
              ),
            ),

          // Assigned Vehicles Section
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Icon(Icons.local_shipping_outlined, size: 14.sp, color: kGray),
              SizedBox(width: 6.w),
              Expanded(
                child: member.assignedVehicles.isEmpty
                    ? Text(
                        "No fleet vehicles assigned",
                        style: appStyle(11, Colors.amber.shade900, FontWeight.w500),
                      )
                    : Wrap(
                        spacing: 6.w,
                        runSpacing: 4.h,
                        children: member.assignedVehicles.map((vId) {
                          final vNum = _vehicleNumberMap[vId] ?? "Unit #$vId";
                          return Container(
                            padding: EdgeInsets.symmetric(horizontal: 6.w, vertical: 2.h),
                            decoration: BoxDecoration(
                              color: kOffWhite,
                              borderRadius: BorderRadius.circular(4.r),
                              border: Border.all(color: Colors.grey.shade300),
                            ),
                            child: Text(
                              vNum,
                              style: appStyle(11, kDark, FontWeight.w600),
                            ),
                          );
                        }).toList(),
                      ),
              ),
            ],
          ),

          const Divider(height: 16),

          // Actions Row
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Row(
                children: [
                  Switch(
                    value: member.active,
                    activeColor: kSecondary,
                    onChanged: (val) => _toggleMemberStatus(member, val),
                  ),
                  Text(
                    member.active ? "Active" : "Inactive",
                    style: appStyle(
                      12,
                      member.active ? kSecondary : kGray,
                      FontWeight.w600,
                    ),
                  ),
                ],
              ),
              Row(
                children: [
                  IconButton(
                    icon: Icon(Icons.edit_outlined, color: kDark, size: 20.sp),
                    tooltip: "Edit Technician",
                    onPressed: () {
                      Get.to(() => EditTeamMemberScreen(member: member))?.then((_) {
                        _fetchVehicleMap();
                      });
                    },
                  ),
                  IconButton(
                    icon: Icon(Icons.delete_outline_rounded, color: kRed, size: 20.sp),
                    tooltip: "Remove Technician",
                    onPressed: () => _confirmDeleteMember(member),
                  ),
                ],
              ),
            ],
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final user = _auth.currentUser;

    if (user == null) {
      return Scaffold(
        appBar: AppBar(
          backgroundColor: kLightWhite,
          elevation: 0,
          leading: IconButton(
            icon: const Icon(Icons.arrow_back_ios_new, color: kDark, size: 20),
            onPressed: () => Get.back(),
          ),
          title: Text("Team Management", style: appStyle(18, kDark, FontWeight.bold)),
        ),
        body: const Center(child: Text("Please login to manage team")),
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
        title: Text("Team Management", style: appStyle(18, kDark, FontWeight.bold)),
        actions: [
          IconButton(
            icon: Icon(Icons.person_add_alt_1_rounded, color: kPrimary, size: 24.sp),
            tooltip: "Add Member",
            onPressed: () {
              Get.to(() => const AddTeamMemberScreen())?.then((_) => _fetchVehicleMap());
            },
          ),
        ],
      ),
      floatingActionButton: FloatingActionButton.extended(
        backgroundColor: kPrimary,
        elevation: 3,
        icon: const Icon(Icons.add, color: kWhite),
        label: Text("Add Technician", style: appStyle(14, kWhite, FontWeight.bold)),
        onPressed: () {
          Get.to(() => const AddTeamMemberScreen())?.then((_) => _fetchVehicleMap());
        },
      ),
      body: StreamBuilder<QuerySnapshot>(
        stream: FirebaseFirestore.instance
            .collection("Mechanics")
            .where("ownerId", isEqualTo: user.uid)
            .where("isTeamMember", isEqualTo: true)
            .snapshots(),
        builder: (context, snapshot) {
          if (snapshot.connectionState == ConnectionState.waiting) {
            return const Center(child: CircularProgressIndicator(color: kPrimary));
          }

          if (snapshot.hasError) {
            return Center(
              child: Text(
                "Error loading team: ${snapshot.error}",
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
                        Icons.group_outlined,
                        color: kPrimary,
                        size: 48.sp,
                      ),
                    ),
                    SizedBox(height: 16.h),
                    Text(
                      "No Team Members Added",
                      style: appStyle(16, kDark, FontWeight.bold),
                    ),
                    SizedBox(height: 8.h),
                    Text(
                      "Add technicians to your workshop, assign them fleet vehicles, and allow them to take road leads under your subscription.",
                      textAlign: TextAlign.center,
                      style: appStyle(13, kGray, FontWeight.normal),
                    ),
                    SizedBox(height: 20.h),
                    ElevatedButton.icon(
                      style: ElevatedButton.styleFrom(
                        backgroundColor: kPrimary,
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(10.r),
                        ),
                        padding: EdgeInsets.symmetric(horizontal: 20.w, vertical: 12.h),
                      ),
                      icon: const Icon(Icons.add, color: kWhite),
                      label: Text("Add First Technician", style: appStyle(14, kWhite, FontWeight.bold)),
                      onPressed: () {
                        Get.to(() => const AddTeamMemberScreen())?.then((_) => _fetchVehicleMap());
                      },
                    ),
                  ],
                ),
              ),
            );
          }

          final members = docs.map((d) => TeamMemberModel.fromFirestore(d)).toList();

          return ListView.builder(
            padding: EdgeInsets.only(
              left: 14.w,
              right: 14.w,
              top: 14.h,
              bottom: 80.h,
            ),
            itemCount: members.length,
            itemBuilder: (context, index) {
              return _buildMemberCard(members[index]);
            },
          );
        },
      ),
    );
  }
}
