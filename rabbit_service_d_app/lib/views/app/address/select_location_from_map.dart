import 'dart:developer';
import 'dart:io' show Platform;
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:geocoding/geocoding.dart';
import 'package:google_maps_flutter/google_maps_flutter.dart';
import 'package:google_maps_flutter_android/google_maps_flutter_android.dart';
import 'package:google_maps_flutter_platform_interface/google_maps_flutter_platform_interface.dart';
import 'package:location/location.dart' as location_data;
import 'package:regal_service_d_app/services/google_places_service.dart';
import 'package:regal_service_d_app/services/latlng_converter.dart';
import 'package:regal_service_d_app/utils/app_styles.dart';
import 'package:regal_service_d_app/utils/constants.dart';
import 'package:regal_service_d_app/utils/show_toast_msg.dart';
import 'package:regal_service_d_app/widgets/google_place_search_bottom_sheet.dart';
import 'address_management_screen.dart';

class SelectLocationScreen extends StatefulWidget {
  final double userLat;
  final double userLng;
  final bool returnPlaceDetails;
  final String currentUId;

  SelectLocationScreen({
    Key? key,
    required this.userLat,
    required this.userLng,
    this.returnPlaceDetails = false,
    this.currentUId = '',
  }) : super(key: key);

  final GoogleMapsFlutterPlatform mapsImplementation =
      GoogleMapsFlutterPlatform.instance;

  @override
  _SelectLocationScreenState createState() => _SelectLocationScreenState();
}

class _SelectLocationScreenState extends State<SelectLocationScreen> {
  final TextEditingController _addressController = TextEditingController();
  GoogleMapController? _mapController;
  bool _mapsInitialized = false;
  LatLng? _pickedLatLng;
  String _selectedAddress = '';
  bool _hasPendingSearchQuery = false;
  bool _hasTappedMap = false;
  bool _isResolvingAddress = false;
  bool _isDetectingGps = false;

  String get _effectiveUid {
    final passed = widget.currentUId.trim();
    if (passed.isNotEmpty) return passed;
    return FirebaseAuth.instance.currentUser?.uid ?? '';
  }

  @override
  void initState() {
    super.initState();
    if (widget.userLat != 0.0 && widget.userLng != 0.0) {
      _pickedLatLng = LatLng(widget.userLat, widget.userLng);
      _resolveInitialPinAddress(_pickedLatLng!);
    }
    _initGpsInitialCamera();
  }

  Future<void> _resolveInitialPinAddress(LatLng pos) async {
    if (!mounted) return;
    setState(() => _isResolvingAddress = true);
    final resolved = await _resolveAddress(pos);
    if (!mounted) return;
    if (!_hasTappedMap && _selectedAddress.trim().isEmpty) {
      _selectedAddress = resolved;
    }
    setState(() => _isResolvingAddress = false);
  }

  @override
  void dispose() {
    _addressController.dispose();
    _mapController?.dispose();
    super.dispose();
  }

  void initRenderer() {
    if (_mapsInitialized) return;
    if (Platform.isAndroid &&
        widget.mapsImplementation is GoogleMapsFlutterAndroid) {
      (widget.mapsImplementation as GoogleMapsFlutterAndroid)
          .initializeWithRenderer(AndroidMapRenderer.latest);
    }
    _mapsInitialized = true;
  }

