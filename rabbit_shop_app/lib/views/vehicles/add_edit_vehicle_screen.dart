import 'dart:developer';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:get/get.dart';
import '../../models/company_model.dart';
import '../../models/vehicle_model.dart';
import '../../utils/app_styles.dart';
import '../../utils/constants.dart';
import '../../utils/show_toast_msg.dart';
import '../../widgets/custom_button.dart';

class AddEditVehicleScreen extends StatefulWidget {
  final VehicleModel? vehicle;

  const AddEditVehicleScreen({Key? key, this.vehicle}) : super(key: key);

  @override
  State<AddEditVehicleScreen> createState() => _AddEditVehicleScreenState();
}

class _AddEditVehicleScreenState extends State<AddEditVehicleScreen> {
  final _formKey = GlobalKey<FormState>();

  late TextEditingController _numberController;
  late TextEditingController _engineController;
  late TextEditingController _vinController;
  late TextEditingController _plateController;
  late TextEditingController _yearController;
  late TextEditingController _readingController;

  String _selectedType = "Service Truck";
  final List<String> _vehicleTypes = [
    "Service Truck",
    "Heavy Duty Truck",
    "Medium Duty Truck",
    "Van",
    "Pickup Truck",
    "Tow Truck / Wrecker",
    "Trailer",
    "Flatbed",
    "Other",
  ];

  List<CompanyModel> _availableCompanies = [];
  String? _selectedCompanyId;
  String _selectedCompanyName = "";
  bool _loadingCompanies = true;

  bool _active = true;
  bool _isSaving = false;

  @override
  void initState() {
    super.initState();
    final v = widget.vehicle;

    _numberController = TextEditingController(text: v?.vehicleNumber ?? '');
    _engineController = TextEditingController(text: v?.engineName ?? '');
    _vinController = TextEditingController(text: v?.vin ?? '');
    _plateController = TextEditingController(text: v?.licensePlate ?? '');
    _yearController = TextEditingController(text: v?.year ?? '');
    _readingController = TextEditingController(text: v?.currentReading ?? '');

    if (v != null) {
      if (_vehicleTypes.contains(v.vehicleType)) {
        _selectedType = v.vehicleType;
      }
      _selectedCompanyId = v.mycomId;
      _selectedCompanyName = v.companyName;
      _active = v.active;
    }

    _fetchCompanies();
  }

  @override
  void dispose() {
    _numberController.dispose();
    _engineController.dispose();
    _vinController.dispose();
    _plateController.dispose();
    _yearController.dispose();
    _readingController.dispose();
    super.dispose();
  }

  Future<void> _fetchCompanies() async {
    final user = FirebaseAuth.instance.currentUser;
    if (user == null) {
      setState(() => _loadingCompanies = false);
      return;
    }

    try {
      final mechanicDoc = await FirebaseFirestore.instance
          .collection("Mechanics")
          .doc(user.uid)
          .get();

      final data = mechanicDoc.data() ?? {};
      final isMember = data['role'] == 'member' ||
          data['isTeamMember'] == true ||
          (data['ownerId'] != null && (data['ownerId'] as String).isNotEmpty);

      final effectiveUid =
          isMember && data['ownerId'] != null ? data['ownerId'] : user.uid;

      final snapshot = await FirebaseFirestore.instance
          .collection("Mechanics")
          .doc(effectiveUid)
          .collection("myCompanies")
          .get();

      final list = snapshot.docs.map((d) => CompanyModel.fromFirestore(d)).toList();

      if (mounted) {
        setState(() {
          _availableCompanies = list;
          _loadingCompanies = false;

          // If editing and company not matched, or adding and default exists
          if (_selectedCompanyId == null && list.isNotEmpty) {
            final defaultComp = list.firstWhere(
              (c) => c.isDefault,
              orElse: () => list.first,
            );
            _selectedCompanyId = defaultComp.id;
            _selectedCompanyName = defaultComp.companyName;
          } else if (_selectedCompanyId != null) {
            final match = list.firstWhereOrNull((c) => c.id == _selectedCompanyId);
            if (match != null) {
              _selectedCompanyName = match.companyName;
            }
          }
        });
      }
    } catch (e) {
      log("Error fetching companies: $e");
      if (mounted) setState(() => _loadingCompanies = false);
    }
  }

