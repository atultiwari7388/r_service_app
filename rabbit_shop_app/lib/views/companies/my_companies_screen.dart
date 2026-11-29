import 'dart:developer';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:get/get.dart';
import '../../models/company_model.dart';
import '../../utils/app_styles.dart';
import '../../utils/constants.dart';
import '../../utils/show_toast_msg.dart';
import 'add_edit_company_screen.dart';

class MyCompaniesScreen extends StatefulWidget {
  const MyCompaniesScreen({Key? key}) : super(key: key);

  @override
  State<MyCompaniesScreen> createState() => _MyCompaniesScreenState();
}

class _MyCompaniesScreenState extends State<MyCompaniesScreen> {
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

  Future<void> _setAsDefault(CompanyModel company) async {
    if (_effectiveUid == null) return;
    if (!_isOwner) {
      showToastMessage(
          "Access Restricted", "Only workshop owners can change default company.", Colors.orange);
      return;
    }

    try {
      final companiesRef = FirebaseFirestore.instance
          .collection("Mechanics")
          .doc(_effectiveUid)
          .collection("myCompanies");

      final allDocs = await companiesRef.get();
      final batch = FirebaseFirestore.instance.batch();

      for (var d in allDocs.docs) {
        batch.update(d.reference, {'isDefault': d.id == company.id});
      }

      // Sync root profile
      final rootRef =
          FirebaseFirestore.instance.collection("Mechanics").doc(_effectiveUid);
      batch.update(rootRef, {
        'companyName': company.companyName,
        'country': company.country,
        'dot': company.dot,
        'mc': company.mc,
        'nsc': company.nsc,
        'cvor': company.cvor,
        'nir': company.nir,
        'cbsa': company.cbsa,
        'rfc': company.rfc,
        'ftp': company.ftp,
        'voln': company.voln,
        'abn': company.abn,
        'hva': company.hva,
      });

      await batch.commit();
      showToastMessage("Success", "${company.companyName} set as default company", kSecondary);
    } catch (e) {
      log("Error setting default company: $e");
      showToastMessage("Error", e.toString(), Colors.red);
    }
  }

  Future<void> _toggleActiveStatus(CompanyModel company, bool newValue) async {
    if (_effectiveUid == null) return;
    try {
      await FirebaseFirestore.instance
          .collection("Mechanics")
          .doc(_effectiveUid)
          .collection("myCompanies")
          .doc(company.id)
          .update({'isActive': newValue});

      showToastMessage(
        "Updated",
        "${company.companyName} marked as ${newValue ? 'Active' : 'Inactive'}",
        newValue ? kSecondary : Colors.grey,
      );
    } catch (e) {
      log("Error toggling company status: $e");
      showToastMessage("Error", e.toString(), Colors.red);
    }
  }

  Widget _buildAuthorityChip(String label, String value) {
    if (value.trim().isEmpty) return const SizedBox.shrink();
    return Container(
      margin: EdgeInsets.only(right: 6.w, bottom: 6.h),
      padding: EdgeInsets.symmetric(horizontal: 8.w, vertical: 4.h),
      decoration: BoxDecoration(
        color: kOffWhite,
        borderRadius: BorderRadius.circular(6.r),
        border: Border.all(color: Colors.grey.shade300),
      ),
      child: Text(
        "$label: $value",
        style: appStyle(11, kDark, FontWeight.w600),
      ),
    );
  }

