import 'package:cloud_firestore/cloud_firestore.dart';

/// Supported billing intervals for Owner/Driver fleet subscriptions.
enum SubscriptionBillingPeriod {
  monthly,
  yearly,
}

extension SubscriptionBillingPeriodExt on SubscriptionBillingPeriod {
  String get key => this == SubscriptionBillingPeriod.yearly ? 'yearly' : 'monthly';

  String get intervalTitle =>
      this == SubscriptionBillingPeriod.yearly ? 'Yearly' : 'Monthly';

  String get shortSuffix =>
      this == SubscriptionBillingPeriod.yearly ? '/year' : '/month';
}

/// Country-specific override rates for a vehicle slab (matches Web `CountryPackageRate`).
class CountryPackageRate {
  final String currency;
  final String symbol;
  final double truckMonthlyRate;
  final double? truckMonthlyDiscount;
  final double truckYearlyRate;
  final double? truckYearlyDiscount;
  final double trailerMonthlyRate;
  final double? trailerMonthlyDiscount;
  final double trailerYearlyRate;
  final double? trailerYearlyDiscount;

  // Legacy fields kept for fallback compatibility if old documents exist.
  final double monthlyPrice;
  final double yearlyPrice;

  const CountryPackageRate({
    this.currency = '',
    this.symbol = '',
    this.truckMonthlyRate = 0,
    this.truckMonthlyDiscount,
    this.truckYearlyRate = 0,
    this.truckYearlyDiscount,
    this.trailerMonthlyRate = 0,
    this.trailerMonthlyDiscount,
    this.trailerYearlyRate = 0,
    this.trailerYearlyDiscount,
    this.monthlyPrice = 0,
    this.yearlyPrice = 0,
  });

  factory CountryPackageRate.fromMap(Map<String, dynamic> map) {
    return CountryPackageRate(
      currency: (map['currency'] ?? '').toString().toUpperCase(),
      symbol: (map['symbol'] ?? '').toString(),
      truckMonthlyRate: _toDouble(map['truckMonthlyRate']),
      truckMonthlyDiscount: _toDoubleNullable(map['truckMonthlyDiscount']),
      truckYearlyRate: _toDouble(map['truckYearlyRate']),
      truckYearlyDiscount: _toDoubleNullable(map['truckYearlyDiscount']),
      trailerMonthlyRate: _toDouble(map['trailerMonthlyRate']),
      trailerMonthlyDiscount: _toDoubleNullable(map['trailerMonthlyDiscount']),
      trailerYearlyRate: _toDouble(map['trailerYearlyRate']),
      trailerYearlyDiscount: _toDoubleNullable(map['trailerYearlyDiscount']),
      monthlyPrice: _toDouble(map['monthlyPrice']),
      yearlyPrice: _toDouble(map['yearlyPrice']),
    );
  }

  Map<String, dynamic> toMap() => {
        if (currency.isNotEmpty) 'currency': currency,
        if (symbol.isNotEmpty) 'symbol': symbol,
        'truckMonthlyRate': truckMonthlyRate,
        if (truckMonthlyDiscount != null)
          'truckMonthlyDiscount': truckMonthlyDiscount,
        'truckYearlyRate': truckYearlyRate,
        if (truckYearlyDiscount != null)
          'truckYearlyDiscount': truckYearlyDiscount,
        'trailerMonthlyRate': trailerMonthlyRate,
        if (trailerMonthlyDiscount != null)
          'trailerMonthlyDiscount': trailerMonthlyDiscount,
        'trailerYearlyRate': trailerYearlyRate,
        if (trailerYearlyDiscount != null)
          'trailerYearlyDiscount': trailerYearlyDiscount,
        if (monthlyPrice > 0) 'monthlyPrice': monthlyPrice,
        if (yearlyPrice > 0) 'yearlyPrice': yearlyPrice,
      };
}

