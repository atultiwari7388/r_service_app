import 'dart:async';
import 'dart:developer';
import 'dart:io';
import 'package:cloud_firestore/cloud_firestore.dart';
// import 'package:cloud_functions/cloud_functions.dart';
import 'package:file_picker/file_picker.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:firebase_storage/firebase_storage.dart';
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:get/get.dart';
import 'package:image_picker/image_picker.dart';
import 'package:intl/intl.dart';
import 'package:regal_service_d_app/utils/app_styles.dart';
import 'package:regal_service_d_app/utils/constants.dart';
import 'package:regal_service_d_app/utils/show_toast_msg.dart';

class ReportsController extends GetxController {
  User? get currentUser => FirebaseAuth.instance.currentUser;
  String get currentUId => currentUser?.uid ?? '';

  // Effective user ID for team member functionality
  String? _effectiveUserId;
  String get effectiveUserId => _effectiveUserId ?? currentUId;

  // State variables
  String? selectedVehicle;
  Set<String> selectedPackages = {};
  String? selectedRecordsVehicle;
  Set<String> selectedServices = {};
  Map<String, List<String>> selectedSubServices = {};
  Map<String, int> serviceDefaultValues = {};
  bool isOtherServiceSelected = false;
  final TextEditingController otherServiceController = TextEditingController();
  final TextEditingController milesController = TextEditingController();
  final TextEditingController todayMilesController = TextEditingController();
  final TextEditingController hoursController = TextEditingController();
  final TextEditingController workshopController = TextEditingController();
  final TextEditingController invoiceController = TextEditingController();
  final TextEditingController invoiceAmountController = TextEditingController();
  final TextEditingController descriptionController = TextEditingController();
  final TextEditingController serviceSearchController = TextEditingController();
  final TextEditingController vehicleSearchController = TextEditingController();
  final TextEditingController dateSearchController = TextEditingController();
  final TextEditingController invoiceSearchController = TextEditingController();
  final TextEditingController dateController = TextEditingController();
  DateTime? selectedDate;
  DateTime? originalRecordDate;

  bool showAddRecords = false;
  bool showSearchFilter = false;
  bool showAddMiles = false;
  bool showVehicleSearch = false;
  bool showVehicleMakeSearch = false;
  bool showServiceSearch = false;
  bool showDateSearch = false;
  bool showCombinedSearch = false;
  bool showRecordFilter = false;
  bool showInvoiceSearch = false;

  //for records access
  bool? isView = true;
  bool? isEdit;
  bool? isAdd;
  bool? isDelete;
  bool isEditing = false;
  bool isRecordSaving = false;
  bool vehiclesLoaded = false;
  bool assignedVehiclesLoaded = false;
  bool hasCheckedMilesReminder = false;
  bool get areVehiclesReady =>
      vehiclesLoaded &&
      (currentUId == effectiveUserId || assignedVehiclesLoaded);
  String? editingRecordId;
  late String role = "";
  bool isAnonymous = true;
  bool isProfileComplete = false;
  File? image;
  File? documentFile;
  String? documentName;
  bool isPdfFile = false;
  String? existingImageUrl;

  // Workshop suggestions
  final List<String> workshopList = [];

  // Define a new variable to track the selected filter option
  String? selectedFilterOption;

  // Data storage
  final List<Map<String, dynamic>> vehicles = [];
  final List<Map<String, dynamic>> assignedVehicles = [];

  bool get _isTeamScoped =>
      role != 'Owner' &&
      _effectiveUserId != null &&
      _effectiveUserId!.isNotEmpty &&
      _effectiveUserId != currentUId;

  List<Map<String, dynamic>> get displayVehicles {
    if (_isTeamScoped) {
      final assignedIds = assignedVehicles
          .map((v) => v['id']?.toString())
          .whereType<String>()
          .toSet();
      final assignedNumbers = assignedVehicles
          .map(
              (v) => (v['vehicleNumber'] ?? '').toString().toLowerCase().trim())
          .where((s) => s.isNotEmpty)
          .toSet();

      final matched = vehicles.where((v) {
        final id = v['id']?.toString() ?? '';
        final num = (v['vehicleNumber'] ?? '').toString().toLowerCase().trim();
        return assignedIds.contains(id) || assignedNumbers.contains(num);
      }).toList();

      final matchedIds =
          matched.map((v) => v['id']?.toString()).whereType<String>().toSet();
      final matchedNumbers = matched
          .map(
              (v) => (v['vehicleNumber'] ?? '').toString().toLowerCase().trim())
          .where((s) => s.isNotEmpty)
          .toSet();

      final extras = assignedVehicles.where((v) {
        final id = v['id']?.toString() ?? '';
        final num = (v['vehicleNumber'] ?? '').toString().toLowerCase().trim();
        return !matchedIds.contains(id) && !matchedNumbers.contains(num);
      }).toList();

      return [...matched, ...extras]..sort((a, b) {
          final numA = (a['vehicleNumber'] ?? '').toString().toLowerCase();
          final numB = (b['vehicleNumber'] ?? '').toString().toLowerCase();
          return numA.compareTo(numB);
        });
    }
    return vehicles;
  }

  List<Map<String, dynamic>> get selectableVehicles => displayVehicles;
  final List<Map<String, dynamic>> services = [];
  final List<Map<String, dynamic>> records = [];
  final List<Map<String, dynamic>> milesToAddInRecords = [];
  final List<Map<String, dynamic>> packages = [];

  // Stream subscriptions
  StreamSubscription? vehiclesSubscription;
  StreamSubscription? assignedVehiclesSubscription;
  StreamSubscription? recordsSubscription;
  StreamSubscription? servicesSubscription;
  StreamSubscription? milesSubscription;
  StreamSubscription? packagesSubscription;
  StreamSubscription? usersSubscription;
  StreamSubscription? workshopSubscription;
  String selectedVehicleType = 'Truck';

  // Selected data
  Map<String, dynamic>? selectedVehicleData;
  List<Map<String, dynamic>> selectedServiceData = [];

  DateTime? parseDateSafe(dynamic val) {
    if (val == null) return null;
    if (val is DateTime) return val;
    if (val is Timestamp) return val.toDate();
    if (val is int) {
      if (val > 1000000000000) {
        return DateTime.fromMillisecondsSinceEpoch(val);
      } else if (val > 1000000000) {
        return DateTime.fromMillisecondsSinceEpoch(val * 1000);
      }
    }
    final str = val.toString().trim();
    if (str.isEmpty ||
        str == '—' ||
        str == '-' ||
        str == 'null' ||
        str == 'N/A') {
      return null;
    }

    // 1. Try ISO-8601 (yyyy-MM-dd or yyyy-MM-ddTHH:mm:ss)
    try {
      final iso = DateTime.tryParse(str);
      if (iso != null) return iso;
    } catch (_) {}

    final cleanStr = str.split(' ')[0]; // Strip time component if present

    // 2. Try Regex for formatted patterns (MM-dd-yyyy, MM/dd/yyyy, yyyy-MM-dd, dd-MM-yyyy)
    final match =
        RegExp(r'^(\d{1,4})[-/.](\d{1,2})[-/.](\d{2,4})$').firstMatch(cleanStr);
    if (match != null) {
      final p1 = int.tryParse(match.group(1)!) ?? 0;
      final p2 = int.tryParse(match.group(2)!) ?? 0;
      final p3 = int.tryParse(match.group(3)!) ?? 0;

      // Case A: yyyy-MM-dd or yyyy/MM/dd
      if (p1 >= 1000) {
        final year = p1;
        final month = p2.clamp(1, 12);
        final day = p3.clamp(1, 31);
        return DateTime(year, month, day);
      }
      // Case B: MM-dd-yyyy or MM/dd/yyyy or dd-MM-yyyy
      else if (p3 >= 1000 || (p3 >= 20 && p3 <= 99)) {
        final year = p3 < 100 ? (2000 + p3) : p3;
        int month = p1;
        int day = p2;
        // If first part is > 12, it must be dd-MM-yyyy
        if (month > 12 && day <= 12) {
          final temp = month;
          month = day;
          day = temp;
        }
        month = month.clamp(1, 12);
        day = day.clamp(1, 31);
        return DateTime(year, month, day);
      }
    }

    // 3. Fallback to DateFormat parsing
    final formats = [
      'MM-dd-yyyy',
      'MM/dd/yyyy',
      'MM-dd-yy',
      'MM/dd/yy',
      'yyyy-MM-dd',
      'yyyy/MM/dd',
      'dd-MM-yyyy',
      'dd/MM/yyyy',
      'MMM dd, yyyy',
      'dd MMM yyyy',
      'MMMM dd, yyyy',
    ];
    for (final fmt in formats) {
      try {
        return DateFormat(fmt).parseLoose(str);
      } catch (_) {}
    }

    return null;
  }

  String formatDateSafe(dynamic val) {
    if (val == null) return '';
    final dt = parseDateSafe(val);
    if (dt != null) {
      return DateFormat('MM-dd-yyyy').format(dt);
    }
    final str = val.toString().trim();
    if (str.isEmpty || str == 'null' || str == 'N/A' || str == '—') return '';
    if (RegExp(r'^\d{2}/\d{2}/\d{4}$').hasMatch(str)) {
      return str.replaceAll('/', '-');
    }
    return str;
  }

  bool isDryVanVehicle(Map<String, dynamic>? vehicle) {
    if (vehicle == null) return false;
    final company =
        (vehicle['companyName'] ?? '').toString().trim().toUpperCase();
    final engine = (vehicle['engineName'] ?? vehicle['engineNumber'] ?? '')
        .toString()
        .trim()
        .toUpperCase();
    return company == 'DRY VAN' || engine == 'DRY VAN';
  }

  /// Extracts the exact DateTime of the latest miles/hours reading for a vehicle
  /// across its history arrays and adjoining DataServices records.
  DateTime? getVehicleLastReadingTimestamp(Map<String, dynamic>? vehicle) {
    if (vehicle == null || isDryVanVehicle(vehicle)) return null;

    final isTruck =
        (vehicle['vehicleType'] ?? '').toString().toLowerCase() == 'truck';
    DateTime? latestTs;

    void considerDate(dynamic dVal) {
      final ts = parseDateSafe(dVal)?.toLocal();
      if (ts != null && (latestTs == null || ts.isAfter(latestTs!))) {
        latestTs = ts;
      }
    }

    final dynamic rawList =
        isTruck ? vehicle['currentMilesArray'] : vehicle['hoursReadingArray'];
    if (rawList is List && rawList.isNotEmpty) {
      DateTime? bestAnyTs;
      DateTime? bestNonZeroTs;
      for (final item in rawList) {
        if (item is! Map) continue;
        final dVal = item['date'] ?? item['createdAt'] ?? item['dateTime'];
        final ts = parseDateSafe(dVal)?.toLocal();
        if (ts == null) continue;
        final rawReading = isTruck
            ? (item['miles'] ?? item['value'] ?? item['reading'] ?? 0)
            : (item['hours'] ?? item['value'] ?? item['reading'] ?? 0);
        final numVal = num.tryParse(rawReading.toString()) ?? 0;
        if (bestAnyTs == null || ts.isAfter(bestAnyTs)) {
          bestAnyTs = ts;
        }
        if (numVal > 0 &&
            (bestNonZeroTs == null || ts.isAfter(bestNonZeroTs))) {
          bestNonZeroTs = ts;
        }
      }
      latestTs = bestNonZeroTs ?? bestAnyTs;
    }

    final String vid = (vehicle['id'] ?? '').toString().trim();
    final String vNum =
        (vehicle['vehicleNumber'] ?? '').toString().trim().toLowerCase();
    for (final rec in records) {
      final recVid = (rec['vehicleId'] ?? '').toString().trim();
      final recNum = (rec['vehicleDetails']?['vehicleNumber'] ??
              rec['vehicleNumber'] ??
              '')
          .toString()
          .trim()
          .toLowerCase();
      if ((vid.isEmpty || recVid != vid) && (vNum.isEmpty || recNum != vNum)) {
        continue;
      }
      final rawVal = isTruck
          ? (rec['miles'] ?? rec['totalMiles'] ?? 0)
          : (rec['hours'] ?? 0);
      final numVal = num.tryParse(rawVal.toString()) ?? 0;
      if (numVal <= 0) continue;
      considerDate(rec['date'] ?? rec['createdAt'] ?? rec['updatedAt']);
    }

    considerDate(vehicle['milesLastUpdatedAt']);

    if (latestTs != null) return latestTs;

    final fallbackVal = vehicle['currentMilesDate'] ??
        vehicle['milesUpdatedAt'] ??
        vehicle['updatedAt'] ??
        vehicle['createdAt'];

    return parseDateSafe(fallbackVal)?.toLocal();
  }

