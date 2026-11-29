import 'package:cloud_firestore/cloud_firestore.dart';

class TeamMemberModel {
  final String uid;
  final String userName;
  final String email;
  final String cellPhone;
  final String city;
  final String state;
  final String address;
  final double perHCharge;
  final bool allowDirectJobAcceptance;
  final List<String> selectedServices;
  final List<String> assignedVehicles;
  final bool active;
  final bool isEnabled;
  final double rating;
  final int totalCompletedJobs;
  final DateTime? createdAt;

  TeamMemberModel({
    required this.uid,
    required this.userName,
    required this.email,
    this.cellPhone = '',
    this.city = '',
    this.state = '',
    this.address = '',
    this.perHCharge = 0.0,
    this.allowDirectJobAcceptance = false,
    this.selectedServices = const [],
    this.assignedVehicles = const [],
    this.active = true,
    this.isEnabled = true,
    this.rating = 5.0,
    this.totalCompletedJobs = 0,
    this.createdAt,
  });

  factory TeamMemberModel.fromFirestore(DocumentSnapshot doc) {
    final data = (doc.data() as Map<String, dynamic>?) ?? {};

    List<String> parseList(dynamic val) {
      if (val is List) {
        return val.map((e) => e.toString()).toList();
      }
      return [];
    }

    double parseDouble(dynamic val) {
      if (val is num) return val.toDouble();
      if (val is String) return double.tryParse(val) ?? 0.0;
      return 0.0;
    }

    int parseInt(dynamic val) {
      if (val is num) return val.toInt();
      if (val is String) return int.tryParse(val) ?? 0;
      return 0;
    }

    return TeamMemberModel(
      uid: doc.id,
      userName: data['userName'] ?? data['name'] ?? 'Technician',
      email: data['email'] ?? '',
      cellPhone: data['cellPhone'] ?? data['phone'] ?? '',
      city: data['city'] ?? '',
      state: data['state'] ?? '',
      address: data['address'] ?? '',
      perHCharge: parseDouble(data['perHCharge']),
      allowDirectJobAcceptance: data['allowDirectJobAcceptance'] == true,
      selectedServices: parseList(data['selected_services'] ?? data['selectedServices']),
      assignedVehicles: parseList(data['assignedVehicles'] ?? data['selectedVehicles']),
      active: data['active'] != false,
      isEnabled: data['isEnabled'] != false,
      rating: parseDouble(data['rating']),
      totalCompletedJobs: parseInt(data['totalCompletedJobs']),
      createdAt: data['created_at'] is Timestamp
          ? (data['created_at'] as Timestamp).toDate()
          : null,
    );
  }
}