/// Package slab representing a unit count range (e.g. 1-1, 2-2, 3-5)
/// matching Web `PackageVehicleSlab` (`packageVehicleSlabs` in Firestore).
class PackageVehicleSlab {
  final String id;
  final String label;
  final int fromUnit;
  final int? toUnit;

  // Base USD rates per unit matching rabbit-web-app Admin schema.
  final double truckMonthlyRate;
  final double? truckMonthlyDiscount;
  final double truckYearlyRate;
  final double? truckYearlyDiscount;
  final double trailerMonthlyRate;
  final double? trailerMonthlyDiscount;
  final double trailerYearlyRate;
  final double? trailerYearlyDiscount;

  // Legacy fields kept for fallback compatibility.
  final double monthlyPrice;
  final double yearlyPrice;
  final double yearlyDiscount;
  final bool isCustomRequest;
  final Map<String, CountryPackageRate> countryRates;

  const PackageVehicleSlab({
    required this.id,
    this.label = '',
    required this.fromUnit,
    this.toUnit,
    this.truckMonthlyRate = 0,
    this.truckMonthlyDiscount,
    this.truckYearlyRate = 0,
    this.truckYearlyDiscount,
    this.trailerMonthlyRate = 0,
    this.trailerMonthlyDiscount,
    this.trailerYearlyRate = 0,
    this.trailerYearlyDiscount,
    this.monthlyPrice = 0,
    this.yearlyPrice = 0,
    this.yearlyDiscount = 0,
    this.isCustomRequest = false,
    this.countryRates = const {},
  });

  int get minVehicles => fromUnit;
  int? get maxVehicles => toUnit;

  String get displayRangeLabel {
    if (label.trim().isNotEmpty) return label.trim();
    if (toUnit == null) return '$fromUnit+ Units';
    if (fromUnit == toUnit) {
      return '$fromUnit ${fromUnit == 1 ? 'Unit' : 'Units'}';
    }
    return '$fromUnit - $toUnit Units';
  }

  factory PackageVehicleSlab.fromMap(Map<String, dynamic> map) {
    final rawRates = map['countryRates'];
    final parsedRates = <String, CountryPackageRate>{};
    if (rawRates is Map) {
      rawRates.forEach((key, value) {
        if (value is Map) {
          parsedRates[key.toString().toUpperCase()] =
              CountryPackageRate.fromMap(Map<String, dynamic>.from(value));
        }
      });
    }

    final from = _toInt(map['fromUnit'] ?? map['minVehicles'], fallback: 1);
    final rawTo = map['toUnit'] ?? map['maxVehicles'];
    final to = rawTo != null ? _toIntNullable(rawTo) : null;
    final rawLabel = (map['label'] ?? '').toString().trim();
    final computedLabel = rawLabel.isNotEmpty
        ? rawLabel
        : (to == null
            ? '$from+ Units'
            : (from == to
                ? '$from ${from == 1 ? 'Unit' : 'Units'}'
                : '$from - $to Units'));

    return PackageVehicleSlab(
      id: (map['id'] ?? '').toString(),
      label: computedLabel,
      fromUnit: from,
      toUnit: to,
      truckMonthlyRate: _toDouble(map['truckMonthlyRate']),
      truckMonthlyDiscount: _toDoubleNullable(map['truckMonthlyDiscount']),
      truckYearlyRate: _toDouble(map['truckYearlyRate']),
      truckYearlyDiscount: _toDoubleNullable(map['truckYearlyDiscount']),
      trailerMonthlyRate: _toDouble(map['trailerMonthlyRate']),
      trailerMonthlyDiscount: _toDoubleNullable(map['trailerMonthlyDiscount']),
      trailerYearlyRate: _toDouble(map['trailerYearlyRate']),
      trailerYearlyDiscount: _toDoubleNullable(map['trailerYearlyDiscount']),
      monthlyPrice: _toDouble(map['monthlyPrice']),
      yearlyPrice: _toDouble(map['yearlyPrice']),
      yearlyDiscount: _toDouble(map['yearlyDiscount']),
      isCustomRequest: map['isCustomRequest'] == true,
      countryRates: parsedRates,
    );
  }