  /// Returns non-Dry-Van vehicles sorted latest-reading-date first for My Miles tab.
  List<Map<String, dynamic>> getMilesTabVehicles() {
    final list = displayVehicles.where((v) => !isDryVanVehicle(v)).toList();
    list.sort((a, b) {
      final ta = getVehicleLastReadingTimestamp(a);
      final tb = getVehicleLastReadingTimestamp(b);
      if (ta != null && tb != null) {
        final dayA = DateTime(ta.year, ta.month, ta.day);
        final dayB = DateTime(tb.year, tb.month, tb.day);
        final dayCmp = dayB.compareTo(dayA);
        if (dayCmp != 0) return dayCmp;
        final exactCmp = tb.compareTo(ta);
        if (exactCmp != 0) return exactCmp;
      } else if (ta == null && tb != null) {
        return 1;
      } else if (ta != null && tb == null) {
        return -1;
      }
      final numA = (a['vehicleNumber'] ?? '').toString().toLowerCase();
      final numB = (b['vehicleNumber'] ?? '').toString().toLowerCase();
      return numA.compareTo(numB);
    });
    return list;
  }

  /// Returns active vehicles whose latest miles/hours update is >= [threshold] old.
  List<Map<String, dynamic>> getVehiclesDueForMilesUpdate({
    Duration threshold = const Duration(hours: 12),
  }) {
    final now = DateTime.now();
    return selectableVehicles.where((vehicle) {
      if (isDryVanVehicle(vehicle)) return false;
      final lastTs = getVehicleLastReadingTimestamp(vehicle);
      if (lastTs == null) return true;
      return now.difference(lastTs) >= threshold;
    }).toList();
  }

  /// Extracts the date when the latest reading (miles for Truck, hours for Trailer) was logged.
  String? getVehicleLastReadingDate(Map<String, dynamic>? vehicle) {
    if (vehicle == null || isDryVanVehicle(vehicle)) return null;
    final isTruck =
        (vehicle['vehicleType'] ?? '').toString().toLowerCase() == 'truck';
    dynamic latestDateVal;
    DateTime? latestTs;

    final dynamic rawList =
        isTruck ? vehicle['currentMilesArray'] : vehicle['hoursReadingArray'];
    if (rawList is List && rawList.isNotEmpty) {
      DateTime? bestAnyTs;
      dynamic bestAnyDate;
      DateTime? bestNonZeroTs;
      dynamic bestNonZeroDate;

      for (final item in rawList) {
        if (item is! Map) continue;
        final dVal = item['date'] ?? item['createdAt'] ?? item['dateTime'];
        if (dVal == null) continue;
        final ts = parseDateSafe(dVal)?.toLocal();
        final rawReading = isTruck
            ? (item['miles'] ?? item['value'] ?? item['reading'] ?? 0)
            : (item['hours'] ?? item['value'] ?? item['reading'] ?? 0);
        final numVal = num.tryParse(rawReading.toString()) ?? 0;

        if (ts == null) {
          if (bestAnyDate == null) bestAnyDate = dVal;
          if (numVal > 0 && bestNonZeroDate == null) bestNonZeroDate = dVal;
        } else {
          if (bestAnyTs == null || !ts.isBefore(bestAnyTs)) {
            bestAnyTs = ts;
            bestAnyDate = dVal;
          }
          if (numVal > 0 &&
              (bestNonZeroTs == null || !ts.isBefore(bestNonZeroTs))) {
            bestNonZeroTs = ts;
            bestNonZeroDate = dVal;
          }
        }
      }

      latestDateVal = bestNonZeroDate ?? bestAnyDate;
      latestTs = bestNonZeroTs ?? bestAnyTs;
    }

    final String vid = (vehicle['id'] ?? '').toString().trim();
    final String vNum =
        (vehicle['vehicleNumber'] ?? '').toString().trim().toLowerCase();
    for (final rec in records) {
      final recVid = (rec['vehicleId'] ?? '').toString().trim();
      final recNum = (rec['vehicleDetails']?['vehicleNumber'] ??
              rec['vehicleNumber'] ??
              '')
          .toString()
          .trim()
          .toLowerCase();
      if ((vid.isEmpty || recVid != vid) && (vNum.isEmpty || recNum != vNum)) {
        continue;
      }
      final rawVal = isTruck
          ? (rec['miles'] ?? rec['totalMiles'] ?? 0)
          : (rec['hours'] ?? 0);
      final numVal = num.tryParse(rawVal.toString()) ?? 0;
      if (numVal <= 0) continue;
      final recDate = rec['date'] ?? rec['createdAt'] ?? rec['updatedAt'];
      final recTs = parseDateSafe(recDate)?.toLocal();
      if (recTs != null && (latestTs == null || recTs.isAfter(latestTs))) {
        latestTs = recTs;
        latestDateVal = recDate;
      }
    }

    final directMilesTs =
        parseDateSafe(vehicle['milesLastUpdatedAt'])?.toLocal();
    if (directMilesTs != null &&
        (latestTs == null || directMilesTs.isAfter(latestTs))) {
      latestDateVal = vehicle['milesLastUpdatedAt'];
    }

    latestDateVal ??= vehicle['milesLastUpdatedAt'] ??
        vehicle['currentMilesDate'] ??
        vehicle['milesUpdatedAt'] ??
        vehicle['updatedAt'] ??
        vehicle['createdAt'];

    if (latestDateVal == null) return null;
    final formatted = formatDateSafe(latestDateVal);
    return formatted.isNotEmpty ? formatted : null;
  }

  // Search and filter variables
  String filterVehicle = '';
  String filterVehicleMake = '';
  String filterService = '';
  String filterMiles = '';
  String filterInvoice = '';
  DateTime? startDate;
  DateTime? endDate;

  // For invoice summary
  DateTime? summaryStartDate;
  DateTime? summaryEndDate;

  // For Vehicle wise invoice summary
  bool showVehicleFilter = false;
  bool isSearchResultsFocused = false;
  Set<String> selectedSummaryVehicles = {};
  String summaryVehicleTypeFilter = 'All'; // 'All', 'Truck', or 'Trailer'

  bool get hasActiveRecordFilters =>
      selectedVehicle != null ||
      filterVehicleMake.trim().isNotEmpty ||
      filterService.trim().isNotEmpty ||
      filterInvoice.trim().isNotEmpty ||
      (startDate != null && endDate != null);

  bool get hasAnyFilterDraft =>
      selectedVehicle != null ||
      filterVehicleMake.trim().isNotEmpty ||
      filterService.trim().isNotEmpty ||
      filterInvoice.trim().isNotEmpty ||
      startDate != null ||
      endDate != null;

  @override
  void onInit() {
    super.onInit();
    initializeStreams();
    _initializeEffectiveUserId();
    if (currentUser == null || currentUser!.isAnonymous) {
      showAddRecords = true;
    }
  }

  // Initialize effective user ID based on role
  Future<void> _initializeEffectiveUserId() async {
    try {
      if (currentUId.isEmpty) return;

      final currentUserDoc = await FirebaseFirestore.instance
          .collection('Users')
          .doc(currentUId)
          .get();

      if (currentUserDoc.exists) {
        final userData = currentUserDoc.data() as Map<String, dynamic>;
        final userRole = userData['role']?.toString() ?? '';
        role = userRole;

        final String? createdBy = userData['createdBy']?.toString();
        final bool isTeamAccount = (userData['isTeamMember'] == true) ||
            (userRole != 'Owner' && createdBy != null && createdBy.isNotEmpty);

        isView = userRole == 'Owner'
            ? true
            : isTeamAccount
                ? (userData['isView'] == true)
                : (userData['isView'] ?? true);
        isEdit = userRole == 'Owner' ? true : (userData['isEdit'] == true);
        isAdd = userRole == 'Owner' ? true : (userData['isAdd'] == true);
        isDelete = userRole == 'Owner' ? true : (userData['isDelete'] == true);

        final String targetOwnerId =
            (userRole != 'Owner' && createdBy != null && createdBy.isNotEmpty)
                ? createdBy
                : currentUId;

        final bool ownerChanged = (_effectiveUserId != targetOwnerId);
        _effectiveUserId = targetOwnerId;

        if (ownerChanged || vehiclesSubscription == null) {
          _setupDataStreams(targetOwnerId);
        } else {
          update();
        }
      }
    } catch (e) {
      debugPrint('Error initializing effective user ID: $e');
    }
  }

  void _cancelDataStreams() {
    vehiclesLoaded = false;
    assignedVehiclesLoaded = false;
    hasCheckedMilesReminder = false;
    try {
      vehiclesSubscription?.cancel();
      vehiclesSubscription = null;
    } catch (_) {}
    try {
      assignedVehiclesSubscription?.cancel();
      assignedVehiclesSubscription = null;
    } catch (_) {}
    try {
      recordsSubscription?.cancel();
      recordsSubscription = null;
    } catch (_) {}
    try {
      workshopSubscription?.cancel();
      workshopSubscription = null;
    } catch (_) {}
    try {
      milesSubscription?.cancel();
      milesSubscription = null;
    } catch (_) {}
  }

  void cancelStreams() {
    try {
      usersSubscription?.cancel();
      usersSubscription = null;
    } catch (_) {}
    try {
      servicesSubscription?.cancel();
      servicesSubscription = null;
    } catch (_) {}
    try {
      packagesSubscription?.cancel();
      packagesSubscription = null;
    } catch (_) {}
    _cancelDataStreams();
  }

