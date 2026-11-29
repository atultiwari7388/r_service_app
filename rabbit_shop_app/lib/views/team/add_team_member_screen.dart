import 'dart:developer';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:get/get.dart';
import '../../models/vehicle_model.dart';
import '../../services/team_service.dart';
import '../../utils/app_styles.dart';
import '../../utils/constants.dart';
import '../../utils/show_toast_msg.dart';
import '../../widgets/custom_button.dart';

class AddTeamMemberScreen extends StatefulWidget {
  const AddTeamMemberScreen({Key? key}) : super(key: key);

  @override
  State<AddTeamMemberScreen> createState() => _AddTeamMemberScreenState();
}

class _AddTeamMemberScreenState extends State<AddTeamMemberScreen> {
  final _formKey = GlobalKey<FormState>();

  final _nameController = TextEditingController();
  final _emailController = TextEditingController();
  final _passwordController = TextEditingController();
  final _phoneController = TextEditingController();
  final _cityController = TextEditingController(text: "Dallas");
  final _stateController = TextEditingController(text: "TX");
  final _addressController = TextEditingController();
  final _postalController = TextEditingController();
  final _rateController = TextEditingController(text: "55");

  bool _obscurePassword = true;
  bool _allowDirectJobAcceptance = false;
  bool _isSubmitting = false;

  final List<String> _specialties = [
    "Diesel Engine",
    "Tire Service",
    "Air Brakes",
    "Transmission",
    "Electrical & Battery",
    "Reefer Cooling",
    "DOT Inspection",
    "Hydraulics",
    "Towing Support",
  ];
  final Set<String> _selectedSpecialties = {"Diesel Engine", "Tire Service"};

  List<VehicleModel> _availableVehicles = [];
  final Set<String> _assignedVehicleIds = {};
  bool _loadingVehicles = true;

  @override
  void initState() {
    super.initState();
    _fetchVehicles();
  }

  @override
  void dispose() {
    _nameController.dispose();
    _emailController.dispose();
    _passwordController.dispose();
    _phoneController.dispose();
    _cityController.dispose();
    _stateController.dispose();
    _addressController.dispose();
    _postalController.dispose();
    _rateController.dispose();
    super.dispose();
  }

  Future<void> _fetchVehicles() async {
    final user = FirebaseAuth.instance.currentUser;
    if (user == null) {
      setState(() => _loadingVehicles = false);
      return;
    }

    try {
      final snapshot = await FirebaseFirestore.instance
          .collection("Mechanics")
          .doc(user.uid)
          .collection("Vehicles")
          .get();

      final list = snapshot.docs.map((d) => VehicleModel.fromFirestore(d)).toList();
      list.sort((a, b) => a.vehicleNumber.compareTo(b.vehicleNumber));

      if (mounted) {
        setState(() {
          _availableVehicles = list;
          _loadingVehicles = false;
        });
      }
    } catch (e) {
      log("Error fetching vehicles: $e");
      if (mounted) setState(() => _loadingVehicles = false);
    }
  }

  void _toggleSelectAllVehicles() {
    setState(() {
      if (_assignedVehicleIds.length == _availableVehicles.length) {
        _assignedVehicleIds.clear();
      } else {
        _assignedVehicleIds.addAll(_availableVehicles.map((v) => v.id));
      }
    });
  }

  Future<void> _submit() async {
    if (!_formKey.currentState!.validate()) return;

    final trimmedEmail = _emailController.text.trim();
    if (!trimmedEmail.contains("@")) {
      showToastMessage("Invalid Email", "Please enter a valid email address.", Colors.red);
      return;
    }

    if (_passwordController.text.trim().length < 6) {
      showToastMessage("Weak Password", "Password must be at least 6 characters.", Colors.red);
      return;
    }

    setState(() => _isSubmitting = true);

    try {
      final rate = double.tryParse(_rateController.text.trim()) ?? 55.0;

      final result = await TeamService.createMember(
        name: _nameController.text.trim(),
        email: trimmedEmail,
        password: _passwordController.text.trim(),
        phone: _phoneController.text.trim(),
        baseCity: _cityController.text.trim(),
        baseState: _stateController.text.trim(),
        address: _addressController.text.trim(),
        postalCode: _postalController.text.trim(),
        perHCharge: rate,
        allowDirectJobAcceptance: _allowDirectJobAcceptance,
        selectedServices: _selectedSpecialties.toList(),
        assignedVehicles: _assignedVehicleIds.toList(),
        allVehicles: _availableVehicles,
      );

      if (result['success'] == true) {
        showToastMessage(
          "Technician Added",
          "${_nameController.text.trim()} was successfully registered.",
          kSecondary,
        );
        Get.back();
      } else {
        showToastMessage("Error", result['message'] ?? "Failed to create team member.", Colors.red);
      }
    } catch (e) {
      log("Create technician error: $e");
      showToastMessage("Error", e.toString(), Colors.red);
    } finally {
      if (mounted) setState(() => _isSubmitting = false);
    }
  }

