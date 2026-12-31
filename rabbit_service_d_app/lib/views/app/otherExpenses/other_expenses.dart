import 'dart:async';
import 'dart:developer';
import 'dart:io';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:excel/excel.dart' as excel_pkg;
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:get/get.dart';
import 'package:intl/intl.dart';
import 'package:path_provider/path_provider.dart';
import 'package:pdf/pdf.dart';
import 'package:pdf/widgets.dart' as pw;
import 'package:printing/printing.dart';
import 'package:regal_service_d_app/views/app/otherExpenses/models/other_expenses_model.dart';
import 'package:regal_service_d_app/views/app/otherExpenses/widgets/add_other_expenses_sheet.dart';
import 'package:share_plus/share_plus.dart';
import '../../../utils/app_styles.dart';
import '../../../utils/constants.dart';
import '../../../utils/show_toast_msg.dart';

class OtherExpensesScreen extends StatefulWidget {
  const OtherExpensesScreen({super.key});

  @override
  State<OtherExpensesScreen> createState() => _OtherExpensesScreenState();
}

class _OtherExpensesScreenState extends State<OtherExpensesScreen> {
  final FirebaseAuth _auth = FirebaseAuth.instance;
  final FirebaseFirestore _firestore = FirebaseFirestore.instance;

  String _effectiveUserId = '';
  String _userRole = '';
  bool _isTeamMember = false;
  Map<String, dynamic> _expensesPermission = {};
  bool _isLoadingUser = true;

  StreamSubscription<QuerySnapshot>? _assignedVehiclesSubscription;
  StreamSubscription<QuerySnapshot>? _ownerVehiclesSubscription;
  StreamSubscription<QuerySnapshot>? _ownerCompaniesSubscription;
  final Set<String> _assignedVehicleNumbers = {};
  final Set<String> _assignedVehicleIds = {};
  List<Map<String, dynamic>> _ownerVehicles = [];
  List<String> _ownerCompanyNames = [];

  bool get _canView =>
      _userRole == 'Owner' || _expensesPermission['view'] == true;

  bool get _canAdd =>
      _userRole == 'Owner' || _expensesPermission['add'] == true;

  bool get _canEdit =>
      _userRole == 'Owner' || _expensesPermission['edit'] == true;

  // Search and Filters (matching web /other-expenses)
  final TextEditingController _searchController = TextEditingController();
  String _selectedTypeFilter = "All"; // "All", "Credit", "Debit"
  DateTimeRange? _selectedDateRange;
  String _selectedCompanyFilter = "All";
  String _selectedVehicleMakeFilter = "All";
  String _selectedVehicleTypeFilter = "All"; // "All", "Truck", "Trailer"
  String _selectedVehicleFilter = "All";

  @override
  void initState() {
    super.initState();
    _resolveEffectiveUserId();
  }

  @override
  void dispose() {
    _assignedVehiclesSubscription?.cancel();
    _ownerVehiclesSubscription?.cancel();
    _ownerCompaniesSubscription?.cancel();
    _searchController.dispose();
    super.dispose();
  }

  String _cleanVehicleNum(String val) =>
      val.toLowerCase().replaceAll(RegExp(r'[^a-z0-9]'), '');

  void _listenToAssignedVehicles(String uid) {
    _assignedVehiclesSubscription?.cancel();
    _assignedVehiclesSubscription = _firestore
        .collection('Users')
        .doc(uid)
        .collection('Vehicles')
        .snapshots()
        .listen(
      (snapshot) {
        _assignedVehicleNumbers.clear();
        _assignedVehicleIds.clear();
        for (var doc in snapshot.docs) {
          _assignedVehicleIds.add(doc.id.trim());
          final data = doc.data();
          final vNum = (data['vehicleNumber'] ??
                  data['vehicle_number'] ??
                  data['number'] ??
                  doc.id)
              .toString()
              .trim();
          if (vNum.isNotEmpty) {
            _assignedVehicleNumbers.add(vNum.toLowerCase());
            final clean = _cleanVehicleNum(vNum);
            if (clean.isNotEmpty) {
              _assignedVehicleNumbers.add(clean);
            }
          }
        }
        if (mounted) {
          setState(() {});
        }
      },
      onError: (e) {
        log("Error listening to assigned vehicles: $e");
      },
    );
  }

  bool _isVehicleAssigned(OtherExpenseModel exp) {
    if (_userRole == 'Owner') {
      return true;
    }

    final vId = exp.vehicleId.trim();
    final vNum = exp.vehicleNumber.trim().toLowerCase();
    final cleanNum = _cleanVehicleNum(exp.vehicleNumber);

    if (vId.isNotEmpty && _assignedVehicleIds.contains(vId)) {
      return true;
    }
    if (vNum.isNotEmpty && _assignedVehicleNumbers.contains(vNum)) {
      return true;
    }
    if (cleanNum.isNotEmpty && _assignedVehicleNumbers.contains(cleanNum)) {
      return true;
    }
    if (vId.isNotEmpty && _assignedVehicleNumbers.contains(vId.toLowerCase())) {
      return true;
    }

    return false;
  }

  Future<void> _resolveEffectiveUserId() async {
    setState(() => _isLoadingUser = true);
    final user = _auth.currentUser;
    if (user == null) {
      setState(() => _isLoadingUser = false);
      return;
    }

    try {
      final doc = await _firestore.collection('Users').doc(user.uid).get();
      if (doc.exists) {
        final data = doc.data() as Map<String, dynamic>;
        _userRole = data['role']?.toString() ?? '';
        _isTeamMember = data['isTeamMember'] == true;
        _expensesPermission = data['expensesPermission'] != null
            ? Map<String, dynamic>.from(data['expensesPermission'])
            : {};

        if (_userRole != 'Owner' &&
            data['createdBy'] != null &&
            data['createdBy'].toString().trim().isNotEmpty) {
          _effectiveUserId = data['createdBy'].toString().trim();
        } else {
          _effectiveUserId = user.uid;
        }
      } else {
        _effectiveUserId = user.uid;
      }

      if (_effectiveUserId.isNotEmpty) {
        _listenToOwnerMetadata(_effectiveUserId);
      }

      // Pre-fetch and listen to assigned vehicles if SubOwner or team member
      if (_userRole != 'Owner') {
        try {
          final initialSnap = await _firestore
              .collection('Users')
              .doc(user.uid)
              .collection('Vehicles')
              .get();
          _assignedVehicleNumbers.clear();
          _assignedVehicleIds.clear();
          for (var doc in initialSnap.docs) {
            _assignedVehicleIds.add(doc.id.trim());
            final data = doc.data();
            final vNum = (data['vehicleNumber'] ??
                    data['vehicle_number'] ??
                    data['number'] ??
                    doc.id)
                .toString()
                .trim();
            if (vNum.isNotEmpty) {
              _assignedVehicleNumbers.add(vNum.toLowerCase());
              final clean = _cleanVehicleNum(vNum);
              if (clean.isNotEmpty) {
                _assignedVehicleNumbers.add(clean);
              }
            }
          }
        } catch (e) {
          log("Error pre-fetching assigned vehicles: $e");
        }
        _listenToAssignedVehicles(user.uid);
      }
    } catch (e) {
      log("Error resolving effective user ID: $e");
      _effectiveUserId = user.uid;
    } finally {
      if (mounted) {
        setState(() => _isLoadingUser = false);
      }
    }
  }

  void _openAddExpenseModal({OtherExpenseModel? expenseToEdit}) async {
    if (expenseToEdit != null && !_canEdit) {
      showToastMessage(
          "Error", "You do not have permission to edit expenses", Colors.red);
      return;
    }
    if (expenseToEdit == null && !_canAdd) {
      showToastMessage(
          "Error", "You do not have permission to add expenses", Colors.red);
      return;
    }

    final result = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (context) => AddOtherExpenseSheet(
        effectiveUserId: _effectiveUserId,
        editingExpense: expenseToEdit,
      ),
    );