  void initializeStreams() {
    cancelStreams();

    if (currentUId.isEmpty) return;

    // 1. Setup global metadata streams
    _setupMetadataStreams();

    // 2. Setup live users stream - always use currentUId for user document (permissions and role)
    usersSubscription = FirebaseFirestore.instance
        .collection('Users')
        .doc(currentUId)
        .snapshots()
        .listen((snapshot) {
      if (snapshot.exists) {
        final userData = snapshot.data();
        if (userData != null) {
          role = userData['role']?.toString() ?? '';
          isAnonymous = userData['isAnonymous'] ?? true;
          isProfileComplete = userData['isProfileComplete'] ?? false;

          final String? createdBy = userData['createdBy']?.toString();
          final bool isTeamAccount = (userData['isTeamMember'] == true) ||
              (role != 'Owner' && createdBy != null && createdBy.isNotEmpty);

          isView = role == 'Owner'
              ? true
              : isTeamAccount
                  ? (userData['isView'] == true)
                  : (userData['isView'] ?? true);
          isEdit = role == 'Owner' ? true : (userData['isEdit'] == true);
          isAdd = role == 'Owner' ? true : (userData['isAdd'] == true);
          isDelete = role == 'Owner' ? true : (userData['isDelete'] == true);

          final String targetOwnerId =
              (role != 'Owner' && createdBy != null && createdBy.isNotEmpty)
                  ? createdBy
                  : currentUId;

          final bool ownerChanged = (_effectiveUserId != targetOwnerId);
          _effectiveUserId = targetOwnerId;

          if (ownerChanged || vehiclesSubscription == null) {
            _setupDataStreams(targetOwnerId);
          } else {
            update();
          }
        }
      }
    }, onError: (error) {
      log("Users stream error: $error");
    });

    // 3. Fast-path: if _effectiveUserId is already known, initialize data streams immediately
    if (_effectiveUserId != null && _effectiveUserId!.isNotEmpty) {
      _setupDataStreams(_effectiveUserId!);
    }
  }

  void _setupMetadataStreams() {
    // Setup services stream - metadata is global
    servicesSubscription = FirebaseFirestore.instance
        .collection('metadata')
        .doc('serviceData')
        .snapshots()
        .listen((snapshot) {
      if (snapshot.exists) {
        final servicesData = snapshot.data()?['data'] as List<dynamic>?;
        if (servicesData != null) {
          services.clear();
          List<Map<String, dynamic>> sortedServices = servicesData
              .map((service) => {
                    'sId': service['sId'],
                    'sName': service['sName'],
                    'vType': service['vType'],
                    'dValues': service['dValues'],
                    'subServices': service['subServices'] ?? [],
                    'pName': service['pName'] ?? [],
                  })
              .toList();

          sortedServices.sort(
              (a, b) => (a['sName'] as String).compareTo(b['sName'] as String));

          services.addAll(sortedServices);
          updateServiceDefaultValues();
          update();
        }
      }
    }, onError: (error) {
      log("Services stream error: $error");
    });

    // Listen to the servicePackages stream - metadata is global
    packagesSubscription = FirebaseFirestore.instance
        .collection('metadata')
        .doc('nServicesPackages')
        .snapshots()
        .listen((snapshot) {
      if (snapshot.exists) {
        final List<dynamic>? packagesData = snapshot.data()?['data'];
        if (packagesData != null) {
          packages.clear();
          for (var package in packagesData) {
            if (package is Map<String, dynamic>) {
              packages.add({
                'name': package['name'] ?? '',
                'type': package['type'] ?? [],
              });
            }
          }
          log("Updated Packages: $packages");
          update();
        }
      }
    }, onError: (error) {
      log("Packages stream error: $error");
    });
  }

  void _setupDataStreams(String targetOwnerId) {
    _cancelDataStreams();

    if (targetOwnerId.isEmpty) return;

    // 1. Setup vehicle stream - use targetOwnerId for vehicles
    vehiclesSubscription = FirebaseFirestore.instance
        .collection('Users')
        .doc(targetOwnerId)
        .collection("Vehicles")
        .where("active", isEqualTo: true)
        .snapshots()
        .listen((snapshot) {
      vehicles.clear();
      if (snapshot.docs.isNotEmpty) {
        vehicles
            .addAll(snapshot.docs.map((doc) => {...doc.data(), 'id': doc.id}));
      }
      vehiclesLoaded = true;
      update();
      debugPrint(
          'Fetched ${vehicles.length} vehicles for effective user: $targetOwnerId');
    }, onError: (error) {
      log("Vehicles stream error: $error");
    });

    // 2. Setup assigned vehicles stream for SubOwner if different from owner
    if (currentUId.isNotEmpty && currentUId != targetOwnerId) {
      assignedVehiclesSubscription = FirebaseFirestore.instance
          .collection('Users')
          .doc(currentUId)
          .collection("Vehicles")
          .where("active", isEqualTo: true)
          .snapshots()
          .listen((snapshot) {
        assignedVehicles.clear();
        if (snapshot.docs.isNotEmpty) {
          assignedVehicles.addAll(
              snapshot.docs.map((doc) => {...doc.data(), 'id': doc.id}));
        }
        assignedVehiclesLoaded = true;
        update();
        debugPrint(
            'Fetched ${assignedVehicles.length} assigned vehicles for user: $currentUId');
      }, onError: (error) {
        log("Assigned Vehicles stream error: $error");
      });
    } else {
      assignedVehicles.clear();
      assignedVehiclesLoaded = true;
    }

    // 3. Setup records stream - use targetOwnerId for records
    recordsSubscription = FirebaseFirestore.instance
        .collection('Users')
        .doc(targetOwnerId)
        .collection('DataServices')
        .where('active', isEqualTo: true)
        .snapshots()
        .listen((snapshot) {
      records.clear();
      records.addAll(snapshot.docs.map((doc) {
        final data = doc.data();
        return {
          ...data,
          'id': doc.id,
          'vehicle': data['vehicleDetails'] != null
              ? data['vehicleDetails']['companyName']
              : ''
        };
      }));

      records.sort((a, b) {
        DateTime? dateA = parseDateSafe(a['date']);
        DateTime? dateB = parseDateSafe(b['date']);
        if (dateA != null && dateB != null && !dateA.isAtSameMomentAs(dateB)) {
          return dateB.compareTo(dateA);
        }
        DateTime? createdA = parseDateSafe(a['createdAt']);
        DateTime? createdB = parseDateSafe(b['createdAt']);
        if (createdA != null && createdB != null) {
          return createdB.compareTo(createdA);
        }
        return 0;
      });

      showAddRecords = snapshot.docs.isEmpty;
      update();
      debugPrint(
          'Fetched ${records.length} records for effective user: $targetOwnerId');
    }, onError: (error) {
      log("Records stream error: $error");
    });

    // 4. Setup workshop names stream
    workshopSubscription = FirebaseFirestore.instance
        .collection('Users')
        .doc(targetOwnerId)
        .collection('recordWorkshopName')
        .snapshots()
        .listen((snapshot) {
      workshopList.clear();
      for (var doc in snapshot.docs) {
        final name = (doc.data()['workshopName'] ?? '').toString().trim();
        if (name.isNotEmpty && !workshopList.contains(name)) {
          workshopList.add(name);
        }
      }
      workshopList.sort((a, b) => a.toLowerCase().compareTo(b.toLowerCase()));
      update();
    }, onError: (error) {
      log("Workshop stream error: $error");
    });

    // 5. Setup miles stream - use targetOwnerId
    milesSubscription = FirebaseFirestore.instance
        .collection('Users')
        .doc(targetOwnerId)
        .collection('DataServices')
        .snapshots()
        .listen((snapshot) {
      milesToAddInRecords.clear();
      milesToAddInRecords.addAll(snapshot.docs.map((doc) => {
            ...doc.data(),
            'id': doc.id,
          }));
      update();
    }, onError: (error) {
      log("Miles stream error: $error");
    });
  }

  List<Map<String, dynamic>> reorderServicesBasedOnPackages() {
    if (selectedPackages.isEmpty) {
      return services; // No packages selected, return original order
    }

    // Separate services that belong to any selected package from remaining services
    final selectedPackageServices = services.where((service) {
      // Check if any of the package names in the 'pName' list match the selected packages
      return (service['pName'] as List)
          .any((packageName) => selectedPackages.contains(packageName));
    }).toList();

    final remainingServices = services.where((service) {
      // Check if none of the package names in the 'pName' list match the selected packages
      return !(service['pName'] as List)
          .any((packageName) => selectedPackages.contains(packageName));
    }).toList();

    // Combine selected and remaining services
    return [...selectedPackageServices, ...remainingServices];
  }

  List<Map<String, dynamic>> getFilteredRecords() {
    final assignedIds = _isTeamScoped
        ? assignedVehicles
            .map((v) => v['id']?.toString())
            .whereType<String>()
            .toSet()
        : const <String>{};
    final assignedNumbers = _isTeamScoped
        ? assignedVehicles
            .map((v) =>
                (v['vehicleNumber'] ?? '').toString().toLowerCase().trim())
            .where((s) => s.isNotEmpty)
            .toSet()
        : const <String>{};

    return records.where((record) {
      // Role-based filter for team members: strictly limit to assigned vehicles
      if (_isTeamScoped) {
        final recVehId = record['vehicleId']?.toString() ?? '';
        final recVehNum = (record['vehicleDetails']?['vehicleNumber'] ??
                record['vehicleNumber'] ??
                '')
            .toString()
            .toLowerCase()
            .trim();
        final isAssigned =
            (recVehId.isNotEmpty && assignedIds.contains(recVehId)) ||
                (recVehNum.isNotEmpty && assignedNumbers.contains(recVehNum));
        if (!isAssigned) return false;
      }

      // Vehicle filter
      final vehicleMatch =
          selectedVehicle == null || record['vehicleId'] == selectedVehicle;

      // Vehicle Make filter
      final recMake = (record['vehicleDetails']?['companyName'] ??
              record['companyName'] ??
              '')
          .toString()
          .trim()
          .toLowerCase();
      final vehicleMakeMatch = filterVehicleMake.trim().isEmpty ||
          recMake == filterVehicleMake.trim().toLowerCase();

      // Service filter
      final serviceMatch = filterService.isEmpty ||
          (record['services'] as List).any((service) =>
              (service['serviceName'] ?? '')
                  .toString()
                  .toLowerCase()
                  .contains(filterService.toLowerCase()));

      // Date range filter
      final recordDate = parseDateSafe(record['date']);
      final dateMatch = startDate == null ||
          endDate == null ||
          (recordDate != null &&
              recordDate
                  .isAfter(startDate!.subtract(const Duration(seconds: 1))) &&
              recordDate.isBefore(
                  endDate!.add(const Duration(days: 1)))); // Include end date

      // Invoice filter
      final invoiceMatch = filterInvoice.isEmpty ||
          (record['invoice']?.toString().toLowerCase() ?? '')
              .contains(filterInvoice.toLowerCase());

      return vehicleMatch &&
          vehicleMakeMatch &&
          serviceMatch &&
          dateMatch &&
          invoiceMatch;
    }).toList()
      ..sort((a, b) {
        DateTime? dateA = parseDateSafe(a['date']);
        DateTime? dateB = parseDateSafe(b['date']);
        if (dateA != null && dateB != null && !dateA.isAtSameMomentAs(dateB)) {
          return dateB.compareTo(dateA); // Newest date first
        }
        DateTime? createdA = parseDateSafe(a['createdAt']);
        DateTime? createdB = parseDateSafe(b['createdAt']);
        if (createdA != null && createdB != null) {
          return createdB.compareTo(createdA); // Newest created first
        }
        return 0;
      });
  }

