import 'dart:convert';
import 'dart:developer';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:google_maps_flutter/google_maps_flutter.dart';
import 'package:http/http.dart' as http;
import 'package:regal_service_d_app/utils/constants.dart';
import '../../../utils/app_styles.dart';
import '../../../utils/show_toast_msg.dart';
import '../../../widgets/reusable_text.dart';
import 'select_location_from_map.dart';

class AddressManagementScreen extends StatefulWidget {
  final double userLat;
  final double userLng;
  final String currentUId;

  const AddressManagementScreen({
    super.key,
    required this.userLat,
    required this.userLng,
    required this.currentUId,
  });

  @override
  State<AddressManagementScreen> createState() =>
      _AddressManagementScreenState();
}

class _AddressManagementScreenState extends State<AddressManagementScreen> {
  bool _isSelecting = false;

  Future<void> _openMapLocationPicker() async {
    final result = await Navigator.of(context).push(
      MaterialPageRoute(
        builder: (context) => SelectLocationScreen(
          userLat: widget.userLat,
          userLng: widget.userLng,
          returnPlaceDetails: true,
          currentUId: widget.currentUId,
        ),
      ),
    );

    if (!mounted || result == null) return;

    if (result is Map) {
      final LatLng? pickedLatLng = result['latLng'] as LatLng?;
      final String addr = (result['address'] ?? '').toString().trim();
      if (pickedLatLng != null && addr.isNotEmpty) {
        Navigator.of(context).pop({
          'address': addr,
          'addressType': result['addressType'] ?? 'Yard-1',
          'saved': result['saved'] == true,
          'location': {
            'latitude': pickedLatLng.latitude,
            'longitude': pickedLatLng.longitude,
          },
        });
      }
    }
  }

  Future<void> _selectExistingAddress(DocumentSnapshot document) async {
    if (_isSelecting) return;
    setState(() => _isSelecting = true);

    try {
      final address = document.data() as Map<String, dynamic>? ?? {};
      final userId = widget.currentUId;
      final addressRef = document.reference;

      final WriteBatch batch = FirebaseFirestore.instance.batch();
      batch.update(addressRef, {'isAddressSelected': true});

      final QuerySnapshot otherAddresses = await FirebaseFirestore.instance
          .collection('Users')
          .doc(userId)
          .collection('Addresses')
          .where('isAddressSelected', isEqualTo: true)
          .get();

      for (final other in otherAddresses.docs) {
        if (other.id != document.id) {
          batch.update(other.reference, {'isAddressSelected': false});
        }
      }

      await batch.commit();
      if (!mounted) return;
      Navigator.of(context).pop({...address, 'saved': true});
    } catch (e) {
      log("Error selecting address: $e");
      if (mounted) {
        showToastMessage("Error", "Could not select address", kRed);
      }
    } finally {
      if (mounted) setState(() => _isSelecting = false);
    }
  }