  Widget _buildCompanyCard(CompanyModel company) {
    return Container(
      margin: EdgeInsets.only(bottom: 14.h),
      padding: EdgeInsets.all(14.w),
      decoration: BoxDecoration(
        color: kWhite,
        borderRadius: BorderRadius.circular(14.r),
        border: Border.all(
          color: company.isDefault ? kSecondary : Colors.grey.shade200,
          width: company.isDefault ? 1.5 : 1.0,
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
                  color: company.isDefault
                      ? kSecondary.withOpacity(0.12)
                      : kPrimary.withOpacity(0.1),
                  borderRadius: BorderRadius.circular(10.r),
                ),
                child: Icon(
                  Icons.apartment_rounded,
                  color: company.isDefault ? kSecondary : kPrimary,
                  size: 24.sp,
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
                            company.companyName,
                            style: appStyle(15, kDark, FontWeight.bold),
                          ),
                        ),
                        if (company.isDefault)
                          Container(
                            padding: EdgeInsets.symmetric(horizontal: 8.w, vertical: 3.h),
                            decoration: BoxDecoration(
                              color: kSecondary.withOpacity(0.15),
                              borderRadius: BorderRadius.circular(6.r),
                            ),
                            child: Row(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                Icon(Icons.check_circle, color: kSecondary, size: 12.sp),
                                SizedBox(width: 4.w),
                                Text(
                                  "DEFAULT",
                                  style: appStyle(10, kSecondary, FontWeight.bold),
                                ),
                              ],
                            ),
                          ),
                      ],
                    ),
                    SizedBox(height: 4.h),
                    Row(
                      children: [
                        Icon(Icons.place_outlined, size: 13.sp, color: kGray),
                        SizedBox(width: 4.w),
                        Expanded(
                          child: Text(
                            "${company.address}, ${company.city}, ${company.state} ${company.postalCode.isNotEmpty ? company.postalCode : ''}",
                            style: appStyle(12, kGray, FontWeight.normal),
                            maxLines: 2,
                            overflow: TextOverflow.ellipsis,
                          ),
                        ),
                      ],
                    ),
                    SizedBox(height: 2.h),
                    Text(
                      company.country,
                      style: appStyle(11, kDark, FontWeight.w500),
                    ),
                  ],
                ),
              ),
            ],
          ),

          // Authority / Compliance tags
          SizedBox(height: 10.h),
          Wrap(
            children: [
              _buildAuthorityChip("DOT", company.dot),
              _buildAuthorityChip("MC", company.mc),
              _buildAuthorityChip("NSC", company.nsc),
              _buildAuthorityChip("CVOR", company.cvor),
              _buildAuthorityChip("NIR", company.nir),
              _buildAuthorityChip("CBSA", company.cbsa),
              _buildAuthorityChip("RFC", company.rfc),
              _buildAuthorityChip("FTP", company.ftp),
              _buildAuthorityChip("VOLN", company.voln),
              _buildAuthorityChip("ABN", company.abn),
              _buildAuthorityChip("HVA", company.hva),
            ],
          ),

          const Divider(height: 16),

          // Actions Row
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              // Active toggle
              Row(
                children: [
                  Switch(
                    value: company.isActive,
                    activeColor: kSecondary,
                    onChanged: (val) => _toggleActiveStatus(company, val),
                  ),
                  Text(
                    company.isActive ? "Active" : "Inactive",
                    style: appStyle(
                      12,
                      company.isActive ? kSecondary : kGray,
                      FontWeight.w600,
                    ),
                  ),
                ],
              ),

              Row(
                children: [
                  if (!company.isDefault && _isOwner)
                    TextButton.icon(
                      style: TextButton.styleFrom(
                        foregroundColor: kSecondary,
                        padding: EdgeInsets.symmetric(horizontal: 10.w, vertical: 6.h),
                      ),
                      onPressed: () => _setAsDefault(company),
                      icon: Icon(Icons.star_outline_rounded, size: 16.sp),
                      label: Text(
                        "Set Default",
                        style: appStyle(12, kSecondary, FontWeight.bold),
                      ),
                    ),
                  if (_isOwner)
                    IconButton(
                      icon: Icon(Icons.edit_outlined, color: kDark, size: 20.sp),
                      tooltip: "Edit Company",
                      onPressed: () {
                        Get.to(() => AddEditCompanyScreen(company: company));
                      },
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
          title: Text("My Companies", style: appStyle(18, kDark, FontWeight.bold)),
        ),
        body: const Center(child: Text("Please login to view companies")),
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
        title: Text("My Companies", style: appStyle(18, kDark, FontWeight.bold)),
        actions: [
          if (_isOwner)
            IconButton(
              icon: Icon(Icons.add_circle_outline_rounded, color: kPrimary, size: 24.sp),
              tooltip: "Add Company",
              onPressed: () => Get.to(() => const AddEditCompanyScreen()),
            ),
        ],
      ),
      floatingActionButton: _isOwner
          ? FloatingActionButton.extended(
              backgroundColor: kPrimary,
              elevation: 3,
              icon: const Icon(Icons.add, color: kWhite),
              label: Text("Add Company", style: appStyle(14, kWhite, FontWeight.bold)),
              onPressed: () => Get.to(() => const AddEditCompanyScreen()),
            )
          : null,
      body: StreamBuilder<QuerySnapshot>(
        stream: FirebaseFirestore.instance
            .collection("Mechanics")
            .doc(_effectiveUid)
            .collection("myCompanies")
            .snapshots(),
        builder: (context, snapshot) {
          if (snapshot.connectionState == ConnectionState.waiting) {
            return const Center(child: CircularProgressIndicator(color: kPrimary));
          }

          if (snapshot.hasError) {
            return Center(
              child: Text(
                "Error loading companies: ${snapshot.error}",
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
                        Icons.apartment_rounded,
                        color: kPrimary,
                        size: 48.sp,
                      ),
                    ),
                    SizedBox(height: 16.h),
                    Text(
                      "No Companies Registered",
                      style: appStyle(16, kDark, FontWeight.bold),
                    ),
                    SizedBox(height: 8.h),
                    Text(
                      "Register your operating entities with US DOT, NSC, RFC, or ABN numbers to dispatch jobs and assign fleet vehicles.",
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
                        label: Text("Add First Company", style: appStyle(14, kWhite, FontWeight.bold)),
                        onPressed: () => Get.to(() => const AddEditCompanyScreen()),
                      ),
                  ],
                ),
              ),
            );
          }

          final companies = docs.map((d) => CompanyModel.fromFirestore(d)).toList();

          // Sort default first, then alphabetical
          companies.sort((a, b) {
            if (a.isDefault && !b.isDefault) return -1;
            if (!a.isDefault && b.isDefault) return 1;
            return a.companyName.toLowerCase().compareTo(b.companyName.toLowerCase());
          });

          return ListView.builder(
            padding: EdgeInsets.only(
              left: 14.w,
              right: 14.w,
              top: 14.h,
              bottom: 80.h,
            ),
            itemCount: companies.length,
            itemBuilder: (context, index) {
              return _buildCompanyCard(companies[index]);
            },
          );
        },
      ),
    );
  }
}