  void updateServiceDefaultValues() {
    if (selectedVehicle == null || selectedServices.isEmpty) return;

    // Get vehicle document to check for service-specific defaults
    FirebaseFirestore.instance
        .collection('Users')
        .doc(effectiveUserId)
        .collection('Vehicles')
        .doc(selectedVehicle)
        .get()
        .then((vehicleDoc) {
      final vehicleServices =
          List<Map<String, dynamic>>.from(vehicleDoc.data()?['services'] ?? []);

      serviceDefaultValues.clear();

      final engineName = (selectedVehicleData?['engineName'] ??
              selectedVehicleData?['engineNumber'] ??
              '')
          .toString()
          .toUpperCase();
      final vehType =
          (selectedVehicleData?['vehicleType'] ?? '').toString().toUpperCase();

      for (var serviceId in selectedServices) {
        // Check if vehicle has a default for this service
        final vehicleService = vehicleServices.firstWhere(
          (vs) => vs['serviceId'] == serviceId,
          orElse: () => {},
        );

        if (vehicleService.isNotEmpty &&
            vehicleService['defaultNotificationValue'] != null) {
          // Use vehicle-specific default value directly (don't multiply by 1000)
          serviceDefaultValues[serviceId] =
              vehicleService['defaultNotificationValue'] is int
                  ? vehicleService['defaultNotificationValue']
                  : int.tryParse(vehicleService['defaultNotificationValue']
                          .toString()) ??
                      0;
          continue;
        }

        // Fall back to metadata default calculation
        final selectedService = services.firstWhere(
          (service) => service['sId'] == serviceId,
          orElse: () => <String, dynamic>{},
        );

        if (selectedService.isEmpty) continue;

        final dValues = (selectedService['dValues'] as List<dynamic>?) ?? [];
        if (dValues.isNotEmpty) {
          dynamic matchingDValue;
          if (engineName.isNotEmpty) {
            matchingDValue = dValues.firstWhere(
              (dv) =>
                  dv is Map &&
                  dv['brand']?.toString().toUpperCase() == engineName,
              orElse: () => null,
            );
          }

          if (matchingDValue == null) {
            matchingDValue = dValues.firstWhere(
              (dv) =>
                  dv is Map &&
                  (dv['brand']?.toString().toUpperCase() == 'ALL' ||
                      dv['brand']?.toString().toUpperCase() == 'TRAILER' ||
                      (vehType.isNotEmpty &&
                          dv['brand']?.toString().toUpperCase() == vehType)),
              orElse: () => dValues.first,
            );
          }

          if (matchingDValue != null && matchingDValue is Map) {
            String rawType =
                (matchingDValue['type'] ?? '').toString().toLowerCase();
            int baseValue = int.tryParse(
                    matchingDValue['value']?.toString().split(',')[0] ?? '0') ??
                0;
            int notificationValue = baseValue;

            if (rawType == "reading" ||
                (rawType.isEmpty &&
                    (selectedService['vType'] ?? '').toString().toLowerCase() ==
                        'truck')) {
              notificationValue = baseValue * 1000;
            }

            serviceDefaultValues[serviceId] = notificationValue;
          }
        }
      }
      update();
    }).catchError((error) {
      debugPrint('Error fetching vehicle document: $error');
    });
  }

  void handleVehicleChange(String? newVehicleId) {
    final String previousVehicleType =
        (selectedVehicleData?['vehicleType'] ?? selectedVehicleType)
            .toString()
            .toLowerCase();

    selectedVehicle = newVehicleId;
    if (newVehicleId != null) {
      selectedVehicleData = vehicles.firstWhere(
        (vehicle) => vehicle['id'] == newVehicleId,
        orElse: () => <String, dynamic>{},
      );
    } else {
      selectedVehicleData = null;
    }

    final String newVehicleType =
        (selectedVehicleData?['vehicleType'] ?? '').toString().toLowerCase();

    // If switching between different vehicle types (e.g. Truck -> Trailer or Trailer -> Truck),
    // reset services and packages to prevent incompatibility.
    // BUT if switching within the same vehicle type (e.g. Truck -> Truck or Trailer -> Trailer),
    // preserve the user's selected services!
    if (previousVehicleType.isNotEmpty &&
        newVehicleType.isNotEmpty &&
        previousVehicleType != newVehicleType) {
      selectedServices.clear();
      selectedSubServices.clear();
      selectedPackages.clear();
      isOtherServiceSelected = false;
      otherServiceController.clear();
    } else if (newVehicleType.isNotEmpty) {
      // Retain services but filter out any service that doesn't match this vehicle type
      selectedServices.removeWhere((sId) {
        final matchingServices = services.where((s) => s['sId'] == sId);
        if (matchingServices.isEmpty) return false;
        final service = matchingServices.first;
        final vType = (service['vType'] ?? '').toString().toLowerCase();
        return vType.isNotEmpty && vType != newVehicleType;
      });
    }

    selectedVehicleType = selectedVehicleData?['vehicleType'] ?? '';

    // Autofill miles (Truck) or hours (Trailer) when not in edit mode (never for Dry Van)
    if (selectedVehicleData != null &&
        selectedVehicleData!.isNotEmpty &&
        !isEditing) {
      if (isDryVanVehicle(selectedVehicleData)) {
        milesController.clear();
        todayMilesController.clear();
        hoursController.clear();
      } else if (selectedVehicleType == 'Truck') {
        final currentMiles =
            selectedVehicleData!['currentMiles']?.toString().trim();
        if (currentMiles != null &&
            currentMiles.isNotEmpty &&
            currentMiles != '0') {
          milesController.text = currentMiles;
          todayMilesController.text = currentMiles;
        } else {
          milesController.text = '25000';
          todayMilesController.text = '25000';
        }
      } else if (selectedVehicleType == 'Trailer') {
        final hoursReading =
            selectedVehicleData!['hoursReading']?.toString().trim();
        if (hoursReading != null &&
            hoursReading.isNotEmpty &&
            hoursReading != '0') {
          hoursController.text = hoursReading;
        } else {
          hoursController.text = '2500';
        }
      }
    }

    if (dateController.text.trim().isEmpty) {
      final now = DateTime.now();
      selectedDate = now;
      dateController.text = DateFormat('MM-dd-yyyy').format(now);
    }

    updateSelectedVehicleAndService();
    update();
  }

  void updateSelectedVehicleAndService() {
    if (selectedVehicle != null) {
      selectedVehicleData = vehicles.firstWhere(
        (vehicle) => vehicle['id'] == selectedVehicle,
        orElse: () => <String, dynamic>{},
      );
    }

    selectedServiceData = reorderServicesBasedOnPackages()
        .where((service) => selectedServices.contains(service['sId']))
        .toList();

    serviceDefaultValues.clear();

    final engineName = (selectedVehicleData?['engineName'] ??
            selectedVehicleData?['engineNumber'] ??
            '')
        .toString()
        .toUpperCase();
    final vehType =
        (selectedVehicleData?['vehicleType'] ?? '').toString().toUpperCase();

    for (var service in selectedServiceData) {
      final dValues = (service['dValues'] as List<dynamic>?) ?? [];

      if (dValues.isNotEmpty) {
        dynamic matchingDValue;
        if (engineName.isNotEmpty) {
          matchingDValue = dValues.firstWhere(
            (dv) =>
                dv is Map &&
                dv['brand']?.toString().toUpperCase() == engineName,
            orElse: () => null,
          );
        }

        if (matchingDValue == null) {
          matchingDValue = dValues.firstWhere(
            (dv) =>
                dv is Map &&
                (dv['brand']?.toString().toUpperCase() == 'ALL' ||
                    dv['brand']?.toString().toUpperCase() == 'TRAILER' ||
                    (vehType.isNotEmpty &&
                        dv['brand']?.toString().toUpperCase() == vehType)),
            orElse: () => dValues.first,
          );
        }

        if (matchingDValue != null && matchingDValue is Map) {
          String rawType =
              (matchingDValue['type'] ?? '').toString().toLowerCase();
          int baseValue = int.tryParse(
                  matchingDValue['value']?.toString().split(',')[0] ?? '0') ??
              0;
          int notificationValue = baseValue;

          if (rawType == "reading" ||
              (rawType.isEmpty &&
                  (service['vType'] ?? '').toString().toLowerCase() ==
                      'truck')) {
            notificationValue = baseValue * 1000;
          }

          serviceDefaultValues[service['sId']] = notificationValue;
        }
      }
    }
    update();
  }

  void getImage(ImageSource source, BuildContext context) async {
    final pickedFile = await ImagePicker().pickImage(
      source: source,
      imageQuality: 70,
    );

    if (pickedFile != null) {
      image = File(pickedFile.path);
      documentFile = File(pickedFile.path);
      documentName = pickedFile.name;
      isPdfFile = false;
      existingImageUrl = null;
      update();
    }
  }

  void pickPdfFile(BuildContext context) async {
    final result = await FilePicker.pickFiles(
      type: FileType.custom,
      allowedExtensions: ['pdf'],
    );

    if (result != null && result.files.single.path != null) {
      final platformFile = result.files.single;
      documentFile = File(platformFile.path!);
      documentName = platformFile.name;
      isPdfFile = true;
      image = null;
      existingImageUrl = null;
      update();
    }
  }