  Future<void> _initGpsInitialCamera() async {
    try {
      final location = location_data.Location();
      bool serviceEnabled = await location.serviceEnabled();
      if (!serviceEnabled) {
        serviceEnabled = await location.requestService();
        if (!serviceEnabled) return;
      }

      var permission = await location.hasPermission();
      if (permission == location_data.PermissionStatus.denied) {
        permission = await location.requestPermission();
        if (permission != location_data.PermissionStatus.granted &&
            permission != location_data.PermissionStatus.grantedLimited) {
          return;
        }
      } else if (permission == location_data.PermissionStatus.deniedForever) {
        return;
      }

      final locData = await location.getLocation();
      if (!mounted) return;
      final lat = locData.latitude;
      final lng = locData.longitude;
      if (lat == null || lng == null) return;

      final liveTarget = LatLng(lat, lng);
      if (!_hasTappedMap && _pickedLatLng == null) {
        setState(() {
          _pickedLatLng = liveTarget;
        });
        _resolveInitialPinAddress(liveTarget);
      }
      if (!_hasTappedMap) {
        await _mapController?.animateCamera(
          CameraUpdate.newCameraPosition(
            CameraPosition(target: liveTarget, zoom: 14.5),
          ),
        );
      }
    } catch (e) {
      log('Initial map GPS check error: $e');
    }
  }

  Future<void> _centerOnCurrentGps() async {
    if (_isDetectingGps) return;
    setState(() => _isDetectingGps = true);
    try {
      final location = location_data.Location();
      bool serviceEnabled = await location.serviceEnabled();
      if (!serviceEnabled) {
        serviceEnabled = await location.requestService();
        if (!serviceEnabled) {
          showToastMessage(
              "Location Required", "Please enable GPS services", kRed);
          return;
        }
      }
      var permission = await location.hasPermission();
      if (permission == location_data.PermissionStatus.denied) {
        permission = await location.requestPermission();
        if (permission != location_data.PermissionStatus.granted &&
            permission != location_data.PermissionStatus.grantedLimited) {
          showToastMessage("Permission Required",
              "Please grant location permission", kRed);
          return;
        }
      }

      final locData = await location.getLocation();
      if (!mounted) return;
      if (locData.latitude == null || locData.longitude == null) return;

      final target = LatLng(locData.latitude!, locData.longitude!);
      await _mapController?.animateCamera(
        CameraUpdate.newCameraPosition(
          CameraPosition(target: target, zoom: 15.0),
        ),
      );
      await _onMapTapped(target);
    } catch (e) {
      log('Center GPS error: $e');
    } finally {
      if (mounted) setState(() => _isDetectingGps = false);
    }
  }

  Future<String> _resolveAddress(LatLng pos) async {
    try {
      final googleAddr =
          await getAddressFromLatLng(pos.latitude, pos.longitude);
      if (googleAddr.trim().isNotEmpty && googleAddr != 'Address not found') {
        return googleAddr.trim();
      }
    } catch (e) {
      log('Google reverse geocode failed: $e');
    }

    try {
      final placemarkAddr = await getAddressFromLtLng(
          "LatLng(${pos.latitude}, ${pos.longitude})");
      if (placemarkAddr.trim().isNotEmpty) {
        return placemarkAddr.trim();
      }
    } catch (e) {
      log('Placemark reverse geocode failed: $e');
    }

    return "Location (${pos.latitude.toStringAsFixed(5)}, ${pos.longitude.toStringAsFixed(5)})";
  }

  Future<void> _openPlaceSearchSheet() async {
    final PlaceDetails? result = await GooglePlaceSearchBottomSheet.show(
      context,
      initialQuery: _addressController.text.trim(),
      subtitle: "Search an address or place to pin it on the map",
    );
    if (!mounted || result == null) return;

    final String displayAddr = result.formattedAddress.trim().isNotEmpty
        ? result.formattedAddress.trim()
        : result.streetAddress.trim();

    if (result.lat != null && result.lng != null) {
      final target = LatLng(result.lat!, result.lng!);
      setState(() {
        _pickedLatLng = target;
        _selectedAddress = displayAddr;
        _addressController.text = displayAddr;
        _hasTappedMap = true;
        _hasPendingSearchQuery = false;
        _isResolvingAddress = false;
      });
      await _mapController?.animateCamera(
        CameraUpdate.newCameraPosition(
          CameraPosition(target: target, zoom: 15.5),
        ),
      );
    } else if (displayAddr.isNotEmpty) {
      _addressController.text = displayAddr;
      await _searchTypedAddress(displayAddr);
    }
  }

