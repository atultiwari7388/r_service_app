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
import '../../widgets/custom_button.dart';

class AddEditCompanyScreen extends StatefulWidget {
  final CompanyModel? company;

  const AddEditCompanyScreen({Key? key, this.company}) : super(key: key);

  @override
  State<AddEditCompanyScreen> createState() => _AddEditCompanyScreenState();
}

class _AddEditCompanyScreenState extends State<AddEditCompanyScreen> {
  final _formKey = GlobalKey<FormState>();

  late TextEditingController _nameController;
  late TextEditingController _addressController;
  late TextEditingController _cityController;
  late TextEditingController _stateController;
  late TextEditingController _postalController;

  // Compliance controllers
  late TextEditingController _dotController;
  late TextEditingController _mcController;
  late TextEditingController _nscController;
  late TextEditingController _cvorController;
  late TextEditingController _nirController;
  late TextEditingController _cbsaController;
  late TextEditingController _rfcController;
  late TextEditingController _ftpController;
  late TextEditingController _volnController;
  late TextEditingController _abnController;
  late TextEditingController _hvaController;

  String _selectedCountry = "United States";
  bool _isDefault = false;
  bool _isActive = true;
  bool _isLoading = false;

  final List<String> _countries = [
    "United States",
    "Canada",
    "Mexico",
    "Australia",
    "Other International",
  ];

  @override
  void initState() {
    super.initState();
    final c = widget.company;

    _nameController = TextEditingController(text: c?.companyName ?? '');
    _addressController = TextEditingController(text: c?.address ?? '');
    _cityController = TextEditingController(text: c?.city ?? '');
    _stateController = TextEditingController(text: c?.state ?? '');
    _postalController = TextEditingController(text: c?.postalCode ?? '');

    _dotController = TextEditingController(text: c?.dot ?? '');
    _mcController = TextEditingController(text: c?.mc ?? '');
    _nscController = TextEditingController(text: c?.nsc ?? '');
    _cvorController = TextEditingController(text: c?.cvor ?? '');
    _nirController = TextEditingController(text: c?.nir ?? '');
    _cbsaController = TextEditingController(text: c?.cbsa ?? '');
    _rfcController = TextEditingController(text: c?.rfc ?? '');
    _ftpController = TextEditingController(text: c?.ftp ?? '');
    _volnController = TextEditingController(text: c?.voln ?? '');
    _abnController = TextEditingController(text: c?.abn ?? '');
    _hvaController = TextEditingController(text: c?.hva ?? '');

    if (c != null) {
      if (_countries.contains(c.country)) {
        _selectedCountry = c.country;
      } else if (c.country.toLowerCase().contains("can")) {
        _selectedCountry = "Canada";
      } else if (c.country.toLowerCase().contains("mex")) {
        _selectedCountry = "Mexico";
      } else if (c.country.toLowerCase().contains("aus")) {
        _selectedCountry = "Australia";
      } else {
        _selectedCountry = "United States";
      }
      _isDefault = c.isDefault;
      _isActive = c.isActive;
    }
  }

  @override
  void dispose() {
    _nameController.dispose();
    _addressController.dispose();
    _cityController.dispose();
    _stateController.dispose();
    _postalController.dispose();
    _dotController.dispose();
    _mcController.dispose();
    _nscController.dispose();
    _cvorController.dispose();
    _nirController.dispose();
    _cbsaController.dispose();
    _rfcController.dispose();
    _ftpController.dispose();
    _volnController.dispose();
    _abnController.dispose();
    _hvaController.dispose();
    super.dispose();
  }

