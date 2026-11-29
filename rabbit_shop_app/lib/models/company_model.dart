import 'package:cloud_firestore/cloud_firestore.dart';

class CompanyModel {
  final String id;
  final String companyName;
  final String dot;
  final String mc;
  final String nsc;
  final String cvor;
  final String nir;
  final String cbsa;
  final String rfc;
  final String ftp;
  final String voln;
  final String abn;
  final String hva;
  final String address;
  final String city;
  final String state;
  final String country;
  final String postalCode;
  final bool isDefault;
  final bool isActive;
  final DateTime? createdAt;
  final DateTime? updatedAt;

  CompanyModel({
    required this.id,
    required this.companyName,
    this.dot = '',
    this.mc = '',
    this.nsc = '',
    this.cvor = '',
    this.nir = '',
    this.cbsa = '',
    this.rfc = '',
    this.ftp = '',
    this.voln = '',
    this.abn = '',
    this.hva = '',
    this.address = '',
    this.city = '',
    this.state = '',
    this.country = 'United States',
    this.postalCode = '',
    this.isDefault = false,
    this.isActive = true,
    this.createdAt,
    this.updatedAt,
  });

  Map<String, dynamic> toMap() {
    return {
      'companyName': companyName,
      'dot': dot,
      'mc': mc,
      'nsc': nsc,
      'cvor': cvor,
      'nir': nir,
      'cbsa': cbsa,
      'rfc': rfc,
      'ftp': ftp,
      'voln': voln,
      'abn': abn,
      'hva': hva,
      'address': address,
      'city': city,
      'state': state,
      'country': country,
      'postalCode': postalCode,
      'isDefault': isDefault,
      'isActive': isActive,
      'updated_at': FieldValue.serverTimestamp(),
    };
  }

  factory CompanyModel.fromFirestore(DocumentSnapshot doc) {
    final map = (doc.data() as Map<String, dynamic>?) ?? {};
    return CompanyModel(
      id: doc.id,
      companyName: map['companyName'] ?? 'Unnamed Company',
      dot: map['dot'] ?? '',
      mc: map['mc'] ?? '',
      nsc: map['nsc'] ?? '',
      cvor: map['cvor'] ?? '',
      nir: map['nir'] ?? '',
      cbsa: map['cbsa'] ?? '',
      rfc: map['rfc'] ?? '',
      ftp: map['ftp'] ?? '',
      voln: map['voln'] ?? '',
      abn: map['abn'] ?? '',
      hva: map['hva'] ?? '',
      address: map['address'] ?? '',
      city: map['city'] ?? '',
      state: map['state'] ?? '',
      country: map['country'] ?? 'United States',
      postalCode: map['postalCode'] ?? '',
      isDefault: map['isDefault'] == true,
      isActive: map['isActive'] != false,
      createdAt: map['created_at'] is Timestamp
          ? (map['created_at'] as Timestamp).toDate()
          : null,
      updatedAt: map['updated_at'] is Timestamp
          ? (map['updated_at'] as Timestamp).toDate()
          : null,
    );
  }
}