  Future<void> _onMapTapped(LatLng pos) async {
    setState(() {
      _pickedLatLng = pos;
      _hasTappedMap = true;
      _hasPendingSearchQuery = false;
      _isResolvingAddress = true;
    });
    if (_addressController.text.isNotEmpty) {
      _addressController.clear();
    }

    _mapController?.animateCamera(CameraUpdate.newLatLng(pos));
    final resolved = await _resolveAddress(pos);
    if (!mounted) return;

    // Only apply resolved text if user hasn't moved to another pin while awaiting
    if (_pickedLatLng == pos) {
      setState(() {
        _selectedAddress = resolved;
        _isResolvingAddress = false;
      });
    }
  }

  Future<void> _searchTypedAddress(String query) async {
    final trimmed = query.trim();
    if (trimmed.isEmpty) return;

    FocusScope.of(context).unfocus();
    setState(() => _isResolvingAddress = true);
    try {
      final results = await locationFromAddress(trimmed);
      if (!mounted) return;
      if (results.isEmpty) {
        showToastMessage(
            "Not Found", "Could not locate address on map", kRed);
        return;
      }
      final target = LatLng(results.first.latitude, results.first.longitude);
      setState(() {
        _pickedLatLng = target;
        _hasTappedMap = true;
        _hasPendingSearchQuery = false;
      });
      await _mapController?.animateCamera(
        CameraUpdate.newCameraPosition(
          CameraPosition(target: target, zoom: 15.0),
        ),
      );
      final resolved = await _resolveAddress(target);
      if (!mounted) return;
      if (_pickedLatLng == target) {
        setState(() {
          _selectedAddress = resolved.isNotEmpty ? resolved : trimmed;
        });
      }
    } catch (e) {
      log('Search typed address error: $e');
      if (mounted) {
        showToastMessage(
            "Address Search", "Tap map directly or refine address", kRed);
      }
    } finally {
      if (mounted) setState(() => _isResolvingAddress = false);
    }
  }

  String get _effectiveAddress {
    final typed = _addressController.text.trim();
    if (_selectedAddress.trim().isNotEmpty) {
      return _selectedAddress.trim();
    }
    return typed;
  }

  void _popWithResult(
    LatLng latLng,
    String address, {
    required bool saved,
    String? addressType,
  }) {
    if (!mounted) return;
    if (widget.returnPlaceDetails) {
      Navigator.of(context).pop({
        'latLng': latLng,
        'address': address,
        'saved': saved,
        if (addressType != null) 'addressType': addressType,
      });
    } else {
      Navigator.of(context).pop(latLng);
    }
  }

  Future<void> _onContinuePressed() async {
    final typed = _addressController.text.trim();
    if (typed.isNotEmpty && (_hasPendingSearchQuery || _pickedLatLng == null)) {
      await _searchTypedAddress(typed);
      if (!mounted || _pickedLatLng == null) return;
    }

    final addr = _effectiveAddress;
    if (addr.isEmpty) {
      showToastMessage(
          "Address Required", "Please tap on map or enter an address", kRed);
      return;
    }
    if (_pickedLatLng == null) {
      await _searchTypedAddress(addr);
      if (!mounted || _pickedLatLng == null) return;
    }

    _popWithResult(_pickedLatLng!, addr, saved: false);
  }

