import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:get/get.dart';
import 'package:google_maps_flutter/google_maps_flutter.dart';
import 'package:location/location.dart' as loc;
import 'package:regal_service_d_app/controllers/dashboard_controller.dart';
import 'package:regal_service_d_app/services/latlng_converter.dart';
import 'package:regal_service_d_app/utils/app_styles.dart';
import 'package:regal_service_d_app/utils/constants.dart';
import 'package:regal_service_d_app/utils/show_toast_msg.dart';
import 'package:regal_service_d_app/views/app/dashboard/widgets/add_vehicle_screen.dart';
import 'package:regal_service_d_app/widgets/custom_button.dart';
import 'dart:developer';
import '../../../../widgets/dashboard_search_text_field.dart';
import '../../address/address_management_screen.dart';
import '../../address/select_location_from_map.dart';

class FindMechanic extends StatefulWidget {
  const FindMechanic(
      {super.key,
      required this.controller,
      required this.setTab,
      required this.currentUId});

  final DashboardController controller;
  final Function? setTab;
  final String currentUId;

  @override
  State<FindMechanic> createState() => _FindMechanicState();
}

class _FindMechanicState extends State<FindMechanic> {
  // final String currentUId = FirebaseAuth.instance.currentUser!.uid;
  bool isAddressSelected = false;
  bool _hasCustomLocation = false;
  bool _isDetectingGps = false;
  bool _canPromptSaveLocation = false;
  bool _saveLocationChecked = false;
  String _selectedSaveAddressType = "Yard-1";
  bool _isSavingLocation = false;

  @override
  void initState() {
    super.initState();
    _detectCurrentLocationOnLoad();
  }

  Future<void> _detectCurrentLocationOnLoad() async {
    if (_isDetectingGps) return;
    setState(() => _isDetectingGps = true);

    try {
      final loc.Location location = loc.Location();
      bool serviceEnabled = await location.serviceEnabled();
      if (!serviceEnabled) {
        serviceEnabled = await location.requestService();
        if (!serviceEnabled) return;
      }

      loc.PermissionStatus permission = await location.hasPermission();
      if (permission == loc.PermissionStatus.denied) {
        permission = await location.requestPermission();
        if (permission != loc.PermissionStatus.granted &&
            permission != loc.PermissionStatus.grantedLimited) {
          return;
        }
      } else if (permission == loc.PermissionStatus.deniedForever) {
        return;
      }

      final locData = await location.getLocation();
      final double? lat = locData.latitude;
      final double? lng = locData.longitude;
      if (lat == null || lng == null) return;

      final resolvedAddress = await _resolveAddressFromCoords(lat, lng);
      if (!mounted) return;
      _applySelectedLocation(
        address: resolvedAddress,
        lat: lat,
        lng: lng,
        allowOptionalSave: false,
      );
    } catch (e) {
      log("Error auto-detecting current GPS location: $e");
    } finally {
      if (mounted) {
        setState(() => _isDetectingGps = false);
      }
    }
  }

  Future<String> _resolveAddressFromCoords(double lat, double lng) async {
    try {
      final apiAddr = await getAddressFromLatLng(lat, lng);
      if (apiAddr.trim().isNotEmpty && apiAddr != 'Address not found') {
        return apiAddr.trim();
      }
    } catch (e) {
      log("Google reverse geocode failed: $e");
    }

    try {
      final placemarkAddr = await getAddressFromLtLng("LatLng($lat, $lng)");
      if (placemarkAddr.trim().isNotEmpty) {
        return placemarkAddr.trim();
      }
    } catch (e) {
      log("Placemark reverse geocode failed: $e");
    }

    return "GPS: ${lat.toStringAsFixed(5)}, ${lng.toStringAsFixed(5)}";
  }

  void _applySelectedLocation({
    required String address,
    required double lat,
    required double lng,
    required bool allowOptionalSave,
  }) {
    if (!mounted) return;
    setState(() {
      widget.controller.appbarTitle = address;
      widget.controller.userLat = lat;
      widget.controller.userLong = lng;
      widget.controller.locationController.text = address;
      isAddressSelected = true;
      _hasCustomLocation = true;
      _canPromptSaveLocation = allowOptionalSave;
      _saveLocationChecked = false;
    });
    widget.controller.isAddressSelected = true;
    widget.controller.checkIfAllSelected();
    widget.controller.update();
  }