  Future<void> _saveVehicle() async {
    if (!_formKey.currentState!.validate()) return;

    final user = FirebaseAuth.instance.currentUser;
    if (user == null) {
      showToastMessage("Error", "You must be logged in.", Colors.red);
      return;
    }

    setState(() => _isSaving = true);

    try {
      final mechanicDoc = await FirebaseFirestore.instance
          .collection("Mechanics")
          .doc(user.uid)
          .get();

      final data = mechanicDoc.data() ?? {};
      final isMember = data['role'] == 'member' ||
          data['isTeamMember'] == true ||
          (data['ownerId'] != null && (data['ownerId'] as String).isNotEmpty);

      final effectiveUid =
          isMember && data['ownerId'] != null ? data['ownerId'] : user.uid;

      final vehiclesRef = FirebaseFirestore.instance
          .collection("Mechanics")
          .doc(effectiveUid)
          .collection("Vehicles");

      final payload = {
        'vehicleNumber': _numberController.text.trim(),
        'vehicleType': _selectedType,
        'companyName': _selectedCompanyName.trim(),
        'myCompany': _selectedCompanyName.trim(),
        'mycomId': _selectedCompanyId,
        'engineName': _engineController.text.trim(),
        'vin': _vinController.text.trim(),
        'licensePlate': _plateController.text.trim(),
        'year': _yearController.text.trim(),
        'currentReading': _readingController.text.trim(),
        'currentMiles': _readingController.text.trim(),
        'active': _active,
        'updatedAt': FieldValue.serverTimestamp(),
      };

      if (widget.vehicle == null) {
        // Add new vehicle
        await vehiclesRef.add({
          ...payload,
          'createdAt': FieldValue.serverTimestamp(),
          'assignedTo': null,
          'assignedMemberName': null,
        });
        showToastMessage("Success", "Vehicle added to fleet successfully", kSecondary);
      } else {
        // Update existing vehicle
        await vehiclesRef.doc(widget.vehicle!.id).update(payload);

        // If this vehicle is currently assigned to a team member, also sync updates to member's Vehicles subcollection
        if (widget.vehicle!.assignedTo != null &&
            widget.vehicle!.assignedTo!.isNotEmpty) {
          try {
            await FirebaseFirestore.instance
                .collection("Mechanics")
                .doc(widget.vehicle!.assignedTo)
                .collection("Vehicles")
                .doc(widget.vehicle!.id)
                .set(payload, SetOptions(merge: true));
          } catch (e) {
            log("Sync to member vehicle failed: $e");
          }
        }

        showToastMessage("Success", "Vehicle updated successfully", kSecondary);
      }

      Get.back();
    } catch (e) {
      log("Save vehicle error: $e");
      showToastMessage("Error", e.toString(), Colors.red);
    } finally {
      if (mounted) setState(() => _isSaving = false);
    }
  }

  Widget _buildTextField({
    required TextEditingController controller,
    required String label,
    required String hint,
    IconData? icon,
    bool requiredField = false,
    TextInputType keyboardType = TextInputType.text,
  }) {
    return Padding(
      padding: EdgeInsets.only(bottom: 12.h),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Text(label, style: appStyle(13, kDark, FontWeight.w600)),
              if (requiredField)
                Text(" *", style: appStyle(13, kPrimary, FontWeight.bold)),
            ],
          ),
          SizedBox(height: 6.h),
          TextFormField(
            controller: controller,
            keyboardType: keyboardType,
            style: appStyle(14, kDark, FontWeight.normal),
            validator: requiredField
                ? (v) => (v == null || v.trim().isEmpty) ? "$label is required" : null
                : null,
            decoration: InputDecoration(
              hintText: hint,
              hintStyle: appStyle(13, kGrayLight, FontWeight.normal),
              prefixIcon: icon != null ? Icon(icon, color: kPrimary, size: 20.sp) : null,
              contentPadding: EdgeInsets.symmetric(horizontal: 14.w, vertical: 12.h),
              filled: true,
              fillColor: kWhite,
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
                borderSide: const BorderSide(color: kPrimary, width: 1.5),
              ),
            ),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final isEdit = widget.vehicle != null;