  void _showDeleteConfirmationDialog(DocumentSnapshot document) {
    showDialog(
      context: context,
      builder: (BuildContext dialogCtx) {
        return AlertDialog(
          shape:
              RoundedRectangleBorder(borderRadius: BorderRadius.circular(16.r)),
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
              child: Text('Cancel', style: appStyle(13, kGray, FontWeight.w600)),
            ),
            TextButton(
              onPressed: () async {
                Navigator.of(dialogCtx).pop();
                await _deleteAddress(document);
              },
              child: Text('Delete', style: appStyle(13, kRed, FontWeight.w700)),
            ),
          ],
        );
      },
    );
  }

  Future<void> _deleteAddress(DocumentSnapshot document) async {
    try {
      await document.reference.delete();
      if (mounted) {
        showToastMessage("Deleted", "Address removed", kSecondary);
      }
    } catch (e) {
      log('Error deleting address: $e');
      if (mounted) {
        showToastMessage("Error", "Failed to delete address", kRed);
      }
    }
  }

  Color _badgeColorForType(String type) {
    if (type == 'Yard-1') return kPrimary;
    if (type == 'Yard-2') return kSecondary;
    return kDarkGray;
  }

  Widget _buildAddressCard(DocumentSnapshot document, int index) {
    final address = document.data() as Map<String, dynamic>? ?? {};
    final String addrText = (address['address'] ?? '').toString().trim();
    final String addressType =
        (address['addressType'] ?? 'Saved').toString().trim();
    final bool isSelected = address['isAddressSelected'] == true;
    final loc = address['location'] as Map<String, dynamic>?;
    final lat = (loc?['latitude'] as num?)?.toDouble();
    final lng = (loc?['longitude'] as num?)?.toDouble();
    final badgeColor = _badgeColorForType(addressType);

    return Material(
      color: kWhite,
      borderRadius: BorderRadius.circular(14.r),
      child: InkWell(
        borderRadius: BorderRadius.circular(14.r),
        onTap: () => _selectExistingAddress(document),
        child: Container(
          padding: EdgeInsets.all(14.r),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(14.r),
            border: Border.all(
              color: isSelected ? kSecondary : kGrayLight.withValues(alpha: 0.7),
              width: isSelected ? 1.5 : 1,
            ),
            boxShadow: [
              BoxShadow(
                color: Colors.black.withValues(alpha: 0.04),
                blurRadius: 8,
                offset: const Offset(0, 2),
              ),
            ],
          ),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Container(
                width: 40.r,
                height: 40.r,
                decoration: BoxDecoration(
                  color: badgeColor.withValues(alpha: 0.12),
                  borderRadius: BorderRadius.circular(11.r),
                ),
                child: Icon(
                  addressType == 'Yard-1'
                      ? Icons.local_shipping_outlined
                      : addressType == 'Yard-2'
                          ? Icons.business_outlined
                          : Icons.location_on_outlined,
                  color: badgeColor,
                  size: 20.r,
                ),
              ),
              SizedBox(width: 12.w),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Container(
                          padding: EdgeInsets.symmetric(
                              horizontal: 8.w, vertical: 3.h),
                          decoration: BoxDecoration(
                            color: badgeColor.withValues(alpha: 0.14),
                            borderRadius: BorderRadius.circular(6.r),
                          ),
                          child: Text(
                            addressType,
                            style: appStyle(11, badgeColor, FontWeight.w700),
                          ),
                        ),
                        if (isSelected) ...[
                          SizedBox(width: 6.w),
                          Container(
                            padding: EdgeInsets.symmetric(
                                horizontal: 7.w, vertical: 3.h),
                            decoration: BoxDecoration(
                              color: kSecondary,
                              borderRadius: BorderRadius.circular(6.r),
                            ),
                            child: Text(
                              "Selected",
                              style: appStyle(10, kWhite, FontWeight.w700),
                            ),
                          ),
                        ],
                      ],
                    ),
                    SizedBox(height: 6.h),
                    Text(
                      addrText.isNotEmpty ? addrText : "Saved Location #${index + 1}",
                      style: appStyle(13.5, kDark, FontWeight.w600),
                    ),
                    if (lat != null && lng != null) ...[
                      SizedBox(height: 4.h),
                      Text(
                        "${lat.toStringAsFixed(5)}, ${lng.toStringAsFixed(5)}",
                        style: appStyle(10.5, kGray, FontWeight.w400),
                      ),
                    ],
                  ],
                ),
              ),
              IconButton(
                icon: Icon(
                  Icons.delete_outline_rounded,
                  color: kRed.withValues(alpha: 0.8),
                  size: 20.r,
                ),
                tooltip: "Delete Address",
                onPressed: () => _showDeleteConfirmationDialog(document),
              ),
            ],
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: kLightWhite,
      appBar: AppBar(
        backgroundColor: kPrimary,
        elevation: 0,
        leading: GestureDetector(
          onTap: () => Navigator.pop(context),
          child: const Icon(Icons.arrow_back_ios, color: kWhite),
        ),
        title: ReusableText(
          text: "Manage Addresses",
          style: appStyle(18, kWhite, FontWeight.w600),
        ),
      ),
      body: Column(
        children: [
          Container(
            width: double.infinity,
            margin: EdgeInsets.fromLTRB(16.w, 14.h, 16.w, 6.h),
            padding: EdgeInsets.symmetric(horizontal: 14.w, vertical: 12.h),
            decoration: BoxDecoration(
              color: kWhite,
              borderRadius: BorderRadius.circular(14.r),
              border: Border.all(color: kPrimary.withValues(alpha: 0.18)),
            ),
            child: Row(
              children: [
                Container(
                  padding: EdgeInsets.all(8.r),
                  decoration: BoxDecoration(
                    color: kPrimary.withValues(alpha: 0.1),
                    borderRadius: BorderRadius.circular(10.r),
                  ),
                  child: Icon(Icons.map_outlined, color: kPrimary, size: 20.r),
                ),
                SizedBox(width: 12.w),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        "Saved Yards & Service Locations",
                        style: appStyle(13.5, kDark, FontWeight.w700),
                      ),
                      SizedBox(height: 2.h),
                      Text(
                        "Tap an address to select it, or pick a new location directly on the map.",
                        style: appStyle(11.5, kGray, FontWeight.w400),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),

          Expanded(
            child: StreamBuilder<QuerySnapshot>(
              stream: FirebaseFirestore.instance
                  .collection('Users')
                  .doc(widget.currentUId)
                  .collection('Addresses')
                  .snapshots(),
              builder: (context, snapshot) {
                if (snapshot.connectionState == ConnectionState.waiting &&
                    !snapshot.hasData) {
                  return const Center(
                    child: CircularProgressIndicator(color: kPrimary),
                  );
                }

                final docs = List<QueryDocumentSnapshot>.from(
                    snapshot.data?.docs ?? []);

                docs.sort((a, b) {
                  final aData = a.data() as Map<String, dynamic>? ?? {};
                  final bData = b.data() as Map<String, dynamic>? ?? {};
                  final aSelected = aData['isAddressSelected'] == true;
                  final bSelected = bData['isAddressSelected'] == true;
                  if (aSelected != bSelected) return aSelected ? -1 : 1;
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
                      padding: EdgeInsets.all(24.r),
                      child: Column(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Icon(Icons.location_off_outlined,
                              size: 46.r, color: kGray),
                          SizedBox(height: 10.h),
                          Text(
                            "No Saved Addresses",
                            style: appStyle(15, kDark, FontWeight.w700),
                          ),
                          SizedBox(height: 4.h),
                          Text(
                            "Use the map button below to pick and save your Yard-1 or Yard-2 address.",
                            textAlign: TextAlign.center,
                            style: appStyle(12.5, kGray, FontWeight.w400),
                          ),
                        ],
                      ),
                    ),
                  );
                }

                return ListView.separated(
                  padding: EdgeInsets.fromLTRB(16.w, 8.h, 16.w, 16.h),
                  itemCount: docs.length,
                  separatorBuilder: (_, __) => SizedBox(height: 10.h),
                  itemBuilder: (context, index) =>
                      _buildAddressCard(docs[index], index),
                );
              },
            ),
          ),

          SafeArea(
            top: false,
            child: Container(
              width: double.infinity,
              padding: EdgeInsets.fromLTRB(16.w, 10.h, 16.w, 14.h),
              decoration: BoxDecoration(
                color: kWhite,
                boxShadow: [
                  BoxShadow(
                    color: Colors.black.withValues(alpha: 0.06),
                    blurRadius: 10,
                    offset: const Offset(0, -2),
                  ),
                ],
              ),
              child: ElevatedButton.icon(
                onPressed: _openMapLocationPicker,
                icon: Icon(Icons.add_location_alt_outlined, size: 20.r),
                label: Text(
                  "Select Address From Map",
                  style: appStyle(14.5, kWhite, FontWeight.w700),
                ),
                style: ElevatedButton.styleFrom(
                  backgroundColor: kPrimary,
                  foregroundColor: kWhite,
                  elevation: 0,
                  padding: EdgeInsets.symmetric(vertical: 14.h),
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(12.r),
                  ),
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

final Map<String, String> _reverseGeocodeCache = {};

Future<String> getAddressFromLatLng(double lat, double lng) async {
  // Round to 5 decimal places (~1.1 meter accuracy) for cache hits
  final cacheKey = '${lat.toStringAsFixed(5)},${lng.toStringAsFixed(5)}';
  if (_reverseGeocodeCache.containsKey(cacheKey)) {
    return _reverseGeocodeCache[cacheKey]!;
  }

  String apiKey = googleApiKey;
  final String url =
      'https://maps.googleapis.com/maps/api/geocode/json?latlng=$lat,$lng&key=$apiKey';

  final response = await http.get(Uri.parse(url));
  if (response.statusCode == 200) {
    final data = json.decode(response.body);
    if (data['results'] != null && data['results'].isNotEmpty) {
      final formatted = data['results'][0]['formatted_address']?.toString() ??
          'Address not found';
      _reverseGeocodeCache[cacheKey] = formatted;
      return formatted;
    }
  }
  return 'Address not found';
}