  Future<void> _selectSavedAddress(DocumentSnapshot docSnap) async {
    final data = docSnap.data() as Map<String, dynamic>? ?? {};
    final loc = data['location'] as Map<String, dynamic>?;
    final lat = (loc?['latitude'] as num?)?.toDouble() ?? 0.0;
    final lng = (loc?['longitude'] as num?)?.toDouble() ?? 0.0;
    final addr = (data['address'] ?? '').toString().trim();
    final addrType = (data['addressType'] ?? 'Saved').toString().trim();

    if (addr.isEmpty) return;

    final uid = _effectiveUid;
    if (uid.isNotEmpty) {
      try {
        final batch = FirebaseFirestore.instance.batch();
        batch.update(docSnap.reference, {'isAddressSelected': true});

        final existingSelected = await FirebaseFirestore.instance
            .collection('Users')
            .doc(uid)
            .collection('Addresses')
            .where('isAddressSelected', isEqualTo: true)
            .get();
        for (final other in existingSelected.docs) {
          if (other.id != docSnap.id) {
            batch.update(other.reference, {'isAddressSelected': false});
          }
        }
        await batch.commit();
      } catch (e) {
        log("Error selecting saved address: $e");
      }
    }

    if (!mounted) return;
    _popWithResult(
      LatLng(lat, lng),
      addr,
      saved: true,
      addressType: addrType,
    );
  }