  Future<void> _handleGpsTap() async {
    if (_isDetectingGps) return;
    setState(() => _isDetectingGps = true);

    try {
      final loc.Location location = loc.Location();
      bool serviceEnabled = await location.serviceEnabled();
      if (!serviceEnabled) {
        serviceEnabled = await location.requestService();
        if (!serviceEnabled) {
          showToastMessage(
              "Location Required", "Please enable GPS/Location services", kRed);
          return;
        }
      }

      loc.PermissionStatus permission = await location.hasPermission();
      if (permission == loc.PermissionStatus.denied) {
        permission = await location.requestPermission();
        if (permission != loc.PermissionStatus.granted &&
            permission != loc.PermissionStatus.grantedLimited) {
          showToastMessage("Permission Required",
              "Please allow location access to detect GPS", kRed);
          return;
        }
      }

      final locData = await location.getLocation();
      final double? lat = locData.latitude;
      final double? lng = locData.longitude;
      if (lat == null || lng == null) {
        showToastMessage(
            "GPS Error", "Could not detect current coordinates", kRed);
        return;
      }

      final resolvedAddress = await _resolveAddressFromCoords(lat, lng);
      _applySelectedLocation(
        address: resolvedAddress,
        lat: lat,
        lng: lng,
        allowOptionalSave: true,
      );
      showToastMessage(
          "GPS Detected", "Current GPS location selected!", kSuccess);
    } catch (e) {
      log("Error detecting GPS location: $e");
      showToastMessage("GPS Error", "Unable to fetch current location", kRed);
    } finally {
      if (mounted) {
        setState(() => _isDetectingGps = false);
      }
    }
  }

  Future<void> _handleMapPickerTap() async {
    final result = await Navigator.of(context).push(
      MaterialPageRoute(
        builder: (context) => SelectLocationScreen(
          userLat: widget.controller.userLat,
          userLng: widget.controller.userLong,
          returnPlaceDetails: true,
          currentUId: widget.currentUId,
        ),
      ),
    );

    if (!mounted || result == null) return;

    LatLng? pickedLatLng;
    String pickedAddress = "";
    bool alreadySaved = false;

    if (result is Map) {
      pickedLatLng = result['latLng'] as LatLng?;
      pickedAddress = (result['address'] ?? "").toString().trim();
      alreadySaved = result['saved'] == true;
    } else if (result is LatLng) {
      pickedLatLng = result;
    }

    if (pickedLatLng == null) return;

    if (pickedAddress.isEmpty) {
      pickedAddress = await _resolveAddressFromCoords(
        pickedLatLng.latitude,
        pickedLatLng.longitude,
      );
      if (!mounted) return;
    }

    _applySelectedLocation(
      address: pickedAddress,
      lat: pickedLatLng.latitude,
      lng: pickedLatLng.longitude,
      allowOptionalSave: !alreadySaved,
    );
  }

  Future<bool> _saveSelectedAddressToProfile({bool showToast = true}) async {
    final targetAddress = widget.controller.locationController.text.trim();
    if (targetAddress.isEmpty || widget.currentUId.isEmpty) return false;

    setState(() => _isSavingLocation = true);
    try {
      final addressesRef = FirebaseFirestore.instance
          .collection('Users')
          .doc(widget.currentUId)
          .collection('Addresses');

      final batch = FirebaseFirestore.instance.batch();
      final existingSelected =
          await addressesRef.where('isAddressSelected', isEqualTo: true).get();
      for (final existingDoc in existingSelected.docs) {
        batch.update(existingDoc.reference, {'isAddressSelected': false});
      }

      final newRef = addressesRef.doc();
      batch.set(newRef, {
        'id': newRef.id,
        'address': targetAddress,
        'addressType': _selectedSaveAddressType,
        'location': {
          'latitude': widget.controller.userLat,
          'longitude': widget.controller.userLong,
        },
        'isAddressSelected': true,
        'date': DateTime.now(),
      });

      await batch.commit();

      if (mounted) {
        setState(() {
          _canPromptSaveLocation = false;
          _saveLocationChecked = false;
        });
      }
      if (showToast) {
        showToastMessage(
          "Saved",
          "Location saved under $_selectedSaveAddressType",
          kSuccess,
        );
      }
      return true;
    } catch (e) {
      log("Error saving optional location: $e");
      if (showToast) {
        showToastMessage("Error", "Failed to save address", kRed);
      }
      return false;
    } finally {
      if (mounted) {
        setState(() => _isSavingLocation = false);
      }
    }
  }