  Widget _buildTextField({
    required TextEditingController controller,
    required String label,
    required String hint,
    IconData? icon,
    bool requiredField = false,
    bool isPassword = false,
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
            obscureText: isPassword ? _obscurePassword : false,
            keyboardType: keyboardType,
            style: appStyle(14, kDark, FontWeight.normal),
            validator: requiredField
                ? (v) => (v == null || v.trim().isEmpty) ? "$label is required" : null
                : null,
            decoration: InputDecoration(
              hintText: hint,
              hintStyle: appStyle(13, kGrayLight, FontWeight.normal),
              prefixIcon: icon != null ? Icon(icon, color: kPrimary, size: 20.sp) : null,
              suffixIcon: isPassword
                  ? IconButton(
                      icon: Icon(
                        _obscurePassword ? Icons.visibility_off : Icons.visibility,
                        color: kGray,
                      ),
                      onPressed: () => setState(() => _obscurePassword = !_obscurePassword),
                    )
                  : null,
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
    final allSelected = _availableVehicles.isNotEmpty &&
        _assignedVehicleIds.length == _availableVehicles.length;

    return Scaffold(
      backgroundColor: kOffWhite,
      appBar: AppBar(
        backgroundColor: kLightWhite,
        elevation: 0,
        leading: IconButton(
          icon: const Icon(Icons.arrow_back_ios_new, color: kDark, size: 20),
          onPressed: () => Get.back(),
        ),
        title: Text("Add Team Member", style: appStyle(18, kDark, FontWeight.bold)),
      ),
      body: SingleChildScrollView(
        padding: EdgeInsets.symmetric(horizontal: 16.w, vertical: 14.h),
        child: Form(
          key: _formKey,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              _buildTextField(
                controller: _nameController,
                label: "Technician Full Name",
                hint: "e.g. Mike Ross",
                icon: Icons.person_outline_rounded,
                requiredField: true,
              ),
              _buildTextField(
                controller: _emailController,
                label: "Login Email",
                hint: "e.g. mike.ross@workshop.com",
                icon: Icons.email_outlined,
                keyboardType: TextInputType.emailAddress,
                requiredField: true,
              ),
              _buildTextField(
                controller: _passwordController,
                label: "Initial Password",
                hint: "At least 6 characters",
                icon: Icons.lock_outline_rounded,
                isPassword: true,
                requiredField: true,
              ),
              _buildTextField(
                controller: _phoneController,
                label: "Mobile Phone Number",
                hint: "e.g. (555) 123-4567",
                icon: Icons.phone_outlined,
                keyboardType: TextInputType.phone,
                requiredField: true,
              ),

              Row(
                children: [
                  Expanded(
                    child: _buildTextField(
                      controller: _cityController,
                      label: "Base City",
                      hint: "e.g. Dallas",
                      requiredField: true,
                    ),
                  ),
                  SizedBox(width: 10.w),
                  Expanded(
                    child: _buildTextField(
                      controller: _stateController,
                      label: "Base State",
                      hint: "e.g. TX",
                      requiredField: true,
                    ),
                  ),
                ],
              ),

              Row(
                children: [
                  Expanded(
                    flex: 2,
                    child: _buildTextField(
                      controller: _addressController,
                      label: "Dispatch Address",
                      hint: "Street address or depot",
                      icon: Icons.place_outlined,
                    ),
                  ),
                  SizedBox(width: 10.w),
                  Expanded(
                    flex: 1,
                    child: _buildTextField(
                      controller: _rateController,
                      label: "Rate (\$/hr)",
                      hint: "55",
                      keyboardType: TextInputType.number,
                      icon: Icons.attach_money_rounded,
                      requiredField: true,
                    ),
                  ),
                ],
              ),

              // Autonomous Job Acceptance Switch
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
                    "Autonomous Job Acceptance",
                    style: appStyle(14, kDark, FontWeight.w600),
                  ),
                  subtitle: Text(
                    "Allow technician to directly accept incoming roadside leads",
                    style: appStyle(12, kGray, FontWeight.normal),
                  ),
                  value: _allowDirectJobAcceptance,
                  onChanged: (val) => setState(() => _allowDirectJobAcceptance = val),
                ),
              ),

              SizedBox(height: 14.h),

              // Specialties Chips Section
              Text("Technician Specialties", style: appStyle(14, kDark, FontWeight.bold)),
              SizedBox(height: 8.h),
              Wrap(
                spacing: 8.w,
                runSpacing: 8.h,
                children: _specialties.map((spec) {
                  final isSelected = _selectedSpecialties.contains(spec);
                  return FilterChip(
                    label: Text(
                      spec,
                      style: appStyle(
                        12,
                        isSelected ? kWhite : kDark,
                        isSelected ? FontWeight.bold : FontWeight.normal,
                      ),
                    ),
                    selected: isSelected,
                    selectedColor: kPrimary,
                    backgroundColor: kWhite,
                    checkmarkColor: kWhite,
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(8.r),
                      side: BorderSide(
                        color: isSelected ? kPrimary : Colors.grey.shade300,
                      ),
                    ),
                    onSelected: (selected) {
                      setState(() {
                        if (selected) {
                          _selectedSpecialties.add(spec);
                        } else {
                          _selectedSpecialties.remove(spec);
                        }
                      });
                    },
                  );
                }).toList(),
              ),

              SizedBox(height: 20.h),

              // Vehicle Assignment Section
              Container(
                padding: EdgeInsets.all(12.w),
                decoration: BoxDecoration(
                  color: kWhite,
                  borderRadius: BorderRadius.circular(12.r),
                  border: Border.all(color: Colors.grey.shade300),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Row(
                          children: [
                            Icon(Icons.local_shipping_outlined, color: kPrimary, size: 20.sp),
                            SizedBox(width: 6.w),
                            Text("Assign Fleet Vehicles", style: appStyle(14, kDark, FontWeight.bold)),
                          ],
                        ),
                        if (_availableVehicles.isNotEmpty)
                          TextButton(
                            onPressed: _toggleSelectAllVehicles,
                            child: Text(
                              allSelected ? "Deselect All" : "Select All",
                              style: appStyle(12, kSecondary, FontWeight.bold),
                            ),
                          ),
                      ],
                    ),
                    SizedBox(height: 4.h),
                    Text(
                      "Select which workshop vehicles this technician is authorized to drive for roadside dispatches.",
                      style: appStyle(12, kGray, FontWeight.normal),
                    ),
                    SizedBox(height: 10.h),
                    if (_loadingVehicles)
                      const Center(
                        child: Padding(
                          padding: EdgeInsets.all(16.0),
                          child: CircularProgressIndicator(color: kPrimary),
                        ),
                      )
                    else if (_availableVehicles.isEmpty)
                      Container(
                        padding: EdgeInsets.all(12.w),
                        decoration: BoxDecoration(
                          color: kOffWhite,
                          borderRadius: BorderRadius.circular(8.r),
                        ),
                        child: Row(
                          children: [
                            Icon(Icons.info_outline, color: Colors.amber.shade800, size: 18.sp),
                            SizedBox(width: 8.w),
                            Expanded(
                              child: Text(
                                "No vehicles in workshop fleet yet. You can add vehicles under My Vehicles.",
                                style: appStyle(12, kDark, FontWeight.normal),
                              ),
                            ),
                          ],
                        ),
                      )
                    else
                      Column(
                        children: _availableVehicles.map((veh) {
                          final isAssigned = _assignedVehicleIds.contains(veh.id);
                          final currentlyAssignedToOther = veh.assignedTo != null &&
                              veh.assignedTo!.isNotEmpty &&
                              !isAssigned;

                          return Container(
                            margin: EdgeInsets.only(bottom: 8.h),
                            decoration: BoxDecoration(
                              color: isAssigned
                                  ? kSecondary.withOpacity(0.08)
                                  : kOffWhite,
                              borderRadius: BorderRadius.circular(8.r),
                              border: Border.all(
                                color: isAssigned
                                    ? kSecondary
                                    : Colors.grey.shade300,
                              ),
                            ),
                            child: CheckboxListTile(
                              value: isAssigned,
                              activeColor: kSecondary,
                              dense: true,
                              title: Row(
                                children: [
                                  Text(
                                    veh.vehicleNumber,
                                    style: appStyle(13, kDark, FontWeight.bold),
                                  ),
                                  SizedBox(width: 8.w),
                                  Container(
                                    padding: EdgeInsets.symmetric(horizontal: 6.w, vertical: 2.h),
                                    decoration: BoxDecoration(
                                      color: Colors.white,
                                      borderRadius: BorderRadius.circular(4.r),
                                      border: Border.all(color: Colors.grey.shade300),
                                    ),
                                    child: Text(
                                      veh.vehicleType,
                                      style: appStyle(10, kDark, FontWeight.w500),
                                    ),
                                  ),
                                ],
                              ),
                              subtitle: currentlyAssignedToOther
                                  ? Text(
                                      "Currently assigned to ${veh.assignedMemberName ?? 'another technician'}",
                                      style: appStyle(11, Colors.amber.shade900, FontWeight.normal),
                                    )
                                  : (veh.engineName.isNotEmpty
                                      ? Text(veh.engineName, style: appStyle(11, kGray, FontWeight.normal))
                                      : null),
                              onChanged: (val) {
                                setState(() {
                                  if (val == true) {
                                    _assignedVehicleIds.add(veh.id);
                                  } else {
                                    _assignedVehicleIds.remove(veh.id);
                                  }
                                });
                              },
                            ),
                          );
                        }).toList(),
                      ),
                  ],
                ),
              ),

              SizedBox(height: 24.h),

              CustomButton(
                color: kPrimary,
                text: _isSubmitting ? "Creating Technician..." : "Create Technician Member",
                onPress: _isSubmitting ? null : _submit,
              ),

              SizedBox(height: 24.h),
            ],
          ),
        ),
      ),
    );
  }
}