  void _showDeleteConfirmationDialog(DocumentSnapshot docSnap) {
    showDialog(
      context: context,
      builder: (BuildContext dialogCtx) {
        return AlertDialog(
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(16.r),
          ),
          title: Text(
            'Delete Address',
            style: appStyle(16, kDark, FontWeight.w700),
          ),
          content: Text(
            'Are you sure you want to delete this saved address?',
            style: appStyle(13, kDarkGray, FontWeight.w400),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.of(dialogCtx).pop(),
              child: Text(
                'Cancel',
                style: appStyle(13, kGray, FontWeight.w600),
              ),
            ),
            TextButton(
              onPressed: () async {
                Navigator.of(dialogCtx).pop();
                await _deleteSavedAddress(docSnap);
              },
              child: Text(
                'Delete',
                style: appStyle(13, kRed, FontWeight.w700),
              ),
            ),
          ],
        );
      },
    );
  }

  Future<void> _deleteSavedAddress(DocumentSnapshot docSnap) async {
    try {
      await docSnap.reference.delete();
      if (!mounted) return;
      showToastMessage("Deleted", "Address removed", kSecondary);
    } catch (e) {
      log("Error deleting saved address: $e");
      if (!mounted) return;
      showToastMessage("Error", "Failed to delete address", kRed);
    }
  }

  Color _badgeColorForType(String type) {
    if (type == 'Yard-1') return kPrimary;
    if (type == 'Yard-2') return kSecondary;
    return kDarkGray;
  }

  @override
  Widget build(BuildContext context) {
    final LatLng initialCenter = _pickedLatLng ??
        (widget.userLat != 0.0 && widget.userLng != 0.0
            ? LatLng(widget.userLat, widget.userLng)
            : const LatLng(39.8283, -98.5795));

    final Set<Marker> markers = _pickedLatLng != null
        ? {
            Marker(
              markerId: const MarkerId('selected_location_pin'),
              position: _pickedLatLng!,
              draggable: true,
              onDragEnd: _onMapTapped,
            ),
          }
        : {};

    final uid = _effectiveUid;

    return Scaffold(
      resizeToAvoidBottomInset: false,
      backgroundColor: kLightWhite,
      body: Column(
        children: [
          // ─── TOP HALF: INTERACTIVE MAP WITH CLOSE & GPS CONTROLS ──────────────
          Expanded(
            flex: 5,
            child: Stack(
              children: [
                GoogleMap(
                  initialCameraPosition: CameraPosition(
                    target: initialCenter,
                    zoom: (widget.userLat != 0.0 || _pickedLatLng != null)
                        ? 14.0
                        : 4.0,
                  ),
                  onMapCreated: (controller) {
                    _mapController = controller;
                    initRenderer();
                  },
                  onTap: _onMapTapped,
                  markers: markers,
                  myLocationEnabled: true,
                  myLocationButtonEnabled: false,
                  zoomControlsEnabled: false,
                  mapToolbarEnabled: false,
                ),

                // Top Header Bar (Title + Close Cross Button)
                Positioned(
                  top: 0,
                  left: 0,
                  right: 0,
                  child: SafeArea(
                    bottom: false,
                    child: Padding(
                      padding:
                          EdgeInsets.symmetric(horizontal: 14.w, vertical: 10.h),
                      child: Row(
                        children: [
                          Container(
                            padding: EdgeInsets.symmetric(
                                horizontal: 12.w, vertical: 8.h),
                            decoration: BoxDecoration(
                              color: kWhite.withValues(alpha: 0.95),
                              borderRadius: BorderRadius.circular(12.r),
                              boxShadow: [
                                BoxShadow(
                                  color: Colors.black.withValues(alpha: 0.12),
                                  blurRadius: 8,
                                  offset: const Offset(0, 2),
                                ),
                              ],
                            ),
                            child: Row(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                Icon(Icons.touch_app_outlined,
                                    color: kPrimary, size: 17.r),
                                SizedBox(width: 6.w),
                                Text(
                                  "Tap map to pin location",
                                  style:
                                      appStyle(12, kDark, FontWeight.w600),
                                ),
                              ],
                            ),
                          ),
                          const Spacer(),
                          Material(
                            color: kWhite.withValues(alpha: 0.95),
                            shape: const CircleBorder(),
                            elevation: 3,
                            child: InkWell(
                              customBorder: const CircleBorder(),
                              onTap: () => Navigator.of(context).pop(),
                              child: Padding(
                                padding: EdgeInsets.all(8.r),
                                child: Icon(
                                  Icons.close_rounded,
                                  color: kDark,
                                  size: 22.r,
                                ),
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                ),

                // Bottom-right GPS Recenter Button on Map
                Positioned(
                  right: 14.w,
                  bottom: 14.h,
                  child: Material(
                    color: kSecondary,
                    shape: const CircleBorder(),
                    elevation: 4,
                    child: InkWell(
                      customBorder: const CircleBorder(),
                      onTap: _centerOnCurrentGps,
                      child: Padding(
                        padding: EdgeInsets.all(11.r),
                        child: _isDetectingGps
                            ? SizedBox(
                                width: 20.r,
                                height: 20.r,
                                child: const CircularProgressIndicator(
                                  strokeWidth: 2.2,
                                  color: kWhite,
                                ),
                              )
                            : Icon(
                                Icons.my_location_rounded,
                                color: kWhite,
                                size: 20.r,
                              ),
                      ),
                    ),
                  ),
                ),
              ],
            ),
          ),

          // ─── BOTTOM HALF: TAPPED LOCATION FORM + SAVED ADDRESSES ─────────────
          Expanded(
            flex: 6,
            child: Container(
              width: double.infinity,
              decoration: BoxDecoration(
                color: kWhite,
                borderRadius: BorderRadius.vertical(top: Radius.circular(22.r)),
                boxShadow: [
                  BoxShadow(
                    color: Colors.black.withValues(alpha: 0.08),
                    blurRadius: 12,
                    offset: const Offset(0, -3),
                  ),
                ],
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Center(
                    child: Container(
                      margin: EdgeInsets.only(top: 10.h, bottom: 6.h),
                      width: 40.w,
                      height: 4.h,
                      decoration: BoxDecoration(
                        color: kGrayLight,
                        borderRadius: BorderRadius.circular(10.r),
                      ),
                    ),
                  ),

                  // Address Search Input, Live Pin Address & Single Confirm Button
                  Expanded(
                    child: SingleChildScrollView(
                      padding: EdgeInsets.only(bottom: 14.h),
                      keyboardDismissBehavior:
                          ScrollViewKeyboardDismissBehavior.onDrag,
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Padding(
                            padding:
                                EdgeInsets.fromLTRB(16.w, 6.h, 16.w, 0.h),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                TextField(
                                  controller: _addressController,
                                  readOnly: true,
                                  onTap: _openPlaceSearchSheet,
                                  style: appStyle(
                                      13, kDark, FontWeight.w500),
                                  decoration: InputDecoration(
                                    hintText: "Search or type an address",
                                    hintStyle: appStyle(
                                        13, kGray, FontWeight.w400),
                                    filled: true,
                                    fillColor: kWhite,
                                    prefixIcon: Icon(
                                      Icons.search_rounded,
                                      color: kGray,
                                      size: 20.r,
                                    ),
                                    suffixIcon: _isResolvingAddress
                                        ? Padding(
                                            padding: EdgeInsets.all(13.r),
                                            child: SizedBox(
                                              width: 16.r,
                                              height: 16.r,
                                              child:
                                                  const CircularProgressIndicator(
                                                strokeWidth: 2,
                                                color: kSecondary,
                                              ),
                                            ),
                                          )
                                        : (_addressController.text
                                                .trim()
                                                .isNotEmpty
                                            ? IconButton(
                                                icon: Icon(
                                                  Icons.close_rounded,
                                                  color: kGray,
                                                  size: 18.r,
                                                ),
                                                onPressed: () {
                                                  _addressController.clear();
                                                  setState(() {
                                                    _hasPendingSearchQuery =
                                                        false;
                                                  });
                                                },
                                              )
                                            : null),
                                    contentPadding: EdgeInsets.symmetric(
                                        horizontal: 14.w, vertical: 12.h),
                                    border: OutlineInputBorder(
                                      borderRadius:
                                          BorderRadius.circular(12.r),
                                      borderSide:
                                          const BorderSide(color: kGrayLight),
                                    ),
                                    enabledBorder: OutlineInputBorder(
                                      borderRadius:
                                          BorderRadius.circular(12.r),
                                      borderSide:
                                          const BorderSide(color: kGrayLight),
                                    ),
                                    focusedBorder: OutlineInputBorder(
                                      borderRadius:
                                          BorderRadius.circular(12.r),
                                      borderSide: const BorderSide(
                                          color: kSecondary, width: 1.4),
                                    ),
                                  ),
                                ),
                                if (_isResolvingAddress ||
                                    _effectiveAddress.isNotEmpty) ...[
                                  SizedBox(height: 10.h),
                                  Row(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: [
                                      Padding(
                                        padding: EdgeInsets.only(top: 1.h),
                                        child: Icon(
                                          Icons.location_on,
                                          color: kPrimary,
                                          size: 18.r,
                                        ),
                                      ),
                                      SizedBox(width: 6.w),
                                      Expanded(
                                        child: Text(
                                          _isResolvingAddress &&
                                                  _effectiveAddress.isEmpty
                                              ? "Fetching address..."
                                              : _effectiveAddress,
                                          style: appStyle(
                                              13, kDark, FontWeight.w600),
                                        ),
                                      ),
                                    ],
                                  ),
                                ],
                                SizedBox(height: 12.h),
                                SizedBox(
                                  width: double.infinity,
                                  height: 46.h,
                                  child: ElevatedButton(
                                    onPressed: _isResolvingAddress
                                        ? null
                                        : _onContinuePressed,
                                    style: ElevatedButton.styleFrom(
                                      backgroundColor: kSecondary,
                                      foregroundColor: kWhite,
                                      elevation: 0,
                                      shape: RoundedRectangleBorder(
                                        borderRadius:
                                            BorderRadius.circular(12.r),
                                      ),
                                    ),
                                    child: Text(
                                      "Continue",
                                      style: appStyle(
                                          14.5, kWhite, FontWeight.w700),
                                    ),
                                  ),
                                ),
                              ],
                            ),
                          ),

                          Padding(
                            padding: EdgeInsets.symmetric(
                                horizontal: 16.w, vertical: 14.h),
                            child: Divider(
                              height: 1,
                              thickness: 1,
                              color: kGrayLight.withValues(alpha: 0.6),
                            ),
                          ),

                          // Saved Addresses Header
                          Padding(
                            padding: EdgeInsets.fromLTRB(
                                16.w, 0.h, 16.w, 8.h),
                            child: Row(
                              mainAxisAlignment:
                                  MainAxisAlignment.spaceBetween,
                              children: [
                                Text(
                                  "Select from Saved Addresses",
                                  style:
                                      appStyle(14, kDark, FontWeight.w700),
                                ),
                                Text(
                                  "Tap to select",
                                  style:
                                      appStyle(11, kGray, FontWeight.w500),
                                ),
                              ],
                            ),
                          ),

                  // Saved Addresses List
                  uid.isEmpty
                        ? Center(
                            child: Padding(
                              padding: EdgeInsets.all(20.r),
                              child: Text(
                                "Sign in to access saved addresses",
                                style: appStyle(12.5, kGray, FontWeight.w500),
                              ),
                            ),
                          )
                        : StreamBuilder<QuerySnapshot>(
                            stream: FirebaseFirestore.instance
                                .collection('Users')
                                .doc(uid)
                                .collection('Addresses')
                                .snapshots(),
                            builder: (context, snapshot) {
                              if (snapshot.connectionState ==
                                      ConnectionState.waiting &&
                                  !snapshot.hasData) {
                                return Padding(
                                  padding: EdgeInsets.all(24.r),
                                  child: const Center(
                                    child: CircularProgressIndicator(
                                        color: kPrimary),
                                  ),
                                );
                              }

                              final docs = List<QueryDocumentSnapshot>.from(
                                  snapshot.data?.docs ?? []);

                              // Sort newest first in memory so docs without 'date' still display
                              docs.sort((a, b) {
                                final aData =
                                    a.data() as Map<String, dynamic>? ?? {};
                                final bData =
                                    b.data() as Map<String, dynamic>? ?? {};
                                final aSelected =
                                    aData['isAddressSelected'] == true;
                                final bSelected =
                                    bData['isAddressSelected'] == true;
                                if (aSelected != bSelected) {
                                  return aSelected ? -1 : 1;
                                }
                                final aDate = aData['date'];
                                final bDate = bData['date'];
                                DateTime aDt = DateTime(1970);
                                DateTime bDt = DateTime(1970);
                                if (aDate is Timestamp) aDt = aDate.toDate();
                                if (bDate is Timestamp) bDt = bDate.toDate();
                                return bDt.compareTo(aDt);
                              });

                              if (docs.isEmpty) {
                                return Center(
                                  child: Padding(
                                    padding: EdgeInsets.all(20.r),
                                    child: Text(
                                      "No saved addresses yet. Select a location on the map and tap Continue, then save it from Find Mechanic if needed.",
                                      textAlign: TextAlign.center,
                                      style:
                                          appStyle(12.5, kGray, FontWeight.w500),
                                    ),
                                  ),
                                );
                              }

                              return ListView.separated(
                                shrinkWrap: true,
                                physics: const NeverScrollableScrollPhysics(),
                                padding: EdgeInsets.fromLTRB(
                                    14.w, 2.h, 14.w, 8.h),
                                itemCount: docs.length,
                                separatorBuilder: (_, __) =>
                                    SizedBox(height: 8.h),
                                itemBuilder: (context, index) {
                                  final docSnap = docs[index];
                                  final data = docSnap.data()
                                          as Map<String, dynamic>? ??
                                      {};
                                  final addressText =
                                      (data['address'] ?? '').toString().trim();
                                  final addressType =
                                      (data['addressType'] ?? 'Saved')
                                          .toString()
                                          .trim();
                                  final isSelected =
                                      data['isAddressSelected'] == true;
                                  final badgeColor =
                                      _badgeColorForType(addressType);

                                  return Material(
                                    color: isSelected
                                        ? kSecondary.withValues(alpha: 0.08)
                                        : kLightWhite,
                                    borderRadius: BorderRadius.circular(12.r),
                                    child: InkWell(
                                      borderRadius: BorderRadius.circular(12.r),
                                      onTap: () =>
                                          _selectSavedAddress(docSnap),
                                      child: Container(
                                        padding: EdgeInsets.symmetric(
                                            horizontal: 12.w, vertical: 10.h),
                                        decoration: BoxDecoration(
                                          borderRadius:
                                              BorderRadius.circular(12.r),
                                          border: Border.all(
                                            color: isSelected
                                                ? kSecondary
                                                : kGrayLight.withValues(
                                                    alpha: 0.6),
                                            width: isSelected ? 1.4 : 1,
                                          ),
                                        ),
                                        child: Row(
                                          children: [
                                            Container(
                                              padding: EdgeInsets.all(8.r),
                                              decoration: BoxDecoration(
                                                color: badgeColor.withValues(
                                                    alpha: 0.12),
                                                borderRadius:
                                                    BorderRadius.circular(10.r),
                                              ),
                                              child: Icon(
                                                addressType == 'Yard-1'
                                                    ? Icons
                                                        .local_shipping_outlined
                                                    : addressType == 'Yard-2'
                                                        ? Icons
                                                            .business_outlined
                                                        : Icons
                                                            .location_on_outlined,
                                                color: badgeColor,
                                                size: 18.r,
                                              ),
                                            ),
                                            SizedBox(width: 10.w),
                                            Expanded(
                                              child: Column(
                                                crossAxisAlignment:
                                                    CrossAxisAlignment.start,
                                                children: [
                                                  Row(
                                                    children: [
                                                      Container(
                                                        padding: EdgeInsets
                                                            .symmetric(
                                                          horizontal: 7.w,
                                                          vertical: 2.h,
                                                        ),
                                                        decoration:
                                                            BoxDecoration(
                                                          color: badgeColor
                                                              .withValues(
                                                                  alpha: 0.14),
                                                          borderRadius:
                                                              BorderRadius
                                                                  .circular(
                                                                      6.r),
                                                        ),
                                                        child: Text(
                                                          addressType,
                                                          style: appStyle(
                                                            10.5,
                                                            badgeColor,
                                                            FontWeight.w700,
                                                          ),
                                                        ),
                                                      ),
                                                      if (isSelected) ...[
                                                        SizedBox(width: 6.w),
                                                        Container(
                                                          padding: EdgeInsets
                                                              .symmetric(
                                                            horizontal: 6.w,
                                                            vertical: 2.h,
                                                          ),
                                                          decoration:
                                                              BoxDecoration(
                                                            color: kSecondary,
                                                            borderRadius:
                                                                BorderRadius
                                                                    .circular(
                                                                        6.r),
                                                          ),
                                                          child: Text(
                                                            "Selected",
                                                            style: appStyle(
                                                              9.5,
                                                              kWhite,
                                                              FontWeight.w700,
                                                            ),
                                                          ),
                                                        ),
                                                      ],
                                                    ],
                                                  ),
                                                  SizedBox(height: 4.h),
                                                  Text(
                                                    addressText.isNotEmpty
                                                        ? addressText
                                                        : "Unnamed Location",
                                                    maxLines: 2,
                                                    overflow:
                                                        TextOverflow.ellipsis,
                                                    style: appStyle(
                                                      12.5,
                                                      kDark,
                                                      FontWeight.w600,
                                                    ),
                                                  ),
                                                ],
                                              ),
                                            ),
                                            IconButton(
                                              icon: Icon(
                                                Icons.delete_outline_rounded,
                                                color: kRed.withValues(alpha: 0.85),
                                                size: 19.r,
                                              ),
                                              tooltip: "Delete Address",
                                              constraints: BoxConstraints(
                                                minWidth: 32.r,
                                                minHeight: 32.r,
                                              ),
                                              padding: EdgeInsets.all(4.r),
                                              onPressed: () =>
                                                  _showDeleteConfirmationDialog(
                                                      docSnap),
                                            ),
                                            Icon(
                                              Icons.chevron_right_rounded,
                                              color: isSelected
                                                  ? kSecondary
                                                  : kGray,
                                              size: 20.r,
                                            ),
                                          ],
                                        ),
                                      ),
                                    ),
                                  );
                                },
                              );
                            },
                          ),
                        ],
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}
