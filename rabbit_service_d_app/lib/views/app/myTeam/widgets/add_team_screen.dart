import 'dart:developer';
import 'dart:io';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:cloud_functions/cloud_functions.dart';
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_vector_icons/flutter_vector_icons.dart';
import 'package:get/get.dart';
import 'package:intl/intl.dart';
import 'package:regal_service_d_app/utils/app_styles.dart';
import 'package:regal_service_d_app/utils/constants.dart';
import 'package:regal_service_d_app/views/app/myTeam/my_team_screen.dart';
import 'package:regal_service_d_app/widgets/custom_button.dart';
import 'package:regal_service_d_app/widgets/reusable_text.dart';
import '../../../../utils/show_toast_msg.dart';
import '../../../../widgets/text_field.dart';
import 'office_role_selector.dart';

class AddTeamMember extends StatefulWidget {
  const AddTeamMember({super.key, required this.currentUId});
  final String currentUId;

  @override
  State<AddTeamMember> createState() => _AddTeamMemberState();
}

class _AddTeamMemberState extends State<AddTeamMember> {
  // final String currentUId = FirebaseAuth.instance.currentUser!.uid;

  TextEditingController nameController = TextEditingController();
  TextEditingController phoneController = TextEditingController();
  TextEditingController telephoneController = TextEditingController();
  TextEditingController emailController = TextEditingController();
  TextEditingController email2Controller = TextEditingController();
  // TextEditingController companyController = TextEditingController();
  TextEditingController addressController = TextEditingController();
  TextEditingController cityController = TextEditingController();
  TextEditingController stateController = TextEditingController();
  TextEditingController countryController = TextEditingController();
  TextEditingController postalController = TextEditingController();
  TextEditingController licenseNumController = TextEditingController();
  TextEditingController socialSecurityController = TextEditingController();
  TextEditingController passController =
      TextEditingController(text: "12345678");
  TextEditingController perMileChargeController = TextEditingController();

  DateTime? licExpiryDate;
  DateTime? dob;
  DateTime? lastDrugTest;
  DateTime? dateOfHire;
  DateTime? dateOfTermination;
  bool areAllVehiclesSelected = false;

  var isUserAcCreated = false;
  final FirebaseFirestore _firestore = FirebaseFirestore.instance;

  List<Map<String, dynamic>> vehicles = [];
  List<String> selectedVehicles = [];
  String? selectedRole;
  String? selectedRoleCategory;
  final TextEditingController officeRoleController = TextEditingController();
  String? selectedPayType;
  List<String> selectedRecordAccess = [];
  List<String> selectedChequePermission = [];
  List<String> selectedDispatchPermission = [];
  List<String> selectedExpensesPermission = [];
  List<String> recordAccessCheckBox = [
    "View",
    "Edit",
    "Add",
  ];
  List<String> chequePermissionCheckBox = [
    "View",
    "Edit",
    "Add",
  ];
  List<String> dispatchPermissionCheckBox = [
    "View",
    "Edit",
    "Add",
  ];
  List<String> expensesPermissionCheckBox = [
    "View",
    "Edit",
    "Add",
  ];

  // Role lists are shared via office_role_selector.dart

  List<String> payTypeModes = [];

  @override
  void initState() {
    super.initState();
    payTypeModes = [
      "Per Mile",
      "Per Trip",
      // "Per Hour",
      // "Per Month",
    ];
    fetchOwnerVehiclesDetails();
  }