    return Scaffold(
      backgroundColor: kOffWhite,
      appBar: AppBar(
        backgroundColor: kLightWhite,
        elevation: 0,
        leading: IconButton(
          icon: const Icon(Icons.arrow_back_ios_new, color: kDark, size: 20),
          onPressed: () => Get.back(),
        ),
        title: Text(
          isEdit ? "Edit Fleet Vehicle" : "Add Fleet Vehicle",
          style: appStyle(18, kDark, FontWeight.bold),
        ),
      ),
      body: SingleChildScrollView(
        padding: EdgeInsets.symmetric(horizontal: 16.w, vertical: 14.h),
        child: Form(
          key: _formKey,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              _buildTextField(
                controller: _numberController,
                label: "Vehicle / Unit Number",
                hint: "e.g. Unit #104 or Truck-03",
                icon: Icons.tag_rounded,
                requiredField: true,
              ),

              // Vehicle Type Dropdown
              Padding(
                padding: EdgeInsets.only(bottom: 12.h),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Text("Vehicle Type", style: appStyle(13, kDark, FontWeight.w600)),
                        Text(" *", style: appStyle(13, kPrimary, FontWeight.bold)),
                      ],
                    ),
                    SizedBox(height: 6.h),
                    Container(
                      padding: EdgeInsets.symmetric(horizontal: 14.w),
                      decoration: BoxDecoration(
                        color: kWhite,
                        borderRadius: BorderRadius.circular(10.r),
                        border: Border.all(color: Colors.grey.shade300),
                      ),
                      child: DropdownButtonHideUnderline(
                        child: DropdownButton<String>(
                          isExpanded: true,
                          value: _selectedType,
                          icon: const Icon(Icons.arrow_drop_down, color: kDark),
                          items: _vehicleTypes.map((String t) {
                            return DropdownMenuItem<String>(
                              value: t,
                              child: Text(t, style: appStyle(14, kDark, FontWeight.normal)),
                            );
                          }).toList(),
                          onChanged: (val) {
                            if (val != null) setState(() => _selectedType = val);
                          },
                        ),
                      ),
                    ),
                  ],
                ),
              ),

              // Registered Company Dropdown
              if (_loadingCompanies)
                Padding(
                  padding: EdgeInsets.only(bottom: 12.h),
                  child: const Center(
                    child: SizedBox(
                      height: 24,
                      width: 24,
                      child: CircularProgressIndicator(strokeWidth: 2, color: kPrimary),
                    ),
                  ),
                )
              else if (_availableCompanies.isNotEmpty)
                Padding(
                  padding: EdgeInsets.only(bottom: 12.h),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text("Assign to Company", style: appStyle(13, kDark, FontWeight.w600)),
                      SizedBox(height: 6.h),
                      Container(
                        padding: EdgeInsets.symmetric(horizontal: 14.w),
                        decoration: BoxDecoration(
                          color: kWhite,
                          borderRadius: BorderRadius.circular(10.r),
                          border: Border.all(color: Colors.grey.shade300),
                        ),
                        child: DropdownButtonHideUnderline(
                          child: DropdownButton<String>(
                            isExpanded: true,
                            value: _selectedCompanyId,
                            hint: Text("Select Company", style: appStyle(14, kGrayLight, FontWeight.normal)),
                            icon: const Icon(Icons.arrow_drop_down, color: kDark),
                            items: _availableCompanies.map((CompanyModel comp) {
                              return DropdownMenuItem<String>(
                                value: comp.id,
                                child: Text(
                                  comp.companyName + (comp.isDefault ? " (Default)" : ""),
                                  style: appStyle(14, kDark, FontWeight.normal),
                                ),
                              );
                            }).toList(),
                            onChanged: (val) {
                              if (val != null) {
                                final matched = _availableCompanies.firstWhereOrNull((c) => c.id == val);
                                setState(() {
                                  _selectedCompanyId = val;
                                  _selectedCompanyName = matched?.companyName ?? '';
                                });
                              }
                            },
                          ),
                        ),
                      ),
                    ],
                  ),
                ),

              _buildTextField(
                controller: _engineController,
                label: "Make / Model & Engine",
                hint: "e.g. Peterbilt 579 - Cummins X15",
                icon: Icons.directions_car_outlined,
              ),

              Row(
                children: [
                  Expanded(
                    child: _buildTextField(
                      controller: _yearController,
                      label: "Year",
                      hint: "e.g. 2023",
                      keyboardType: TextInputType.number,
                      icon: Icons.calendar_today_outlined,
                    ),
                  ),
                  SizedBox(width: 10.w),
                  Expanded(
                    child: _buildTextField(
                      controller: _plateController,
                      label: "License Plate",
                      hint: "e.g. 7XYZ99",
                      icon: Icons.badge_outlined,
                    ),
                  ),
                ],
              ),

              _buildTextField(
                controller: _vinController,
                label: "Vehicle Identification Number (VIN)",
                hint: "17-character VIN number",
                icon: Icons.fingerprint_rounded,
              ),

              _buildTextField(
                controller: _readingController,
                label: "Current Mileage / Odometer Reading",
                hint: "e.g. 142500 mi",
                keyboardType: TextInputType.number,
                icon: Icons.speed_rounded,
              ),

              Container(
                margin: EdgeInsets.symmetric(vertical: 8.h),
                padding: EdgeInsets.symmetric(horizontal: 12.w, vertical: 6.h),
                decoration: BoxDecoration(
                  color: kWhite,
                  borderRadius: BorderRadius.circular(10.r),
                  border: Border.all(color: Colors.grey.shade300),
                ),
                child: SwitchListTile(
                  contentPadding: EdgeInsets.zero,
                  activeColor: kSecondary,
                  title: Text(
                    "Vehicle Active & Available",
                    style: appStyle(14, kDark, FontWeight.w600),
                  ),
                  subtitle: Text(
                    "Can be dispatched and assigned to technicians",
                    style: appStyle(12, kGray, FontWeight.normal),
                  ),
                  value: _active,
                  onChanged: (val) => setState(() => _active = val),
                ),
              ),

              SizedBox(height: 20.h),
              CustomButton(
                color: kPrimary,
                text: _isSaving
                    ? "Saving Vehicle..."
                    : (isEdit ? "Update Vehicle" : "Add Vehicle to Fleet"),
                onPress: _isSaving ? null : _saveVehicle,
              ),
              SizedBox(height: 24.h),
            ],
          ),
        ),
      ),
    );
  }
}
