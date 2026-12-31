import 'dart:developer';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:cloud_functions/cloud_functions.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_vector_icons/flutter_vector_icons.dart';
import 'package:intl/intl.dart';
import 'package:regal_service_d_app/utils/app_styles.dart';
import 'package:regal_service_d_app/utils/constants.dart';
import 'package:regal_service_d_app/widgets/custom_button.dart';
import 'package:regal_service_d_app/widgets/reusable_text.dart';
import '../../../../utils/show_toast_msg.dart';
import '../../../../widgets/text_field.dart';
import 'office_role_selector.dart';

class EditTeamMember extends StatefulWidget {
  final String memberId;
  final String currentUId;

  const EditTeamMember(
      {super.key, required this.memberId, required this.currentUId});

  @override
  State<EditTeamMember> createState() => _EditTeamMemberState();
}

class _EditTeamMemberState extends State<EditTeamMember> {
  // final String currentUId = FirebaseAuth.instance.currentUser!.uid;

  // Controllers
  TextEditingController nameController = TextEditingController();
  TextEditingController phoneController = TextEditingController();
  TextEditingController telephoneController = TextEditingController();
  TextEditingController emailController = TextEditingController();
  TextEditingController email2Controller = TextEditingController();
  TextEditingController companyController = TextEditingController();
  TextEditingController addressController = TextEditingController();
  TextEditingController cityController = TextEditingController();
  TextEditingController stateController = TextEditingController();
  TextEditingController countryController = TextEditingController();
  TextEditingController postalController = TextEditingController();
  TextEditingController licenseNumController = TextEditingController();
  TextEditingController socialSecurityController = TextEditingController();
  TextEditingController perMileChargeController = TextEditingController();

  // Dates
  DateTime? licExpiryDate;
  DateTime? dob;
  DateTime? lastDrugTest;
  DateTime? dateOfHire;
  DateTime? dateOfTermination;

  String originalEmail = '';
  final FirebaseFirestore _firestore = FirebaseFirestore.instance;
  final FirebaseAuth _auth = FirebaseAuth.instance;
  bool _isLoading = true;

  // Vehicle and role data
  List<Map<String, dynamic>> ownerVehicles = [];
  List<Map<String, dynamic>> memberVehicles = [];
  List<dynamic> selectedVehicles = [];
  String? selectedPayType;

  List<String> payTypeModes = [];

  // Role lists are shared via office_role_selector.dart

  String? selectedRole;
  String? selectedRoleCategory;
  final TextEditingController officeRoleController = TextEditingController();
  List<String> selectedRecordAccess = [];
  List<String> selectedChequePermission = [];
  List<String> selectedDispatchPermission = [];
  List<String> selectedExpensesPermission = [];
  List<String> recordAccessCheckBox = ["View", "Edit", "Add"];
  List<String> chequePermissionCheckBox = ["View", "Edit", "Add"];
  List<String> dispatchPermissionCheckBox = ["View", "Edit", "Add"];
  List<String> expensesPermissionCheckBox = ["View", "Edit", "Add"];

  @override
  void initState() {
    super.initState();
    _loadMemberData();
    fetchOwnerVehiclesDetails();
    payTypeModes = [
      "Per Mile",
      "Per Trip",
      // "Per Hour",
      // "Per Month",
    ];
  }

