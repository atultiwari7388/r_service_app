import 'package:cloud_firestore/cloud_firestore.dart';

class SubscriptionPlanModel {
  final String id;
  final String name;
  final String type;
  final String description;
  final String duration;
  final double price;
  final double? discountPrice;
  final String currency;
  final bool isActive;
  final bool isPopular;
  final bool isFree;
  final List<String> features;
  final String? checkoutUrl;
  final String? paymentLink;

  SubscriptionPlanModel({
    required this.id,
    required this.name,
    this.type = 'treno_mechanic',
    this.description = '',
    this.duration = 'Monthly',
    required this.price,
    this.discountPrice,
    this.currency = 'USD',
    this.isActive = true,
    this.isPopular = false,
    this.isFree = false,
    this.features = const [],
    this.checkoutUrl,
    this.paymentLink,
  });

  factory SubscriptionPlanModel.fromFirestore(DocumentSnapshot doc) {
    final data = (doc.data() as Map<String, dynamic>?) ?? {};

    double parseDouble(dynamic val) {
      if (val is num) return val.toDouble();
      if (val is String) return double.tryParse(val) ?? 0.0;
      return 0.0;
    }

    List<String> parseList(dynamic val) {
      if (val is List) return val.map((e) => e.toString()).toList();
      return [];
    }

    final price = parseDouble(data['price']);
    final discount = data['discountPrice'] != null
        ? parseDouble(data['discountPrice'])
        : null;

    return SubscriptionPlanModel(
      id: doc.id,
      name: data['name'] ?? 'Workshop Plan',
      type: data['type'] ?? 'treno_mechanic',
      description: data['description'] ?? '',
      duration: data['duration'] ?? 'Monthly',
      price: price,
      discountPrice: discount,
      currency: data['currency'] ?? 'USD',
      isActive: data['isActive'] ?? true,
      isPopular: data['isPopular'] ?? false,
      isFree: data['isFree'] ?? false,
      features: parseList(data['features']),
      checkoutUrl: data['checkoutUrl'] ?? data['paymentLink'] ?? data['url'],
      paymentLink: data['paymentLink'] ?? data['checkoutUrl'],
    );
  }
}