  Future<void> _saveCompany() async {
    if (!_formKey.currentState!.validate()) return;

    final user = FirebaseAuth.instance.currentUser;
    if (user == null) {
      showToastMessage("Error", "You must be logged in.", Colors.red);
      return;
    }

    setState(() => _isLoading = true);

    try {
      final mechanicDoc = await FirebaseFirestore.instance
          .collection("Mechanics")
          .doc(user.uid)
          .get();

      final mechanicData = mechanicDoc.data() ?? {};
      final isMember = mechanicData['role'] == 'member' ||
          mechanicData['isTeamMember'] == true ||
          (mechanicData['ownerId'] != null &&
              (mechanicData['ownerId'] as String).isNotEmpty);

      final effectiveUid =
          isMember && mechanicData['ownerId'] != null
              ? mechanicData['ownerId']
              : user.uid;

      final companiesRef = FirebaseFirestore.instance
          .collection("Mechanics")
          .doc(effectiveUid)
          .collection("myCompanies");

      final existingSnapshot = await companiesRef.get();
      final isFirst = existingSnapshot.docs.isEmpty;
      final shouldBeDefault = _isDefault || isFirst;

      final payload = {
        'companyName': _nameController.text.trim(),
        'address': _addressController.text.trim(),
        'city': _cityController.text.trim(),
        'state': _stateController.text.trim(),
        'postalCode': _postalController.text.trim(),
        'country': _selectedCountry,
        'dot': _dotController.text.trim(),
        'mc': _mcController.text.trim(),
        'nsc': _nscController.text.trim(),
        'cvor': _cvorController.text.trim(),
        'nir': _nirController.text.trim(),
        'cbsa': _cbsaController.text.trim(),
        'rfc': _rfcController.text.trim(),
        'ftp': _ftpController.text.trim(),
        'voln': _volnController.text.trim(),
        'abn': _abnController.text.trim(),
        'hva': _hvaController.text.trim(),
        'isDefault': shouldBeDefault,
        'isActive': _isActive,
        'updated_at': FieldValue.serverTimestamp(),
      };

      final batch = FirebaseFirestore.instance.batch();

      if (shouldBeDefault) {
        for (var doc in existingSnapshot.docs) {
          if (widget.company == null || doc.id != widget.company!.id) {
            batch.update(doc.reference, {'isDefault': false});
          }
        }
      }

      if (widget.company == null) {
        // Add new company
        final newDocRef = companiesRef.doc();
        batch.set(newDocRef, {
          ...payload,
          'created_at': FieldValue.serverTimestamp(),
        });
      } else {
        // Update existing company
        final docRef = companiesRef.doc(widget.company!.id);
        batch.update(docRef, payload);
      }

      // Sync root profile if default
      if (shouldBeDefault) {
        final rootRef = FirebaseFirestore.instance
            .collection("Mechanics")
            .doc(effectiveUid);
        batch.update(rootRef, {
          'companyName': _nameController.text.trim(),
          'country': _selectedCountry,
          'dot': _dotController.text.trim(),
          'mc': _mcController.text.trim(),
          'nsc': _nscController.text.trim(),
          'cvor': _cvorController.text.trim(),
          'nir': _nirController.text.trim(),
          'cbsa': _cbsaController.text.trim(),
          'rfc': _rfcController.text.trim(),
          'ftp': _ftpController.text.trim(),
          'voln': _volnController.text.trim(),
          'abn': _abnController.text.trim(),
          'hva': _hvaController.text.trim(),
        });
      }

      await batch.commit();

      showToastMessage(
        "Success",
        widget.company == null
            ? "Company added successfully"
            : "Company updated successfully",
        kSecondary,
      );

      Get.back();
    } catch (e) {
      log("Save company error: $e");
      showToastMessage("Error", e.toString(), Colors.red);
    } finally {
      if (mounted) setState(() => _isLoading = false);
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
              Text(
                label,
                style: appStyle(13, kDark, FontWeight.w600),
              ),
              if (requiredField)
                Text(
                  " *",
                  style: appStyle(13, kPrimary, FontWeight.bold),
                ),
            ],
          ),
          SizedBox(height: 6.h),
          TextFormField(
            controller: controller,
            keyboardType: keyboardType,
            style: appStyle(14, kDark, FontWeight.normal),
            validator: requiredField
                ? (v) => (v == null || v.trim().isEmpty)
                    ? "$label is required"
                    : null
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

  Widget _buildCountrySelector() {
    return Padding(
      padding: EdgeInsets.only(bottom: 12.h),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Text(
                "Operating Country",
                style: appStyle(13, kDark, FontWeight.w600),
              ),
              Text(
                " *",
                style: appStyle(13, kPrimary, FontWeight.bold),
              ),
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
                value: _selectedCountry,
                icon: const Icon(Icons.arrow_drop_down, color: kDark),
                items: _countries.map((String c) {
                  return DropdownMenuItem<String>(
                    value: c,
                    child: Text(c, style: appStyle(14, kDark, FontWeight.normal)),
                  );
                }).toList(),
                onChanged: (val) {
                  if (val != null) {
                    setState(() => _selectedCountry = val);
                  }
                },
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildDynamicComplianceFields() {
    switch (_selectedCountry) {
      case "Canada":
        return Container(
          margin: EdgeInsets.only(bottom: 12.h),
          padding: EdgeInsets.all(12.w),
          decoration: BoxDecoration(
            color: kLightWhite,
            borderRadius: BorderRadius.circular(10.r),
            border: Border.all(color: Colors.grey.shade300),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                "Canadian Operating Authorities",
                style: appStyle(13, kPrimary, FontWeight.bold),
              ),
              SizedBox(height: 10.h),
              _buildTextField(
                controller: _nscController,
                label: "National Safety Code (NSC)",
                hint: "e.g. 123456789",
                icon: Icons.shield_outlined,
              ),
              _buildTextField(
                controller: _cvorController,
                label: "Ontario CVOR Number",
                hint: "e.g. 987-654-321",
                icon: Icons.assignment_outlined,
              ),
              _buildTextField(
                controller: _nirController,
                label: "Quebec NIR Number",
                hint: "e.g. NIR123456",
                icon: Icons.badge_outlined,
              ),
              _buildTextField(
                controller: _cbsaController,
                label: "CBSA Carrier Code",
                hint: "e.g. 1234",
                icon: Icons.local_shipping_outlined,
              ),
            ],
          ),
        );

      case "Mexico":
        return Container(
          margin: EdgeInsets.only(bottom: 12.h),
          padding: EdgeInsets.all(12.w),
          decoration: BoxDecoration(
            color: kLightWhite,
            borderRadius: BorderRadius.circular(10.r),
            border: Border.all(color: Colors.grey.shade300),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                "Mexican Federal Authorities",
                style: appStyle(13, kPrimary, FontWeight.bold),
              ),
              SizedBox(height: 10.h),
              _buildTextField(
                controller: _rfcController,
                label: "RFC Tax Number",
                hint: "e.g. ABCD123456XYZ",
                icon: Icons.receipt_long_outlined,
              ),
              _buildTextField(
                controller: _ftpController,
                label: "Federal Transport Permit (FTP)",
                hint: "e.g. SCT-12345-X",
                icon: Icons.verified_user_outlined,
              ),
              _buildTextField(
                controller: _volnController,
                label: "Voluntary Permit / Registration (VOLN)",
                hint: "e.g. VOL-88392",
                icon: Icons.fact_check_outlined,
              ),
            ],
          ),
        );

      case "Australia":
        return Container(
          margin: EdgeInsets.only(bottom: 12.h),
          padding: EdgeInsets.all(12.w),
          decoration: BoxDecoration(
            color: kLightWhite,
            borderRadius: BorderRadius.circular(10.r),
            border: Border.all(color: Colors.grey.shade300),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                "Australian Transport Compliance",
                style: appStyle(13, kPrimary, FontWeight.bold),
              ),
              SizedBox(height: 10.h),
              _buildTextField(
                controller: _abnController,
                label: "Australian Business Number (ABN)",
                hint: "e.g. 12 345 678 901",
                icon: Icons.business_outlined,
              ),
              _buildTextField(
                controller: _hvaController,
                label: "Heavy Vehicle Accreditation (HVA)",
                hint: "e.g. HVA-987654",
                icon: Icons.local_shipping_outlined,
              ),
            ],
          ),
        );

      case "United States":
      default:
        return Container(
          margin: EdgeInsets.only(bottom: 12.h),
          padding: EdgeInsets.all(12.w),
          decoration: BoxDecoration(
            color: kLightWhite,
            borderRadius: BorderRadius.circular(10.r),
            border: Border.all(color: Colors.grey.shade300),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                "US DOT & Operating Authorities",
                style: appStyle(13, kPrimary, FontWeight.bold),
              ),
              SizedBox(height: 10.h),
              _buildTextField(
                controller: _dotController,
                label: "USDOT Number",
                hint: "e.g. 1234567",
                icon: Icons.local_shipping_outlined,
              ),
              _buildTextField(
                controller: _mcController,
                label: "MC / FF / MX Number",
                hint: "e.g. MC-987654",
                icon: Icons.confirmation_number_outlined,
              ),
            ],
          ),
        );
    }
  }

  @override
  Widget build(BuildContext context) {
    final isEdit = widget.company != null;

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
          isEdit ? "Edit Company" : "Add New Company",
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
                controller: _nameController,
                label: "Company / Operating Name",
                hint: "e.g. Apex Fleet Services Inc",
                icon: Icons.apartment_rounded,
                requiredField: true,
              ),
              _buildCountrySelector(),
              _buildTextField(
                controller: _addressController,
                label: "Street Address",
                hint: "e.g. 1234 Industrial Blvd",
                icon: Icons.place_outlined,
                requiredField: true,
              ),
              Row(
                children: [
                  Expanded(
                    child: _buildTextField(
                      controller: _cityController,
                      label: "City",
                      hint: "e.g. Dallas",
                      requiredField: true,
                    ),
                  ),
                  SizedBox(width: 10.w),
                  Expanded(
                    child: _buildTextField(
                      controller: _stateController,
                      label: "State / Prov",
                      hint: "e.g. TX",
                      requiredField: true,
                    ),
                  ),
                  SizedBox(width: 10.w),
                  Expanded(
                    child: _buildTextField(
                      controller: _postalController,
                      label: "Postal / Zip",
                      hint: "e.g. 75201",
                    ),
                  ),
                ],
              ),
              SizedBox(height: 6.h),
              _buildDynamicComplianceFields(),
              Container(
                margin: EdgeInsets.symmetric(vertical: 8.h),
                padding: EdgeInsets.symmetric(horizontal: 12.w, vertical: 8.h),
                decoration: BoxDecoration(
                  color: kWhite,
                  borderRadius: BorderRadius.circular(10.r),
                  border: Border.all(color: Colors.grey.shade300),
                ),
                child: Column(
                  children: [
                    SwitchListTile(
                      contentPadding: EdgeInsets.zero,
                      activeColor: kSecondary,
                      title: Text(
                        "Set as Default Company",
                        style: appStyle(14, kDark, FontWeight.w600),
                      ),
                      subtitle: Text(
                        "Used for automated dispatches and primary profile",
                        style: appStyle(12, kGray, FontWeight.normal),
                      ),
                      value: _isDefault,
                      onChanged: (val) => setState(() => _isDefault = val),
                    ),
                    const Divider(),
                    SwitchListTile(
                      contentPadding: EdgeInsets.zero,
                      activeColor: kSecondary,
                      title: Text(
                        "Active Company",
                        style: appStyle(14, kDark, FontWeight.w600),
                      ),
                      subtitle: Text(
                        "Fleet vehicles and jobs can be linked when active",
                        style: appStyle(12, kGray, FontWeight.normal),
                      ),
                      value: _isActive,
                      onChanged: (val) => setState(() => _isActive = val),
                    ),
                  ],
                ),
              ),
              SizedBox(height: 20.h),
              CustomButton(
                color: kPrimary,
                text: _isLoading
                    ? "Saving..."
                    : (isEdit ? "Update Company" : "Save Company"),
                onPress: _isLoading ? null : _saveCompany,
              ),
              SizedBox(height: 24.h),
            ],
          ),
        ),
      ),
    );
  }
}