  Future<void> _loadMemberData() async {
    try {
      DocumentSnapshot memberDoc =
          await _firestore.collection('Users').doc(widget.memberId).get();

      if (memberDoc.exists) {
        final Map<String, dynamic> memberData =
            memberDoc.data() as Map<String, dynamic>? ?? {};
        // Basic info
        nameController.text = (memberData['userName'] ?? '').toString();
        emailController.text = (memberData['email'] ?? '').toString();
        email2Controller.text = (memberData['email2'] ?? '').toString();
        companyController.text = (memberData['companyName'] ?? '').toString();
        originalEmail = (memberData['email'] ?? '').toString();
        phoneController.text = (memberData['phoneNumber'] ?? '').toString();
        telephoneController.text = (memberData['telephone'] ?? '').toString();
        addressController.text = (memberData['address'] ?? '').toString();
        cityController.text = (memberData['city'] ?? '').toString();
        stateController.text = (memberData['state'] ?? '').toString();
        countryController.text = (memberData['country'] ?? '').toString();
        postalController.text = (memberData['postalCode'] ?? '').toString();
        licenseNumController.text = (memberData['licenseNumber'] ?? '').toString();
        socialSecurityController.text =
            (memberData['socialSecurityNumber'] ?? '').toString();
        perMileChargeController.text =
            (memberData['perMileCharge'] ?? '').toString();

        // Dates
        licExpiryDate = memberData['licenseExpiryDate']?.toDate();
        dob = memberData['dateOfBirth']?.toDate();
        lastDrugTest = memberData['lastDrugTestDate']?.toDate();
        dateOfHire = memberData['dateOfHire']?.toDate();
        dateOfTermination = memberData['dateOfTermination']?.toDate();
        final resolvedPayType = (memberData['payMode'] ??
                memberData['payType'] ??
                memberData['selectedPayType'] ??
                '')
            .toString()
            .trim();
        selectedPayType = resolvedPayType.isNotEmpty ? resolvedPayType : null;

        // Role and permissions
        selectedRole = memberDoc['role'];
        if (isOfficeRole(selectedRole)) {
          selectedRoleCategory = kTeamMemberCategory;
          officeRoleController.text = officeRoleToLabel(selectedRole);
        } else {
          selectedRoleCategory = selectedRole;
          officeRoleController.clear();
        }
        if (selectedRole == "Driver") {
          payTypeModes = [
            "Per Mile",
            "Per Trip",
            // "Per Hour",
            // "Per Month",
          ];
        } else {
          payTypeModes = [];
        }
        if (memberDoc['isView'] == true) selectedRecordAccess.add('View');
        if (memberDoc['isEdit'] == true) selectedRecordAccess.add('Edit');
        if (memberDoc['isAdd'] == true) selectedRecordAccess.add('Add');

        final resolvedCheque = resolveChequePermission(memberData);
        if (resolvedCheque['view'] == true) selectedChequePermission.add('View');
        if (resolvedCheque['edit'] == true) selectedChequePermission.add('Edit');
        if (resolvedCheque['add'] == true) selectedChequePermission.add('Add');

        final resolvedDispatch = resolveDispatchPermission(memberData);
        if (resolvedDispatch['view'] == true) {
          selectedDispatchPermission.add('View');
        }
        if (resolvedDispatch['edit'] == true) {
          selectedDispatchPermission.add('Edit');
        }
        if (resolvedDispatch['add'] == true) {
          selectedDispatchPermission.add('Add');
        }

        final expPerm = memberData['expensesPermission'];
        if (expPerm is Map) {
          if (expPerm['view'] == true) selectedExpensesPermission.add('View');
          if (expPerm['edit'] == true) selectedExpensesPermission.add('Edit');
          if (expPerm['add'] == true) selectedExpensesPermission.add('Add');
        }

        // Fetch member's vehicles
        QuerySnapshot vehiclesSnapshot = await _firestore
            .collection('Users')
            .doc(widget.memberId)
            .collection('Vehicles')
            .where("active", isEqualTo: true)
            .get();

        memberVehicles = vehiclesSnapshot.docs.map((doc) {
          return {
            'id': doc.id,
            'companyName': doc['companyName'],
            'vehicleNumber': doc['vehicleNumber'],
          };
        }).toList();

        selectedVehicles = memberVehicles.map((v) => v['id']).toList();
      }

      setState(() => _isLoading = false);
    } catch (e) {
      log("Error loading member data: $e");
      showToastMessage("Error", "Failed to load member data", Colors.red);
      Navigator.pop(context);
    }
  }

