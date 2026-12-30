import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:image_picker/image_picker.dart';
import 'dart:io';
import 'package:firebase_storage/firebase_storage.dart' as firebase_storage;
import 'package:get/get.dart';
import 'package:regal_service_d_app/utils/app_styles.dart';
import 'package:regal_service_d_app/views/app/myCompanies/my_companies_screen.dart';
import 'package:regal_service_d_app/widgets/custom_button.dart';
import 'package:regal_service_d_app/widgets/text_field.dart';
import '../../../utils/constants.dart';

class ProfileDetailsScreen extends StatefulWidget {
  const ProfileDetailsScreen({Key? key}) : super(key: key);

  @override
  _ProfileDetailsScreenState createState() => _ProfileDetailsScreenState();
}

class _ProfileDetailsScreenState extends State<ProfileDetailsScreen> {
  final String currentUId = FirebaseAuth.instance.currentUser!.uid;

  final TextEditingController _userNameController = TextEditingController();
  final TextEditingController _emailController = TextEditingController();
  final TextEditingController _phoneNumberController = TextEditingController();
  final TextEditingController _addressController = TextEditingController();
  final TextEditingController _companyNameController = TextEditingController();
  final TextEditingController _newPasswordController = TextEditingController();
  final TextEditingController _confirmPasswordController =
      TextEditingController();
  final TextEditingController _cityController = TextEditingController();
  final TextEditingController _stateController = TextEditingController();
  final TextEditingController _countryController = TextEditingController();

  // Country-specific registration controllers
  // USA : DOT NUMBER, MC NUMBER
  final TextEditingController _dotController = TextEditingController();
  final TextEditingController _mcController = TextEditingController();
  // CANADA : NSC, CVOR, NIR, CBSA
  final TextEditingController _nscController = TextEditingController();
  final TextEditingController _cvorController = TextEditingController();
  final TextEditingController _nirController = TextEditingController();
  final TextEditingController _cbsaController = TextEditingController();
  // MEXICO: RFC, FTP
  final TextEditingController _rfcController = TextEditingController();
  final TextEditingController _ftpController = TextEditingController();
  // UK : VOLN
  final TextEditingController _volnController = TextEditingController();
  // AUSTRALIA: ABN, HVA
  final TextEditingController _abnController = TextEditingController();
  final TextEditingController _hvaController = TextEditingController();

  String profilePictureUrl = "";
  String selectedVehicleRange = '';
  bool _hasEditedVehicleRange = false;
  String role = "";

  bool isLoading = false;
  bool _isPersonalDetailsExpanded = false;
  bool _isVehicleDetailsExpanded = false;
  bool _isChangePasswordExpanded = false;

  final List<String> vehicleRanges = [
    '1 to 1',
    '2 to 2',
    '3 to 5',
    '1 to 5',
    '1 to 10',
    '1 to 20',
    '1 to 30',
    '1 to 50',
    '1 to 100',
    '1 to 200',
    '1 to 500',
    'above 500'
  ];

  File? _image;