  Map<String, dynamic> toMap() => {
        'id': id,
        'label': label,
        'fromUnit': fromUnit,
        'toUnit': toUnit,
        'truckMonthlyRate': truckMonthlyRate,
        if (truckMonthlyDiscount != null)
          'truckMonthlyDiscount': truckMonthlyDiscount,
        'truckYearlyRate': truckYearlyRate,
        if (truckYearlyDiscount != null)
          'truckYearlyDiscount': truckYearlyDiscount,
        'trailerMonthlyRate': trailerMonthlyRate,
        if (trailerMonthlyDiscount != null)
          'trailerMonthlyDiscount': trailerMonthlyDiscount,
        'trailerYearlyRate': trailerYearlyRate,
        if (trailerYearlyDiscount != null)
          'trailerYearlyDiscount': trailerYearlyDiscount,
        'isCustomRequest': isCustomRequest,
        'countryRates':
            countryRates.map((key, value) => MapEntry(key, value.toMap())),
      };
}

/// Owner subscription plan document from Firestore (`subscriptionPlans`).
class SubscriptionPlanModel {
  final String id;
  final String name;
  final String description;
  final List<String> features;
  final bool isActive;
  final bool isPopular;
  final String type;
  final String pricingModel;
  final int? sortOrder;
  final double price;
  final List<PackageVehicleSlab> packageSlabs;
  final double monthlyPrice;
  final double yearlyPrice;
  final double vehicleUnitPrice;
  final double trailersMultiplier;
  final List<String> supportedCountries;

  const SubscriptionPlanModel({
    required this.id,
    required this.name,
    required this.description,
    required this.features,
    required this.isActive,
    this.isPopular = false,
    this.type = 'trenoops',
    this.pricingModel = 'package',
    this.sortOrder,
    this.price = 0,
    this.packageSlabs = const [],
    this.monthlyPrice = 0,
    this.yearlyPrice = 0,
    this.vehicleUnitPrice = 0,
    this.trailersMultiplier = 0.5,
    this.supportedCountries = const ['USA', 'CA', 'MX'],
  });

  factory SubscriptionPlanModel.fromFirestore(
    String id,
    Map<String, dynamic> data,
  ) {
    final rawVehicleSlabs = data['packageVehicleSlabs'];
    final rawLegacySlabs = data['packageSlabs'];
    final rawSlabs =
        (rawVehicleSlabs is List && rawVehicleSlabs.isNotEmpty)
            ? rawVehicleSlabs
            : rawLegacySlabs;
    final slabs = <PackageVehicleSlab>[];
    if (rawSlabs is List) {
      for (final item in rawSlabs) {
        if (item is Map) {
          slabs.add(PackageVehicleSlab.fromMap(Map<String, dynamic>.from(item)));
        }
      }
      slabs.sort((a, b) => a.fromUnit.compareTo(b.fromUnit));
    }

    final rawFeatures = data['features'];
    final features = <String>[];
    if (rawFeatures is List) {
      for (final item in rawFeatures) {
        final text = item?.toString().trim() ?? '';
        if (text.isNotEmpty) features.add(text);
      }
    }

    final rawCountries = data['supportedCountries'];
    final countries = <String>[];
    if (rawCountries is List) {
      for (final item in rawCountries) {
        final code = item?.toString().trim().toUpperCase() ?? '';
        if (code.isNotEmpty) countries.add(code);
      }
    }

    return SubscriptionPlanModel(
      id: id,
      name: (data['name'] ?? 'Fleet Subscription Plan').toString(),
      description: (data['description'] ?? '').toString(),
      features: features,
      isActive: data['isActive'] ?? true,
      isPopular: data['isPopular'] == true,
      type: (data['type'] ?? 'trenoops').toString(),
      pricingModel: (data['pricingModel'] ?? 'package').toString(),
      sortOrder: _toIntNullable(data['sortOrder']),
      price: _toDouble(data['price']),
      packageSlabs: slabs,
      monthlyPrice: _toDouble(data['monthlyPrice']),
      yearlyPrice: _toDouble(data['yearlyPrice']),
      vehicleUnitPrice: _toDouble(data['vehicleUnitPrice']),
      trailersMultiplier: data['trailersMultiplier'] != null
          ? _toDouble(data['trailersMultiplier'], fallback: 0.5)
          : 0.5,
      supportedCountries:
          countries.isNotEmpty ? countries : const ['USA', 'CA', 'MX'],
    );
  }
}

