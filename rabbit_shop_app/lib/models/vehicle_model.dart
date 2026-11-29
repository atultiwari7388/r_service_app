import 'package:cloud_firestore/cloud_firestore.dart';

class VehicleModel {
  final String id;
  final String vehicleNumber;
  final String vehicleType;
  final String companyName;
  final String? mycomId;
  final String engineName;
  final String vin;
  final String licensePlate;
  final String year;
  final String currentReading;
  final bool active;
  final String? assignedTo;
  final String? assignedMemberName;
  final DateTime? assignedAt;
  final DateTime? createdAt;
  final DateTime? updatedAt;

  VehicleModel({
    required this.id,
    required this.vehicleNumber,
    required this.vehicleType,
    this.companyName = '',
    this.mycomId,
    this.engineName = '',
    this.vin = '',
    this.licensePlate = '',
    this.year = '',
    this.currentReading = '',
    this.active = true,
    this.assignedTo,
    this.assignedMemberName,
    this.assignedAt,
    this.createdAt,
    this.updatedAt,
  });

  Map<String, dynamic> toMap() {
    return {
      'vehicleNumber': vehicleNumber,
      'vehicleType': vehicleType,
      'companyName': companyName,
      'mycomId': mycomId,
      'myCompany': companyName,
      'engineName': engineName,
      'vin': vin,
      'licensePlate': licensePlate,
      'year': year,
      'currentReading': currentReading,
      'currentMiles': currentReading,
      'active': active,
      'assignedTo': assignedTo,
      'assignedMemberName': assignedMemberName,
      'assigned_at': assignedAt != null ? Timestamp.fromDate(assignedAt!) : null,
      'updatedAt': FieldValue.serverTimestamp(),
    };
  }

  factory VehicleModel.fromFirestore(DocumentSnapshot doc) {
    final map = (doc.data() as Map<String, dynamic>?) ?? {};
    return VehicleModel(
      id: doc.id,
      vehicleNumber: map['vehicleNumber'] ?? '',
      vehicleType: map['vehicleType'] ?? 'Truck',
      companyName: map['companyName'] ?? map['myCompany'] ?? '',
      mycomId: map['mycomId'],
      engineName: map['engineName'] ?? '',
      vin: map['vin'] ?? '',
      licensePlate: map['licensePlate'] ?? '',
      year: map['year']?.toString() ?? '',
      currentReading: map['currentReading'] ?? map['currentMiles'] ?? '',
      active: map['active'] != false,
      assignedTo: map['assignedTo'],
      assignedMemberName: map['assignedMemberName'],
      assignedAt: map['assigned_at'] is Timestamp
          ? (map['assigned_at'] as Timestamp).toDate()
          : null,
      createdAt: map['createdAt'] is Timestamp
          ? (map['createdAt'] as Timestamp).toDate()
          : null,
      updatedAt: map['updatedAt'] is Timestamp
          ? (map['updatedAt'] as Timestamp).toDate()
          : null,
    );
  }
}