  Future<void> _uploadProfile() async {
    setState(() {
      isLoading = true;
    });
    try {
      String? imageUrl;
      if (_image != null) {
        imageUrl = await _uploadImage();
      } else if (_image == null) {
        imageUrl = profilePictureUrl;
      }
      // Uncomment below for Firebase functionality
      await FirebaseFirestore.instance
          .collection("Users")
          .doc(currentUId)
          .update({
        'userName': _userNameController.text,
        'email': _emailController.text,
        'phoneNumber': _phoneNumberController.text,
        'city': _cityController.text,
        'state': _stateController.text,
        'country': _countryController.text,
        'address': _addressController.text,
        'profilePicture': imageUrl,
        'companyName': _companyNameController.text,
        // Country-specific registration numbers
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
        "vehicleRange": selectedVehicleRange,
        "updated_at": DateTime.now(),
      }).then((value) {
        Navigator.pop(context);
      });
      setState(() {
        isLoading = false;
      });
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Profile updated successfully')),
      );
    } catch (e) {
      setState(() {
        isLoading = false;
      });
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Failed to update profile: $e')),
      );
    }
  }

  Future<String?> _uploadImage() async {
    try {
      // Upload image to Firebase Storage
      final ref = firebase_storage.FirebaseStorage.instance
          .ref()
          .child('profile_images')
          .child(currentUId)
          .child('profile_pic.jpg');

      await ref.putFile(_image!);

      // Get download URL
      final String downloadURL = await ref.getDownloadURL();

      return downloadURL;
    } catch (e) {
      print('Failed to upload image: $e');
      return null;
    }
  }

  void _getImage(ImageSource source) async {
    final pickedFile = await ImagePicker().pickImage(
      source: source,
      imageQuality: 50,
    );

    if (pickedFile != null) {
      setState(() {
        _image = File(pickedFile.path);
      });
    }
  }

  void _toggleSection(String section) {
    setState(() {
      if (section == 'personal') {
        _isPersonalDetailsExpanded = !_isPersonalDetailsExpanded;
        if (_isPersonalDetailsExpanded) {
          _isVehicleDetailsExpanded = false;
          _isChangePasswordExpanded = false;
        }
      } else if (section == 'vehicle') {
        _isVehicleDetailsExpanded = !_isVehicleDetailsExpanded;
        if (_isVehicleDetailsExpanded) {
          _isPersonalDetailsExpanded = false;
          _isChangePasswordExpanded = false;
        }
      } else if (section == 'password') {
        _isChangePasswordExpanded = !_isChangePasswordExpanded;
        if (_isChangePasswordExpanded) {
          _isPersonalDetailsExpanded = false;
          _isVehicleDetailsExpanded = false;
        }
      }
    });
  }

  @override
  void dispose() {
    _userNameController.dispose();
    _emailController.dispose();
    _phoneNumberController.dispose();
    _addressController.dispose();
    _companyNameController.dispose();
    _newPasswordController.dispose();
    _confirmPasswordController.dispose();
    _cityController.dispose();
    _stateController.dispose();
    _countryController.dispose();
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

  @override
  void initState() {
    super.initState();
    // Fetch user data from Firestore
    FirebaseFirestore.instance
        .collection("Users")
        .doc(currentUId)
        .get()
        .then((DocumentSnapshot snapshot) {
      final data = snapshot.data() as Map<String, dynamic>;
      // Update text fields with user data
      _userNameController.text = data['userName'] ?? '';
      _emailController.text = data['email'] ?? '';
      _phoneNumberController.text = data['phoneNumber'] ?? '';
      _addressController.text = data['address'] ?? '';
      _cityController.text = data['city'] ?? '';
      _stateController.text = data['state'] ?? '';
      _countryController.text = data['country'] ?? '';
      _companyNameController.text = data['companyName'] ?? '';
      _dotController.text = data['dot'] ?? '';
      _mcController.text = data['mc'] ?? '';
      _nscController.text = data['nsc'] ?? '';
      _cvorController.text = data['cvor'] ?? '';
      _nirController.text = data['nir'] ?? '';
      _cbsaController.text = data['cbsa'] ?? '';
      _rfcController.text = data['rfc'] ?? '';
      _ftpController.text = data['ftp'] ?? '';
      _volnController.text = data['voln'] ?? '';
      _abnController.text = data['abn'] ?? '';
      _hvaController.text = data['hva'] ?? '';
      selectedVehicleRange = data['vehicleRange'] ?? '';
      profilePictureUrl = data['profilePicture'] ?? '';
      role = data['role'] ?? '';
    }).catchError((error) {
      print("Failed to fetch user data: $error");
    });
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: Text('Profile Details'),
      ),
      body: isLoading
          ? Center(child: CircularProgressIndicator())
          : StreamBuilder(
              stream: FirebaseFirestore.instance
                  .collection("Users")
                  .doc(currentUId)
                  .snapshots(),
              builder: (BuildContext context,
                  AsyncSnapshot<DocumentSnapshot<Object?>> snapshot) {
                if (snapshot.hasError) {
                  return Text('Error: ${snapshot.error}');
                }
                if (snapshot.connectionState == ConnectionState.waiting) {
                  return CircularProgressIndicator();
                }
                final data = snapshot.data!.data() as Map<String, dynamic>;
                profilePictureUrl = data['profilePicture'] ?? '';
                _userNameController.text = data['userName'] ?? '';
                _emailController.text = data['email'] ?? '';
                _phoneNumberController.text = data['phoneNumber'] ?? '';
                _addressController.text = data['address'] ?? '';
                _companyNameController.text = data['companyName'] ?? '';
                if (!_hasEditedVehicleRange) {
                  selectedVehicleRange =
                      (data['vehicleRange'] ?? '').toString().trim();
                }
                role = data['role'] ?? '';
                _cityController.text = data['city'] ?? '';
                _stateController.text = data['state'] ?? '';
                _countryController.text = data['country'] ?? '';
                _dotController.text = data['dot'] ?? '';
                _mcController.text = data['mc'] ?? '';
                _nscController.text = data['nsc'] ?? '';
                _cvorController.text = data['cvor'] ?? '';
                _nirController.text = data['nir'] ?? '';
                _cbsaController.text = data['cbsa'] ?? '';
                _rfcController.text = data['rfc'] ?? '';
                _ftpController.text = data['ftp'] ?? '';
                _volnController.text = data['voln'] ?? '';
                _abnController.text = data['abn'] ?? '';
                _hvaController.text = data['hva'] ?? '';

                return data.isNotEmpty
                    ? SingleChildScrollView(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.center,
                          children: [
                            SizedBox(height: 20.0.h),

                            // Profile Picture and Edit Button
                            Stack(
                              children: [
                                CircleAvatar(
                                  radius: 50.r,
                                  backgroundImage: _image != null
                                      ? FileImage(
                                          _image!) // Show selected image
                                      : profilePictureUrl.isNotEmpty
                                          ? NetworkImage(
                                              profilePictureUrl) // Show Firebase image
                                          : AssetImage(
                                                  'assets/placeholder_image.png')
                                              as ImageProvider<Object>,
                                ),
                                Positioned(
                                  bottom: 0,
                                  right: 0,
                                  child: CircleAvatar(
                                    backgroundColor: kPrimary,
                                    child: IconButton(
                                      icon: Icon(Icons.camera_alt),
                                      color: Colors.white,
                                      onPressed: () {
                                        _getImage(ImageSource.gallery);
                                      },
                                    ),
                                  ),
                                ),
                              ],
                            ),
                            SizedBox(height: 30.0.h),

                            // Personal Details Section
                            _buildSectionCard(
                              context,
                              title: "Personal Details",
                              icon: Icons.person,
                              isExpanded: _isPersonalDetailsExpanded,
                              onToggle: () => _toggleSection('personal'),
                              onTap: () {},
                              isAddIconEnabled: false,
                              children: [
                                TextFieldInputWidget(
                                  hintText: "Username",
                                  textEditingController: _userNameController,
                                  textInputType: TextInputType.text,
                                  icon: Icons.abc,
                                  isIconApply: false,
                                ),
                                TextFieldInputWidget(
                                  hintText: "Email",
                                  textEditingController: _emailController,
                                  textInputType: TextInputType.emailAddress,
                                  icon: Icons.abc,
                                  isIconApply: false,
                                  enabled: false,
                                ),
                                TextFieldInputWidget(
                                  hintText: "Phone Number",
                                  textEditingController: _phoneNumberController,
                                  textInputType: TextInputType.number,
                                  icon: Icons.abc,
                                  isIconApply: false,
                                ),
                                TextFieldInputWidget(
                                  hintText: "Address",
                                  textEditingController: _addressController,
                                  textInputType: TextInputType.streetAddress,
                                  icon: Icons.abc,
                                  isIconApply: false,
                                ),
                                TextFieldInputWidget(
                                  hintText: "City",
                                  textEditingController: _cityController,
                                  textInputType: TextInputType.streetAddress,
                                  icon: Icons.abc,
                                  isIconApply: false,
                                ),
                                TextFieldInputWidget(
                                  hintText: "State",
                                  textEditingController: _stateController,
                                  textInputType: TextInputType.streetAddress,
                                  icon: Icons.abc,
                                  isIconApply: false,
                                ),
                                TextFieldInputWidget(
                                  hintText: "Country",
                                  textEditingController: _countryController,
                                  textInputType: TextInputType.streetAddress,
                                  icon: Icons.abc,
                                  isIconApply: false,
                                ),
                                role == "Owner"
                                    ? TextFieldInputWidget(
                                        hintText: "Company Name",
                                        textEditingController:
                                            _companyNameController,
                                        textInputType: TextInputType.text,
                                        icon: Icons.abc,
                                        isIconApply: false,
                                      )
                                    : SizedBox(),
                                _buildCountrySpecificProfileFields(
                                    _countryController.text),
                                SizedBox(height: 10.0.h),
                                role == "Owner"
                                    ? () {
                                        final String? currentRangeValue =
                                            selectedVehicleRange
                                                    .trim()
                                                    .isNotEmpty
                                                ? selectedVehicleRange.trim()
                                                : null;
                                        final List<String>
                                            availableVehicleRanges = [
                                          ...vehicleRanges,
                                          if (currentRangeValue != null &&
                                              !vehicleRanges
                                                  .contains(currentRangeValue))
                                            currentRangeValue,
                                        ].toSet().toList();

                                        return DropdownButtonFormField<String>(
                                          decoration: InputDecoration(
                                            labelText: "Number of Vehicles",
                                            labelStyle: appStyle(15, kPrimary,
                                                FontWeight.normal),
                                            fillColor: Colors.white,
                                            filled: true,
                                            focusedBorder: OutlineInputBorder(
                                              borderRadius:
                                                  BorderRadius.circular(
                                                      12.0), // Rounded corners
                                              borderSide: BorderSide(
                                                color: Colors.grey
                                                    .shade300, // Border color
                                                width: 1.0,
                                              ),
                                            ),
                                            enabledBorder: OutlineInputBorder(
                                              borderRadius:
                                                  BorderRadius.circular(
                                                      12.0), // Rounded corners
                                              borderSide: BorderSide(
                                                color: Colors.grey
                                                    .shade300, // Border color
                                                width: 1.0,
                                              ),
                                            ),
                                            border: OutlineInputBorder(
                                              borderRadius:
                                                  BorderRadius.circular(
                                                      12.0), // Rounded corners
                                              borderSide: BorderSide(
                                                color: Colors.grey
                                                    .shade300, // Border color
                                                width: 1.0,
                                              ),
                                            ),
                                            contentPadding:
                                                const EdgeInsets.all(8),
                                          ),
                                          value: currentRangeValue,
                                          icon:
                                              const Icon(Icons.arrow_drop_down),
                                          items: availableVehicleRanges
                                              .map((String range) {
                                            return DropdownMenuItem<String>(
                                              value: range,
                                              child: Text(range),
                                            );
                                          }).toList(),
                                          onChanged: (value) {
                                            if (value != null) {
                                              _hasEditedVehicleRange = true;
                                              selectedVehicleRange = value;
                                            }
                                          },
                                          validator: (value) {
                                            if (value == null ||
                                                value.isEmpty) {
                                              return "Please select a vehicle range";
                                            }
                                            return null;
                                          },
                                        );
                                      }()
                                    : SizedBox(),
                              ],
                            ),
                            // SizedBox(height: 20.0.h),

                            // Vehicle Details Section
                            // _buildSectionCard(
                            //   context,
                            //   title: "Vehicle Details",
                            //   icon: Icons.directions_car,
                            //   isExpanded: _isVehicleDetailsExpanded,
                            //   onToggle: () => _toggleSection('vehicle'),
                            //   onTap: () async {
                            //     var result = await Navigator.push(
                            //       context,
                            //       MaterialPageRoute(
                            //         builder: (context) => AddVehicleScreen(),
                            //       ),
                            //     );
                            //     if (result != null) {
                            //       String? company = result['company'];
                            //       String? vehicleNumber =
                            //           result['vehicleNumber'];
                            //       log("Company: $company, Vehicle Number: $vehicleNumber");
                            //     }
                            //   },
                            //   isAddIconEnabled: true,
                            //   children: [
                            //     StreamBuilder(
                            //       stream: FirebaseFirestore.instance
                            //           .collection("Users")
                            //           .doc(currentUId)
                            //           .collection('Vehicles')
                            //           .snapshots(),
                            //       builder: (BuildContext context,
                            //           AsyncSnapshot<
                            //                   QuerySnapshot<
                            //                       Map<String, dynamic>>>
                            //               snapshot) {
                            //         if (snapshot.hasError) {
                            //           return Text('Error: ${snapshot.error}');
                            //         }
                            //         if (snapshot.connectionState ==
                            //             ConnectionState.waiting) {
                            //           return CircularProgressIndicator();
                            //         }
                            //         if (!snapshot.hasData ||
                            //             snapshot.data!.docs.isEmpty) {
                            //           return Text("No Vehicles Added");
                            //         }

                            //         final vehicles = snapshot.data!.docs;
                            //         vehicles.sort((a, b) => a['vehicleNumber']
                            //             .compareTo(b['vehicleNumber']));
                            //         return ListView.builder(
                            //           shrinkWrap: true,
                            //           itemCount: vehicles.length,
                            //           itemBuilder: (context, index) {
                            //             final vehicle = vehicles[index];
                            //             final bool isActive = vehicle['active'];
                            //             final vehicleNumber =
                            //                 vehicle['vehicleNumber'];
                            //             final vehicleCompanyName =
                            //                 vehicle['companyName'];
                            //             return buildVehicleNameEditDeleteSection(
                            //               vehicleNumber,
                            //               vehicleCompanyName,
                            //               () => _editVehicle(
                            //                   vehicle.id,
                            //                   vehicle['company'],
                            //                   vehicle['vehicleNumber']),
                            //               () => _deleteVehicle(vehicle.id),
                            //               isActive,
                            //               (value) async {
                            //                 final vehicleId = vehicle.id;

                            //                 // Update the vehicle status
                            //                 await FirebaseFirestore.instance
                            //                     .collection("Users")
                            //                     .doc(currentUId)
                            //                     .collection('Vehicles')
                            //                     .doc(vehicleId)
                            //                     .update({'active': value}).then(
                            //                         (_) async {
                            //                   showToastMessage(
                            //                       "Msg",
                            //                       "Vehicle Status Updated",
                            //                       kSecondary);

                            //                   // Fetch all DataServices documents where vehicleId matches
                            //                   final dataServicesSnapshot =
                            //                       await FirebaseFirestore
                            //                           .instance
                            //                           .collection("Users")
                            //                           .doc(currentUId)
                            //                           .collection(
                            //                               'DataServices')
                            //                           .where("vehicleId",
                            //                               isEqualTo: vehicleId)
                            //                           .get();

                            //                   // Check if DataServices exists
                            //                   if (dataServicesSnapshot
                            //                       .docs.isNotEmpty) {
                            //                     final batch = FirebaseFirestore
                            //                         .instance
                            //                         .batch();

                            //                     for (var doc
                            //                         in dataServicesSnapshot
                            //                             .docs) {
                            //                       batch.update(doc.reference,
                            //                           {'active': value});
                            //                     }

                            //                     await batch.commit();
                            //                   }
                            //                 });
                            //               },
                            //             );
                            //           },
                            //         );
                            //       },
                            //     ),
                            //   ],
                            // ),

                            SizedBox(height: 16.0.h),
                            if (role == "Owner" || role == "SubOwner") ...[
                              // My Companies Card
                              Container(
                                margin: EdgeInsets.symmetric(horizontal: 16.w),
                                decoration: BoxDecoration(
                                  color: Colors.white,
                                  borderRadius: BorderRadius.circular(16.r),
                                  border:
                                      Border.all(color: Colors.grey.shade200),
                                  boxShadow: [
                                    BoxShadow(
                                      color: Colors.black.withOpacity(0.03),
                                      blurRadius: 8,
                                      offset: const Offset(0, 2),
                                    ),
                                  ],
                                ),
                                child: ListTile(
                                  contentPadding: EdgeInsets.symmetric(
                                      horizontal: 16.w, vertical: 6.h),
                                  leading: Container(
                                    padding: EdgeInsets.all(10.w),
                                    decoration: BoxDecoration(
                                      color: kPrimary.withOpacity(0.1),
                                      borderRadius: BorderRadius.circular(12.r),
                                    ),
                                    child: Icon(Icons.business,
                                        color: kPrimary, size: 22.sp),
                                  ),
                                  title: Text(
                                    "My Companies",
                                    style: appStyle(15, kDark, FontWeight.bold),
                                  ),
                                  subtitle: Text(
                                    "Manage multiple company profiles, DOT & MC",
                                    style:
                                        appStyle(11, kGray, FontWeight.normal),
                                  ),
                                  trailing: const Icon(Icons.arrow_forward_ios,
                                      size: 14, color: kGray),
                                  onTap: () =>
                                      Get.to(() => const MyCompaniesScreen()),
                                ),
                              ),
                              SizedBox(height: 16.0.h),
                            ],

                            // Change Password Section
                            _buildSectionCard(
                              context,
                              title: "Change Password",
                              icon: Icons.lock,
                              isExpanded: _isChangePasswordExpanded,
                              onToggle: () => _toggleSection('password'),
                              onTap: () {},
                              isAddIconEnabled: false,
                              children: [
                                TextFieldInputWidget(
                                  hintText: "Enter New Password",
                                  textEditingController: _newPasswordController,
                                  textInputType: TextInputType.visiblePassword,
                                  isIconApply: false,
                                  icon: Icons.abc,
                                  isPass: true,
                                ),
                                TextFieldInputWidget(
                                  hintText: "Confirm New Password",
                                  textEditingController:
                                      _confirmPasswordController,
                                  textInputType: TextInputType.visiblePassword,
                                  isIconApply: false,
                                  isPass: false,
                                  icon: Icons.abc,
                                ),
                              ],
                            ),
                            SizedBox(height: 100.0.h),
                          ],
                        ),
                      )
                    : Center(child: Text("Data Not Found"));
              }),
      bottomSheet: Container(
        margin: EdgeInsets.all(12),
        height: 60.h,
        child: CustomButton(
          text: "Upload Profile",
          onPress: _uploadProfile,
          color: kPrimary,
        ),
      ),
    );
  }

  Container buildVehicleNameEditDeleteSection(
      String vehcileName,
      String vehicleCompany,
      void Function()? onEditPress,
      void Function()? onDeletePress,
      bool isActive,
      ValueChanged<bool> onSwitchChanged) {
    return Container(
      margin: EdgeInsets.symmetric(vertical: 2.0.h),
      padding: EdgeInsets.symmetric(vertical: 1.0.h, horizontal: 2.w),
      width: double.maxFinite,
      height: 40.h,
      decoration: BoxDecoration(
        // color: kWhite.withOpacity(0.8),
        borderRadius: BorderRadius.circular(12.r),
      ),
      child: Row(
        children: [
          SizedBox(
            width: 190.w,
            child: Text(
              "${vehcileName} (${vehicleCompany})",
              textAlign: TextAlign.left,
              style: appStyle(13, kDark, FontWeight.normal),
            ),
          ),
          Expanded(child: SizedBox()),
          Switch(
            value: isActive,
            activeColor: kPrimary,
            onChanged: onSwitchChanged,
          ),
        ],
      ),
    );
  }

  Widget _buildSectionCard(
    BuildContext context, {
    required String title,
    required IconData icon,
    required bool isExpanded,
    required Function onToggle,
    required Function()? onTap,
    required List<Widget> children,
    required bool isAddIconEnabled,
  }) {
    return Padding(
      padding: EdgeInsets.symmetric(horizontal: 15.w),
      child: Container(
        decoration: BoxDecoration(
          border: Border.all(color: kSecondary.withOpacity(0.1)),
          borderRadius: BorderRadius.circular(20.r),
          color: kWhite.withOpacity(0.1),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            GestureDetector(
              onTap: () => onToggle(),
              child: Padding(
                padding: EdgeInsets.all(15.w),
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Row(
                      children: [
                        Icon(icon, color: kPrimary),
                        SizedBox(width: 10.w),
                        Text(
                          title,
                          style: kIsWeb
                              ? TextStyle()
                              : TextStyle(
                                  fontSize: 18.sp,
                                  fontWeight: FontWeight.w500,
                                ),
                        ),
                      ],
                    ),
                    isAddIconEnabled
                        ? SizedBox()
                        : Expanded(child: Container()),
                    Icon(
                      isExpanded
                          ? Icons.keyboard_arrow_up
                          : Icons.keyboard_arrow_down,
                      color: kPrimary,
                    ),
                    isAddIconEnabled
                        ? GestureDetector(
                            onTap: onTap,
                            child: CircleAvatar(
                              backgroundColor: kPrimary,
                              radius: 15.r,
                              child: Icon(
                                Icons.add,
                                color: kWhite,
                                size: 25.r,
                              ),
                            ),
                          )
                        : SizedBox(),
                  ],
                ),
              ),
            ),
            AnimatedContainer(
              duration: Duration(milliseconds: 300),
              height: isExpanded ? null : 0.0,
              padding: EdgeInsets.symmetric(horizontal: 15.w),
              child: isExpanded ? Column(children: children) : null,
            ),
          ],
        ),
      ),
    );
  }

  // Future<void> _editVehicle(
  //     String vehicleId, String? company, String? vehicleNumber) async {
  //   final result = await Navigator.push(
  //     context,
  //     MaterialPageRoute(
  //       builder: (context) => AddVehicleScreen(),
  //     ),
  //   );

  //   if (result != null) {
  //     String? updatedCompany = result['company'];
  //     String? updatedVehicleNumber = result['vehicleNumber'];

  //     try {
  //       await FirebaseFirestore.instance
  //           .collection("Users")
  //           .doc(currentUId)
  //           .collection("Vehicles")
  //           .doc(vehicleId)
  //           .update({
  //         'company': updatedCompany,
  //         'vehicleNumber': updatedVehicleNumber,
  //         'updatedAt': DateTime.now(),
  //       });

  //       ScaffoldMessenger.of(context).showSnackBar(
  //         SnackBar(content: Text('Vehicle updated successfully')),
  //       );
  //     } catch (e) {
  //       ScaffoldMessenger.of(context).showSnackBar(
  //         SnackBar(content: Text('Failed to update vehicle: $e')),
  //       );
  //     }
  //   }
  // }

  // Future<void> _deleteVehicle(String vehicleId) async {
  //   try {
  //     await FirebaseFirestore.instance
  //         .collection("Users")
  //         .doc(currentUId)
  //         .collection("Vehicles")
  //         .doc(vehicleId)
  //         .delete();
  //     ScaffoldMessenger.of(context).showSnackBar(
  //       SnackBar(content: Text('Vehicle deleted successfully')),
  //     );
  //   } catch (e) {
  //     ScaffoldMessenger.of(context).showSnackBar(
  //       SnackBar(content: Text('Failed to delete vehicle: $e')),
  //     );
  //   }
  // }

  Widget _buildCountrySpecificProfileFields(String countryRaw) {
    final country = countryRaw.trim().toLowerCase();

    if (country == 'canada' || country == 'ca') {
      return Column(
        children: [
          TextFieldInputWidget(
            hintText: "NSC Number",
            textEditingController: _nscController,
            textInputType: TextInputType.text,
            icon: Icons.badge_outlined,
            isIconApply: false,
          ),
          TextFieldInputWidget(
            hintText: "CVOR Number",
            textEditingController: _cvorController,
            textInputType: TextInputType.text,
            icon: Icons.badge_outlined,
            isIconApply: false,
          ),
          TextFieldInputWidget(
            hintText: "NIR Number",
            textEditingController: _nirController,
            textInputType: TextInputType.text,
            icon: Icons.badge_outlined,
            isIconApply: false,
          ),
          TextFieldInputWidget(
            hintText: "CBSA Carrier Code",
            textEditingController: _cbsaController,
            textInputType: TextInputType.text,
            icon: Icons.badge_outlined,
            isIconApply: false,
          ),
        ],
      );
    } else if (country == 'mexico' || country == 'mx') {
      return Column(
        children: [
          TextFieldInputWidget(
            hintText: "RFC Number",
            textEditingController: _rfcController,
            textInputType: TextInputType.text,
            icon: Icons.badge_outlined,
            isIconApply: false,
          ),
          TextFieldInputWidget(
            hintText: "FTP Number",
            textEditingController: _ftpController,
            textInputType: TextInputType.text,
            icon: Icons.badge_outlined,
            isIconApply: false,
          ),
        ],
      );
    } else if (country == 'uk' ||
        country == 'england' ||
        country == 'united kingdom' ||
        country == 'gb') {
      return Column(
        children: [
          TextFieldInputWidget(
            hintText: "VOLN",
            textEditingController: _volnController,
            textInputType: TextInputType.text,
            icon: Icons.badge_outlined,
            isIconApply: false,
          ),
        ],
      );
    } else if (country == 'australia' || country == 'au') {
      return Column(
        children: [
          TextFieldInputWidget(
            hintText: "ABN Number",
            textEditingController: _abnController,
            textInputType: TextInputType.text,
            icon: Icons.badge_outlined,
            isIconApply: false,
          ),
          TextFieldInputWidget(
            hintText: "HVA Number",
            textEditingController: _hvaController,
            textInputType: TextInputType.text,
            icon: Icons.badge_outlined,
            isIconApply: false,
          ),
        ],
      );
    } else {
      // Default to USA (DOT Number, MC Number)
      return Column(
        children: [
          TextFieldInputWidget(
            hintText: "DOT Number",
            textEditingController: _dotController,
            textInputType: TextInputType.text,
            icon: Icons.badge_outlined,
            isIconApply: false,
          ),
          TextFieldInputWidget(
            hintText: "MC Number",
            textEditingController: _mcController,
            textInputType: TextInputType.text,
            icon: Icons.badge_outlined,
            isIconApply: false,
          ),
        ],
      );
    }
  }
}