/// Global fallback pricing configuration stored in `appSettings/globalVehiclePricing`
/// (matches Web `GlobalVehiclePricingConfig`).
class GlobalVehiclePricing {
  final double truckPriceUSD;
  final double trailerPriceUSD;
  final Map<String, double> currencyMultipliers;

  // Legacy fields kept as safe fallbacks.
  final double baseMonthlyPerVehicle;
  final double baseYearlyPerVehicle;
  final double trailerMultiplier;
  final double yearlyDiscountPercent;

  const GlobalVehiclePricing({
    this.truckPriceUSD = 10,
    this.trailerPriceUSD = 6,
    this.currencyMultipliers = const {
      'CAD': 1.35,
      'MXN': 18.0,
      'GBP': 0.8,
      'AUD': 1.5,
    },
    this.baseMonthlyPerVehicle = 10,
    this.baseYearlyPerVehicle = 120,
    this.trailerMultiplier = 0.6,
    this.yearlyDiscountPercent = 17,
  });

  factory GlobalVehiclePricing.fromMap(Map<String, dynamic> map) {
    final rawMults = map['currencyMultipliers'];
    final parsedMults = <String, double>{
      'CAD': 1.35,
      'MXN': 18.0,
      'GBP': 0.8,
      'AUD': 1.5,
    };
    if (rawMults is Map) {
      rawMults.forEach((key, value) {
        final parsed = _toDoubleNullable(value);
        if (parsed != null && parsed > 0) {
          parsedMults[key.toString().toUpperCase()] = parsed;
        }
      });
    }

    final truckUSD = _toDoubleNullable(map['truckPriceUSD']) ??
        _toDouble(map['baseMonthlyPerVehicle'], fallback: 10);
    final trailerUSD = _toDoubleNullable(map['trailerPriceUSD']) ?? 6;

    return GlobalVehiclePricing(
      truckPriceUSD: truckUSD > 0 ? truckUSD : 10,
      trailerPriceUSD: trailerUSD > 0 ? trailerUSD : 6,
      currencyMultipliers: parsedMults,
      baseMonthlyPerVehicle:
          _toDouble(map['baseMonthlyPerVehicle'], fallback: truckUSD),
      baseYearlyPerVehicle:
          _toDouble(map['baseYearlyPerVehicle'], fallback: truckUSD * 12),
      trailerMultiplier: _toDouble(map['trailerMultiplier'], fallback: 0.6),
      yearlyDiscountPercent:
          _toDouble(map['yearlyDiscountPercent'], fallback: 17),
    );
  }

  /// Returns currency conversion multiplier from USD for a currency/country code.
  double multiplierForCurrency(String currencyCode) {
    final code = currencyCode.trim().toUpperCase();
    if (code == 'USD' || code == 'USA') return 1.0;
    if (code == 'CA') return currencyMultipliers['CAD'] ?? 1.35;
    if (code == 'MX') return currencyMultipliers['MXN'] ?? 18.0;
    if (code == 'UK' || code == 'GB') return currencyMultipliers['GBP'] ?? 0.8;
    if (code == 'AU') return currencyMultipliers['AUD'] ?? 1.5;
    return currencyMultipliers[code] ?? 1.0;
  }
}