    if (result == true) {
      setState(() {});
    }
  }

  Future<void> _deleteExpense(OtherExpenseModel expense) async {
    if (!_canEdit) {
      showToastMessage(
          "Error", "You do not have permission to delete expenses", Colors.red);
      return;
    }

    final confirm = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        shape:
            RoundedRectangleBorder(borderRadius: BorderRadius.circular(16.r)),
        title: Row(
          children: [
            Icon(Icons.warning_amber_rounded, color: kRed, size: 22.sp),
            SizedBox(width: 8.w),
            Text("Delete Expense", style: appStyle(16, kDark, FontWeight.bold)),
          ],
        ),
        content: Text(
          "Are you sure you want to delete this ${expense.serviceName} expense of \$${expense.amount.toStringAsFixed(2)}?",
          style: appStyle(13, kDark, FontWeight.normal),
        ),
        actions: [
          TextButton(
            onPressed: () => Get.back(result: false),
            child: Text("Cancel", style: appStyle(13, kGray, FontWeight.w500)),
          ),
          ElevatedButton(
            onPressed: () => Get.back(result: true),
            style: ElevatedButton.styleFrom(
              backgroundColor: kRed,
              shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(8.r)),
            ),
            child: Text("Delete",
                style: appStyle(13, Colors.white, FontWeight.bold)),
          ),
        ],
      ),
    );

    if (confirm == true) {
      try {
        await _firestore
            .collection('Users')
            .doc(_effectiveUserId)
            .collection('record_otherExpenses')
            .doc(expense.id)
            .update({
          'active': false,
          'updatedAt': DateTime.now().toIso8601String(),
        });
        showToastMessage(
            "Success", "Expense deleted successfully", Colors.green);
      } catch (e) {
        log("Error deleting expense: $e");
        showToastMessage("Error", "Failed to delete expense", Colors.red);
      }
    }
  }

  Future<void> _pickDateRange() async {
    final initialRange = _selectedDateRange ??
        DateTimeRange(
          start: DateTime.now().subtract(const Duration(days: 30)),
          end: DateTime.now(),
        );

    final picked = await showDateRangePicker(
      context: context,
      firstDate: DateTime(2020),
      lastDate: DateTime(2035),
      initialDateRange: initialRange,
      builder: (context, child) {
        return Theme(
          data: Theme.of(context).copyWith(
            colorScheme: const ColorScheme.light(
              primary: kPrimary,
              onPrimary: Colors.white,
              onSurface: kDark,
            ),
          ),
          child: child!,
        );
      },
    );

    if (picked != null) {
      setState(() => _selectedDateRange = picked);
    }
  }

  void _listenToOwnerMetadata(String ownerUid) {
    _ownerVehiclesSubscription?.cancel();
    _ownerCompaniesSubscription?.cancel();

    _ownerVehiclesSubscription = _firestore
        .collection('Users')
        .doc(ownerUid)
        .collection('Vehicles')
        .snapshots()
        .listen((snapshot) {
      final list = <Map<String, dynamic>>[];
      for (final doc in snapshot.docs) {
        final data = doc.data();
        if (data['active'] == false) continue;
        final vNum = (data['vehicleNumber'] ??
                data['vehicle_number'] ??
                data['number'] ??
                doc.id)
            .toString()
            .trim();
        list.add({
          'id': doc.id,
          'vehicleNumber': vNum,
          'vehicleType': (data['vehicleType'] ?? 'Truck').toString().trim(),
          'vehicleMake': (data['companyName'] ?? '').toString().trim(),
          'companyName': (data['myCompany'] ?? '').toString().trim(),
          'myCompany': (data['myCompany'] ?? '').toString().trim(),
          'mycomId': (data['mycomId'] ?? '').toString().trim(),
        });
      }
      list.sort((a, b) => (a['vehicleNumber'] as String)
          .toLowerCase()
          .compareTo((b['vehicleNumber'] as String).toLowerCase()));
      if (mounted) {
        setState(() => _ownerVehicles = list);
      }
    }, onError: (e) {
      log("Error listening to owner vehicles: $e");
    });

    _ownerCompaniesSubscription = _firestore
        .collection('Users')
        .doc(ownerUid)
        .collection('companyName')
        .snapshots()
        .listen((snapshot) {
      final names = <String>{};
      for (final doc in snapshot.docs) {
        final data = doc.data();
        if (data['active'] == false) continue;
        final cName =
            (data['companyName'] ?? data['name'] ?? '').toString().trim();
        if (cName.isNotEmpty) names.add(cName);
      }
      final sorted = names.toList()
        ..sort((a, b) => a.toLowerCase().compareTo(b.toLowerCase()));
      if (mounted) {
        setState(() => _ownerCompanyNames = sorted);
      }
    }, onError: (e) {
      log("Error listening to owner companies: $e");
    });
  }

  String _getExpenseVehicleType(OtherExpenseModel exp) {
    if (exp.vehicleType.trim().isNotEmpty) return exp.vehicleType.trim();
    if (exp.vehicleId.isNotEmpty) {
      final byId = _ownerVehicles.firstWhereOrNull(
          (v) => v['id'].toString().toLowerCase() == exp.vehicleId.toLowerCase());
      if (byId != null && (byId['vehicleType'] ?? '').toString().isNotEmpty) {
        return byId['vehicleType'].toString();
      }
    }
    if (exp.vehicleNumber.isNotEmpty) {
      final byNum = _ownerVehicles.firstWhereOrNull((v) =>
          v['vehicleNumber'].toString().toLowerCase() ==
          exp.vehicleNumber.toLowerCase().trim());
      if (byNum != null && (byNum['vehicleType'] ?? '').toString().isNotEmpty) {
        return byNum['vehicleType'].toString();
      }
    }
    return (exp.vehicleNumber.isNotEmpty || exp.vehicleId.isNotEmpty)
        ? 'Truck'
        : '';
  }

  String _getExpenseVehicleMake(OtherExpenseModel exp) {
    if (exp.vehicleId.isNotEmpty) {
      final byId = _ownerVehicles.firstWhereOrNull(
          (v) => v['id'].toString().toLowerCase() == exp.vehicleId.toLowerCase());
      if (byId != null && (byId['vehicleMake'] ?? '').toString().isNotEmpty) {
        return byId['vehicleMake'].toString();
      }
    }
    if (exp.vehicleNumber.isNotEmpty) {
      final byNum = _ownerVehicles.firstWhereOrNull((v) =>
          v['vehicleNumber'].toString().toLowerCase() ==
          exp.vehicleNumber.toLowerCase().trim());
      if (byNum != null && (byNum['vehicleMake'] ?? '').toString().isNotEmpty) {
        return byNum['vehicleMake'].toString();
      }
    }
    return '';
  }

  List<String> _buildAvailableVehicleMakes() {
    final seenLower = <String>{};
    final result = <String>[];
    for (final v in _ownerVehicles) {
      if (_userRole != 'Owner') {
        final vId = (v['id'] ?? '').toString().trim();
        final vNum = (v['vehicleNumber'] ?? '').toString().trim();
        final clean = _cleanVehicleNum(vNum);
        final allowed = _assignedVehicleIds.contains(vId) ||
            _assignedVehicleNumbers.contains(vNum.toLowerCase()) ||
            _assignedVehicleNumbers.contains(clean);
        if (!allowed) continue;
      }
      final make = (v['vehicleMake'] ?? '').toString().trim();
      if (make.isEmpty) continue;
      if (seenLower.add(make.toLowerCase())) {
        result.add(make);
      }
    }
    result.sort((a, b) => a.toLowerCase().compareTo(b.toLowerCase()));
    return result;
  }

  List<String> _buildAvailableCompanies(List<OtherExpenseModel> allExpenses) {
    final seenLower = <String>{};
    final result = <String>[];
    void addCompany(String raw) {
      final trimmed = raw.trim();
      if (trimmed.isEmpty) return;
      final lower = trimmed.toLowerCase();
      if (seenLower.add(lower)) {
        result.add(trimmed);
      }
    }

    for (final c in _ownerCompanyNames) {
      addCompany(c);
    }
    for (final v in _ownerVehicles) {
      addCompany((v['companyName'] ?? v['myCompany'] ?? '').toString());
    }
    for (final e in allExpenses) {
      addCompany(e.companyName);
    }

    result.sort((a, b) => a.toLowerCase().compareTo(b.toLowerCase()));
    return result;
  }

  List<Map<String, dynamic>> _buildAvailableVehiclesForFilter(
      List<OtherExpenseModel> allExpenses) {
    final List<Map<String, dynamic>> base = [];
    final seenNumbers = <String>{};

    for (final v in _ownerVehicles) {
      final vNum = (v['vehicleNumber'] ?? '').toString().trim();
      if (vNum.isEmpty) continue;
      if (_userRole != 'Owner') {
        final vId = (v['id'] ?? '').toString().trim();
        final clean = _cleanVehicleNum(vNum);
        final allowed = _assignedVehicleIds.contains(vId) ||
            _assignedVehicleNumbers.contains(vNum.toLowerCase()) ||
            _assignedVehicleNumbers.contains(clean);
        if (!allowed) continue;
      }
      seenNumbers.add(vNum.toLowerCase());
      base.add(v);
    }

    for (final exp in allExpenses) {
      final vNum = exp.vehicleNumber.trim();
      if (vNum.isEmpty) continue;
      if (seenNumbers.add(vNum.toLowerCase())) {
        base.add({
          'id': exp.vehicleId,
          'vehicleNumber': vNum,
          'vehicleType': _getExpenseVehicleType(exp),
          'companyName': exp.companyName,
          'myCompany': exp.companyName,
        });
      }
    }

    var filtered = base;
    if (_selectedCompanyFilter != "All") {
      final targetLower = _selectedCompanyFilter.toLowerCase().trim();
      filtered = filtered.where((v) {
        final c1 = (v['companyName'] ?? '').toString().toLowerCase().trim();
        final c2 = (v['myCompany'] ?? '').toString().toLowerCase().trim();
        return c1 == targetLower || c2 == targetLower;
      }).toList();
    }

    if (_selectedVehicleMakeFilter != "All") {
      final targetMakeLower = _selectedVehicleMakeFilter.toLowerCase().trim();
      filtered = filtered
          .where((v) =>
              (v['vehicleMake'] ?? '').toString().toLowerCase().trim() ==
              targetMakeLower)
          .toList();
    }

    if (_selectedVehicleTypeFilter != "All") {
      final targetTypeLower = _selectedVehicleTypeFilter.toLowerCase();
      filtered = filtered
          .where((v) =>
              (v['vehicleType'] ?? 'Truck').toString().toLowerCase() ==
              targetTypeLower)
          .toList();
    }

    filtered.sort((a, b) => (a['vehicleNumber'] as String)
        .toLowerCase()
        .compareTo((b['vehicleNumber'] as String).toLowerCase()));
    return filtered;
  }

  void _onCompanyFilterChanged(String nextCompany) {
    setState(() {
      _selectedCompanyFilter = nextCompany;
      if (nextCompany != "All" && _selectedVehicleFilter != "All") {
        final targetComp = nextCompany.toLowerCase().trim();
        final match = _ownerVehicles.firstWhereOrNull((v) =>
            v['vehicleNumber'].toString().toLowerCase() ==
            _selectedVehicleFilter.toLowerCase());
        if (match != null) {
          final vComp = (match['companyName'] ?? match['myCompany'] ?? '')
              .toString()
              .toLowerCase()
              .trim();
          if (vComp != targetComp) {
            _selectedVehicleFilter = "All";
          }
        }
      }
    });
  }

  void _onVehicleMakeFilterChanged(String nextMake) {
    setState(() {
      _selectedVehicleMakeFilter = nextMake;
      if (nextMake != "All" && _selectedVehicleFilter != "All") {
        final targetMake = nextMake.toLowerCase().trim();
        final match = _ownerVehicles.firstWhereOrNull((v) =>
            v['vehicleNumber'].toString().toLowerCase() ==
            _selectedVehicleFilter.toLowerCase());
        if (match == null ||
            (match['vehicleMake'] ?? '').toString().toLowerCase().trim() !=
                targetMake) {
          _selectedVehicleFilter = "All";
        }
      }
    });
  }

  void _onVehicleTypeFilterChanged(String nextType) {
    setState(() {
      _selectedVehicleTypeFilter = nextType;
      if (nextType != "All" && _selectedVehicleFilter != "All") {
        final match = _ownerVehicles.firstWhereOrNull((v) =>
            v['vehicleNumber'].toString().toLowerCase() ==
            _selectedVehicleFilter.toLowerCase());
        if (match != null &&
            (match['vehicleType'] ?? 'Truck').toString().toLowerCase() !=
                nextType.toLowerCase()) {
          _selectedVehicleFilter = "All";
        }
      }
    });
  }

  bool get _hasActiveFilters =>
      _selectedTypeFilter != "All" ||
      _selectedCompanyFilter != "All" ||
      _selectedVehicleMakeFilter != "All" ||
      _selectedVehicleTypeFilter != "All" ||
      _selectedVehicleFilter != "All" ||
      _selectedDateRange != null ||
      _searchController.text.trim().isNotEmpty;

  void _clearAllFilters() {
    setState(() {
      _searchController.clear();
      _selectedTypeFilter = "All";
      _selectedCompanyFilter = "All";
      _selectedVehicleMakeFilter = "All";
      _selectedVehicleTypeFilter = "All";
      _selectedVehicleFilter = "All";
      _selectedDateRange = null;
    });
  }

  List<OtherExpenseModel> _filterExpenses(List<OtherExpenseModel> allExpenses) {
    return allExpenses.where((exp) {
      // 1. Type Filter
      if (_selectedTypeFilter != "All" && exp.type != _selectedTypeFilter) {
        return false;
      }

      // 2. Company Filter
      if (_selectedCompanyFilter != "All" &&
          exp.companyName.trim().toLowerCase() !=
              _selectedCompanyFilter.trim().toLowerCase()) {
        return false;
      }

      // 2b. Vehicle Make Filter
      if (_selectedVehicleMakeFilter != "All") {
        final recMake = _getExpenseVehicleMake(exp);
        if (recMake.trim().toLowerCase() !=
            _selectedVehicleMakeFilter.trim().toLowerCase()) {
          return false;
        }
      }

      // 3. Vehicle Type Filter
      if (_selectedVehicleTypeFilter != "All") {
        final recType = _getExpenseVehicleType(exp);
        if (recType.toLowerCase() !=
            _selectedVehicleTypeFilter.toLowerCase()) {
          return false;
        }
      }

      // 4. Vehicle Filter
      if (_selectedVehicleFilter != "All" &&
          exp.vehicleNumber.trim().toLowerCase() !=
              _selectedVehicleFilter.trim().toLowerCase()) {
        return false;
      }

      // 5. Date Range Filter
      if (_selectedDateRange != null) {
        final d = exp.parsedDate;
        if (d == null) return false;
        final start = DateTime(_selectedDateRange!.start.year,
            _selectedDateRange!.start.month, _selectedDateRange!.start.day);
        final end = DateTime(
            _selectedDateRange!.end.year,
            _selectedDateRange!.end.month,
            _selectedDateRange!.end.day,
            23,
            59,
            59);
        if (d.isBefore(start) || d.isAfter(end)) {
          return false;
        }
      }

      // 6. Search query
      final query = _searchController.text.trim().toLowerCase();
      if (query.isNotEmpty) {
        final matchService = exp.serviceName.toLowerCase().contains(query);
        final matchDesc = exp.description.toLowerCase().contains(query);
        final matchAmount = exp.amount.toString().contains(query);
        final matchCompany = exp.companyName.toLowerCase().contains(query);
        final matchVehicle = exp.vehicleNumber.toLowerCase().contains(query);
        final matchTeamName = exp.teamMemberName.toLowerCase().contains(query);
        final matchTeamRole = exp.teamMemberRole.toLowerCase().contains(query);

        if (!matchService &&
            !matchDesc &&
            !matchAmount &&
            !matchCompany &&
            !matchVehicle &&
            !matchTeamName &&
            !matchTeamRole) {
          return false;
        }
      }

      return true;
    }).toList();
  }

  // Export to Excel file
  Future<void> _exportToExcel(List<OtherExpenseModel> records) async {
    if (records.isEmpty) {
      showToastMessage("Info", "No records to export", Colors.orange);
      return;
    }

    try {
      final excel = excel_pkg.Excel.createExcel();
      final sheet = excel['Income & Expenses'];
      excel.delete('Sheet1');

      // Headers matching web /other-expenses
      final headers = [
        'S.No',
        'Date',
        'Service / Expense',
        'Team Member',
        'Company',
        'Vehicle',
        'Vehicle Type',
        'Type',
        'Amount (\$)',
        'Description / Notes',
      ];

      sheet.appendRow(headers.map((h) => excel_pkg.TextCellValue(h)).toList());

      // Rows
      for (int i = 0; i < records.length; i++) {
        final r = records[i];
        final vType = _getExpenseVehicleType(r);
        final teamDisplay = r.teamMemberName.isNotEmpty
            ? '${r.teamMemberName}${r.teamMemberRole.isNotEmpty ? ' (${r.teamMemberRole})' : ''}'
            : '-';
        sheet.appendRow([
          excel_pkg.IntCellValue(i + 1),
          excel_pkg.TextCellValue(r.date),
          excel_pkg.TextCellValue(r.serviceName),
          excel_pkg.TextCellValue(teamDisplay),
          excel_pkg.TextCellValue(
              r.companyName.isNotEmpty ? r.companyName : '-'),
          excel_pkg.TextCellValue(r.vehicleNumber.isNotEmpty
              ? '${r.vehicleNumber}${vType.isNotEmpty ? ' ($vType)' : ''}'
              : '-'),
          excel_pkg.TextCellValue(vType.isNotEmpty ? vType : '-'),
          excel_pkg.TextCellValue(
              r.type == 'Credit' ? 'Credit (Cash In)' : 'Debit (Cash Out)'),
          excel_pkg.DoubleCellValue(double.parse(r.amount.toStringAsFixed(2))),
          excel_pkg.TextCellValue(
              r.description.isNotEmpty ? r.description : '-'),
        ]);
      }

      final dir = await getApplicationDocumentsDirectory();
      final file = File(
          '${dir.path}/other_expenses_${DateFormat('yyyyMMdd_HHmmss').format(DateTime.now())}.xlsx');
      final bytes = excel.encode();
      if (bytes != null) {
        await file.writeAsBytes(bytes);
        await Share.shareXFiles([XFile(file.path)],
            text: 'Income/Expenses Report');
      }
    } catch (e) {
      log("Error exporting excel: $e");
      showToastMessage("Error", "Failed to export Excel", Colors.red);
    }
  }

  // Export & Print PDF Report
  Future<void> _exportToPdf(List<OtherExpenseModel> records) async {
    if (records.isEmpty) {
      showToastMessage("Info", "No records to export", Colors.orange);
      return;
    }

    try {
      final doc = pw.Document();

      // Calculate totals & clean zero normalization
      double totalCredit = 0.0;
      double totalDebit = 0.0;
      for (var r in records) {
        if (r.type == 'Credit') {
          totalCredit += r.amount;
        } else {
          totalDebit += r.amount;
        }
      }
      final rawNet = totalCredit - totalDebit;
      final netBalance = (rawNet <= 0 || rawNet.abs() < 0.005) ? 0.0 : rawNet;

      // Dynamic company heading matching web /other-expenses
      String reportCompanyName;
      if (_selectedCompanyFilter != "All") {
        reportCompanyName = _selectedCompanyFilter;
      } else {
        final uniqueCompanies = records
            .map((r) => r.companyName.trim())
            .where((c) => c.isNotEmpty)
            .toSet();
        if (uniqueCompanies.length == 1) {
          reportCompanyName = uniqueCompanies.first;
        } else if (uniqueCompanies.length > 1) {
          reportCompanyName = 'All Companies';
        } else {
          reportCompanyName = 'TRENOOPS';
        }
      }

      final activeFilterParts = <String>[
        if (_selectedTypeFilter != "All")
          'Type: ${_selectedTypeFilter == "Credit" ? "Cash In" : "Cash Out"}',
        if (_selectedVehicleTypeFilter != "All")
          'Vehicle Type: $_selectedVehicleTypeFilter',
        if (_selectedVehicleFilter != "All") 'Vehicle: $_selectedVehicleFilter',
        if (_selectedDateRange != null)
          'Dates: ${DateFormat('MM/dd/yyyy').format(_selectedDateRange!.start)} - ${DateFormat('MM/dd/yyyy').format(_selectedDateRange!.end)}',
        if (_searchController.text.trim().isNotEmpty)
          'Search: "${_searchController.text.trim()}"',
      ];

      doc.addPage(
        pw.MultiPage(
          pageFormat: PdfPageFormat.a4,
          margin: const pw.EdgeInsets.all(24),
          build: (context) => [
            // Title Header
            pw.Row(
              mainAxisAlignment: pw.MainAxisAlignment.spaceBetween,
              crossAxisAlignment: pw.CrossAxisAlignment.start,
              children: [
                pw.Column(
                  crossAxisAlignment: pw.CrossAxisAlignment.start,
                  children: [
                    pw.Text(reportCompanyName,
                        style: pw.TextStyle(
                            fontSize: 18,
                            fontWeight: pw.FontWeight.bold,
                            color: PdfColors.red800)),
                    pw.Text('Income & Expenses Statement',
                        style: pw.TextStyle(
                            fontSize: 12, color: PdfColors.grey700)),
                    if (activeFilterParts.isNotEmpty)
                      pw.Padding(
                        padding: const pw.EdgeInsets.only(top: 3),
                        child: pw.Text(
                          activeFilterParts.join('  |  '),
                          style: const pw.TextStyle(
                              fontSize: 8.5, color: PdfColors.grey600),
                        ),
                      ),
                  ],
                ),
                pw.Text(
                  'Generated: ${DateFormat('dd MMM yyyy').format(DateTime.now())}',
                  style: const pw.TextStyle(
                      fontSize: 10, color: PdfColors.grey600),
                ),
              ],
            ),
            pw.Divider(thickness: 1, color: PdfColors.grey300),
            pw.SizedBox(height: 10),

            // Summary Box
            pw.Container(
              padding: const pw.EdgeInsets.all(10),
              decoration: pw.BoxDecoration(
                color: PdfColors.grey100,
                borderRadius: pw.BorderRadius.circular(6),
              ),
              child: pw.Row(
                mainAxisAlignment: pw.MainAxisAlignment.spaceAround,
                children: [
                  pw.Column(children: [
                    pw.Text('Total Cash In',
                        style: const pw.TextStyle(
                            fontSize: 10, color: PdfColors.grey700)),
                    pw.Text('+\$${totalCredit.toStringAsFixed(2)}',
                        style: pw.TextStyle(
                            fontSize: 13,
                            fontWeight: pw.FontWeight.bold,
                            color: PdfColors.green800)),
                  ]),
                  pw.Column(children: [
                    pw.Text('Total Cash Out',
                        style: const pw.TextStyle(
                            fontSize: 10, color: PdfColors.grey700)),
                    pw.Text('-\$${totalDebit.toStringAsFixed(2)}',
                        style: pw.TextStyle(
                            fontSize: 13,
                            fontWeight: pw.FontWeight.bold,
                            color: PdfColors.red800)),
                  ]),
                  pw.Column(children: [
                    pw.Text('Net Balance',
                        style: const pw.TextStyle(
                            fontSize: 10, color: PdfColors.grey700)),
                    pw.Text(
                      netBalance == 0
                          ? '\$0.00'
                          : '${netBalance > 0 ? '+' : '-'}\$${netBalance.abs().toStringAsFixed(2)}',
                      style: pw.TextStyle(
                          fontSize: 14,
                          fontWeight: pw.FontWeight.bold,
                          color: netBalance >= 0
                              ? PdfColors.green800
                              : PdfColors.red800),
                    ),
                  ]),
                ],
              ),
            ),
            pw.SizedBox(height: 14),

            // Table
            pw.Table.fromTextArray(
              headers: [
                'Date',
                'Service / Remark',
                'Team / Info',
                'Mode',
                'Cash In',
                'Cash Out'
              ],
              data: records.map((r) {
                final isCredit = r.type == 'Credit';
                String teamInfo = '';
                if (r.teamMemberName.isNotEmpty) {
                  teamInfo = '${r.teamMemberName} (${r.teamMemberRole})';
                }
                if (r.vehicleNumber.isNotEmpty) {
                  teamInfo += teamInfo.isNotEmpty
                      ? ' | Veh: ${r.vehicleNumber}'
                      : 'Veh: ${r.vehicleNumber}';
                }

                return [
                  r.date,
                  r.serviceName,
                  teamInfo.isNotEmpty ? teamInfo : '-',
                  'Cash',
                  isCredit ? '\$${r.amount.toStringAsFixed(2)}' : '',
                  !isCredit ? '\$${r.amount.toStringAsFixed(2)}' : '',
                ];
              }).toList(),
              headerStyle: pw.TextStyle(
                  fontSize: 9,
                  fontWeight: pw.FontWeight.bold,
                  color: PdfColors.white),
              headerDecoration: const pw.BoxDecoration(color: PdfColors.red700),
              cellStyle: const pw.TextStyle(fontSize: 8),
              cellAlignment: pw.Alignment.centerLeft,
              cellPadding:
                  const pw.EdgeInsets.symmetric(horizontal: 6, vertical: 5),
            ),
          ],
        ),
      );

      await Printing.layoutPdf(
        onLayout: (format) async => doc.save(),
        name:
            'other_expenses_report_${DateFormat('yyyyMMdd').format(DateTime.now())}.pdf',
      );
    } catch (e) {
      log("Error generating PDF: $e");
      showToastMessage("Error", "Failed to generate PDF", Colors.red);
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_isLoadingUser) {
      return Scaffold(
        backgroundColor: kLightWhite,
        appBar: AppBar(
          backgroundColor: kLightWhite,
          elevation: 0,
          title: Text("Income/Expenses",
              style: appStyle(18, kDark, FontWeight.bold)),
        ),
        body: const Center(child: CircularProgressIndicator(color: kPrimary)),
      );
    }

    return Scaffold(
      backgroundColor: kLightWhite,
      appBar: AppBar(
        backgroundColor: kLightWhite,
        elevation: 0,
        leading: IconButton(
          icon:
              Icon(Icons.arrow_back_ios_new_rounded, size: 18.sp, color: kDark),
          onPressed: () => Get.back(),
        ),
        title: Text("Income/Expenses",
            style: appStyle(18, kDark, FontWeight.bold)),
        actions: [
          if (_hasActiveFilters)
            TextButton.icon(
              onPressed: _clearAllFilters,
              icon: Icon(Icons.filter_alt_off_rounded,
                  size: 16.sp, color: kPrimary),
              label: Text("Reset",
                  style: appStyle(12, kPrimary, FontWeight.w700)),
            ),
        ],
      ),
      floatingActionButton: (_canView && _canAdd)
          ? FloatingActionButton.extended(
              onPressed: () => _openAddExpenseModal(),
              backgroundColor: kPrimary,
              icon: Icon(Icons.add_rounded, size: 20.sp, color: Colors.white),
              label: Text("Add Expense",
                  style: appStyle(13, Colors.white, FontWeight.bold)),
            )
          : null,
      body: !_canView
          ? Center(
              child: Padding(
                padding: EdgeInsets.all(24.w),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Icon(Icons.lock_outline_rounded,
                        size: 54.sp, color: kGray),
                    SizedBox(height: 12.h),
                    Text(
                      "Access Restricted",
                      style: appStyle(16, kDark, FontWeight.bold),
                    ),
                    SizedBox(height: 6.h),
                    Text(
                      "You do not have permission to view Income/Expenses.",
                      textAlign: TextAlign.center,
                      style: appStyle(13, kGray, FontWeight.normal),
                    ),
                  ],
                ),
              ),
            )
          : StreamBuilder<QuerySnapshot>(
        stream: _firestore
            .collection('Users')
            .doc(_effectiveUserId)
            .collection('record_otherExpenses')
            .snapshots(),
        builder: (context, snapshot) {
          if (snapshot.connectionState == ConnectionState.waiting) {
            return const Center(
                child: CircularProgressIndicator(color: kPrimary));
          }

          if (snapshot.hasError) {
            return Center(
              child: Text("Error loading expenses",
                  style: appStyle(14, kRed, FontWeight.w500)),
            );
          }

          final List<OtherExpenseModel> allExpenses = [];
          if (snapshot.hasData) {
            for (var doc in snapshot.data!.docs) {
              final data = doc.data() as Map<String, dynamic>;
              if (data['active'] != false) {
                final model = OtherExpenseModel.fromMap(data, doc.id);
                if (_isVehicleAssigned(model)) {
                  allExpenses.add(model);
                }
              }
            }
          }

          // Sort descending by date
          allExpenses.sort((a, b) {
            final dateA = a.parsedDate?.millisecondsSinceEpoch ?? 0;
            final dateB = b.parsedDate?.millisecondsSinceEpoch ?? 0;
            return dateB.compareTo(dateA);
          });

          final filteredExpenses = _filterExpenses(allExpenses);
          final availableCompanies = _buildAvailableCompanies(allExpenses);
          final availableVehicleMakes = _buildAvailableVehicleMakes();
          final availableVehicles =
              _buildAvailableVehiclesForFilter(allExpenses);

          // Calculate summary totals (clamp negative balance to 0.00)
          double totalCredit = 0.0;
          double totalDebit = 0.0;
          for (var exp in filteredExpenses) {
            if (exp.type == 'Credit') {
              totalCredit += exp.amount;
            } else {
              totalDebit += exp.amount;
            }
          }
          final rawNet = totalCredit - totalDebit;
          final netBalance =
              (rawNet <= 0 || rawNet.abs() < 0.005) ? 0.0 : rawNet;

          return Column(
            children: [
              // 1. Summary Cards Header
              Container(
                margin: EdgeInsets.fromLTRB(14.w, 4.h, 14.w, 8.h),
                padding: EdgeInsets.symmetric(horizontal: 14.w, vertical: 12.h),
                decoration: BoxDecoration(
                  gradient: LinearGradient(
                    colors: [
                      kPrimary.withOpacity(0.08),
                      Colors.orange.withOpacity(0.04),
                    ],
                    begin: Alignment.topLeft,
                    end: Alignment.bottomRight,
                  ),
                  borderRadius: BorderRadius.circular(14.r),
                  border: Border.all(color: kPrimary.withOpacity(0.2)),
                ),
                child: Row(
                  children: [
                    // Cash In (Credit)
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            children: [
                              Icon(Icons.arrow_downward_rounded,
                                  size: 14.sp, color: Colors.green),
                              SizedBox(width: 4.w),
                              Text("Cash In",
                                  style: appStyle(11, Colors.green.shade700,
                                      FontWeight.bold)),
                            ],
                          ),
                          SizedBox(height: 4.h),
                          Text(
                            "+\$${totalCredit.toStringAsFixed(2)}",
                            style: appStyle(
                                14, Colors.green.shade800, FontWeight.bold),
                          ),
                        ],
                      ),
                    ),

                    Container(
                        width: 1,
                        height: 35.h,
                        color: kGrayLight.withOpacity(0.5)),
                    SizedBox(width: 10.w),

                    // Cash Out (Debit)
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            children: [
                              Icon(Icons.arrow_upward_rounded,
                                  size: 14.sp, color: kPrimary),
                              SizedBox(width: 4.w),
                              Text("Cash Out",
                                  style:
                                      appStyle(11, kPrimary, FontWeight.bold)),
                            ],
                          ),
                          SizedBox(height: 4.h),
                          Text(
                            "-\$${totalDebit.toStringAsFixed(2)}",
                            style: appStyle(14, kPrimary, FontWeight.bold),
                          ),
                        ],
                      ),
                    ),

                    Container(
                        width: 1,
                        height: 35.h,
                        color: kGrayLight.withOpacity(0.5)),
                    SizedBox(width: 10.w),

                    // Net Balance
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            children: [
                              Icon(Icons.account_balance_wallet_rounded,
                                  size: 14.sp, color: kDark),
                              SizedBox(width: 4.w),
                              Text("Net Balance",
                                  style: appStyle(11, kDark, FontWeight.bold)),
                            ],
                          ),
                          SizedBox(height: 4.h),
                          Text(
                            netBalance == 0
                                ? "\$0.00"
                                : "${netBalance > 0 ? '+' : '-'}\$${netBalance.abs().toStringAsFixed(2)}",
                            style: appStyle(
                              14,
                              netBalance >= 0
                                  ? Colors.green.shade800
                                  : kPrimary,
                              FontWeight.bold,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),

              // 2. Web-Parity Search, Company / Vehicle Type / Vehicle / Date Filters & Export Bar
              Container(
                margin: EdgeInsets.fromLTRB(14.w, 0, 14.w, 8.h),
                padding: EdgeInsets.all(10.w),
                decoration: BoxDecoration(
                  color: Colors.white,
                  borderRadius: BorderRadius.circular(14.r),
                  border: Border.all(color: kGrayLight.withValues(alpha: 0.45)),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    // Inline Search Field + Quick Export Actions
                    Row(
                      children: [
                        Expanded(
                          child: SizedBox(
                            height: 38.h,
                            child: TextField(
                              controller: _searchController,
                              onChanged: (_) => setState(() {}),
                              style: appStyle(12.5, kDark, FontWeight.w500),
                              decoration: InputDecoration(
                                hintText:
                                    "Search expense, vehicle, team, notes...",
                                hintStyle:
                                    appStyle(11.5, kGray, FontWeight.normal),
                                filled: true,
                                fillColor: kLightWhite,
                                prefixIcon: Icon(Icons.search_rounded,
                                    color: kGray, size: 18.sp),
                                suffixIcon:
                                    _searchController.text.trim().isNotEmpty
                                        ? IconButton(
                                            icon: Icon(Icons.close_rounded,
                                                color: kGray, size: 16.sp),
                                            onPressed: () {
                                              _searchController.clear();
                                              setState(() {});
                                            },
                                          )
                                        : null,
                                contentPadding: EdgeInsets.symmetric(
                                    horizontal: 10.w, vertical: 6.h),
                                border: OutlineInputBorder(
                                  borderRadius: BorderRadius.circular(10.r),
                                  borderSide: BorderSide(
                                      color: kGrayLight.withValues(alpha: 0.6)),
                                ),
                                enabledBorder: OutlineInputBorder(
                                  borderRadius: BorderRadius.circular(10.r),
                                  borderSide: BorderSide(
                                      color: kGrayLight.withValues(alpha: 0.6)),
                                ),
                                focusedBorder: OutlineInputBorder(
                                  borderRadius: BorderRadius.circular(10.r),
                                  borderSide: const BorderSide(
                                      color: kPrimary, width: 1.2),
                                ),
                              ),
                            ),
                          ),
                        ),
                        SizedBox(width: 6.w),
                        // Filtered Export PDF Button
                        Tooltip(
                          message: "Export Filtered PDF",
                          child: InkWell(
                            onTap: () => _exportToPdf(filteredExpenses),
                            borderRadius: BorderRadius.circular(10.r),
                            child: Container(
                              height: 38.h,
                              padding: EdgeInsets.symmetric(horizontal: 9.w),
                              decoration: BoxDecoration(
                                color: Colors.red.shade50,
                                borderRadius: BorderRadius.circular(10.r),
                                border: Border.all(color: Colors.red.shade200),
                              ),
                              child: Row(
                                children: [
                                  Icon(Icons.picture_as_pdf_rounded,
                                      size: 16.sp, color: kRed),
                                  SizedBox(width: 3.w),
                                  Text("PDF",
                                      style: appStyle(
                                          11, kRed, FontWeight.w700)),
                                ],
                              ),
                            ),
                          ),
                        ),
                        SizedBox(width: 5.w),
                        // Filtered Export Excel Button
                        Tooltip(
                          message: "Export Filtered Excel",
                          child: InkWell(
                            onTap: () => _exportToExcel(filteredExpenses),
                            borderRadius: BorderRadius.circular(10.r),
                            child: Container(
                              height: 38.h,
                              padding: EdgeInsets.symmetric(horizontal: 9.w),
                              decoration: BoxDecoration(
                                color: Colors.green.shade50,
                                borderRadius: BorderRadius.circular(10.r),
                                border:
                                    Border.all(color: Colors.green.shade200),
                              ),
                              child: Row(
                                children: [
                                  Icon(Icons.table_chart_rounded,
                                      size: 16.sp,
                                      color: Colors.green.shade700),
                                  SizedBox(width: 3.w),
                                  Text("Excel",
                                      style: appStyle(11, Colors.green.shade700,
                                          FontWeight.w700)),
                                ],
                              ),
                            ),
                          ),
                        ),
                      ],
                    ),
                    SizedBox(height: 8.h),

                    // Horizontally Scrollable Filter Chips & Dropdowns
                    SingleChildScrollView(
                      scrollDirection: Axis.horizontal,
                      child: Row(
                        children: [
                          // Type Filter Chips
                          ...["All", "Credit", "Debit"].map((type) {
                            final isSelected = _selectedTypeFilter == type;
                            return Padding(
                              padding: EdgeInsets.only(right: 6.w),
                              child: ChoiceChip(
                                visualDensity: VisualDensity.compact,
                                materialTapTargetSize:
                                    MaterialTapTargetSize.shrinkWrap,
                                label: Text(
                                  type == "Credit"
                                      ? "Cash In"
                                      : (type == "Debit" ? "Cash Out" : "All"),
                                  style: appStyle(
                                    11,
                                    isSelected ? Colors.white : kDark,
                                    isSelected
                                        ? FontWeight.bold
                                        : FontWeight.w500,
                                  ),
                                ),
                                selected: isSelected,
                                selectedColor: type == "Credit"
                                    ? Colors.green
                                    : (type == "Debit" ? kPrimary : kDark),
                                backgroundColor: kLightWhite,
                                padding: EdgeInsets.symmetric(horizontal: 4.w),
                                onSelected: (selected) {
                                  if (selected) {
                                    setState(
                                        () => _selectedTypeFilter = type);
                                  }
                                },
                                shape: RoundedRectangleBorder(
                                  borderRadius: BorderRadius.circular(16.r),
                                  side: BorderSide(
                                    color: isSelected
                                        ? Colors.transparent
                                        : kGrayLight.withValues(alpha: 0.6),
                                    width: 0.8,
                                  ),
                                ),
                              ),
                            );
                          }),

                          // Company Filter Dropdown
                          _buildFilterDropdown(
                            value: availableCompanies
                                    .contains(_selectedCompanyFilter)
                                ? _selectedCompanyFilter
                                : "All",
                            defaultLabel: "All Companies",
                            icon: Icons.business_rounded,
                            items: [
                              const DropdownMenuItem(
                                value: "All",
                                child: Text("All Companies"),
                              ),
                              ...availableCompanies.map(
                                (c) => DropdownMenuItem(
                                  value: c,
                                  child: Text(c),
                                ),
                              ),
                            ],
                            onChanged: (val) =>
                                _onCompanyFilterChanged(val ?? "All"),
                          ),
                          SizedBox(width: 6.w),

                          // Vehicle Make Filter Dropdown
                          _buildFilterDropdown(
                            value: availableVehicleMakes
                                    .contains(_selectedVehicleMakeFilter)
                                ? _selectedVehicleMakeFilter
                                : "All",
                            defaultLabel: "All Makes",
                            icon: Icons.directions_car_filled_rounded,
                            items: [
                              const DropdownMenuItem(
                                value: "All",
                                child: Text("All Vehicle Makes"),
                              ),
                              ...availableVehicleMakes.map(
                                (m) => DropdownMenuItem(
                                  value: m,
                                  child: Text(m),
                                ),
                              ),
                            ],
                            onChanged: (val) =>
                                _onVehicleMakeFilterChanged(val ?? "All"),
                          ),
                          SizedBox(width: 6.w),

                          // Vehicle Type Filter Dropdown (Truck / Trailer)
                          _buildFilterDropdown(
                            value: _selectedVehicleTypeFilter,
                            defaultLabel: "All Types",
                            icon: Icons.category_rounded,
                            items: const [
                              DropdownMenuItem(
                                  value: "All", child: Text("All Types")),
                              DropdownMenuItem(
                                  value: "Truck", child: Text("Truck")),
                              DropdownMenuItem(
                                  value: "Trailer", child: Text("Trailer")),
                            ],
                            onChanged: (val) =>
                                _onVehicleTypeFilterChanged(val ?? "All"),
                          ),
                          SizedBox(width: 6.w),

                          // Vehicle Filter Dropdown
                          _buildFilterDropdown(
                            value: availableVehicles.any((v) =>
                                    v['vehicleNumber'] ==
                                    _selectedVehicleFilter)
                                ? _selectedVehicleFilter
                                : "All",
                            defaultLabel: "All Vehicles",
                            icon: Icons.local_shipping_outlined,
                            items: [
                              const DropdownMenuItem(
                                value: "All",
                                child: Text("All Vehicles"),
                              ),
                              ...availableVehicles.map((v) {
                                final vNum = v['vehicleNumber'].toString();
                                final vType =
                                    (v['vehicleType'] ?? 'Truck').toString();
                                return DropdownMenuItem(
                                  value: vNum,
                                  child: Text("$vNum ($vType)"),
                                );
                              }),
                            ],
                            onChanged: (val) => setState(
                                () => _selectedVehicleFilter = val ?? "All"),
                          ),
                          SizedBox(width: 6.w),

                          // Date Range Picker Button
                          InkWell(
                            onTap: _pickDateRange,
                            borderRadius: BorderRadius.circular(10.r),
                            child: Container(
                              height: 32.h,
                              padding: EdgeInsets.symmetric(horizontal: 10.w),
                              decoration: BoxDecoration(
                                color: _selectedDateRange != null
                                    ? kPrimary.withValues(alpha: 0.1)
                                    : kLightWhite,
                                borderRadius: BorderRadius.circular(10.r),
                                border: Border.all(
                                  color: _selectedDateRange != null
                                      ? kPrimary
                                      : kGrayLight.withValues(alpha: 0.6),
                                ),
                              ),
                              child: Row(
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  Icon(Icons.calendar_month_rounded,
                                      size: 14.sp,
                                      color: _selectedDateRange != null
                                          ? kPrimary
                                          : kDarkGray),
                                  SizedBox(width: 5.w),
                                  Text(
                                    _selectedDateRange != null
                                        ? "${DateFormat('MM/dd/yy').format(_selectedDateRange!.start)} - ${DateFormat('MM/dd/yy').format(_selectedDateRange!.end)}"
                                        : "Date Range",
                                    style: appStyle(
                                      11,
                                      _selectedDateRange != null
                                          ? kPrimary
                                          : kDarkGray,
                                      _selectedDateRange != null
                                          ? FontWeight.w700
                                          : FontWeight.w500,
                                    ),
                                  ),
                                  if (_selectedDateRange != null) ...[
                                    SizedBox(width: 4.w),
                                    GestureDetector(
                                      onTap: () => setState(
                                          () => _selectedDateRange = null),
                                      child: Icon(Icons.close,
                                          size: 14.sp, color: kPrimary),
                                    ),
                                  ],
                                ],
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),

              SizedBox(height: 6.h),

              // 3. Transactions List
              Expanded(
                child: filteredExpenses.isEmpty
                    ? Center(
                        child: Column(
                          mainAxisAlignment: MainAxisAlignment.center,
                          children: [
                            Icon(Icons.receipt_long_rounded,
                                size: 48.sp, color: kGrayLight),
                            SizedBox(height: 10.h),
                            Text("No expense records found",
                                style: appStyle(14, kGray, FontWeight.bold)),
                            SizedBox(height: 4.h),
                            Text(
                                _canAdd
                                    ? "Tap '+ Add Expense' to record a transaction"
                                    : "No expense records to display",
                                style: appStyle(
                                    12, kGrayLight, FontWeight.normal)),
                          ],
                        ),
                      )
                    : ListView.separated(
                        padding: EdgeInsets.fromLTRB(14.w, 4.h, 14.w, 80.h),
                        itemCount: filteredExpenses.length,
                        separatorBuilder: (_, __) => SizedBox(height: 10.h),
                        itemBuilder: (context, index) {
                          final item = filteredExpenses[index];
                          final isCredit = item.type == 'Credit';

                          return Container(
                            decoration: BoxDecoration(
                              color: Colors.white,
                              borderRadius: BorderRadius.circular(14.r),
                              border: Border.all(
                                  color: kGrayLight.withOpacity(0.35)),
                              boxShadow: [
                                BoxShadow(
                                  color: Colors.black.withOpacity(0.02),
                                  blurRadius: 6,
                                  offset: const Offset(0, 2),
                                ),
                              ],
                            ),
                            child: InkWell(
                              onTap: _canEdit
                                  ? () =>
                                      _openAddExpenseModal(expenseToEdit: item)
                                  : null,
                              borderRadius: BorderRadius.circular(14.r),
                              child: Padding(
                                padding: EdgeInsets.all(12.w),
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    // Row 1: Date & Type Badge + Amount
                                    Row(
                                      mainAxisAlignment:
                                          MainAxisAlignment.spaceBetween,
                                      crossAxisAlignment:
                                          CrossAxisAlignment.start,
                                      children: [
                                        Row(
                                          children: [
                                            // Date tag
                                            Container(
                                              padding: EdgeInsets.symmetric(
                                                  horizontal: 8.w,
                                                  vertical: 3.h),
                                              decoration: BoxDecoration(
                                                color: kOffWhite,
                                                borderRadius:
                                                    BorderRadius.circular(6.r),
                                              ),
                                              child: Text(
                                                item.formattedDisplayDate,
                                                style: appStyle(
                                                    10, kDark, FontWeight.w500),
                                              ),
                                            ),
                                            SizedBox(width: 6.w),
                                            // Type tag
                                            Container(
                                              padding: EdgeInsets.symmetric(
                                                  horizontal: 6.w,
                                                  vertical: 2.5.h),
                                              decoration: BoxDecoration(
                                                color: isCredit
                                                    ? Colors.green
                                                        .withOpacity(0.1)
                                                    : kPrimary.withOpacity(0.1),
                                                borderRadius:
                                                    BorderRadius.circular(6.r),
                                              ),
                                              child: Text(
                                                isCredit
                                                    ? "Credit (Cash In)"
                                                    : "Debit (Cash Out)",
                                                style: appStyle(
                                                    9,
                                                    isCredit
                                                        ? Colors.green.shade700
                                                        : kPrimary,
                                                    FontWeight.bold),
                                              ),
                                            ),
                                          ],
                                        ),

                                        // Amount
                                        Text(
                                          "${isCredit ? '+' : '-'}\$${item.amount.toStringAsFixed(2)}",
                                          style: appStyle(
                                            15,
                                            isCredit
                                                ? Colors.green.shade700
                                                : kPrimary,
                                            FontWeight.bold,
                                          ),
                                        ),
                                      ],
                                    ),

                                    SizedBox(height: 8.h),

                                    // Row 2: Service Name & Actions
                                    Row(
                                      children: [
                                        Expanded(
                                          child: Row(
                                            children: [
                                              Flexible(
                                                child: Text(
                                                  item.serviceName,
                                                  style: appStyle(14, kDark,
                                                      FontWeight.bold),
                                                  overflow:
                                                      TextOverflow.ellipsis,
                                                ),
                                              ),
                                              if (item.isCustomService) ...[
                                                SizedBox(width: 6.w),
                                                Container(
                                                  padding: EdgeInsets.symmetric(
                                                      horizontal: 5.w,
                                                      vertical: 1.h),
                                                  decoration: BoxDecoration(
                                                    color: Colors.amber
                                                        .withOpacity(0.15),
                                                    borderRadius:
                                                        BorderRadius.circular(
                                                            4.r),
                                                    border: Border.all(
                                                        color: Colors
                                                            .amber.shade400,
                                                        width: 0.5),
                                                  ),
                                                  child: Text("Custom",
                                                      style: appStyle(
                                                          8,
                                                          Colors.amber.shade900,
                                                          FontWeight.bold)),
                                                ),
                                              ],
                                            ],
                                          ),
                                        ),

                                        // Edit & Delete actions
                                        if (_canEdit)
                                          PopupMenuButton<String>(
                                            padding: EdgeInsets.zero,
                                            constraints: const BoxConstraints(),
                                            icon: Icon(Icons.more_horiz_rounded,
                                                color: kGray, size: 18.sp),
                                            onSelected: (action) {
                                              if (action == 'edit') {
                                                _openAddExpenseModal(
                                                    expenseToEdit: item);
                                              } else if (action == 'delete') {
                                                _deleteExpense(item);
                                              }
                                            },
                                            itemBuilder: (context) => [
                                              PopupMenuItem(
                                                value: 'edit',
                                                child: Row(
                                                  children: [
                                                    Icon(Icons.edit_outlined,
                                                        size: 16.sp,
                                                        color: kPrimary),
                                                    SizedBox(width: 6.w),
                                                    Text("Edit",
                                                        style: appStyle(
                                                            12,
                                                            kDark,
                                                            FontWeight.normal)),
                                                  ],
                                                ),
                                              ),
                                              PopupMenuItem(
                                                value: 'delete',
                                                child: Row(
                                                  children: [
                                                    Icon(
                                                        Icons
                                                            .delete_outline_rounded,
                                                        size: 16.sp,
                                                        color: kRed),
                                                    SizedBox(width: 6.w),
                                                    Text("Delete",
                                                        style: appStyle(
                                                            12,
                                                            kRed,
                                                            FontWeight.normal)),
                                                  ],
                                                ),
                                              ),
                                            ],
                                          ),
                                      ],
                                    ),

                                    // Row 3: Team, Vehicle & Company Chips
                                    if (item.teamMemberName.isNotEmpty ||
                                        item.vehicleNumber.isNotEmpty ||
                                        item.companyName.isNotEmpty) ...[
                                      SizedBox(height: 6.h),
                                      Wrap(
                                        spacing: 6.w,
                                        runSpacing: 4.h,
                                        children: [
                                          // Assigned Team Member Badge
                                          if (item.teamMemberName.isNotEmpty)
                                            Container(
                                              padding: EdgeInsets.symmetric(
                                                  horizontal: 7.w,
                                                  vertical: 2.5.h),
                                              decoration: BoxDecoration(
                                                color: Colors.green
                                                    .withOpacity(0.08),
                                                borderRadius:
                                                    BorderRadius.circular(6.r),
                                                border: Border.all(
                                                    color: Colors.green
                                                        .withOpacity(0.3),
                                                    width: 0.6),
                                              ),
                                              child: Row(
                                                mainAxisSize: MainAxisSize.min,
                                                children: [
                                                  Icon(Icons.person_rounded,
                                                      size: 11.sp,
                                                      color: Colors
                                                          .green.shade700),
                                                  SizedBox(width: 3.w),
                                                  Text(
                                                    "${item.teamMemberName}${item.teamMemberRole.isNotEmpty ? ' (${item.teamMemberRole})' : ''}",
                                                    style: appStyle(
                                                        10,
                                                        Colors.green.shade800,
                                                        FontWeight.bold),
                                                  ),
                                                ],
                                              ),
                                            ),

                                          // Vehicle Chip
                                          if (item.vehicleNumber.isNotEmpty)
                                            Container(
                                              padding: EdgeInsets.symmetric(
                                                  horizontal: 6.w,
                                                  vertical: 2.5.h),
                                              decoration: BoxDecoration(
                                                color: Colors.blue
                                                    .withOpacity(0.08),
                                                borderRadius:
                                                    BorderRadius.circular(6.r),
                                                border: Border.all(
                                                    color: Colors.blue
                                                        .withOpacity(0.3),
                                                    width: 0.6),
                                              ),
                                              child: Row(
                                                mainAxisSize: MainAxisSize.min,
                                                children: [
                                                  Icon(
                                                      Icons
                                                          .directions_car_rounded,
                                                      size: 11.sp,
                                                      color:
                                                          Colors.blue.shade700),
                                                  SizedBox(width: 3.w),
                                                  Text(item.vehicleNumber,
                                                      style: appStyle(
                                                          10,
                                                          Colors.blue.shade800,
                                                          FontWeight.w500)),
                                                ],
                                              ),
                                            ),

                                          // Company Chip
                                          if (item.companyName.isNotEmpty)
                                            Container(
                                              padding: EdgeInsets.symmetric(
                                                  horizontal: 6.w,
                                                  vertical: 2.5.h),
                                              decoration: BoxDecoration(
                                                color: Colors.purple
                                                    .withOpacity(0.08),
                                                borderRadius:
                                                    BorderRadius.circular(6.r),
                                                border: Border.all(
                                                    color: Colors.purple
                                                        .withOpacity(0.3),
                                                    width: 0.6),
                                              ),
                                              child: Row(
                                                mainAxisSize: MainAxisSize.min,
                                                children: [
                                                  Icon(Icons.business_rounded,
                                                      size: 11.sp,
                                                      color: Colors
                                                          .purple.shade700),
                                                  SizedBox(width: 3.w),
                                                  Text(item.companyName,
                                                      style: appStyle(
                                                          10,
                                                          Colors
                                                              .purple.shade800,
                                                          FontWeight.w500)),
                                                ],
                                              ),
                                            ),
                                        ],
                                      ),
                                    ],

                                    // Row 4: Description / Notes
                                    if (item.description.isNotEmpty) ...[
                                      SizedBox(height: 6.h),
                                      Text(
                                        item.description,
                                        style: appStyle(
                                            11, kGray, FontWeight.normal),
                                        maxLines: 2,
                                        overflow: TextOverflow.ellipsis,
                                      ),
                                    ],
                                  ],
                                ),
                              ),
                            ),
                          );
                        },
                      ),
              ),
            ],
          );
        },
      ),
    );
  }

  Widget _buildFilterDropdown({
    required String value,
    required String defaultLabel,
    required IconData icon,
    required List<DropdownMenuItem<String>> items,
    required ValueChanged<String?> onChanged,
  }) {
    final bool isActive = value != "All";
    return Container(
      height: 32.h,
      padding: EdgeInsets.symmetric(horizontal: 8.w),
      decoration: BoxDecoration(
        color: isActive ? kPrimary.withValues(alpha: 0.1) : kLightWhite,
        borderRadius: BorderRadius.circular(10.r),
        border: Border.all(
          color: isActive ? kPrimary : kGrayLight.withValues(alpha: 0.6),
        ),
      ),
      child: DropdownButtonHideUnderline(
        child: DropdownButton<String>(
          value: value,
          isDense: true,
          icon: Icon(
            Icons.keyboard_arrow_down_rounded,
            size: 16.sp,
            color: isActive ? kPrimary : kDarkGray,
          ),
          style: appStyle(
            11,
            isActive ? kPrimary : kDarkGray,
            isActive ? FontWeight.w700 : FontWeight.w500,
          ),
          dropdownColor: Colors.white,
          borderRadius: BorderRadius.circular(10.r),
          onChanged: onChanged,
          items: items.map((item) {
            return DropdownMenuItem<String>(
              value: item.value,
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Icon(
                    icon,
                    size: 13.sp,
                    color: item.value == value && isActive
                        ? kPrimary
                        : kGray,
                  ),
                  SizedBox(width: 4.w),
                  ConstrainedBox(
                    constraints: BoxConstraints(maxWidth: 140.w),
                    child: DefaultTextStyle.merge(
                      overflow: TextOverflow.ellipsis,
                      maxLines: 1,
                      child: item.child,
                    ),
                  ),
                ],
              ),
            );
          }).toList(),
        ),
      ),
    );
  }
}