  Widget _buildAddressTypeCheckbox(String type) {
    final bool isSelected = _selectedSaveAddressType == type;
    return InkWell(
      borderRadius: BorderRadius.circular(8.r),
      onTap: () => setState(() => _selectedSaveAddressType = type),
      child: Container(
        padding: EdgeInsets.symmetric(horizontal: 8.w, vertical: 4.h),
        decoration: BoxDecoration(
          color: isSelected ? kPrimary.withValues(alpha: 0.1) : kWhite,
          borderRadius: BorderRadius.circular(8.r),
          border: Border.all(
            color: isSelected ? kPrimary : kGrayLight,
            width: 1,
          ),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            SizedBox(
              width: 18.r,
              height: 18.r,
              child: Checkbox(
                value: isSelected,
                activeColor: kPrimary,
                materialTapTargetSize: MaterialTapTargetSize.shrinkWrap,
                onChanged: (_) =>
                    setState(() => _selectedSaveAddressType = type),
              ),
            ),
            SizedBox(width: 4.w),
            Icon(
              type == "Yard-1"
                  ? Icons.local_shipping_outlined
                  : Icons.business_outlined,
              size: 14.r,
              color: isSelected ? kPrimary : kDarkGray,
            ),
            SizedBox(width: 3.w),
            Text(
              type,
              style: appStyle(
                11.5,
                isSelected ? kPrimary : kDarkGray,
                isSelected ? FontWeight.w600 : FontWeight.w500,
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildLocationRow() {
    final String fullAddress = widget.controller.locationController.text.trim();
    final bool hasDisplayAddress =
        fullAddress.isNotEmpty && fullAddress != "Select your Location";

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: [
            Expanded(
              child: GestureDetector(
                onTap: _handleMapPickerTap,
                child: AbsorbPointer(
                  child: DashBoardSearchTextField(
                    label: "Select your Location",
                    controller: widget.controller.locationController,
                    enable: false,
                  ),
                ),
              ),
            ),
            SizedBox(width: 6.w),
            Tooltip(
              message: "Use Current GPS Location",
              child: GestureDetector(
                onTap: _handleGpsTap,
                child: Container(
                  height: 44.h,
                  constraints: BoxConstraints(minWidth: 64.w),
                  alignment: Alignment.center,
                  padding: EdgeInsets.symmetric(horizontal: 10.w),
                  decoration: BoxDecoration(
                    color: kSecondary,
                    borderRadius: BorderRadius.circular(10.r),
                  ),
                  child: _isDetectingGps
                      ? Center(
                          child: SizedBox(
                            width: 18.r,
                            height: 18.r,
                            child: const CircularProgressIndicator(
                              strokeWidth: 2.2,
                              color: kWhite,
                            ),
                          ),
                        )
                      : Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Icon(Icons.my_location, color: kWhite, size: 17.r),
                            SizedBox(width: 4.w),
                            Text(
                              "GPS",
                              style: appStyle(11.5, kWhite, FontWeight.bold),
                            ),
                          ],
                        ),
                ),
              ),
            ),
            SizedBox(width: 6.w),
            Tooltip(
              message: "Select Location on Map",
              child: GestureDetector(
                onTap: _handleMapPickerTap,
                child: Container(
                  height: 44.h,
                  width: 44.h,
                  decoration: BoxDecoration(
                    color: kPrimary,
                    borderRadius: BorderRadius.circular(10.r),
                  ),
                  child: Icon(
                    Icons.add,
                    color: kWhite,
                    size: 24.r,
                  ),
                ),
              ),
            ),
          ],
        ),
        if (hasDisplayAddress)
          Padding(
            padding: EdgeInsets.only(top: 6.h, left: 4.w, right: 4.w),
            child: GestureDetector(
              onTap: _handleMapPickerTap,
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Padding(
                    padding: EdgeInsets.only(top: 1.h),
                    child: Icon(
                      Icons.location_on,
                      color: kSecondary,
                      size: 16.r,
                    ),
                  ),
                  SizedBox(width: 5.w),
                  Expanded(
                    child: Text(
                      fullAddress,
                      style: appStyle(12, kDarkGray, FontWeight.w600),
                    ),
                  ),
                ],
              ),
            ),
          ),
        if (_canPromptSaveLocation &&
            widget.controller.locationController.text.trim().isNotEmpty) ...[
          SizedBox(height: 8.h),
          Container(
            padding: EdgeInsets.symmetric(horizontal: 10.w, vertical: 8.h),
            decoration: BoxDecoration(
              color: kWhite,
              borderRadius: BorderRadius.circular(10.r),
              border: Border.all(color: kSecondary.withValues(alpha: 0.35)),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    SizedBox(
                      width: 22.r,
                      height: 22.r,
                      child: Checkbox(
                        value: _saveLocationChecked,
                        activeColor: kSecondary,
                        materialTapTargetSize: MaterialTapTargetSize.shrinkWrap,
                        onChanged: (val) {
                          setState(() => _saveLocationChecked = val ?? false);
                        },
                      ),
                    ),
                    SizedBox(width: 6.w),
                    Expanded(
                      child: GestureDetector(
                        onTap: () => setState(
                            () => _saveLocationChecked = !_saveLocationChecked),
                        child: Text(
                          "Save this location (Optional)",
                          style: appStyle(12, kDarkGray, FontWeight.w600),
                        ),
                      ),
                    ),
                    if (_saveLocationChecked)
                      TextButton(
                        onPressed: _isSavingLocation
                            ? null
                            : () =>
                                _saveSelectedAddressToProfile(showToast: true),
                        style: TextButton.styleFrom(
                          backgroundColor: kSecondary,
                          foregroundColor: kWhite,
                          padding: EdgeInsets.symmetric(
                              horizontal: 10.w, vertical: 4.h),
                          minimumSize: Size.zero,
                          tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                          shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(8.r),
                          ),
                        ),
                        child: _isSavingLocation
                            ? SizedBox(
                                width: 12.r,
                                height: 12.r,
                                child: const CircularProgressIndicator(
                                  strokeWidth: 2,
                                  color: kWhite,
                                ),
                              )
                            : Text(
                                "Save",
                                style: appStyle(11, kWhite, FontWeight.w600),
                              ),
                      ),
                  ],
                ),
                if (_saveLocationChecked) ...[
                  SizedBox(height: 8.h),
                  Row(
                    children: [
                      Text(
                        "Save as:",
                        style: appStyle(11.5, kGray, FontWeight.w500),
                      ),
                      SizedBox(width: 8.w),
                      _buildAddressTypeCheckbox("Yard-1"),
                      SizedBox(width: 8.w),
                      _buildAddressTypeCheckbox("Yard-2"),
                    ],
                  ),
                ],
              ],
            ),
          ),
        ],
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: EdgeInsets.symmetric(horizontal: 8.w, vertical: 7.h),
      decoration: BoxDecoration(
          color: kSecondary.withOpacity(0.1),
          borderRadius: BorderRadius.circular(12.r)),
      child: Column(
        children: [
//================================ Select Your Vehicles ==========================================
          StreamBuilder<QuerySnapshot>(
            stream: FirebaseFirestore.instance
                .collection('Users')
                .doc((widget.controller.role == 'SubOwner' &&
                        (FirebaseAuth.instance.currentUser?.uid.isNotEmpty ??
                            false))
                    ? FirebaseAuth.instance.currentUser!.uid
                    : widget.currentUId)
                .collection('Vehicles')
                .where("active", isEqualTo: true)
                .snapshots(),
            builder:
                (BuildContext context, AsyncSnapshot<QuerySnapshot> snapshot) {
              if (snapshot.hasError) {
                return Text('Error: ${snapshot.error}');
              }

              if (snapshot.connectionState == ConnectionState.waiting) {
                return Container();
              }

              // Process the data and build the UI
              List<Map<String, dynamic>> vehicles =
                  snapshot.data!.docs.map((doc) {
                final data = doc.data() as Map<String, dynamic>;
                String vNum = (data['vehicleNumber'] ?? '').toString().trim();
                String cName = (data['companyName'] ?? '').toString().trim();
                String myComp = (data['myCompany'] ?? '').toString().trim();
                String myCId = (data['mycomId'] ?? '').toString().trim();
                String displayName = "$vNum ($cName)";
                return {
                  'id': doc.id,
                  'vehicleNumber': vNum,
                  'companyName': cName,
                  'myCompany': myComp,
                  'mycomId': myCId,
                  'displayName': displayName,
                  'isAssignedToOther': data['isAssignedToOther'] == true,
                  'sharedWith': data['sharedWith'],
                };
              }).toList();

              // Sort alphabetically by vehicleNumber and companyName
              vehicles.sort((a, b) {
                final aNum =
                    (a['vehicleNumber'] ?? '').toString().toLowerCase();
                final bNum =
                    (b['vehicleNumber'] ?? '').toString().toLowerCase();
                final cmp = aNum.compareTo(bNum);
                if (cmp != 0) return cmp;
                final aName = (a['companyName'] ?? '').toString().toLowerCase();
                final bName = (b['companyName'] ?? '').toString().toLowerCase();
                return aName.compareTo(bName);
              });

              widget.controller.userVehiclesList = vehicles;
              widget.controller.filteredUserVehiclesList = List.from(vehicles);
              widget.controller.allVehicleAndCompanyName =
                  vehicles.map((v) => v['displayName'] as String).toList();
              widget.controller.filterSelectedCompanyAndvehicleName =
                  List.from(widget.controller.allVehicleAndCompanyName);

              return Row(
                children: [
                  Expanded(
                    child: GestureDetector(
                      onTap: () {
                        widget.controller
                            .showSelectedVehicleAndCompanyOptions(context);
                      },
                      child: AbsorbPointer(
                        child: DashBoardSearchTextField(
                          label: "Select your Vehicle",
                          controller: widget.controller
                              .selectedCompanyAndVehcileNameController,
                          enable: true,
                        ),
                      ),
                    ),
                  ),
                  if (widget.controller.role == "Owner" ||
                      widget.controller.role == "SubOwner") ...[
                    SizedBox(width: 8.w),
                    GestureDetector(
                      onTap: () {
                        if (widget.controller.isAnonymous == true ||
                            widget.controller.isProfileComplete == false) {
                          showToastMessage("Profile Incomplete",
                              "Please Create an account to add vehicle", kRed);
                        } else {
                          Get.to(() =>
                              AddVehicleScreen(currentUId: widget.currentUId));
                        }
                      },
                      child: CircleAvatar(
                        backgroundColor: kPrimary,
                        child: Icon(
                          Icons.add,
                          color: kWhite,
                          size: 24.r,
                        ),
                      ),
                    ),
                  ],
                ],
              );
            },
          ),

          SizedBox(height: 10.h),
//================================ Select Your Service ==========================================
          GestureDetector(
            onTap: () {
              showServiceAndNetworkOptions(context, widget.controller);
            },
            child: AbsorbPointer(
              child: DashBoardSearchTextField(
                label: "Select Service",
                controller: widget.controller.serviceAndNetworkController,
                enable: true,
              ),
            ),
          ),

          SizedBox(height: 10.h),
//================================ Select Your Address ================
          StreamBuilder<QuerySnapshot>(
            stream: FirebaseFirestore.instance
                .collection('Users')
                .doc(widget.currentUId)
                .collection('Addresses')
                .where("isAddressSelected", isEqualTo: true)
                .snapshots(),
            builder:
                (BuildContext context, AsyncSnapshot<QuerySnapshot> snapshot) {
              if (snapshot.hasError) {
                return Text('Error: ${snapshot.error}');
              }

              if (snapshot.connectionState == ConnectionState.waiting &&
                  !_hasCustomLocation) {
                return const Center(child: CircularProgressIndicator());
              }

              // If user picked via GPS or Map (+), do not overwrite with saved Firestore address
              if (!_hasCustomLocation) {
                if (!snapshot.hasData || snapshot.data!.docs.isEmpty) {
                  isAddressSelected = false;
                } else {
                  var addressData =
                      snapshot.data!.docs.first.data() as Map<String, dynamic>;
                  var locationData =
                      addressData["location"] as Map<String, dynamic>?;

                  double latitude =
                      (locationData?["latitude"] as num?)?.toDouble() ?? 0.0;
                  double longitude =
                      (locationData?["longitude"] as num?)?.toDouble() ?? 0.0;

                  widget.controller.locationController.text =
                      addressData["address"] ?? "Select your Location";
                  widget.controller.userLat = latitude;
                  widget.controller.userLong = longitude;

                  if (!isAddressSelected) {
                    WidgetsBinding.instance.addPostFrameCallback((_) {
                      if (mounted) {
                        setState(() {
                          isAddressSelected = true;
                        });
                      }
                    });
                  }
                }
              }

              return _buildLocationRow();
            },
          ),

          SizedBox(height: 4.h),
          DashBoardSearchTextField(
              label: "Enter Description (Optional)",
              controller: widget.controller.descriptionController,
              enable: true),
          SizedBox(height: 5.h),
          widget.controller.imageUploadEnabled
              ? GestureDetector(
                  onTap: () => widget.controller.showImageSourceDialog(context),
                  child: Container(
                    height: 40.h,
                    width: double.maxFinite,
                    alignment: Alignment.centerLeft,
                    decoration: BoxDecoration(
                        border: Border.all(color: kSecondary.withOpacity(0.1)),
                        color: kWhite,
                        borderRadius: BorderRadius.circular(12.r)),
                    child: Row(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        Text("Upload Images"),
                        SizedBox(width: 20.w),
                        Icon(Icons.upload_file, color: kDark),
                      ],
                    ),
                  ),
                )
              : SizedBox(),
          widget.controller.imageUploadEnabled
              ? SizedBox(height: 20.h)
              : SizedBox(),
          widget.controller.images.isNotEmpty
              ? Wrap(
                  spacing: 10.w,
                  runSpacing: 10.h,
                  children: widget.controller.images.map((image) {
                    return Container(
                      width: 80.w,
                      height: 80.h,
                      decoration: BoxDecoration(
                        borderRadius: BorderRadius.circular(12.r),
                        image: DecorationImage(
                          image: FileImage(image),
                          fit: BoxFit.cover,
                        ),
                      ),
                    );
                  }).toList(),
                )
              : Container(),

          SizedBox(height: 20.h),

          widget.controller.isFindMechanicEnabled
              ? CustomButton(
                  text: "Find Mechanic",
                  onPress: () async {
                    if (!isAddressSelected ||
                        widget.controller.locationController.text
                            .trim()
                            .isEmpty) {
                      showToastMessage("Location Required",
                          "Please select your address first", kRed);
                      return;
                    }

                    if (widget.controller.images.isEmpty &&
                        widget.controller.isImageMandatory == true) {
                      showToastMessage(
                          "Image Upload", "Upload at least one Image", kRed);
                    } else {
                      if (_canPromptSaveLocation && _saveLocationChecked) {
                        await _saveSelectedAddressToProfile(showToast: false);
                      }
                      widget.controller
                          .findMechanic(
                        FirebaseAuth.instance.currentUser?.uid ??
                            widget.currentUId,
                        widget.controller.locationController.text,
                        widget.controller.userPhoto,
                        widget.controller.userName,
                        widget.controller.phoneNumber,
                        widget.controller.userLat,
                        widget.controller.userLong,
                        widget.controller.serviceAndNetworkController.text
                            .toString(),
                        widget.controller.companyNameController.text.toString(),
                        widget.controller
                            .selectedCompanyAndVehcileNameController.text
                            .toString(),
                        widget.controller.isImageMandatory,
                        widget.controller.images,
                      )
                          .then((value) {
                        widget.setTab?.call(2);
                      });
                      log("Job Created");
                    }
                  },
                  color: isAddressSelected ? kPrimary : kGray,
                )
              : CustomButton(
                  text: "Find Mechanic", onPress: null, color: kGray),
        ],
      ),
    );
  }

  //=========================== Show Services options==================
  void showServiceAndNetworkOptions(
      BuildContext context, DashboardController serviceController) {
    // Initialize filtered options sorted alphabetically
    List<Map<String, dynamic>> sortedOptions = List<Map<String, dynamic>>.from(
        serviceController.allServiceAndNetworkOptions);
    sortedOptions.sort((a, b) => (a['title'] ?? '')
        .toString()
        .toLowerCase()
        .compareTo((b['title'] ?? '').toString().toLowerCase()));
    serviceController.filteredServiceAndNetworkOptions = sortedOptions;

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (BuildContext context) {
        return DraggableScrollableSheet(
          initialChildSize: 0.7,
          minChildSize: 0.5,
          maxChildSize: 1.0,
          builder: (BuildContext context, ScrollController scrollController) {
            return GetBuilder<DashboardController>(
              init: Get.isRegistered<DashboardController>()
                  ? Get.find<DashboardController>()
                  : DashboardController(),
              autoRemove: false,
              builder: (controller) {
                return Container(
                  decoration: BoxDecoration(
                    color: Colors.white,
                    borderRadius: BorderRadius.vertical(
                      top: Radius.circular(20.0),
                    ),
                  ),
                  child: Column(
                    children: [
                      // Drag handle
                      Container(
                        margin: EdgeInsets.symmetric(vertical: 10),
                        width: 60,
                        height: 5,
                        decoration: BoxDecoration(
                          color: Colors.grey[300],
                          borderRadius: BorderRadius.circular(10),
                        ),
                      ),
                      // Search bar
                      Padding(
                        padding: EdgeInsets.symmetric(horizontal: 10),
                        child: TextField(
                          decoration: InputDecoration(
                            labelText: "Search Service or Network",
                            prefixIcon: Icon(Icons.search),
                          ),
                          onChanged: (value) {
                            controller.filterServiceAndNetwork(value);
                          },
                          autofocus: true,
                        ),
                      ),
                      // List of filtered services
                      Expanded(
                        child: controller
                                .filteredServiceAndNetworkOptions.isNotEmpty
                            ? ListView.builder(
                                padding: EdgeInsets.zero,
                                controller: scrollController,
                                itemCount: controller
                                    .filteredServiceAndNetworkOptions.length,
                                itemBuilder: (context, index) {
                                  final item = controller
                                      .filteredServiceAndNetworkOptions[index];
                                  String title = item['title'];
                                  int imageType = item['image_type'];
                                  int priceType = item['price_type'];

                                  return InkWell(
                                    onTap: () {
                                      controller.serviceAndNetworkController
                                          .text = title;
                                      controller.isServiceSelected =
                                          true; // Service selected
                                      controller.checkIfAllSelected();
                                      setState(() {});

                                      if (imageType == 0) {
                                        controller.imageUploadEnabled = true;
                                        controller.isImageMandatory = false;
                                        setState(() {});
                                      } else if (imageType == 1) {
                                        controller.imageUploadEnabled = true;
                                        controller.isImageMandatory = true;
                                        setState(() {});
                                      } else {
                                        controller.imageUploadEnabled = false;
                                        controller.isImageMandatory = false;
                                        setState(() {});
                                        ;
                                      }

                                      if (priceType == 1) {
                                        controller.fixPriceEnabled = true;
                                        setState(() {});
                                      } else {
                                        controller.fixPriceEnabled = false;
                                        setState(() {});
                                        ;
                                      }
                                      Navigator.pop(context);
                                      log("Selected Service Name $title and imageType is ${imageType.toString()} and  priceType is ${priceType.toString()}");
                                    },
                                    child: Container(
                                      padding: EdgeInsets.only(
                                        left: 14.w,
                                        top: 5.h,
                                        right: 5.w,
                                        bottom: 5.w,
                                      ),
                                      // margin: EdgeInsets.all(3),
                                      child: Column(
                                        crossAxisAlignment:
                                            CrossAxisAlignment.start,
                                        children: [
                                          Text(
                                            title,
                                            style: TextStyle(
                                              fontSize: 15,
                                              color: Colors.black,
                                              fontWeight: FontWeight.normal,
                                            ),
                                          ),
                                          Divider(
                                              color:
                                                  Colors.grey.withOpacity(0.1)),
                                        ],
                                      ),
                                    ),
                                  );
                                },
                              )
                            : Center(
                                child: Text(
                                  "No services found",
                                  style: TextStyle(
                                    fontSize: 16,
                                    color: Colors.grey,
                                  ),
                                ),
                              ),
                      ),
                    ],
                  ),
                );
              },
            );
          },
        );
      },
    );
  }
}