  Future<void> fetchOwnerVehiclesDetails() async {
    try {
      QuerySnapshot vehiclesSnapshot = await _firestore
          .collection('Users')
          .doc(widget.currentUId)
          .collection('Vehicles')
          .where('active', isEqualTo: true)
          .get();

      // Store fetched vehicle details into the list and sort alphabetically by vehicleNumber
      vehicles = vehiclesSnapshot.docs.map((doc) {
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
      vehicles.sort((a, b) => (a['vehicleNumber'] as String)
          .toLowerCase()
          .compareTo((b['vehicleNumber'] as String).toLowerCase()));

      setState(() {}); // Update the UI after fetching vehicles
    } catch (e) {
      log("Error fetching user vehicles: $e");
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      resizeToAvoidBottomInset: true,
      appBar: AppBar(
        title: ReusableText(
          text: "Add Member",
          style: appStyle(20, kDark, FontWeight.normal),
        ),
      ),
      body: SingleChildScrollView(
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
                      hint: Text("Select Role"),
                      initialValue: selectedRoleCategory,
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
                          if (newValue == "Driver") {
                            payTypeModes = [
                              "Per Mile",
                              "Per Trip",
                            ];
                          } else {
                            payTypeModes = [];
                          }
                          selectedPayType = null;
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
              SizedBox(height: 24.h),
              if (selectedRole == "Other Staff" || selectedRole == "Vendor")
                _buildDirectoryContactForm()
              else if (selectedRole != null ||
                  selectedRoleCategory == kTeamMemberCategory)
                Column(
                  children: [
                    buildTextFieldInputWidget(
                      "Enter member name*",
                      TextInputType.text,
                      nameController,
                      MaterialCommunityIcons.account,
                    ),
                    SizedBox(height: 15.h),
                    buildTextFieldInputWidget(
                      "Enter member cellphone*",
                      TextInputType.number,
                      phoneController,
                      MaterialCommunityIcons.phone,
                    ),
                    SizedBox(height: 15.h),
                    buildTextFieldInputWidget(
                      "Enter member telephone number",
                      TextInputType.number,
                      telephoneController,
                      MaterialCommunityIcons.phone,
                    ),
                    SizedBox(height: 15.h),
                    buildTextFieldInputWidget(
                      "Enter member email*",
                      TextInputType.emailAddress,
                      emailController,
                      MaterialCommunityIcons.email,
                    ),
                    SizedBox(height: 15.h),
                    buildTextFieldInputWidget(
                      "Enter member address",
                      TextInputType.streetAddress,
                      addressController,
                      MaterialCommunityIcons.home,
                    ),
                    SizedBox(height: 15.h),
                    buildTextFieldInputWidget(
                      "Enter member city*",
                      TextInputType.streetAddress,
                      cityController,
                      MaterialCommunityIcons.city,
                    ),
                    SizedBox(height: 15.h),
                    buildTextFieldInputWidget(
                      "Enter member state*",
                      TextInputType.streetAddress,
                      stateController,
                      MaterialCommunityIcons.city,
                    ),
                    SizedBox(height: 15.h),
                    buildTextFieldInputWidget(
                      "Enter member country*",
                      TextInputType.streetAddress,
                      countryController,
                      MaterialCommunityIcons.city,
                    ),
                    SizedBox(height: 15.h),
                    buildTextFieldInputWidget(
                      "Enter member postal/zip",
                      TextInputType.number,
                      postalController,
                      MaterialCommunityIcons.numeric,
                    ),
                    SizedBox(height: 15.h),
                    buildTextFieldInputWidget(
                      "Enter member license number",
                      TextInputType.text,
                      licenseNumController,
                      MaterialCommunityIcons.numeric,
                    ),
                    SizedBox(height: 15.h),
                    _buildDatePickerField(
                      label: 'License Expiry Date',
                      selectedDate: licExpiryDate,
                      onDateSelected: (date) {
                        setState(() {
                          licExpiryDate = date;
                        });
                      },
                    ),
                    SizedBox(height: 15.h),
                    _buildDatePickerField(
                      label: 'DOB',
                      selectedDate: dob,
                      onDateSelected: (date) {
                        setState(() {
                          dob = date;
                        });
                      },
                    ),
                    SizedBox(height: 15.h),

                    _buildDatePickerField(
                      label: 'Last drug test',
                      selectedDate: lastDrugTest,
                      onDateSelected: (date) {
                        setState(() {
                          lastDrugTest = date;
                        });
                      },
                    ),
                    SizedBox(height: 15.h),

                    _buildDatePickerField(
                      label: 'Date of hire',
                      selectedDate: dateOfHire,
                      onDateSelected: (date) {
                        setState(() {
                          dateOfHire = date;
                        });
                      },
                    ),

                    SizedBox(height: 15.h),

                    _buildDatePickerField(
                      label: 'Date of termination',
                      selectedDate: dateOfTermination,
                      onDateSelected: (date) {
                        setState(() {
                          dateOfTermination = date;
                        });
                      },
                    ),

                    SizedBox(height: 15.h),
                    buildTextFieldInputWidget(
                      "Enter social security number",
                      TextInputType.number,
                      socialSecurityController,
                      MaterialCommunityIcons.numeric,
                    ),
                    SizedBox(height: 15.h),
                    buildTextFieldInputWidget(
                      "Enter member password",
                      TextInputType.visiblePassword,
                      passController,
                      MaterialCommunityIcons.security,
                      isPass: true,
                    ),
                    // Vehicle selection with checkboxes
                  ],
                )
              else
                Text("Firstly select a role"),
              SizedBox(height: 10.h),
              // Vehicle assignment section
              if (selectedRole != null &&
                  selectedRole != "Vendor" &&
                  selectedRole != "Other Staff") ...[
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Text(
                      "Assign Vehicles (Optional)",
                      style: appStyle(16, Colors.black, FontWeight.bold),
                    ),

                    // Add the Select All/Deselect All button
                    if (vehicles.isNotEmpty)
                      GestureDetector(
                        onTap: () {
                          setState(() {
                            if (areAllVehiclesSelected) {
                              // Deselect all vehicles
                              selectedVehicles.clear();
                              areAllVehiclesSelected = false;
                            } else {
                              // Select all vehicles
                              selectedVehicles = vehicles
                                  .map((vehicle) => vehicle['id'] as String)
                                  .toList();
                              areAllVehiclesSelected = true;
                            }
                          });
                        },
                        child: Padding(
                          padding: const EdgeInsets.symmetric(vertical: 8.0),
                          child: Text(
                            areAllVehiclesSelected
                                ? "Deselect All"
                                : "Select All",
                            style: appStyle(14, kPrimary, FontWeight.bold),
                          ),
                        ),
                      ),
                  ],
                ),
                SizedBox(height: 15.h),
                Divider(),
                vehicles.isEmpty
                    ? Text("No Vehicles")
                    : Column(
                        children: vehicles.map((vehicle) {
                          return CheckboxListTile(
                            title: Text(
                                "${vehicle['vehicleNumber']} (${vehicle['companyName']})"),
                            value: selectedVehicles.contains(vehicle['id']),
                            onChanged: (bool? selected) {
                              setState(() {
                                if (selected == true) {
                                  selectedVehicles.add(vehicle['id']);
                                } else {
                                  selectedVehicles.remove(vehicle['id']);
                                }

                                // Update the "Select All" state
                                areAllVehiclesSelected =
                                    selectedVehicles.length == vehicles.length;
                              });
                            },
                          );
                        }).toList(),
                      ),
                SizedBox(height: 10.h),
              ],

              // Access and permissions sections
              if (selectedRole != null &&
                  selectedRole != "Vendor" &&
                  selectedRole != "Other Staff") ...[
                //record access
                Text(
                  "Assign Record Access",
                  style: appStyle(16, Colors.black, FontWeight.bold),
                ),
                SizedBox(height: 10.h),
                Divider(),

                Column(
                  children: recordAccessCheckBox.map((recordAccess) {
                    return CheckboxListTile(
                      title: Text(recordAccess),
                      value: selectedRecordAccess
                          .contains(recordAccess), // Check if selected
                      onChanged: (bool? selected) {
                        setState(() {
                          if (selected == true) {
                            selectedRecordAccess
                                .add(recordAccess); // Add to list
                            print(selectedRecordAccess);
                          } else {
                            selectedRecordAccess
                                .remove(recordAccess); // Remove from list
                          }
                        });
                      },
                    );
                  }).toList(),
                ),

                SizedBox(height: 15.h),

                // Expenses Permission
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
                      value: selectedExpensesPermission.contains(permission),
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
                      children: chequePermissionCheckBox.map((permission) {
                        return CheckboxListTile(
                          title: Text(permission),
                          value: selectedChequePermission.contains(permission),
                          onChanged: (bool? selected) {
                            setState(() {
                              if (selected == true) {
                                selectedChequePermission.add(permission);
                              } else {
                                selectedChequePermission.remove(permission);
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
                      children: dispatchPermissionCheckBox.map((permission) {
                        return CheckboxListTile(
                          title: Text(permission),
                          value:
                              selectedDispatchPermission.contains(permission),
                          onChanged: (bool? selected) {
                            setState(() {
                              if (selected == true) {
                                selectedDispatchPermission.add(permission);
                              } else {
                                selectedDispatchPermission.remove(permission);
                              }
                            });
                          },
                        );
                      }).toList(),
                    ),
                  ],
                ),
              ],
              SizedBox(height: 10.h),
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
                if (selectedPayType != null && selectedPayType!.isNotEmpty)
                  buildTextFieldInputWidget(
                    selectedPayType == "Per Mile"
                        ? "Enter per mile charge"
                        : selectedPayType == "Per Trip"
                            ? "Enter per trip charge"
                            : "Enter ${selectedPayType!} charge",
                    const TextInputType.numberWithOptions(
                        decimal: true, signed: false),
                    perMileChargeController,
                    Icons.attach_money,
                  )
                else
                  buildTextFieldInputWidget(
                    "Enter per mile charge",
                    const TextInputType.numberWithOptions(
                        decimal: true, signed: false),
                    perMileChargeController,
                    Icons.attach_money,
                  ),
              ],
              SizedBox(height: 24.h),
              isUserAcCreated
                  ? CircularProgressIndicator()
                  : CustomButton(
                      text: "Add Member",
                      onPress: () async {
                        // Validation by role
                        if (selectedRoleCategory == null) {
                          showToastMessage(
                              "Error", "Please select a role", Colors.red);
                          return;
                        } else if (selectedRoleCategory == kTeamMemberCategory) {
                          final resolved =
                              resolveOfficeRole(officeRoleController.text);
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

                        if (selectedRole == null) {
                          showToastMessage("Error",
                              "Please fill all required fields", Colors.red);
                          return;
                        } else if (selectedRole == "Other Staff" ||
                            selectedRole == "Vendor") {
                          if (nameController.text.trim().isEmpty) {
                            showToastMessage(
                              "Error",
                              selectedRole == "Vendor"
                                  ? "Please enter vendor name"
                                  : "Please enter name",
                              Colors.red,
                            );
                            return;
                          }
                        } else {
                          if (nameController.text.trim().isEmpty ||
                              emailController.text.trim().isEmpty ||
                              phoneController.text.trim().isEmpty ||
                              passController.text.trim().isEmpty ||
                              countryController.text.trim().isEmpty ||
                              stateController.text.trim().isEmpty ||
                              cityController.text.trim().isEmpty) {
                            showToastMessage("Error",
                                "Please fill all required fields", Colors.red);
                            return;
                          }
                        }

                        // Additional validation for Driver role
                        if (selectedRole == "Driver") {
                          if (selectedPayType == null) {
                            showToastMessage("Error",
                                "Please select a pay type", Colors.red);
                            return;
                          }
                        }

                        if (selectedRole == 'Driver' &&
                            selectedVehicles.isNotEmpty) {
                          List<Map<String, dynamic>> conflicts =
                              await checkVehicleConflicts(selectedVehicles);
                          if (conflicts.isNotEmpty) {
                            bool confirm = await showDialog(
                              context: context,
                              builder: (context) => AlertDialog(
                                title:
                                    const Text("Vehicle Assignment Conflict"),
                                content: SingleChildScrollView(
                                  child: Column(
                                    mainAxisSize: MainAxisSize.min,
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: [
                                      const Text(
                                          "The following vehicles are already assigned to other members:"),
                                      const SizedBox(height: 10),
                                      ...conflicts.map((conflict) => Padding(
                                            padding: const EdgeInsets.symmetric(
                                                vertical: 4.0),
                                            child: Text(
                                              "- ${conflict['vehicle']['companyName']} (${conflict['vehicle']['vehicleNumber']}) is assigned to ${conflict['existingMember']}",
                                              style: const TextStyle(
                                                  color: Colors.red),
                                            ),
                                          )),
                                      const SizedBox(height: 20),
                                      const Text(
                                          "Are you sure you want to assign these vehicles to both drivers?"),
                                    ],
                                  ),
                                ),
                                actions: [
                                  TextButton(
                                    onPressed: () =>
                                        Navigator.pop(context, false),
                                    child: const Text("Cancel"),
                                  ),
                                  TextButton(
                                    onPressed: () =>
                                        Navigator.pop(context, true),
                                    child: const Text("Proceed"),
                                  ),
                                ],
                              ),
                            );

                            if (confirm != true) {
                              return;
                            }
                          }
                        }

                        final bool isDirectoryRole =
                            selectedRole == "Other Staff" ||
                                selectedRole == "Vendor";
                        final bool hasEmail =
                            emailController.text.trim().isNotEmpty;

                        // Show email confirmation dialog only when email is provided
                        bool confirmCreate = true;
                        if (hasEmail) {
                          confirmCreate = await showDialog(
                                context: context,
                                builder: (context) => AlertDialog(
                                  title: const Text(
                                    "Confirm Email Address",
                                    style: TextStyle(
                                        fontSize: 18,
                                        fontWeight: FontWeight.bold),
                                  ),
                                  content: Column(
                                    mainAxisSize: MainAxisSize.min,
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: [
                                      Text(
                                        "Please verify that ${emailController.text.trim()} is correct.",
                                        style: const TextStyle(fontSize: 14),
                                      ),
                                      const SizedBox(height: 8),
                                      Text(
                                        isDirectoryRole
                                            ? "This optional email will be saved with the contact record."
                                            : "After creating this team member, you won't be able to change their email address. An invitation will be sent to this email for account activation.",
                                        style: const TextStyle(fontSize: 14),
                                      ),
                                    ],
                                  ),
                                  actions: [
                                    TextButton(
                                      onPressed: () =>
                                          Navigator.pop(context, false),
                                      child: const Text("Cancel",
                                          style: TextStyle(color: Colors.grey)),
                                    ),
                                    TextButton(
                                      onPressed: () =>
                                          Navigator.pop(context, true),
                                      child: const Text("Confirm",
                                          style: TextStyle(color: kPrimary)),
                                    ),
                                  ],
                                ),
                              ) ??
                              false;
                        }

                        if (confirmCreate == true) {
                          final resolvedPassword = isDirectoryRole
                              ? ''
                              : passController.text.trim();
                          // Proceed with member creation
                          createMemberWithCloudFunction(
                            name: nameController.text.trim(),
                            email: emailController.text.trim(),
                            phone: phoneController.text.trim(),
                            password: resolvedPassword,
                            currentUId: widget.currentUId,
                            selectedRole: selectedRole!,
                            selectedPayType: selectedPayType ?? "",
                            selectedVehicles: selectedVehicles,
                            perMileCharge: perMileChargeController.text,
                            selectedRecordAccess: selectedRecordAccess,
                            selectedChequeAccess:
                                selectedChequePermission.isNotEmpty
                                    ? ['Cheque']
                                    : [],
                            chequePermission: {
                              'view':
                                  selectedChequePermission.contains('View'),
                              'edit':
                                  selectedChequePermission.contains('Edit'),
                              'add': selectedChequePermission.contains('Add'),
                            },
                            dispatchPermission: {
                              'view':
                                  selectedDispatchPermission.contains('View'),
                              'edit':
                                  selectedDispatchPermission.contains('Edit'),
                              'add': selectedDispatchPermission.contains('Add'),
                            },
                            expensesPermission: {
                              'view':
                                  selectedExpensesPermission.contains('View'),
                              'edit':
                                  selectedExpensesPermission.contains('Edit'),
                              'add': selectedExpensesPermission.contains('Add'),
                            },
                          );
                        }
                      },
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
        buildTextFieldInputWidget(
          selectedRole == "Vendor" ? "Vendor Name*" : "Name*",
          TextInputType.text,
          nameController,
          MaterialCommunityIcons.account,
        ),
        SizedBox(height: 15.h),
        buildTextFieldInputWidget(
          "Email (Optional)",
          TextInputType.emailAddress,
          emailController,
          MaterialCommunityIcons.email,
        ),
        SizedBox(height: 15.h),
        buildTextFieldInputWidget(
          "Phone Number (Optional)",
          TextInputType.phone,
          phoneController,
          MaterialCommunityIcons.phone,
        ),
        SizedBox(height: 15.h),
        buildTextFieldInputWidget(
          "Address (Optional)",
          TextInputType.streetAddress,
          addressController,
          MaterialCommunityIcons.home,
        ),
        SizedBox(height: 15.h),
        buildTextFieldInputWidget(
          "City (Optional)",
          TextInputType.text,
          cityController,
          MaterialCommunityIcons.city,
        ),
        SizedBox(height: 15.h),
        buildTextFieldInputWidget(
          "State (Optional)",
          TextInputType.text,
          stateController,
          Icons.map,
        ),
        SizedBox(height: 15.h),
        buildTextFieldInputWidget(
          "Country (Optional)",
          TextInputType.text,
          countryController,
          Icons.public,
        ),
        SizedBox(height: 15.h),
        buildTextFieldInputWidget(
          "Zip Code (Optional)",
          TextInputType.number,
          postalController,
          Icons.local_post_office,
        ),
        SizedBox(height: 15.h),
      ],
    );
  }

  Widget _buildDatePickerField({
    required String label,
    required DateTime? selectedDate,
    required Function(DateTime?) onDateSelected,
  }) {
    return GestureDetector(
      onTap: () async {
        final DateTime? picked = await showDatePicker(
          context: context,
          initialDate: selectedDate ?? DateTime.now(),
          firstDate: DateTime(1900),
          lastDate: DateTime(2100),
        );
        if (picked != null && picked != selectedDate) {
          onDateSelected(picked);
        }
      },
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

  TextFieldInputWidget buildTextFieldInputWidget(
    String hintText,
    TextInputType type,
    TextEditingController controller,
    IconData icon, {
    bool isPass = false,
  }) {
    return TextFieldInputWidget(
      hintText: hintText,
      textInputType: type,
      textEditingController: controller,
      icon: icon,
      isPass: isPass,
    );
  }

  Future<void> createMemberWithCloudFunction({
    required String name,
    required String email,
    required String phone,
    required String password,
    required String currentUId,
    required String selectedRole,
    required String selectedPayType,
    required List<String> selectedVehicles,
    required String perMileCharge,
    required List<String> selectedRecordAccess,
    required List<String> selectedChequeAccess,
    required Map<String, dynamic> chequePermission,
    required Map<String, dynamic> dispatchPermission,
    required Map<String, dynamic> expensesPermission,
  }) async {
    setState(() {
      isUserAcCreated = true;
    });

    try {
      HttpsCallable callable =
          FirebaseFunctions.instance.httpsCallable('createTeamMember');
      final result = await callable.call({
        'name': name,
        'email': email,
        "email2": email2Controller.text,
        // 'companyName': companyController.text,
        'companyName': '',
        'phone': phone,
        'telephone': telephoneController.text,
        'address': addressController.text,
        'city': cityController.text,
        'state': stateController.text,
        'country': countryController.text,
        'postal': postalController.text,
        'licenseNum': licenseNumController.text,
        'socialSecurity': socialSecurityController.text,
        'password': password,
        'currentUId': currentUId,
        'selectedRole': selectedRole,
        'selectedPayType': selectedPayType,
        'selectedVehicles': selectedVehicles,
        'perMileCharge': perMileCharge,
        'selectedRecordAccess': selectedRecordAccess,
        'selectedChequeAccess': selectedChequeAccess,
        'chequePermission': chequePermission,
        'dispatchPermission': dispatchPermission,
        'expensesPermission': expensesPermission,
        'licExpiryDate': licExpiryDate?.toIso8601String(),
        'dob': dob?.toIso8601String(),
        'lastDrugTest': lastDrugTest?.toIso8601String(),
        'dateOfHire': dateOfHire?.toIso8601String(),
        'dateOfTermination': dateOfTermination?.toIso8601String(),
        'currentDeviceId': null,
        // 'lastLogin': FieldValue.serverTimestamp(),
        'createdFrom': Platform.isAndroid ? 'android' : 'ios',
      });

      if (result.data['success']) {
        showToastMessage("Success", "Team Member Created ", kSecondary);
        // Clear all controllers
        nameController.clear();
        emailController.clear();
        phoneController.clear();
        telephoneController.clear();
        addressController.clear();
        cityController.clear();
        stateController.clear();
        countryController.clear();
        postalController.clear();
        licenseNumController.clear();
        socialSecurityController.clear();
        passController.clear();
        perMileChargeController.clear();
        selectedVehicles.clear();
        selectedRole = "";
        selectedRecordAccess.clear();
        selectedChequeAccess.clear();
        selectedExpensesPermission.clear();
        licExpiryDate = null;
        dob = null;
        lastDrugTest = null;
        dateOfHire = null;
        dateOfTermination = null;

        setState(() {});

        Get.off(() => MyTeamScreen());
      }
    } catch (e) {
      showToastMessage("Error", "Email Id Already exists", Colors.red);
    } finally {
      setState(() {
        isUserAcCreated = false;
      });
    }
  }

  Future<List<Map<String, dynamic>>> checkVehicleConflicts(
      List<String> selectedVehicleIds) async {
    List<Map<String, dynamic>> conflicts = [];
    String ownerId = widget.currentUId;

    // Fetch all team members
    QuerySnapshot teamMembers = await FirebaseFirestore.instance
        .collection('Users')
        .where('createdBy', isEqualTo: ownerId)
        .where('isTeamMember', isEqualTo: true)
        .get();

    for (var member in teamMembers.docs) {
      String memberId = member.id;
      String memberName = member['userName'] ?? 'Unknown';

      // Fetch vehicles assigned to this team member
      QuerySnapshot vehicleSnapshot = await FirebaseFirestore.instance
          .collection('Users')
          .doc(memberId)
          .collection('Vehicles')
          .get();

      for (var vehicle in vehicleSnapshot.docs) {
        String vehicleId = vehicle.id;
        if (selectedVehicleIds.contains(vehicleId)) {
          conflicts.add({
            'vehicle': {
              'companyName': vehicle['companyName'] ?? 'Unknown Company',
              'vehicleNumber': vehicle['vehicleNumber'] ?? 'Unknown Number',
            },
            'existingMember': memberName,
          });
        }
      }
    }

    return conflicts; // Return conflicts if any exist
  }

  void handleError(FirebaseFunctionsException e) {
    String errorMessage = e.message ?? "An unknown error occurred.";
    if (e.code == 'already-exists') {
      errorMessage = "A user with this email already exists.";
    }
    showToastMessage("Error", errorMessage, Colors.red);
  }

  @override
  void dispose() {
    super.dispose();
    nameController.dispose();
    emailController.dispose();
    phoneController.dispose();
    passController.dispose();
    officeRoleController.dispose();
    perMileChargeController.dispose();
    telephoneController.dispose();
    addressController.dispose();
    email2Controller.dispose();
    // companyController.dispose();
    cityController.dispose();
    stateController.dispose();
    postalController.dispose();
    countryController.dispose();
    licenseNumController.dispose();
    socialSecurityController.dispose();
    dob = null;
    lastDrugTest = null;
    dateOfHire = null;
    dateOfTermination = null;
    selectedVehicles.clear();
  }
}