  Future<void> fetchOwnerVehiclesDetails() async {
    try {
      QuerySnapshot vehiclesSnapshot = await _firestore
          .collection('Users')
          .doc(widget.currentUId)
          .collection('Vehicles')
          .where("active", isEqualTo: true)
          .get();

      // Store fetched vehicle details into the list and sort alphabetically by vehicleNumber
      ownerVehicles = vehiclesSnapshot.docs.map((doc) {
        return {
          'id': doc.id,
          'companyName': doc['companyName'],
          'licensePlate': doc['licensePlate'],
          'vehicleNumber': doc['vehicleNumber'],
          'year': doc['year'],
          'vin': doc['vin'],
          'isSet': doc['isSet']
        };
      }).toList();

      // Sort vehicles alphabetically by vehicleNumber
      ownerVehicles.sort((a, b) => (a['vehicleNumber'] as String)
          .toLowerCase()
          .compareTo((b['vehicleNumber'] as String).toLowerCase()));

      setState(() {}); // Update the UI after fetching vehicles
    } catch (e) {
      log("Error fetching user vehicles: $e");
    }
  }

  Future<void> _selectDate(BuildContext context, DateTime? selectedDate,
      Function(DateTime?) onDateSelected) async {
    final DateTime? picked = await showDatePicker(
      context: context,
      initialDate: selectedDate ?? DateTime.now(),
      firstDate: DateTime(1900),
      lastDate: DateTime(2100),
    );
    if (picked != null && picked != selectedDate) {
      onDateSelected(picked);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      resizeToAvoidBottomInset: true,
      appBar: AppBar(
        title: ReusableText(
            text: "Edit Member", style: appStyle(20, kDark, FontWeight.normal)),
      ),
      body: _isLoading
          ? const Center(child: CircularProgressIndicator())
          : SingleChildScrollView(
              child: Padding(
                padding: EdgeInsets.symmetric(horizontal: 12, vertical: 12),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      "Assign Role",
                      style: appStyle(16, Colors.black, FontWeight.bold),
                    ),
                    SizedBox(height: 10.h),
                    Divider(),
                    Padding(
                      padding: const EdgeInsets.only(left: 10, right: 10),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          DropdownButtonFormField<String>(
                            initialValue: kTeamDropdownRoles
                                    .contains(selectedRoleCategory)
                                ? selectedRoleCategory
                                : null,
                            onChanged: (String? newValue) {
                              setState(() {
                                selectedRoleCategory = newValue;
                                if (newValue == kTeamMemberCategory) {
                                  officeRoleController.clear();
                                  selectedRole = null;
                                } else {
                                  officeRoleController.clear();
                                  selectedRole = newValue;
                                }
                                if (selectedRole == "Driver") {
                                  payTypeModes = [
                                    "Per Mile",
                                    "Per Trip",
                                  ];
                                } else {
                                  payTypeModes = [];
                                  selectedPayType = null;
                                }
                              });
                            },
                            items: kTeamDropdownRoles.map((String roleName) {
                              return DropdownMenuItem<String>(
                                value: roleName,
                                child: Text(roleName),
                              );
                            }).toList(),
                          ),
                          if (selectedRoleCategory == kTeamMemberCategory)
                            OfficeRoleSelector(
                              controller: officeRoleController,
                              onChanged: (val) {
                                setState(() {
                                  selectedRole = resolveOfficeRole(val);
                                });
                              },
                            ),
                        ],
                      ),
                    ),

                    if (selectedRole == "Other Staff" ||
                        selectedRole == "Vendor")
                      _buildDirectoryContactForm()
                    else if (selectedRole != null ||
                        selectedRoleCategory == kTeamMemberCategory)
                      Column(
                        children: [
                          SizedBox(height: 24.h),
                          _buildEditableField(
                            "Name",
                            TextInputType.text,
                            nameController,
                            MaterialCommunityIcons.account,
                          ),
                          SizedBox(height: 15.h),
                          _buildEditableField(
                            "Email",
                            TextInputType.emailAddress,
                            emailController,
                            MaterialCommunityIcons.email,
                          ),
                          SizedBox(height: 15.h),
                          _buildEditableField(
                            "Phone Number",
                            TextInputType.phone,
                            phoneController,
                            MaterialCommunityIcons.phone,
                          ),
                          SizedBox(height: 15.h),
                          _buildEditableField(
                            "Telephone",
                            TextInputType.phone,
                            telephoneController,
                            MaterialCommunityIcons.phone,
                          ),
                          SizedBox(height: 15.h),
                          _buildEditableField(
                            "Address",
                            TextInputType.streetAddress,
                            addressController,
                            MaterialCommunityIcons.home,
                          ),
                          SizedBox(height: 15.h),
                          _buildEditableField(
                            "City",
                            TextInputType.text,
                            cityController,
                            MaterialCommunityIcons.city,
                          ),
                          SizedBox(height: 15.h),
                          _buildEditableField(
                            "State",
                            TextInputType.text,
                            stateController,
                            MaterialCommunityIcons.city,
                          ),
                          SizedBox(height: 15.h),
                          _buildEditableField(
                            "Country",
                            TextInputType.text,
                            countryController,
                            MaterialCommunityIcons.earth,
                          ),
                          SizedBox(height: 15.h),
                          _buildEditableField(
                            "Postal/Zip",
                            TextInputType.number,
                            postalController,
                            MaterialCommunityIcons.numeric,
                          ),
                          SizedBox(height: 15.h),
                          _buildEditableField(
                            "License Number",
                            TextInputType.text,
                            licenseNumController,
                            MaterialCommunityIcons.card_account_details,
                          ),
                          SizedBox(height: 15.h),
                          _buildDatePickerField(
                            "License Expiry Date",
                            licExpiryDate,
                            (date) => setState(() => licExpiryDate = date),
                          ),
                          SizedBox(height: 15.h),
                          _buildDatePickerField(
                            "Date of Birth",
                            dob,
                            (date) => setState(() => dob = date),
                          ),
                          SizedBox(height: 15.h),
                          _buildDatePickerField(
                            "Last Drug Test",
                            lastDrugTest,
                            (date) => setState(() => lastDrugTest = date),
                          ),
                          SizedBox(height: 15.h),
                          _buildDatePickerField(
                            "Date of Hire",
                            dateOfHire,
                            (date) => setState(() => dateOfHire = date),
                          ),
                          SizedBox(height: 15.h),
                          _buildDatePickerField(
                            "Date of Termination",
                            dateOfTermination,
                            (date) => setState(() => dateOfTermination = date),
                          ),
                          SizedBox(height: 15.h),
                          _buildEditableField(
                            "Social Security Number",
                            TextInputType.number,
                            socialSecurityController,
                            MaterialCommunityIcons.shield_account,
                          ),
                        ],
                      ),
                    // Vehicle assignment section (Visible for SubOwner, Driver, Manager, Accountant)
                    if (selectedRole != null &&
                        selectedRole != "Vendor" &&
                        selectedRole != "Other Staff") ...[
                      SizedBox(height: 24.h),
                      Text(
                        "Assigned Vehicles",
                        style: appStyle(16, Colors.black, FontWeight.bold),
                      ),
                      SizedBox(height: 10.h),
                      Divider(),
                      ownerVehicles.isEmpty
                          ? Text("No vehicles available")
                          : Column(
                              children: ownerVehicles.map((vehicle) {
                                return CheckboxListTile(
                                  title: Text(
                                      "${vehicle['vehicleNumber']} (${vehicle['companyName']})"),
                                  value:
                                      selectedVehicles.contains(vehicle['id']),
                                  onChanged: (bool? selected) {
                                    setState(() {
                                      if (selected == true) {
                                        selectedVehicles.add(vehicle['id']);
                                      } else {
                                        selectedVehicles.remove(vehicle['id']);
                                      }
                                    });
                                  },
                                );
                              }).toList(),
                            ),
                    ],

                    // Permissions sections
                    if (selectedRole != null &&
                        selectedRole != "Vendor" &&
                        selectedRole != "Other Staff") ...[
                      // Record access section
                      SizedBox(height: 24.h),
                      Text(
                        "Record Access",
                        style: appStyle(16, Colors.black, FontWeight.bold),
                      ),
                      SizedBox(height: 10.h),
                      Divider(),
                      Column(
                        children: recordAccessCheckBox.map((access) {
                          return CheckboxListTile(
                            title: Text(access),
                            value: selectedRecordAccess.contains(access),
                            onChanged: (bool? selected) {
                              setState(() {
                                if (selected == true) {
                                  selectedRecordAccess.add(access);
                                } else {
                                  selectedRecordAccess.remove(access);
                                }
                              });
                            },
                          );
                        }).toList(),
                      ),

                      // Expenses permission section
                      SizedBox(height: 15.h),
                      Text(
                        "Expenses Permission",
                        style: appStyle(16, Colors.black, FontWeight.bold),
                      ),
                      SizedBox(height: 10.h),
                      Divider(),
                      Column(
                        children: expensesPermissionCheckBox.map((permission) {
                          return CheckboxListTile(
                            title: Text(permission),
                            value:
                                selectedExpensesPermission.contains(permission),
                            onChanged: (bool? selected) {
                              setState(() {
                                if (selected == true) {
                                  selectedExpensesPermission.add(permission);
                                } else {
                                  selectedExpensesPermission.remove(permission);
                                }
                              });
                            },
                          );
                        }).toList(),
                      ),
                    ],

                    SizedBox(height: 15.h),
                    if (isOfficeRole(selectedRole)) ...[
                      Column(
                        children: [
                          // Cheque Permission
                          Text(
                            "Cheque Permission",
                            style: appStyle(16, Colors.black, FontWeight.bold),
                          ),
                          SizedBox(height: 10.h),
                          Divider(),
                          Column(
                            children:
                                chequePermissionCheckBox.map((permission) {
                              return CheckboxListTile(
                                title: Text(permission),
                                value: selectedChequePermission
                                    .contains(permission),
                                onChanged: (bool? selected) {
                                  setState(() {
                                    if (selected == true) {
                                      selectedChequePermission.add(permission);
                                    } else {
                                      selectedChequePermission
                                          .remove(permission);
                                    }
                                  });
                                },
                              );
                            }).toList(),
                          ),

                          // Dispatch Permission
                          SizedBox(height: 15.h),
                          Text(
                            "Dispatch Permission",
                            style: appStyle(16, Colors.black, FontWeight.bold),
                          ),
                          SizedBox(height: 10.h),
                          Divider(),
                          Column(
                            children:
                                dispatchPermissionCheckBox.map((permission) {
                              return CheckboxListTile(
                                title: Text(permission),
                                value: selectedDispatchPermission
                                    .contains(permission),
                                onChanged: (bool? selected) {
                                  setState(() {
                                    if (selected == true) {
                                      selectedDispatchPermission
                                          .add(permission);
                                    } else {
                                      selectedDispatchPermission
                                          .remove(permission);
                                    }
                                  });
                                },
                              );
                            }).toList(),
                          ),
                        ],
                      ),
                    ],

                    if (selectedRole == "Driver") ...[
                      //payment type access
                      Text(
                        "Assign Payment Type Access",
                        style: appStyle(16, Colors.black, FontWeight.bold),
                      ),
                      SizedBox(height: 10.h),
                      Divider(),

                      Padding(
                        padding: const EdgeInsets.only(left: 10, right: 10),
                        child: DropdownButtonFormField<String>(
                          hint: Text("Select Pay Type"),
                          value: selectedPayType,
                          onChanged: (String? newValue) {
                            setState(() {
                              selectedPayType = newValue;
                            });
                          },
                          items: payTypeModes.map((String payMode) {
                            return DropdownMenuItem<String>(
                              value: payMode,
                              child: Text(payMode),
                            );
                          }).toList(),
                        ),
                      ),
                      if (selectedPayType != null &&
                          selectedPayType!.isNotEmpty) ...[
                        SizedBox(height: 15.h),
                        _buildEditableField(
                          selectedPayType == "Per Mile"
                              ? "Per Mile Charge"
                              : selectedPayType == "Per Trip"
                                  ? "Per Trip Charge"
                                  : "${selectedPayType!} Charge",
                          const TextInputType.numberWithOptions(
                              decimal: true, signed: false),
                          perMileChargeController,
                          Icons.attach_money,
                        ),
                      ] else ...[
                        SizedBox(height: 15.h),
                        _buildEditableField(
                          "Per Mile Charge",
                          const TextInputType.numberWithOptions(
                              decimal: true, signed: false),
                          perMileChargeController,
                          Icons.attach_money,
                        ),
                      ],
                    ],

                    // Update button
                    SizedBox(height: 24.h),
                    CustomButton(
                      text: "Update Member",
                      onPress: _updateMember,
                      color: kPrimary,
                    ),
                    SizedBox(height: 24.h),
                  ],
                ),
              ),
            ),
    );
  }

  Widget _buildDirectoryContactForm() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        SizedBox(height: 15.h),
        _buildEditableField(
          selectedRole == "Vendor" ? "Vendor Name*" : "Name*",
          TextInputType.text,
          nameController,
          MaterialCommunityIcons.account,
        ),
        SizedBox(height: 15.h),
        _buildEditableField(
          "Email (Optional)",
          TextInputType.emailAddress,
          emailController,
          MaterialCommunityIcons.email,
        ),
        SizedBox(height: 15.h),
        _buildEditableField(
          "Phone Number (Optional)",
          TextInputType.phone,
          phoneController,
          MaterialCommunityIcons.phone,
        ),
        SizedBox(height: 15.h),
        _buildEditableField(
          "Address (Optional)",
          TextInputType.streetAddress,
          addressController,
          MaterialCommunityIcons.home,
        ),
        SizedBox(height: 15.h),
        _buildEditableField(
          "City (Optional)",
          TextInputType.text,
          cityController,
          MaterialCommunityIcons.city,
        ),
        SizedBox(height: 15.h),
        _buildEditableField(
          "State (Optional)",
          TextInputType.text,
          stateController,
          Icons.map,
        ),
        SizedBox(height: 15.h),
        _buildEditableField(
          "Country (Optional)",
          TextInputType.text,
          countryController,
          Icons.public,
        ),
        SizedBox(height: 15.h),
        _buildEditableField(
          "Zip Code (Optional)",
          TextInputType.number,
          postalController,
          Icons.local_post_office,
        ),
        SizedBox(height: 15.h),
      ],
    );
  }

  Widget _buildEditableField(
    String hint,
    TextInputType type,
    TextEditingController controller,
    IconData icon,
  ) {
    return TextFieldInputWidget(
      hintText: hint,
      textInputType: type,
      textEditingController: controller,
      icon: icon,
    );
  }

  Widget _buildDatePickerField(
    String label,
    DateTime? selectedDate,
    Function(DateTime?) onDateSelected,
  ) {
    return GestureDetector(
      onTap: () => _selectDate(context, selectedDate, onDateSelected),
      child: AbsorbPointer(
        child: Container(
          margin: EdgeInsets.symmetric(vertical: 4.0.h),
          decoration: BoxDecoration(
            color: Colors.white,
            borderRadius: BorderRadius.circular(12.0.r),
          ),
          child: TextField(
            decoration: InputDecoration(
              labelText: label,
              border: OutlineInputBorder(
                borderRadius: BorderRadius.circular(12.0),
                borderSide: BorderSide(
                  color: Colors.grey.shade300,
                  width: 1.0,
                ),
              ),
              focusedBorder: OutlineInputBorder(
                borderRadius: BorderRadius.circular(12.0),
                borderSide: BorderSide(
                  color: Colors.grey.shade300,
                  width: 1.0,
                ),
              ),
              enabledBorder: OutlineInputBorder(
                borderRadius: BorderRadius.circular(12.0),
                borderSide: BorderSide(
                  color: Colors.grey.shade300,
                  width: 1.0,
                ),
              ),
              filled: true,
              fillColor: Colors.white,
              contentPadding: const EdgeInsets.all(8),
              labelStyle: appStyle(14, kPrimary, FontWeight.bold),
              suffixIcon: Icon(Icons.calendar_today, size: 20),
            ),
            controller: TextEditingController(
              text: selectedDate == null
                  ? ''
                  : DateFormat('MM-dd-yyyy').format(selectedDate),
            ),
          ),
        ),
      ),
    );
  }

  Future<void> _updateMember() async {
    if (selectedRoleCategory == null) {
      showToastMessage("Error", "Please select a role", Colors.red);
      return;
    }
    if (selectedRoleCategory == kTeamMemberCategory) {
      final resolved = resolveOfficeRole(officeRoleController.text);
      if (resolved == null) {
        showToastMessage(
          "Role Required",
          "Please enter or select a role name",
          Colors.red,
        );
        return;
      }
      selectedRole = resolved;
    }

    final bool isDirectoryRole =
        selectedRole == "Other Staff" || selectedRole == "Vendor";
    if (nameController.text.trim().isEmpty ||
        (!isDirectoryRole &&
            (emailController.text.trim().isEmpty ||
                phoneController.text.trim().isEmpty)) ||
        selectedRole == null) {
      showToastMessage("Error", "Required fields are missing", Colors.red);
      return;
    }

    try {
      // Update email via Cloud Function (handles both Auth-backed and directory-only docs)
      if (emailController.text.trim() != originalEmail.trim()) {
        await _callUpdateEmailFunction(
          userId: widget.memberId,
          newEmail: emailController.text.trim(),
        );
      }

      // Prepare update data
      Map<String, dynamic> updateData = {
        "userName": nameController.text.trim(),
        "email": emailController.text.trim(),
        "email2": email2Controller.text,
        "companyName": companyController.text,
        "phoneNumber": phoneController.text,
        "telephone": telephoneController.text,
        "address": addressController.text,
        "city": cityController.text,
        "state": stateController.text,
        "country": countryController.text,
        "postalCode": postalController.text,
        "licenseNumber": licenseNumController.text,
        "socialSecurityNumber": socialSecurityController.text,
        "licenseExpiryDate": licExpiryDate,
        "dateOfBirth": dob,
        "lastDrugTestDate": lastDrugTest,
        "dateOfHire": dateOfHire,
        "dateOfTermination": dateOfTermination,
        "role": selectedRole, // This will be "SubOwner" for Co-Owner
        "isManager": selectedRole == "Manager",
        "isDriver": selectedRole == "Driver",
        "isVendor": selectedRole == "Vendor",
        "isAccountant": selectedRole == "Accountant",
        "isOtherStaff": selectedRole == "Other Staff",
        "payMode": selectedPayType ?? "",
        "payType": selectedPayType ?? "",
        "selectedPayType": selectedPayType ?? "",
        "perMileCharge": perMileChargeController.text.trim().isNotEmpty
            ? perMileChargeController.text.trim()
            : "0",
        "isView": selectedRecordAccess.contains("View"),
        "isEdit": selectedRecordAccess.contains("Edit"),
        "isAdd": selectedRecordAccess.contains("Add"),
        "chequePermission": {
          "view": selectedChequePermission.contains("View"),
          "edit": selectedChequePermission.contains("Edit"),
          "add": selectedChequePermission.contains("Add"),
        },
        "isCheque": selectedChequePermission.isNotEmpty,
        "dispatchPermission": {
          "view": selectedDispatchPermission.contains("View"),
          "edit": selectedDispatchPermission.contains("Edit"),
          "add": selectedDispatchPermission.contains("Add"),
        },
        "isDispatch": selectedDispatchPermission.isNotEmpty,
        "expensesPermission": {
          "view": selectedExpensesPermission.contains("View"),
          "edit": selectedExpensesPermission.contains("Edit"),
          "add": selectedExpensesPermission.contains("Add"),
        },
        "updated_at": FieldValue.serverTimestamp(),
      };

      // Remove null dates
      updateData.removeWhere((key, value) => value == null);

      // Update Firestore document
      await _firestore
          .collection('Users')
          .doc(widget.memberId)
          .update(updateData);

      // Update vehicle assignments (only for non-Vendor and non-Other Staff roles)
      if (selectedRole != "Vendor" && selectedRole != "Other Staff") {
        await _updateVehicleAssignments();
      }

      showToastMessage("Success", "Member updated successfully", Colors.green);
      Navigator.pop(context);
    } on FirebaseAuthException catch (e) {
      log("Auth Error: ${e.message}");
      showToastMessage("Error", e.message ?? "Update failed", Colors.red);
    } catch (e) {
      log("Update Error: $e");
      showToastMessage("Error", "Failed to update member", Colors.red);
    }
  }

  Future<void> _callUpdateEmailFunction({
    required String userId,
    required String newEmail,
  }) async {
    try {
      final HttpsCallable callable =
          FirebaseFunctions.instance.httpsCallable('updateUserEmail');

      final result = await callable.call(<String, dynamic>{
        'userId': userId,
        'newEmail': newEmail,
      });

      if (result.data['success'] != true) {
        throw FirebaseException(
          plugin: 'emailUpdate',
          message: 'Failed to update email through Cloud Function',
        );
      }
    } on FirebaseFunctionsException catch (e) {
      log('Cloud Function Error: ${e.code} ${e.message}');
      rethrow;
    }
  }

  Future<void> _updateVehicleAssignments() async {
    List<dynamic> currentVehicleIds =
        memberVehicles.map((v) => v['id']).toList();
    List<dynamic> toRemove = currentVehicleIds
        .where((id) => !selectedVehicles.contains(id))
        .toList();
    List<dynamic> toAdd = selectedVehicles
        .where((id) => !currentVehicleIds.contains(id))
        .toList();

    // Remove unselected vehicles
    for (String vehicleId in toRemove) {
      // First delete the DataServices documents
      await _deleteVehicleDataServices(vehicleId);
      await _firestore
          .collection('Users')
          .doc(widget.memberId)
          .collection('Vehicles')
          .doc(vehicleId)
          .delete();
    }

    // Add new vehicles
    for (String vehicleId in toAdd) {
      // Step 1: Copy the Vehicle document
      DocumentSnapshot vehicleDoc = await _firestore
          .collection('Users')
          .doc(widget.currentUId)
          .collection('Vehicles')
          .doc(vehicleId)
          .get();

      if (vehicleDoc.exists) {
        final Map<String, dynamic> vehicleData =
            vehicleDoc.data() as Map<String, dynamic>;

        await _firestore
            .collection('Users')
            .doc(widget.memberId)
            .collection('Vehicles')
            .doc(vehicleId)
            .set({
          ...vehicleData,
          'assigned_at': FieldValue.serverTimestamp(),
        });
      }

      // Step 2: Also copy all related DataServices
      QuerySnapshot dataServicesSnapshot = await _firestore
          .collection('Users')
          .doc(widget.currentUId)
          .collection('DataServices')
          .where('vehicleId', isEqualTo: vehicleId)
          .get();

      WriteBatch batch = _firestore.batch();

      for (var doc in dataServicesSnapshot.docs) {
        final data = doc.data() as Map<String, dynamic>;

        DocumentReference newDocRef = _firestore
            .collection('Users')
            .doc(widget.memberId)
            .collection('DataServices')
            .doc(doc.id);

        batch.set(newDocRef, data);
      }

      if (dataServicesSnapshot.docs.isNotEmpty) {
        await batch.commit();
      }
    }
  }

  Future<void> _deleteVehicleDataServices(String vehicleId) async {
    try {
      // Get all DataServices documents for this vehicle
      QuerySnapshot dataServicesSnapshot = await _firestore
          .collection('Users')
          .doc(widget.memberId)
          .collection('DataServices')
          .where('vehicleId', isEqualTo: vehicleId)
          .get();

      // Delete all matching documents in a batch
      WriteBatch batch = _firestore.batch();
      for (var doc in dataServicesSnapshot.docs) {
        batch.delete(doc.reference);
      }

      await batch.commit();
      log('Deleted ${dataServicesSnapshot.docs.length} DataServices documents for vehicle $vehicleId');
    } catch (e) {
      log('Error deleting DataServices for vehicle $vehicleId: $e');
      throw Exception('Failed to clean up vehicle data');
    }
  }

  @override
  void dispose() {
    nameController.dispose();
    phoneController.dispose();
    telephoneController.dispose();
    emailController.dispose();
    addressController.dispose();
    cityController.dispose();
    stateController.dispose();
    countryController.dispose();
    postalController.dispose();
    licenseNumController.dispose();
    socialSecurityController.dispose();
    officeRoleController.dispose();
    perMileChargeController.dispose();
    super.dispose();
  }
}