/// Calculated package quote matching Web `calculatePackageSlabPrice` with
/// independent truck and trailer slab matching.
class PackagePriceCalculation {
  final PackageVehicleSlab? slab;
  final PackageVehicleSlab? truckSlab;
  final PackageVehicleSlab? trailerSlab;
  final double truckOriginalUnitRate;
  final double truckUnitRate;
  final double trailerOriginalUnitRate;
  final double trailerUnitRate;
  final double truckSubtotal;
  final double truckPayable;
  final double trailerSubtotal;
  final double trailerPayable;
  final bool isTruckPackageAvailable;
  final bool isTrailerPackageAvailable;
  final double unitPrice;
  final double basePrice;
  final double discountPercent;
  final double discountAmount;
  final double finalPrice;
  final bool isCustomQuoteRequired;
  final String currencyCode;
  final String currencySymbol;
  final SubscriptionBillingPeriod billingPeriod;
  final int trucksCount;
  final int trailersCount;
  final int vehiclesCount;

  const PackagePriceCalculation({
    this.slab,
    this.truckSlab,
    this.trailerSlab,
    this.truckOriginalUnitRate = 0,
    this.truckUnitRate = 0,
    this.trailerOriginalUnitRate = 0,
    this.trailerUnitRate = 0,
    this.truckSubtotal = 0,
    this.truckPayable = 0,
    this.trailerSubtotal = 0,
    this.trailerPayable = 0,
    this.isTruckPackageAvailable = true,
    this.isTrailerPackageAvailable = true,
    required this.unitPrice,
    required this.basePrice,
    required this.discountPercent,
    required this.discountAmount,
    required this.finalPrice,
    required this.isCustomQuoteRequired,
    required this.currencyCode,
    required this.currencySymbol,
    required this.billingPeriod,
    required this.trucksCount,
    required this.trailersCount,
    required this.vehiclesCount,
  });

  String get combinedSlabLabel {
    final parts = <String>[];
    if (trucksCount > 0) {
      parts.add(
        'Trucks: ${truckSlab?.displayRangeLabel ?? '$trucksCount+ (Custom)'}',
      );
    }
    if (trailersCount > 0) {
      parts.add(
        'Trailers: ${trailerSlab?.displayRangeLabel ?? '$trailersCount+ (Custom)'}',
      );
    }
    if (parts.isNotEmpty) return parts.join(' • ');
    return slab?.displayRangeLabel ?? '$vehiclesCount Vehicle(s)';
  }
}

/// Active Firestore coupon record from `coupons` collection.
class AvailableCouponModel {
  final String id;
  final String code;
  final String description;
  final String discountType; // 'percentage' | 'flat'
  final double discountValue;
  final double minAmount;
  final double maxDiscountAmount;
  final bool isNoLimit;
  final bool neverExpires;
  final DateTime? startDate;
  final DateTime? expiryDate;
  final String targetAudience;
  final int usageLimit;
  final int usedCount;

  const AvailableCouponModel({
    required this.id,
    required this.code,
    this.description = '',
    required this.discountType,
    required this.discountValue,
    this.minAmount = 0,
    this.maxDiscountAmount = 0,
    this.isNoLimit = false,
    this.neverExpires = false,
    this.startDate,
    this.expiryDate,
    this.targetAudience = 'both',
    this.usageLimit = 0,
    this.usedCount = 0,
  });
}

/// Result of validating a promo/coupon code for an Owner subscription purchase.
class CouponValidationResult {
  final bool isValid;
  final String? couponId;
  final String code;
  final String discountType; // 'percentage' | 'flat'
  final double discountValue;
  final double discountAmount;
  final double finalTotal;
  final String message;
  final bool isFreeCoupon;