  //=============================== Document / Image Uploader =====================================
  void showImageSourceDialog(BuildContext context) {
    showDialog(
      context: context,
      builder: (BuildContext context) {
        return AlertDialog(
          title: Text('Select Document / Image Source'),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              ListTile(
                leading: Icon(Icons.camera_alt, color: kPrimary),
                title: Text('Camera'),
                onTap: () {
                  Navigator.of(context).pop();
                  getImage(ImageSource.camera, context);
                },
              ),
              ListTile(
                leading: Icon(Icons.photo_library, color: kPrimary),
                title: Text('Gallery'),
                onTap: () {
                  Navigator.of(context).pop();
                  getImage(ImageSource.gallery, context);
                },
              ),
              ListTile(
                leading: Icon(Icons.picture_as_pdf, color: Colors.red),
                title: Text('PDF Document'),
                onTap: () {
                  Navigator.of(context).pop();
                  pickPdfFile(context);
                },
              ),
            ],
          ),
          actions: <Widget>[
            TextButton(
              child: Text('Cancel'),
              onPressed: () {
                Navigator.of(context).pop();
              },
            ),
          ],
        );
      },
    );
  }

  void _showDuplicateInvoiceDialog(BuildContext context,
      Map<String, dynamic> existingRecord, dynamic mounted) {
    final vehicleDetails = existingRecord['vehicleDetails'] is Map
        ? existingRecord['vehicleDetails'] as Map<String, dynamic>
        : <String, dynamic>{};
    final vehicleNum = (vehicleDetails['vehicleNumber'] ??
            vehicleDetails['truckNumber'] ??
            existingRecord['vehicle'] ??
            '—')
        .toString();
    final companyName = (vehicleDetails['companyName'] ?? '').toString();
    final vehicleDisplay = companyName.isNotEmpty && companyName != vehicleNum
        ? '$vehicleNum ($companyName)'
        : vehicleNum;
    final recordDate = (existingRecord['date'] ?? '—').toString();
    final workshop = (existingRecord['workshopName'] ?? '').toString();
    final amount = (existingRecord['invoiceAmount'] ?? '').toString();
    final invoiceNum = invoiceController.text.trim();

    showDialog(
      context: context,
      barrierDismissible: false,
      builder: (ctx) => AlertDialog(
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
        titlePadding: const EdgeInsets.fromLTRB(20, 20, 20, 10),
        contentPadding: const EdgeInsets.symmetric(horizontal: 20, vertical: 8),
        actionsPadding: const EdgeInsets.fromLTRB(16, 12, 16, 16),
        title: Row(
          children: [
            const Icon(Icons.warning_amber_rounded,
                color: Color(0xFFD97706), size: 26),
            SizedBox(width: 8.w),
            Expanded(
              child: Text(
                'Duplicate Invoice Number',
                style: appStyle(16, kDark, FontWeight.bold),
              ),
            ),
          ],
        ),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            RichText(
              text: TextSpan(
                style: appStyle(13, kDarkGray, FontWeight.normal),
                children: [
                  const TextSpan(text: 'A record with invoice number '),
                  TextSpan(
                    text: '"$invoiceNum"',
                    style: appStyle(13, kPrimary, FontWeight.bold),
                  ),
                  const TextSpan(text: ' already exists in your records:'),
                ],
              ),
            ),
            SizedBox(height: 12.h),
            Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: const Color(0xFFFEF3C7).withOpacity(0.5),
                border: Border.all(color: const Color(0xFFFCD34D)),
                borderRadius: BorderRadius.circular(10),
              ),
              child: Column(
                children: [
                  _buildDuplicateInfoRow('Vehicle:', vehicleDisplay),
                  SizedBox(height: 6.h),
                  _buildDuplicateInfoRow('Date:', recordDate),
                  if (workshop.isNotEmpty) ...[
                    SizedBox(height: 6.h),
                    _buildDuplicateInfoRow('Workshop:', workshop),
                  ],
                  if (amount.isNotEmpty) ...[
                    SizedBox(height: 6.h),
                    _buildDuplicateInfoRow('Invoice Amount:', '\$$amount'),
                  ],
                ],
              ),
            ),
            SizedBox(height: 14.h),
            Text(
              'Do you want to proceed and save this record with the same invoice number?',
              style: appStyle(13, kDarkGray, FontWeight.w500),
            ),
          ],
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(),
            child: Text(
              'Cancel',
              style: appStyle(14, kGray, FontWeight.w600),
            ),
          ),
          ElevatedButton(
            style: ElevatedButton.styleFrom(
              backgroundColor: kSecondary,
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(8),
              ),
              elevation: 0,
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
            ),
            onPressed: () {
              Navigator.of(ctx).pop();
              handleSaveRecords(mounted, context, bypassDuplicateCheck: true);
            },
            child: Text(
              'Proceed',
              style: appStyle(14, kWhite, FontWeight.bold),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildDuplicateInfoRow(String label, String value) {
    return Row(
      mainAxisAlignment: MainAxisAlignment.spaceBetween,
      children: [
        Text(label, style: appStyle(12, kGray, FontWeight.normal)),
        SizedBox(width: 8.w),
        Expanded(
          child: Text(
            value,
            textAlign: TextAlign.right,
            style: appStyle(12, kDark, FontWeight.w600),
            overflow: TextOverflow.ellipsis,
          ),
        ),
      ],
    );
  }

  Future<void> handleSaveRecords(mounted, context,
      {bool bypassDuplicateCheck = false}) async {
    FocusManager.instance.primaryFocus?.unfocus();
    if (isRecordSaving) return;
    if (!_validateMandatoryFields()) {
      return;
    }

    // Check for duplicate invoice number if provided
    final trimmedInvoice = invoiceController.text.trim();
    if (trimmedInvoice.isNotEmpty && !bypassDuplicateCheck) {
      final existingMatch = records.firstWhere(
        (r) =>
            (!isEditing || r['id'] != editingRecordId) &&
            (r['invoice'] ?? '').toString().trim().toLowerCase() ==
                trimmedInvoice.toLowerCase(),
        orElse: () => <String, dynamic>{},
      );

      if (existingMatch.isNotEmpty) {
        _showDuplicateInvoiceDialog(context, existingMatch, mounted);
        return;
      }
    }

    try {
      isRecordSaving = true;
      update();

      String? imageUrl;
      String fileType = isPdfFile ? 'pdf' : 'image';

      // Upload file to Firebase Storage
      if (documentFile != null || image != null) {
        final uploadTarget = documentFile ?? image!;
        final String ext = isPdfFile ? 'pdf' : 'jpg';
        final String fileName = '${DateTime.now().millisecondsSinceEpoch}.$ext';
        final Reference storageRef = FirebaseStorage.instance
            .ref()
            .child(isPdfFile ? 'service_documents' : 'service_images')
            .child(fileName);

        final SettableMetadata metadata = SettableMetadata(
          contentType: isPdfFile ? 'application/pdf' : 'image/jpeg',
        );

        final UploadTask uploadTask =
            storageRef.putFile(uploadTarget, metadata);
        imageUrl = await (await uploadTask).ref.getDownloadURL();
      } else if (isEditing && existingImageUrl != null) {
        imageUrl = existingImageUrl;
      }

      // Subservice validation check
      for (var serviceId in selectedServices) {
        final service = services.firstWhere(
          (s) => s['sId'] == serviceId,
          orElse: () => {},
        );

        if (service.isNotEmpty) {
          final hasSubServices = service.containsKey('subServices') &&
              (service['subServices'] as List).isNotEmpty;

          final selectedSubServiceList = selectedSubServices[serviceId] ?? [];

          if (hasSubServices && selectedSubServiceList.isEmpty) {
            showToastMessage(
                "Info",
                "Please select at least one subservice for ${service['sName']}",
                kRed);
            isRecordSaving = false;
            update();
            return;
          }
        }
      }

      final dataServicesRef =
          FirebaseFirestore.instance.collection("DataServicesRecords");
      final docId = isEditing ? editingRecordId! : dataServicesRef.doc().id;

      final bool isDryVan = isDryVanVehicle(selectedVehicleData);
      final enteredMiles =
          isDryVan ? null : int.tryParse(milesController.text.trim());
      final enteredHours =
          isDryVan ? null : int.tryParse(hoursController.text.trim());

      // Fetch vehicle doc and current user doc in parallel
      final initialDocs = await Future.wait([
        FirebaseFirestore.instance
            .collection('Users')
            .doc(effectiveUserId)
            .collection('Vehicles')
            .doc(selectedVehicle)
            .get(),
        FirebaseFirestore.instance.collection('Users').doc(currentUId).get(),
      ]);
      final vehicleDoc = initialDocs[0];
      final currentUserDoc = initialDocs[1];

      final vData = vehicleDoc.data() ?? {};
      final rawMiles = vData['currentMiles'] ?? vData['miles'] ?? '0';
      final cleanMilesStr =
          rawMiles.toString().replaceAll(',', '').replaceAll(' ', '').trim();
      final existingVehicleMiles = int.tryParse(cleanMilesStr) ??
          double.tryParse(cleanMilesStr)?.toInt() ??
          0;

      final rawHours = vData['hoursReading'] ?? vData['hours'] ?? '0';
      final cleanHoursStr =
          rawHours.toString().replaceAll(',', '').replaceAll(' ', '').trim();
      final existingVehicleHours = int.tryParse(cleanHoursStr) ??
          double.tryParse(cleanHoursStr)?.toInt() ??
          0;

      final currentMiles =
          isDryVan ? 0 : (enteredMiles ?? existingVehicleMiles);
      final currentHours =
          isDryVan ? 0 : (enteredHours ?? existingVehicleHours);

      final vehicleServices =
          List<Map<String, dynamic>>.from(vehicleDoc.data()?['services'] ?? []);

      List<Map<String, dynamic>> servicesData = [];
      List<Map<String, dynamic>> notificationData = [];
      Map<String, dynamic> serviceDetailsMap = {};

      for (var serviceId in selectedServices) {
        final service = services.firstWhere(
          (s) => s['sId'] == serviceId,
          orElse: () => {},
        );

        if (service.isEmpty) continue;

        // Check if vehicle has a default value for this service
        final vehicleService = vehicleServices.firstWhere(
          (vs) => vs['serviceId'] == serviceId,
          orElse: () => {},
        );

        final engineName = (selectedVehicleData?['engineName'] ??
                selectedVehicleData?['engineNumber'] ??
                '')
            .toString()
            .toUpperCase();
        final vehType = (selectedVehicleData?['vehicleType'] ?? '')
            .toString()
            .toUpperCase();
        final dValues = (service['dValues'] as List<dynamic>?) ?? [];

        dynamic matchingDValue;
        if (engineName.isNotEmpty) {
          matchingDValue = dValues.firstWhere(
            (dv) =>
                dv is Map &&
                dv['brand']?.toString().toUpperCase() == engineName,
            orElse: () => null,
          );
        }

        if (matchingDValue == null && dValues.isNotEmpty) {
          matchingDValue = dValues.firstWhere(
            (dv) =>
                dv is Map &&
                (dv['brand']?.toString().toUpperCase() == 'ALL' ||
                    dv['brand']?.toString().toUpperCase() == 'TRAILER' ||
                    (vehType.isNotEmpty &&
                        dv['brand']?.toString().toUpperCase() == vehType)),
            orElse: () => dValues.first,
          );
        }

        String rawMetaType =
            (matchingDValue is Map ? (matchingDValue['type'] ?? '') : '')
                .toString()
                .toLowerCase();

        String metaType = "reading";
        if (rawMetaType == "day" ||
            rawMetaType == "date" ||
            rawMetaType == "time") {
          metaType = "day";
        } else if (rawMetaType == "hours" || rawMetaType == "hour") {
          metaType = "hours";
        } else if (rawMetaType == "reading" ||
            rawMetaType == "miles" ||
            rawMetaType == "mile") {
          metaType = "reading";
        } else if ((service['vType'] ?? '').toString().toLowerCase() ==
            "trailer") {
          metaType = "day";
        } else {
          metaType = "reading";
        }

        String type = metaType;
        int defaultValue = serviceDefaultValues[serviceId] ?? 0;

        if (vehicleService.isNotEmpty) {
          String existingType =
              (vehicleService['type'] ?? '').toString().toLowerCase();
          type = (existingType.isNotEmpty && existingType != "reading")
              ? existingType
              : metaType;
          if (vehicleService['defaultNotificationValue'] != null) {
            defaultValue = vehicleService['defaultNotificationValue'] is int
                ? vehicleService['defaultNotificationValue']
                : int.tryParse(vehicleService['defaultNotificationValue']
                        .toString()) ??
                    defaultValue;
          }
        }

        String formattedDate = '';
        int nextNotificationValue = 0;

        if (defaultValue > 0) {
          if (type == 'reading') {
            nextNotificationValue = currentMiles + defaultValue;
          } else if (type == 'day') {
            final baseDate = selectedDate ?? DateTime.now();
            final nextDate = baseDate.add(Duration(days: defaultValue));
            formattedDate = DateFormat('MM-dd-yyyy').format(nextDate);
            nextNotificationValue = nextDate.millisecondsSinceEpoch;
          } else if (type == 'hours') {
            nextNotificationValue = currentHours + defaultValue;
          }
        }

        // Store details for vehicle update
        serviceDetailsMap[serviceId] = {
          'type': type,
          'defaultValue': defaultValue,
          "nextNotificationValue":
              type == 'day' ? formattedDate : nextNotificationValue,
          'formattedDate': formattedDate,
          'serviceName': service['sName'],
          'subServices': selectedSubServices[serviceId],
        };

        servicesData.add({
          "serviceId": serviceId,
          "serviceName": service['sName'],
          "type": type,
          "defaultNotificationValue": defaultValue,
          "nextNotificationValue":
              type == 'day' ? formattedDate : nextNotificationValue,
          "subServices": selectedSubServices[serviceId]
                  ?.map((subService) => {
                        "name": subService,
                        "id": "${serviceId}_${subService.replaceAll(' ', '_')}"
                      })
                  .toList() ??
              [],
        });

        notificationData.add({
          "serviceName": service['sName'],
          "type": type,
          "nextNotificationValue":
              type == 'day' ? formattedDate : nextNotificationValue,
          "subServices": selectedSubServices[serviceId] ?? [],
        });
      }

      // If Other Service is selected, add custom service
      if (isOtherServiceSelected &&
          otherServiceController.text.trim().isNotEmpty) {
        final customName = otherServiceController.text.trim();
        final customId =
            'custom_${customName.toLowerCase().replaceAll(RegExp(r'[^a-z0-9]'), '_')}';

        servicesData.add({
          "serviceId": customId,
          "serviceName": customName,
          "type": "reading",
          "defaultNotificationValue": 0,
          "nextNotificationValue": 0,
          "subServices": [],
        });

        notificationData.add({
          "serviceName": customName,
          "type": "reading",
          "nextNotificationValue": 0,
          "subServices": [],
        });
      }

      if (dateController.text.trim().isNotEmpty) {
        final parsed = parseDateSafe(dateController.text.trim());
        if (parsed != null) {
          selectedDate = parsed;
        }
      }

      final formattedDate = selectedDate != null
          ? DateFormat('MM-dd-yyyy').format(selectedDate!)
          : dateController.text.trim().isNotEmpty
              ? formatDateSafe(dateController.text.trim())
              : null;

      // Extract myCompany and mycomId from selected vehicle
      final String vehicleMyCompany = (selectedVehicleData?['myCompany'] ??
              vehicleDoc.data()?['myCompany'] ??
              '')
          .toString()
          .trim();
      final String vehicleMyComId = (selectedVehicleData?['mycomId'] ??
              vehicleDoc.data()?['mycomId'] ??
              '')
          .toString()
          .trim();

      final existingRec = isEditing
          ? records.firstWhere((r) => r['id'] == editingRecordId,
              orElse: () => {})
          : {};

      final recordData = {
        "active": true,
        "userId": effectiveUserId, // Use effectiveUserId for the record
        "vehicleId": selectedVehicle,
        "myCompany": vehicleMyCompany,
        "mycomId": vehicleMyComId,
        "imageUrl": imageUrl,
        "fileType": fileType,
        "vehicleDetails": {
          ...selectedVehicleData!,
          if (vehicleMyCompany.isNotEmpty) "myCompany": vehicleMyCompany,
          if (vehicleMyComId.isNotEmpty) "mycomId": vehicleMyComId,
          "currentMiles": currentMiles.toString(),
          "nextNotificationMiles": notificationData,
        },
        "services": servicesData,
        "invoice": invoiceController.text.trim(),
        "invoiceAmount": invoiceAmountController.text.trim(),
        "description": descriptionController.text.trim(),
        "miles": isDryVan
            ? 0
            : isEditing
                ? currentMiles
                : selectedVehicleData?['vehicleType'] == "Truck" &&
                        selectedServiceData.any((s) => s['vType'] == "Truck")
                    ? (int.tryParse(currentMiles
                            .toString()
                            .replaceAll(',', '')
                            .replaceAll(' ', '')
                            .trim()) ??
                        double.tryParse(currentMiles
                                .toString()
                                .replaceAll(',', '')
                                .replaceAll(' ', '')
                                .trim())
                            ?.toInt() ??
                        0)
                    : 0,
        "hours": isDryVan
            ? 0
            : isEditing
                ? int.tryParse(hoursController.text) ?? 0
                : selectedVehicleData?['vehicleType'] == "Trailer" &&
                        selectedServiceData.any((s) => s['vType'] == "Trailer")
                    ? int.tryParse(hoursController.text) ?? 0
                    : 0,
        "date": formattedDate,
        "workshopName": workshopController.text.trim(),
        "createdAt": isEditing
            ? (existingRec['createdAt'] ?? DateTime.now().toIso8601String())
            : DateTime.now().toIso8601String(),
        "updatedAt": DateTime.now().toIso8601String(),
        "addedFrom": Platform.isAndroid
            ? "Android"
            : Platform.isIOS
                ? "iOS"
                : "N/A",
      };

      // Auto-save new workshop to Users/{effectiveUserId}/recordWorkshopName (deduplicated)
      final String enteredWorkshop = workshopController.text.trim();
      if (enteredWorkshop.isNotEmpty) {
        if (!workshopList
            .any((w) => w.toLowerCase() == enteredWorkshop.toLowerCase())) {
          FirebaseFirestore.instance
              .collection('Users')
              .doc(effectiveUserId)
              .collection('recordWorkshopName')
              .add({
            'workshopName': enteredWorkshop,
            'createdAt': FieldValue.serverTimestamp(),
          });
          workshopList.add(enteredWorkshop);
          workshopList
              .sort((a, b) => a.toLowerCase().compareTo(b.toLowerCase()));
        }
      }

      final isTeamMember = currentUserDoc.data()?['isTeamMember'] == true;
      final ownerUid =
          (isTeamMember == true && currentUserDoc.data()?['createdBy'] != null)
              ? currentUserDoc.data()!['createdBy'].toString()
              : currentUId; // Use currentUId for non-team members

      final batch = FirebaseFirestore.instance.batch();

      // Save to owner's DataServices collection
      final ownerDataServicesRef = FirebaseFirestore.instance
          .collection('Users')
          .doc(ownerUid) // Use the determined ownerUid
          .collection('DataServices');
      batch.set(ownerDataServicesRef.doc(docId), recordData);

      // Query all team members under this owner
      final teamMembersSnapshot = await FirebaseFirestore.instance
          .collection('Users')
          .where('createdBy', isEqualTo: ownerUid)
          .where('isTeamMember', isEqualTo: true)
          .get();

      // Fetch all candidate Users/{uid}/Vehicles/{selectedVehicle} docs in parallel (single round-trip)
      final List<String> candidateUids = <String>{
        ownerUid,
        if (isTeamMember && currentUId != ownerUid) currentUId,
        for (final doc in teamMembersSnapshot.docs) doc.id,
      }.toList();

      final vehicleSnapshots = await Future.wait(
        candidateUids.map((uid) {
          if (uid == effectiveUserId) {
            return Future.value(vehicleDoc);
          }
          return FirebaseFirestore.instance
              .collection('Users')
              .doc(uid)
              .collection('Vehicles')
              .doc(selectedVehicle)
              .get();
        }),
      );

      final Map<String, DocumentSnapshot<Map<String, dynamic>>>
          vehicleSnapshotByUid = {};
      for (int i = 0; i < candidateUids.length; i++) {
        vehicleSnapshotByUid[candidateUids[i]] = vehicleSnapshots[i];
      }

      // Save DataServices to all team members who have this vehicle
      for (final doc in teamMembersSnapshot.docs) {
        final teamMemberUid = doc.id;
        final vehicleSnapshot = vehicleSnapshotByUid[teamMemberUid];

        if (vehicleSnapshot != null && vehicleSnapshot.exists) {
          final teamMemberDataServicesRef = FirebaseFirestore.instance
              .collection('Users')
              .doc(teamMemberUid)
              .collection('DataServices');
          batch.set(teamMemberDataServicesRef.doc(docId), recordData);
        }
      }

      // If current user is team member, also save to their own collection
      if (isTeamMember && currentUId != ownerUid) {
        final currentUserDataServicesRef = FirebaseFirestore.instance
            .collection('Users')
            .doc(currentUId)
            .collection('DataServices');
        batch.set(currentUserDataServicesRef.doc(docId), recordData);
      }

      // Update vehicles for all relevant users using already-fetched snapshots
      for (final userId in candidateUids) {
        final userVehicleRef = FirebaseFirestore.instance
            .collection('Users')
            .doc(userId)
            .collection('Vehicles')
            .doc(selectedVehicle);

        final vehicleSnapshot = vehicleSnapshotByUid[userId];
        if (vehicleSnapshot != null && vehicleSnapshot.exists) {
          Map<String, dynamic> vehicleData = vehicleSnapshot.data() ?? {};
          List<dynamic> updatedVehicleServices =
              List.from(vehicleData['services'] ?? []);

          for (var serviceId in selectedServices) {
            final serviceInfo = serviceDetailsMap[serviceId];
            if (serviceInfo == null) continue;

            final type = serviceInfo['type'];
            final defaultValue = serviceInfo['defaultValue'];
            final nextNotificationValue = serviceInfo['nextNotificationValue'];
            final formattedDate = serviceInfo['formattedDate'];
            final serviceName = serviceInfo['serviceName'];
            final subServices = serviceInfo['subServices'];

            final existingServiceIndex = updatedVehicleServices.indexWhere(
              (service) => service['serviceId'] == serviceId,
            );

            if (existingServiceIndex != -1) {
              updatedVehicleServices[existingServiceIndex] = {
                'serviceId': serviceId,
                'serviceName': serviceName,
                'nextNotificationValue':
                    type == 'day' ? formattedDate : nextNotificationValue,
                'type': type,
                'defaultNotificationValue': defaultValue,
                'subServices': (subServices as List<dynamic>?)
                        ?.map((subService) => {
                              "name": subService.toString(),
                              "id":
                                  "${serviceId}_${subService.toString().replaceAll(' ', '_')}"
                            })
                        .toList() ??
                    [],
              };
            } else {
              updatedVehicleServices.add({
                'serviceId': serviceId,
                'serviceName': serviceName,
                'nextNotificationValue':
                    type == 'day' ? formattedDate : nextNotificationValue,
                'type': type,
                'defaultNotificationValue': defaultValue,
                'subServices': (subServices as List<dynamic>?)
                        ?.map((subService) => {
                              "name": subService.toString(),
                              "id":
                                  "${serviceId}_${subService.toString().replaceAll(' ', '_')}"
                            })
                        .toList() ??
                    [],
              });
            }
          }

          Map<String, dynamic> vehicleUpdateData = {
            'updatedAt': FieldValue.serverTimestamp(),
            'services': updatedVehicleServices,
            'nextNotificationMiles': notificationData,
          };
          final String historyDateIso =
              (selectedDate ?? DateTime.now()).toIso8601String();
          if (!isDryVan && enteredMiles != null && enteredMiles > 0) {
            vehicleUpdateData['currentMiles'] = enteredMiles.toString();
            vehicleUpdateData['currentMilesArray'] = FieldValue.arrayUnion([
              {"miles": enteredMiles, "date": historyDateIso}
            ]);
          }
          if (!isDryVan && enteredHours != null && enteredHours > 0) {
            vehicleUpdateData['hoursReading'] = enteredHours.toString();
            vehicleUpdateData['hoursReadingArray'] = FieldValue.arrayUnion([
              {"hours": enteredHours, "date": historyDateIso}
            ]);
          }

          batch.update(userVehicleRef, vehicleUpdateData);
        }
      }

      await batch.commit();

      // Temporarily commented out Cloud Function calls when adding/updating records
      // // Invoke cloud function to evaluate service intervals and record audit to TrackDataNotifications
      // try {
      //   final HttpsCallable recordTrackingCallable = FirebaseFunctions.instance
      //       .httpsCallable('checkDataServicesAndNotify');
      //   await recordTrackingCallable.call({
      //     'userId': currentUId,
      //     'vehicleId': selectedVehicle,
      //     'actionType': 'record',
      //     'source':
      //         Platform.isAndroid ? 'Android' : (Platform.isIOS ? 'iOS' : 'App'),
      //     'recordId': docId,
      //     'invoice': invoiceController.text.trim(),
      //     'invoiceAmount': invoiceAmountController.text.trim(),
      //     'workshopName': workshopController.text.trim(),
      //     'recordDate': formattedDate,
      //     'enteredMiles': enteredMiles ?? currentMiles,
      //     'previousMiles': existingVehicleMiles,
      //     'enteredHours': enteredHours ?? currentHours,
      //     'previousHours': existingVehicleHours,
      //     'servicesSelected': selectedServices.toList(),
      //     'previousServices': vehicleServices
      //         .map((vs) => {
      //               'serviceId': vs['serviceId'],
      //               'serviceName': vs['serviceName'],
      //               'type': vs['type'],
      //               'nextNotificationValue': vs['nextNotificationValue'],
      //               'defaultValue': vs['defaultNotificationValue'],
      //             })
      //         .toList(),
      //   });
      //   log('checkDataServicesAndNotify record audit logged successfully');
      // } catch (cfErr) {
      //   log('Error triggering checkDataServicesAndNotify for record: $cfErr');
      // }

      // await triggerDailyDayCheck(ownerUid, selectedVehicle!);
      resetForm();

      showToastMessage(
          "Info",
          isEditing
              ? "Record updated successfully"
              : "Record saved successfully",
          kSecondary);
    } catch (e, stackTrace) {
      debugPrint('Error Saving records: ${e.toString()}');
      debugPrint(stackTrace.toString());
      showToastMessage("Info", "Error saving records.", kRed);
    } finally {
      isRecordSaving = false;
      update();
    }
  }

  // Temporarily commented out Cloud Function inside triggerDailyDayCheck
  Future<void> triggerDailyDayCheck(String ownerId, String vehicleId) async {
    // try {
    //   final callable = FirebaseFunctions.instance.httpsCallable(
    //     'startDailyDayCheckForUser',
    //   );

    //   await callable.call({
    //     'ownerId': ownerId,
    //     'vehicleId': vehicleId,
    //   });

    //   print('Daily day check started for owner: $ownerId, vehicle: $vehicleId');
    // } catch (e) {
    //   print('Error triggering daily day check: $e');
    // }
  }

  Map<String, dynamic>? _findMatchingService(
      String? sId, String? sName, String targetVehType) {
    if ((sId == null || sId.isEmpty) && (sName == null || sName.isEmpty)) {
      return null;
    }
    // 1. Try vehicle-specific match
    for (var serv in services) {
      final servVehType = (serv['vType'] ?? '').toString().toLowerCase();
      final matchesVeh = targetVehType.isEmpty || servVehType == targetVehType;
      if (matchesVeh) {
        if (sId != null && sId.isNotEmpty && serv['sId'] == sId) return serv;
        if (sName != null &&
            sName.isNotEmpty &&
            (serv['sName'] ?? '').toString().toLowerCase() ==
                sName.toLowerCase()) {
          return serv;
        }
      }
    }
    // 2. Fallback to general match
    for (var serv in services) {
      if (sId != null && sId.isNotEmpty && serv['sId'] == sId) return serv;
      if (sName != null &&
          sName.isNotEmpty &&
          (serv['sName'] ?? '').toString().toLowerCase() ==
              sName.toLowerCase()) {
        return serv;
      }
    }
    return null;
  }

  void handleEditRecord(Map<String, dynamic> record) {
    isEditing = true;
    editingRecordId = record['id'];
    originalRecordDate = parseDateSafe(record['date']);
    selectedVehicle = record['vehicleId'];
    selectedVehicleData = record['vehicleDetails'];
    selectedVehicleType =
        (selectedVehicleData?['vehicleType'] ?? 'Truck').toString();

    final targetVehType =
        (selectedVehicleData?['vehicleType'] ?? '').toString().toLowerCase();

    // Initialize serviceDefaultValues from vehicle services first
    if (record['vehicleDetails'] != null &&
        record['vehicleDetails']['services'] != null) {
      final vehicleServices =
          List<Map<String, dynamic>>.from(record['vehicleDetails']['services']);

      serviceDefaultValues.clear();
      final recordServices = record['services'] as List<dynamic>? ?? [];
      for (var service in recordServices) {
        String originalServiceId = (service['serviceId'] ?? '').toString();
        String serviceName = (service['serviceName'] ?? '').toString();
        final matched =
            _findMatchingService(originalServiceId, serviceName, targetVehType);
        String targetServiceId = matched != null
            ? (matched['sId'] ?? originalServiceId).toString()
            : originalServiceId;

        final vehicleService = vehicleServices.firstWhere(
          (vs) =>
              vs['serviceId'] == targetServiceId ||
              vs['serviceId'] == originalServiceId,
          orElse: () => {},
        );

        if (vehicleService.isNotEmpty &&
            vehicleService['defaultNotificationValue'] != null) {
          serviceDefaultValues[targetServiceId] =
              vehicleService['defaultNotificationValue'] is int
                  ? vehicleService['defaultNotificationValue']
                  : int.tryParse(vehicleService['defaultNotificationValue']
                          .toString()) ??
                      0;
        } else if (service['defaultNotificationValue'] != null) {
          serviceDefaultValues[targetServiceId] =
              service['defaultNotificationValue'] is int
                  ? service['defaultNotificationValue']
                  : int.tryParse(
                          service['defaultNotificationValue'].toString()) ??
                      0;
        }
      }
    }

    selectedServices.clear();
    selectedSubServices.clear();
    isOtherServiceSelected = false;
    otherServiceController.clear();

    final recordServices = record['services'] as List<dynamic>? ?? [];
    for (var service in recordServices) {
      String originalServiceId = (service['serviceId'] ?? '').toString();
      String serviceName = (service['serviceName'] ?? '').toString();

      if (originalServiceId.startsWith('custom_')) {
        isOtherServiceSelected = true;
        otherServiceController.text = serviceName;
      } else if (originalServiceId.isNotEmpty || serviceName.isNotEmpty) {
        final matched =
            _findMatchingService(originalServiceId, serviceName, targetVehType);
        String targetServiceId = matched != null
            ? (matched['sId'] ?? originalServiceId).toString()
            : originalServiceId;

        if (targetServiceId.isNotEmpty) {
          selectedServices.add(targetServiceId);

          if (service['subServices'] != null) {
            selectedSubServices[targetServiceId] =
                (service['subServices'] as List)
                    .map<String>(
                        (sub) => (sub is Map ? sub['name'] : sub).toString())
                    .toList();
          }
        }
      }
    }

    if (record['imageUrl'] != null &&
        record['imageUrl'].toString().isNotEmpty) {
      if (record['imageUrl'] is String) {
        image = null;
        documentFile = null;
        existingImageUrl = record['imageUrl'];
        isPdfFile =
            record['imageUrl'].toString().toLowerCase().contains('.pdf') ||
                record['fileType'] == 'pdf';
      } else if (record['imageUrl'] is File) {
        image = record['imageUrl'] as File;
        documentFile = record['imageUrl'] as File;
        existingImageUrl = null;
      }
    } else {
      image = null;
      documentFile = null;
      existingImageUrl = null;
      isPdfFile = false;
    }

    if (isDryVanVehicle(selectedVehicleData)) {
      milesController.clear();
      hoursController.clear();
    } else {
      milesController.text = (record['miles'] ?? '').toString();
      hoursController.text = (record['hours'] ?? '').toString();
    }
    workshopController.text = (record['workshopName'] ?? '').toString();
    invoiceController.text = (record['invoice'] ?? '').toString();
    invoiceAmountController.text = (record['invoiceAmount'] ?? '').toString();
    descriptionController.text = (record['description'] ?? '').toString();
    if (record['date'] != null) {
      selectedDate = parseDateSafe(record['date']);
      dateController.text = formatDateSafe(record['date']);
    } else {
      selectedDate = null;
      dateController.clear();
    }
    showAddRecords = true;
    update();
  }

  void handleDuplicateRecord(Map<String, dynamic> record) {
    if (isEdit != true) {
      showToastMessage(
          "Sorry", "You don't have permission to duplicate record", kPrimary);
      return;
    }

    isEditing = false;
    editingRecordId = null;
    originalRecordDate = null;
    selectedVehicle = record['vehicleId'];
    selectedVehicleData = record['vehicleDetails'];
    selectedVehicleType =
        (selectedVehicleData?['vehicleType'] ?? 'Truck').toString();

    final targetVehType =
        (selectedVehicleData?['vehicleType'] ?? '').toString().toLowerCase();

    // Initialize serviceDefaultValues from vehicle services first
    if (record['vehicleDetails'] != null &&
        record['vehicleDetails']['services'] != null) {
      final vehicleServices =
          List<Map<String, dynamic>>.from(record['vehicleDetails']['services']);

      serviceDefaultValues.clear();
      final recordServices = record['services'] as List<dynamic>? ?? [];
      for (var service in recordServices) {
        String originalServiceId = (service['serviceId'] ?? '').toString();
        String serviceName = (service['serviceName'] ?? '').toString();
        final matched =
            _findMatchingService(originalServiceId, serviceName, targetVehType);
        String targetServiceId = matched != null
            ? (matched['sId'] ?? originalServiceId).toString()
            : originalServiceId;

        final vehicleService = vehicleServices.firstWhere(
          (vs) =>
              vs['serviceId'] == targetServiceId ||
              vs['serviceId'] == originalServiceId,
          orElse: () => {},
        );

        if (vehicleService.isNotEmpty &&
            vehicleService['defaultNotificationValue'] != null) {
          serviceDefaultValues[targetServiceId] =
              vehicleService['defaultNotificationValue'] is int
                  ? vehicleService['defaultNotificationValue']
                  : int.tryParse(vehicleService['defaultNotificationValue']
                          .toString()) ??
                      0;
        } else if (service['defaultNotificationValue'] != null) {
          serviceDefaultValues[targetServiceId] =
              service['defaultNotificationValue'] is int
                  ? service['defaultNotificationValue']
                  : int.tryParse(
                          service['defaultNotificationValue'].toString()) ??
                      0;
        }
      }
    }

    selectedServices.clear();
    selectedSubServices.clear();
    isOtherServiceSelected = false;
    otherServiceController.clear();

    final recordServices = record['services'] as List<dynamic>? ?? [];
    for (var service in recordServices) {
      String originalServiceId = (service['serviceId'] ?? '').toString();
      String serviceName = (service['serviceName'] ?? '').toString();

      if (originalServiceId.startsWith('custom_')) {
        isOtherServiceSelected = true;
        otherServiceController.text = serviceName;
      } else if (originalServiceId.isNotEmpty || serviceName.isNotEmpty) {
        final matched =
            _findMatchingService(originalServiceId, serviceName, targetVehType);
        String targetServiceId = matched != null
            ? (matched['sId'] ?? originalServiceId).toString()
            : originalServiceId;

        if (targetServiceId.isNotEmpty) {
          selectedServices.add(targetServiceId);

          if (service['subServices'] != null) {
            selectedSubServices[targetServiceId] =
                (service['subServices'] as List)
                    .map<String>(
                        (sub) => (sub is Map ? sub['name'] : sub).toString())
                    .toList();
          }
        }
      }
    }

    if (record['imageUrl'] != null &&
        record['imageUrl'].toString().isNotEmpty) {
      if (record['imageUrl'] is String) {
        image = null;
        documentFile = null;
        existingImageUrl = record['imageUrl'];
        isPdfFile =
            record['imageUrl'].toString().toLowerCase().contains('.pdf') ||
                record['fileType'] == 'pdf';
      } else if (record['imageUrl'] is File) {
        image = record['imageUrl'] as File;
        documentFile = record['imageUrl'] as File;
        existingImageUrl = null;
      }
    } else {
      image = null;
      documentFile = null;
      existingImageUrl = null;
      isPdfFile = false;
    }

    if (isDryVanVehicle(selectedVehicleData)) {
      milesController.clear();
      todayMilesController.clear();
      hoursController.clear();
    } else {
      final recMiles = (record['miles'] ?? '').toString().trim();
      if (recMiles.isNotEmpty && recMiles != '0') {
        milesController.text = recMiles;
        todayMilesController.text = recMiles;
      } else {
        final vMiles =
            (selectedVehicleData?['currentMiles'] ?? '').toString().trim();
        final defaultM =
            (vMiles.isNotEmpty && vMiles != '0') ? vMiles : '25000';
        milesController.text = defaultM;
        todayMilesController.text = defaultM;
      }

      final recHours = (record['hours'] ?? '').toString().trim();
      if (recHours.isNotEmpty && recHours != '0') {
        hoursController.text = recHours;
      } else {
        final vHours =
            (selectedVehicleData?['hoursReading'] ?? '').toString().trim();
        hoursController.text =
            (vHours.isNotEmpty && vHours != '0') ? vHours : '2500';
      }
    }

    workshopController.text = (record['workshopName'] ?? '').toString();
    invoiceController.text = (record['invoice'] ?? '').toString();
    invoiceAmountController.text = (record['invoiceAmount'] ?? '').toString();
    descriptionController.text = (record['description'] ?? '').toString();

    // Set current date instead of stored record date when duplicating (format MM-dd-yyyy)
    final now = DateTime.now();
    selectedDate = now;
    dateController.text = DateFormat('MM-dd-yyyy').format(now);

    showAddRecords = true;
    showAddMiles = false;
    showSearchFilter = false;
    update();
    showToastMessage(
        "Success",
        "Record duplicated! Today's date set. Modify details and save as new record.",
        kSecondary);
  }

  Map<String, double> calculateInvoiceTotals() {
    double totalInvoiceAmount = 0;
    double truckTotal = 0;
    double trailerTotal = 0;
    double otherTotal = 0;

    final filteredRecords = getFilteredRecords();

    for (final record in filteredRecords) {
      final recordDate = parseDateSafe(record['date']);
      final amount =
          double.tryParse(record['invoiceAmount']?.toString() ?? '0') ?? 0;
      final vehicleId = record['vehicleId'];
      final vehicleType = record['vehicleDetails']?['vehicleType'] ?? '';

      final isWithinDateRange = recordDate == null ||
          ((summaryStartDate == null ||
                  recordDate.isAfter(summaryStartDate!
                      .subtract(const Duration(seconds: 1)))) &&
              (summaryEndDate == null ||
                  recordDate
                      .isBefore(summaryEndDate!.add(const Duration(days: 1)))));

      final matchesVehicleType = summaryVehicleTypeFilter == 'All' ||
          vehicleType == summaryVehicleTypeFilter;

      final matchesVehicleSelection = selectedSummaryVehicles.isEmpty ||
          selectedSummaryVehicles.contains(vehicleId);

      if (isWithinDateRange &&
          amount > 0 &&
          matchesVehicleType &&
          matchesVehicleSelection) {
        totalInvoiceAmount += amount;

        if (vehicleType == 'Truck') {
          truckTotal += amount;
        } else if (vehicleType == 'Trailer') {
          trailerTotal += amount;
        } else {
          otherTotal += amount;
        }
      }
    }

    return {
      'total': totalInvoiceAmount,
      'truck': truckTotal,
      'trailer': trailerTotal,
      'other': otherTotal,
    };
  }

  bool _validateMandatoryFields() {
    if (selectedVehicle == null) {
      showToastMessage("Error", "Please select a vehicle", kRed);
      return false;
    }

    if (selectedServices.isEmpty &&
        (!isOtherServiceSelected ||
            otherServiceController.text.trim().isEmpty)) {
      showToastMessage("Error", "Please select at least one service", kRed);
      return false;
    }

    if (isOtherServiceSelected && otherServiceController.text.trim().isEmpty) {
      showToastMessage("Error", "Please enter a custom service name", kRed);
      return false;
    }

    // Miles and Hours are optional

    if (dateController.text.trim().isNotEmpty) {
      final parsed = parseDateSafe(dateController.text.trim());
      if (parsed != null) {
        selectedDate = parsed;
      }
    }

    if (selectedDate == null && dateController.text.trim().isEmpty) {
      showToastMessage("Error", "Please enter or select a date", kRed);
      return false;
    }

    final now = DateTime.now();
    final today = DateTime(now.year, now.month, now.day);
    if (selectedDate != null &&
        DateTime(selectedDate!.year, selectedDate!.month, selectedDate!.day)
            .isAfter(today)) {
      showToastMessage(
          "Error",
          "Future dates cannot be selected. Please select today or a past date.",
          kRed);
      return false;
    }

    return true;
  }

  String normalizeString(String value) {
    return value.toLowerCase().replaceAll(RegExp(r'\s+'), '');
  }

  Widget buildServiceChip(
      Map<String, dynamic> service, bool isSelected, BuildContext context) {
    List<dynamic> subServices = service['subServices'] as List<dynamic>? ?? [];

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        FilterChip(
          backgroundColor: kPrimary.withOpacity(0.1),
          selectedColor: kPrimary,
          labelPadding: EdgeInsets.only(left: 2.0, right: 2.0),
          showCheckmark: false,
          label: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(service['sName']),
              if (isSelected) buildCustomTickBox()
            ],
          ),
          labelStyle: appStyleUniverse(14, kDark, FontWeight.normal),
          selected: isSelected,
          onSelected: (bool selected) {
            if (selectedVehicle == null) {
              ScaffoldMessenger.of(context).showSnackBar(
                const SnackBar(content: Text('First select the vehicle')),
              );
              return;
            }
            if (selected) {
              selectedServices.add(service['sId']);
              selectedSubServices[service['sId']] = [];
            } else {
              selectedServices.remove(service['sId']);
              selectedSubServices.remove(service['sId']);
            }
            updateSelectedVehicleAndService();
          },
        ),
        if (isSelected && subServices.isNotEmpty)
          Padding(
            padding: EdgeInsets.only(left: 2.w, top: 4.h),
            child: Wrap(
              direction: Axis.horizontal,
              spacing: 2.w,
              children: subServices.expand((subService) {
                List<String> sNames =
                    List<String>.from(subService['sName'] ?? []);
                return sNames.map((subServiceName) {
                  if (subServiceName.isEmpty) return Container();
                  bool isSubSelected = selectedSubServices[service['sId']]
                          ?.contains(subServiceName) ??
                      false;
                  return FilterChip(
                    backgroundColor: kSecondary.withOpacity(0.1),
                    selectedColor: kSecondary.withOpacity(0.5),
                    labelPadding: EdgeInsets.only(left: 8.0, right: 4.0),
                    showCheckmark: false,
                    label: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Text(subServiceName),
                        if (isSubSelected) buildCustomTickBox()
                      ],
                    ),
                    labelStyle: appStyle(13, kDark, FontWeight.normal),
                    selected: isSubSelected,
                    onSelected: (bool selected) {
                      final serviceName =
                          service['sName'].toString().toLowerCase();
                      final isSingleSubService =
                          serviceName.contains('steer tires') ||
                              serviceName.contains('dpf percentage');

                      if (isSingleSubService) {
                        final currentSubs =
                            selectedSubServices[service['sId']] ?? [];

                        if (selected && currentSubs.isNotEmpty) {
                          ScaffoldMessenger.of(context).showSnackBar(
                            SnackBar(
                              content: Text(
                                'You can only select one sub-service for ${service['sName']}',
                              ),
                            ),
                          );
                          return;
                        }
                      }

                      if (selected) {
                        selectedSubServices[service['sId']] ??= [];
                        selectedSubServices[service['sId']]!
                            .add(subServiceName);
                      } else {
                        selectedSubServices[service['sId']]
                            ?.remove(subServiceName);
                      }
                      update();
                    },
                  );
                });
              }).toList(),
            ),
          ),
      ],
    );
  }

  Padding buildCustomTickBox() {
    return Padding(
      padding: const EdgeInsets.only(left: 8.0),
      child: Container(
        height: 20.h,
        width: 20.h,
        decoration: BoxDecoration(
            color: kWhite, borderRadius: BorderRadius.circular(20)),
        child: Center(
          child: Icon(
            Icons.check,
            size: 14.sp,
            color: kPrimary,
          ),
        ),
      ),
    );
  }

  void resetForm() {
    FocusManager.instance.primaryFocus?.unfocus();
    isEditing = false;
    isRecordSaving = false;
    editingRecordId = null;
    selectedVehicle = null;
    image = null;
    documentFile = null;
    documentName = null;
    isPdfFile = false;
    existingImageUrl = null;
    selectedServices.clear();
    selectedSubServices.clear();
    serviceDefaultValues.clear();
    isOtherServiceSelected = false;
    otherServiceController.clear();
    milesController.clear();
    invoiceAmountController.clear();
    hoursController.clear();
    workshopController.clear();
    invoiceController.clear();
    descriptionController.clear();
    selectedPackages.clear();
    selectedDate = null;
    dateController.clear();
    showAddRecords = false;
    selectedVehicleData = null;
    selectedServiceData.clear();
    update();
  }

  void enterSearchFocusMode() {
    FocusManager.instance.primaryFocus?.unfocus();
    isSearchResultsFocused = true;
    showSearchFilter = false;
    showAddRecords = false;
    showAddMiles = false;
    update();
  }

  void editActiveFilters() {
    isSearchResultsFocused = false;
    showSearchFilter = true;
    showAddRecords = false;
    showAddMiles = false;
    if (!showCombinedSearch) {
      if (selectedVehicle != null) showVehicleSearch = true;
      if (filterVehicleMake.trim().isNotEmpty) showVehicleMakeSearch = true;
      if (filterService.trim().isNotEmpty) showServiceSearch = true;
      if (filterInvoice.trim().isNotEmpty) showInvoiceSearch = true;
      if (startDate != null || endDate != null) showDateSearch = true;
      if (!showVehicleSearch &&
          !showVehicleMakeSearch &&
          !showServiceSearch &&
          !showInvoiceSearch &&
          !showDateSearch) {
        showVehicleSearch = true;
        showServiceSearch = true;
      }
    }
    update();
  }

  void resetFilters() {
    FocusManager.instance.primaryFocus?.unfocus();
    isSearchResultsFocused = false;
    selectedVehicle = null;
    selectedVehicleData = null;
    filterVehicle = '';
    filterVehicleMake = '';
    filterService = '';
    filterInvoice = '';
    invoiceSearchController.clear();
    startDate = null;
    endDate = null;
    showSearchFilter = false;
    showVehicleSearch = false;
    showVehicleMakeSearch = false;
    showServiceSearch = false;
    showDateSearch = false;
    showInvoiceSearch = false;
    showCombinedSearch = false;
    update();
  }

  @override
  void onClose() {
    try {
      invoiceSearchController.dispose();
      vehiclesSubscription?.cancel();
      assignedVehiclesSubscription?.cancel();
      recordsSubscription?.cancel();
      servicesSubscription?.cancel();
      milesSubscription?.cancel();
      packagesSubscription?.cancel();
      usersSubscription?.cancel();
      workshopSubscription?.cancel();
    } catch (e) {
      log("Error canceling streams in ReportsController onClose: $e");
    }
    super.onClose();
  }

  Future<void> refreshPage(mounted, context) async {
    try {
      resetForm();
      resetFilters();
      initializeStreams();

      // setState(() {
      showAddRecords = false;
      showSearchFilter = false;
      showAddMiles = false;
      showVehicleSearch = false;
      showServiceSearch = false;
      showDateSearch = false;
      showCombinedSearch = false;
      update();
      // });

      if (mounted) update();

      await Future.delayed(Duration(milliseconds: 500));

      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text('Page refreshed'),
          duration: Duration(seconds: 1),
        ),
      );
    } catch (e) {
      debugPrint('Refresh error: $e');
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text('Refresh failed'),
          duration: Duration(seconds: 1),
        ),
      );
    }
  }
}