  const CouponValidationResult({
    required this.isValid,
    this.couponId,
    required this.code,
    this.discountType = 'percentage',
    this.discountValue = 0,
    this.discountAmount = 0,
    required this.finalTotal,
    this.message = '',
    this.isFreeCoupon = false,
  });
}

/// Resolved runtime subscription entitlement for the current user (Owner or Team Member).
class EffectiveSubscriptionState {
  final bool isSubscriptionActive;
  final bool isBypassed;
  final bool isGuestOrIncomplete;
  final bool isTeamMember;
  final String ownerId;
  final String planId;
  final String planName;
  final String status;
  final String billingPeriod;
  final String country;
  final String currency;
  final double amount;
  final int trucksCount;
  final int trailersCount;
  final int vehiclesCount;
  final DateTime? expiresAt;
  final DateTime? purchasedAt;
  final String source; // 'bypass' | 'guest' | 'owner' | 'team_inherited' | 'none'

  const EffectiveSubscriptionState({
    required this.isSubscriptionActive,
    this.isBypassed = false,
    this.isGuestOrIncomplete = false,
    this.isTeamMember = false,
    this.ownerId = '',
    this.planId = '',
    this.planName = '',
    this.status = 'inactive',
    this.billingPeriod = 'monthly',
    this.country = 'USA',
    this.currency = 'USD',
    this.amount = 0,
    this.trucksCount = 0,
    this.trailersCount = 0,
    this.vehiclesCount = 0,
    this.expiresAt,
    this.purchasedAt,
    this.source = 'none',
  });

  bool get canAccessAppFeatures =>
      isSubscriptionActive || isBypassed || isGuestOrIncomplete;

  static const EffectiveSubscriptionState empty = EffectiveSubscriptionState(
    isSubscriptionActive: false,
  );
}

DateTime? parseFirestoreDateTime(dynamic value) {
  if (value == null) return null;
  if (value is Timestamp) return value.toDate();
  if (value is DateTime) return value;
  if (value is String) return DateTime.tryParse(value);
  if (value is Map && value['_seconds'] != null) {
    final seconds = _toInt(value['_seconds']);
    return DateTime.fromMillisecondsSinceEpoch(seconds * 1000);
  }
  return null;
}

/// Parses Firestore date values, stretching date-only `YYYY-MM-DD` strings to
/// end-of-day (`23:59:59.999`) or start-of-day (`00:00:00`) like Web `couponService.ts`.
DateTime? parseCouponBoundaryDateTime(dynamic value, {required bool endOfDay}) {
  if (value == null) return null;
  if (value is String) {
    final trimmed = value.trim();
    if (trimmed.isEmpty) return null;
    final dateOnlyMatch = RegExp(r'^(\d{4})-(\d{2})-(\d{2})$').firstMatch(trimmed);
    if (dateOnlyMatch != null) {
      final y = int.parse(dateOnlyMatch.group(1)!);
      final m = int.parse(dateOnlyMatch.group(2)!);
      final d = int.parse(dateOnlyMatch.group(3)!);
      return endOfDay
          ? DateTime(y, m, d, 23, 59, 59, 999)
          : DateTime(y, m, d, 0, 0, 0, 0);
    }
    return DateTime.tryParse(trimmed);
  }
  return parseFirestoreDateTime(value);
}

double _toDouble(dynamic value, {double fallback = 0}) {
  if (value == null) return fallback;
  if (value is num) return value.toDouble();
  return double.tryParse(value.toString()) ?? fallback;
}

double? _toDoubleNullable(dynamic value) {
  if (value == null) return null;
  if (value is num) return value.toDouble();
  final parsed = double.tryParse(value.toString());
  return parsed;
}

int _toInt(dynamic value, {int fallback = 0}) {
  if (value == null) return fallback;
  if (value is num) return value.toInt();
  return int.tryParse(value.toString()) ?? fallback;
}

int? _toIntNullable(dynamic value) {
  if (value == null) return null;
  if (value is num) return value.toInt();
  return int.tryParse(value.toString());
}
