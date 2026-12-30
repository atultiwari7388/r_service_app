import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:regal_service_d_app/models/owner_subscription_model.dart';

/// Emails granted permanent subscription bypass (mirrors rabbit-web-app adminConfig).
const List<String> bypassedSubscriptionEmails = [
  'atul2.mylexinfotech@gmail.com',
];

/// Returns true if the given email bypasses subscription purchase checks.
bool isSubscriptionBypassedEmail(String? email) {
  if (email == null || email.trim().isEmpty) return false;
  return bypassedSubscriptionEmails.contains(email.trim().toLowerCase());
}

/// Supported countries for Owner subscription billing.
class SubscriptionCountryOption {
  final String code;
  final String label;
  final String currencyCode;
  final String currencySymbol;

  const SubscriptionCountryOption({
    required this.code,
    required this.label,
    required this.currencyCode,
    required this.currencySymbol,
  });
}

const List<SubscriptionCountryOption> supportedSubscriptionCountries = [
  SubscriptionCountryOption(
    code: 'USA',
    label: 'United States (USD)',
    currencyCode: 'USD',
    currencySymbol: r'$',
  ),
  SubscriptionCountryOption(
    code: 'CA',
    label: 'Canada (CAD)',
    currencyCode: 'CAD',
    currencySymbol: r'CA$',
  ),
  SubscriptionCountryOption(
    code: 'MX',
    label: 'Mexico (MXN)',
    currencyCode: 'MXN',
    currencySymbol: r'MX$',
  ),
  SubscriptionCountryOption(
    code: 'UK',
    label: 'United Kingdom (GBP)',
    currencyCode: 'GBP',
    currencySymbol: '£',
  ),
  SubscriptionCountryOption(
    code: 'AU',
    label: 'Australia (AUD)',
    currencyCode: 'AUD',
    currencySymbol: r'A$',
  ),
];

/// Normalizes free-form country names/codes into canonical subscription keys.
String normalizeCountryCode(String? rawCountry) {
  final value = (rawCountry ?? '').trim().toUpperCase();
  if (value.isEmpty ||
      value == 'US' ||
      value == 'USA' ||
      value.contains('UNITED STATES') ||
      value.contains('AMERICA')) {
    return 'USA';
  }
  if (value == 'CA' || value == 'CAN' || value.contains('CANADA')) {
    return 'CA';
  }
  if (value == 'MX' || value == 'MEX' || value.contains('MEXICO')) {
    return 'MX';
  }
  if (value == 'UK' ||
      value == 'GB' ||
      value == 'GBR' ||
      value.contains('UNITED KINGDOM') ||
      value.contains('BRITAIN')) {
    return 'UK';
  }
  if (value == 'AU' || value == 'AUS' || value.contains('AUSTRALIA')) {
    return 'AU';
  }
  return 'USA';
}

String getCurrencyCodeForCountry(String? country) {
  final code = normalizeCountryCode(country);
  for (final item in supportedSubscriptionCountries) {
    if (item.code == code) return item.currencyCode;
  }
  return 'USD';
}

String getCurrencySymbolForCountry(String? country) {
  final code = normalizeCountryCode(country);
  for (final item in supportedSubscriptionCountries) {
    if (item.code == code) return item.currencySymbol;
  }
  return r'$';
}

/// Checks whether a Firestore `Users` record belongs to a Company Team Member.
bool isUserTeamMember(Map<String, dynamic>? userData, {String? currentUid}) {
  if (userData == null) return false;
  if (userData['isTeamMember'] == true) return true;

  final createdBy = (userData['createdBy'] ?? '').toString().trim();
  if (createdBy.isNotEmpty &&
      (currentUid == null || createdBy != currentUid)) {
    return true;
  }

  final role = (userData['role'] ?? '').toString().trim().toLowerCase();
  const teamRoles = {'driver', 'manager', 'accountant', 'other staff', 'subowner'};
  return teamRoles.contains(role);
}

/// Determines whether a single Owner Firestore document holds an active subscription.
bool checkHasActiveSubscription(Map<String, dynamic>? userData) {
  if (userData == null) return false;

  if (isSubscriptionBypassedEmail(userData['email']?.toString())) {
    return true;
  }

  final isPurchased = userData['isSubscriptionPurchase'] == true;
  final rawCurrent = userData['currentSubscription'];

  if (rawCurrent is Map) {
    final current = Map<String, dynamic>.from(rawCurrent);
    final status = (current['status'] ?? '').toString().toLowerCase();
    final expiresAt = parseFirestoreDateTime(current['expiresAt']);
    final isExpired = expiresAt != null && expiresAt.isBefore(DateTime.now());

    if (status == 'active' && !isExpired) {
      return true;
    }
    if (status == 'cancelled' || status == 'expired' || isExpired) {
      return false;
    }
  }

  return isPurchased;
}

/// Builds an immutable [EffectiveSubscriptionState] for the current user and optional team owner.
EffectiveSubscriptionState buildEffectiveSubscriptionState({
  required String uid,
  required Map<String, dynamic>? userData,
  Map<String, dynamic>? ownerData,
  bool firebaseIsAnonymous = false,
  String? authEmail,
}) {
  final effectiveEmail =
      (authEmail?.trim().isNotEmpty == true ? authEmail : userData?['email'])
          ?.toString();

  final isGuest = firebaseIsAnonymous ||
      userData?['isAnonymous'] == true ||
      userData?['isProfileComplete'] == false ||
      (userData == null && (authEmail == null || authEmail.trim().isEmpty));

  if (isGuest) {
    return EffectiveSubscriptionState(
      isSubscriptionActive: true,
      isGuestOrIncomplete: true,
      ownerId: uid,
      status: 'guest',
      source: 'guest',
    );
  }

  final teamMember = isUserTeamMember(userData, currentUid: uid);
  final createdBy = (userData?['createdBy'] ?? '').toString().trim();
  final resolvedOwnerId =
      teamMember && createdBy.isNotEmpty ? createdBy : uid;

  if (isSubscriptionBypassedEmail(effectiveEmail) ||
      isSubscriptionBypassedEmail(ownerData?['email']?.toString())) {
    return EffectiveSubscriptionState(
      isSubscriptionActive: true,
      isBypassed: true,
      isTeamMember: teamMember,
      ownerId: resolvedOwnerId,
      planName: 'Unlimited Bypass Access',
      status: 'active',
      billingPeriod: 'yearly',
      country: normalizeCountryCode(userData?['country']?.toString()),
      currency: getCurrencyCodeForCountry(userData?['country']?.toString()),
      source: 'bypass',
    );
  }

  final targetData =
      teamMember ? (ownerData ?? userData) : userData;
  final hasActive = checkHasActiveSubscription(targetData);

  final currentSub = targetData?['currentSubscription'] is Map
      ? Map<String, dynamic>.from(targetData!['currentSubscription'] as Map)
      : <String, dynamic>{};

  final country = normalizeCountryCode(
    (currentSub['country'] ?? targetData?['country'] ?? userData?['country'])
        ?.toString(),
  );

  return EffectiveSubscriptionState(
    isSubscriptionActive: hasActive,
    isTeamMember: teamMember,
    ownerId: resolvedOwnerId,
    planId: (currentSub['planId'] ?? '').toString(),
    planName: (currentSub['planName'] ??
            (hasActive ? 'Trenoops Fleet Plan' : ''))
        .toString(),
    status: (currentSub['status'] ?? (hasActive ? 'active' : 'inactive'))
        .toString(),
    billingPeriod: (currentSub['billingPeriod'] ?? 'monthly').toString(),
    country: country,
    currency: (currentSub['currency'] ?? getCurrencyCodeForCountry(country))
        .toString(),
    amount: _numToDouble(currentSub['amount']),
    trucksCount: _numToInt(currentSub['trucksCount']),
    trailersCount: _numToInt(currentSub['trailersCount']),
    vehiclesCount: _numToInt(currentSub['vehiclesCount']),
    expiresAt: parseFirestoreDateTime(currentSub['expiresAt']),
    purchasedAt: parseFirestoreDateTime(currentSub['purchasedAt']),
    source: hasActive ? (teamMember ? 'team_inherited' : 'owner') : 'none',
  );
}

class SubscriptionService {
  SubscriptionService._();
  static final SubscriptionService instance = SubscriptionService._();

  final FirebaseFirestore _firestore = FirebaseFirestore.instance;
  final FirebaseAuth _auth = FirebaseAuth.instance;

  /// Default fallback plan matching rabbit-web-app when `subscriptionPlans` has no docs yet.
  static SubscriptionPlanModel get defaultTrenoopsPlan =>
      const SubscriptionPlanModel(
        id: 'trenoops_fleet_default',
        name: 'Trenoops Fleet Plan',
        description:
            'Complete fleet maintenance, records, trip tracking, team & partner sharing.',
        features: [
          'Unlimited Service & Repair Records',
          'Smart Miles & Trip Log Tracking',
          'Mechanic Finder & Live Job Updates',
          'Fleet Team Management & Role Access',
          'Company Invoices & Other Expenses',
          'Equipment Partner Sharing',
        ],
        isActive: true,
        isPopular: true,
        type: 'trenoops',
        pricingModel: 'package',
        packageSlabs: [
          PackageVehicleSlab(
            id: 'slab-1',
            label: '1 Unit',
            fromUnit: 1,
            toUnit: 1,
            truckMonthlyRate: 10,
            truckYearlyRate: 100,
            trailerMonthlyRate: 6,
            trailerYearlyRate: 60,
          ),
          PackageVehicleSlab(
            id: 'slab-2',
            label: '2 Units',
            fromUnit: 2,
            toUnit: 2,
            truckMonthlyRate: 20,
            truckYearlyRate: 200,
            trailerMonthlyRate: 12,
            trailerYearlyRate: 120,
          ),
          PackageVehicleSlab(
            id: 'slab-3',
            label: '3 to 5 Units',
            fromUnit: 3,
            toUnit: 5,
            truckMonthlyRate: 40,
            truckYearlyRate: 400,
            trailerMonthlyRate: 24,
            trailerYearlyRate: 240,
          ),
        ],
      );

  /// Fetches the current signed-in user's [EffectiveSubscriptionState].
  Future<EffectiveSubscriptionState> fetchCurrentUserSubscription() async {
    final user = _auth.currentUser;
    if (user == null) {
      return EffectiveSubscriptionState.empty;
    }

    if (user.isAnonymous) {
      return EffectiveSubscriptionState(
        isSubscriptionActive: true,
        isGuestOrIncomplete: true,
        ownerId: user.uid,
        status: 'guest',
        source: 'guest',
      );
    }

    final userDoc =
        await _firestore.collection('Users').doc(user.uid).get();
    final userData = userDoc.data();

    Map<String, dynamic>? ownerData;
    final teamMember = isUserTeamMember(userData, currentUid: user.uid);
    final createdBy = (userData?['createdBy'] ?? '').toString().trim();

    if (teamMember && createdBy.isNotEmpty && createdBy != user.uid) {
      final ownerDoc =
          await _firestore.collection('Users').doc(createdBy).get();
      ownerData = ownerDoc.data();
    }

    return buildEffectiveSubscriptionState(
      uid: user.uid,
      userData: userData,
      ownerData: ownerData,
      firebaseIsAnonymous: user.isAnonymous,
      authEmail: user.email,
    );
  }

  /// Fetches active `trenoops` plans from Firestore `subscriptionPlans` collection.
  Future<List<SubscriptionPlanModel>> fetchOwnerSubscriptionPlans() async {
    try {
      final snapshot = await _firestore
          .collection('subscriptionPlans')
          .where('isActive', isEqualTo: true)
          .get();

      final plans = <SubscriptionPlanModel>[];
      for (final doc in snapshot.docs) {
        final plan = SubscriptionPlanModel.fromFirestore(doc.id, doc.data());
        final typeLower = plan.type.trim().toLowerCase();
        if (typeLower == 'trenoops' || typeLower.isEmpty) {
          plans.add(plan);
        }
      }

      if (plans.isEmpty) {
        return [defaultTrenoopsPlan];
      }
      plans.sort((a, b) {
        if (a.sortOrder != null && b.sortOrder != null) {
          return a.sortOrder!.compareTo(b.sortOrder!);
        }
        if (a.sortOrder != null) return -1;
        if (b.sortOrder != null) return 1;
        return a.price.compareTo(b.price);
      });
      return plans;
    } catch (_) {
      return [defaultTrenoopsPlan];
    }
  }

  /// Fetches `appSettings/globalVehiclePricing` (matching Web) with safe fallback.
  Future<GlobalVehiclePricing> fetchGlobalVehiclePricing() async {
    try {
      final doc = await _firestore
          .collection('appSettings')
          .doc('globalVehiclePricing')
          .get();
      if (doc.exists && doc.data() != null) {
        return GlobalVehiclePricing.fromMap(doc.data()!);
      }
      // Legacy fallback path check if primary doc doesn't exist
      final legacyDoc = await _firestore
          .collection('settings')
          .doc('globalVehiclePricing')
          .get();
      if (legacyDoc.exists && legacyDoc.data() != null) {
        return GlobalVehiclePricing.fromMap(legacyDoc.data()!);
      }
    } catch (_) {}
    return const GlobalVehiclePricing();
  }

  /// Finds the package slab whose `[fromUnit, toUnit]` covers `quantity`.
  /// Mirrors Web `findMatchingSlabForQuantity`: checks Truck and Trailer quantities separately.
  PackageVehicleSlab? findMatchingSlabForQuantity(
    List<PackageVehicleSlab> slabs,
    int quantity,
  ) {
    if (slabs.isEmpty || quantity <= 0) return null;

    final sorted = [...slabs]..sort((a, b) => a.fromUnit.compareTo(b.fromUnit));

    for (final slab in sorted) {
      final withinMin = quantity >= slab.fromUnit;
      final withinMax = slab.toUnit == null || quantity <= slab.toUnit!;
      if (withinMin && withinMax) {
        return slab;
      }
    }

    return null;
  }

  /// Calculates price breakdown matching rabbit-web-app `calculatePackageSlabPrice`:
  /// matches Truck count and Trailer count independently against package slabs and sums them.
  PackagePriceCalculation calculatePackagePrice({
    required SubscriptionPlanModel plan,
    required int trucksCount,
    required int trailersCount,
    required SubscriptionBillingPeriod billingPeriod,
    required String country,
    required GlobalVehiclePricing globalPricing,
  }) {
    final normalizedCountry = normalizeCountryCode(country);
    final isUSA = normalizedCountry == 'USA';
    String currencyCode = getCurrencyCodeForCountry(normalizedCountry);
    String currencySymbol = getCurrencySymbolForCountry(normalizedCountry);
    final multiplier = globalPricing.multiplierForCurrency(currencyCode);
    final vehiclesCount = trucksCount + trailersCount;
    final isMonthly = billingPeriod == SubscriptionBillingPeriod.monthly;

    final slabs = plan.packageSlabs.isNotEmpty
        ? plan.packageSlabs
        : defaultTrenoopsPlan.packageSlabs;

    final truckSlab = findMatchingSlabForQuantity(slabs, trucksCount);
    final trailerSlab = findMatchingSlabForQuantity(slabs, trailersCount);

    final globalTruckMonthly = _roundTwo(globalPricing.truckPriceUSD * multiplier);
    final globalTrailerMonthly =
        _roundTwo(globalPricing.trailerPriceUSD * multiplier);
    final globalTruckRate =
        isMonthly ? globalTruckMonthly : _roundTwo(globalTruckMonthly * 12);
    final globalTrailerRate =
        isMonthly ? globalTrailerMonthly : _roundTwo(globalTrailerMonthly * 12);

    // 1. Resolve Truck Flat Slab Package Price independently (NOT per-unit multiplied)
    bool isTruckAvailable = trucksCount == 0;
    double truckRawPackagePrice =
        trucksCount > 0 ? _roundTwo(trucksCount * globalTruckRate) : 0.0;
    double truckEffectivePackagePrice = truckRawPackagePrice;

    if (trucksCount > 0 && truckSlab != null && !truckSlab.isCustomRequest) {
      final countryRate = truckSlab.countryRates[normalizedCountry] ??
          (isUSA ? truckSlab.countryRates['US'] : null);
      double resolvedRaw = 0;
      double? resolvedDisc;

      if (countryRate != null) {
        if (countryRate.currency.isNotEmpty) {
          currencyCode = countryRate.currency;
        }
        if (countryRate.symbol.isNotEmpty) {
          currencySymbol = countryRate.symbol;
        }
        resolvedRaw = isMonthly
            ? countryRate.truckMonthlyRate
            : countryRate.truckYearlyRate;
        resolvedDisc = isMonthly
            ? countryRate.truckMonthlyDiscount
            : countryRate.truckYearlyDiscount;
      } else if (truckSlab.truckMonthlyRate > 0 || truckSlab.truckYearlyRate > 0) {
        resolvedRaw =
            isMonthly ? truckSlab.truckMonthlyRate : truckSlab.truckYearlyRate;
        resolvedDisc = isMonthly
            ? truckSlab.truckMonthlyDiscount
            : truckSlab.truckYearlyDiscount;
        if (!isUSA) {
          currencyCode = 'USD';
          currencySymbol = r'$';
        }
      } else if (truckSlab.monthlyPrice > 0 || truckSlab.yearlyPrice > 0) {
        resolvedRaw =
            isMonthly ? truckSlab.monthlyPrice : truckSlab.yearlyPrice;
      }

      if (resolvedRaw > 0) {
        isTruckAvailable = true;
        truckRawPackagePrice = _roundTwo(resolvedRaw);
        truckEffectivePackagePrice = (resolvedDisc != null &&
                resolvedDisc > 0 &&
                resolvedDisc < resolvedRaw)
            ? _roundTwo(resolvedDisc)
            : truckRawPackagePrice;
      }
    }

    // 2. Resolve Trailer Flat Slab Package Price independently (NOT per-unit multiplied)
    bool isTrailerAvailable = trailersCount == 0;
    double trailerRawPackagePrice =
        trailersCount > 0 ? _roundTwo(trailersCount * globalTrailerRate) : 0.0;
    double trailerEffectivePackagePrice = trailerRawPackagePrice;

    if (trailersCount > 0 &&
        trailerSlab != null &&
        !trailerSlab.isCustomRequest) {
      final countryRate = trailerSlab.countryRates[normalizedCountry] ??
          (isUSA ? trailerSlab.countryRates['US'] : null);
      double resolvedRaw = 0;
      double? resolvedDisc;

      if (countryRate != null) {
        if (truckSlab == null || trucksCount == 0) {
          if (countryRate.currency.isNotEmpty) {
            currencyCode = countryRate.currency;
          }
          if (countryRate.symbol.isNotEmpty) {
            currencySymbol = countryRate.symbol;
          }
        }
        resolvedRaw = isMonthly
            ? countryRate.trailerMonthlyRate
            : countryRate.trailerYearlyRate;
        resolvedDisc = isMonthly
            ? countryRate.trailerMonthlyDiscount
            : countryRate.trailerYearlyDiscount;
      } else if (trailerSlab.trailerMonthlyRate > 0 ||
          trailerSlab.trailerYearlyRate > 0) {
        resolvedRaw = isMonthly
            ? trailerSlab.trailerMonthlyRate
            : trailerSlab.trailerYearlyRate;
        resolvedDisc = isMonthly
            ? trailerSlab.trailerMonthlyDiscount
            : trailerSlab.trailerYearlyDiscount;
      } else if (trailerSlab.monthlyPrice > 0 || trailerSlab.yearlyPrice > 0) {
        resolvedRaw =
            isMonthly ? trailerSlab.monthlyPrice : trailerSlab.yearlyPrice;
      }

      if (resolvedRaw > 0) {
        isTrailerAvailable = true;
        trailerRawPackagePrice = _roundTwo(resolvedRaw);
        trailerEffectivePackagePrice = (resolvedDisc != null &&
                resolvedDisc > 0 &&
                resolvedDisc < resolvedRaw)
            ? _roundTwo(resolvedDisc)
            : trailerRawPackagePrice;
      }
    }

    final truckSubtotal = trucksCount > 0 ? truckRawPackagePrice : 0.0;
    final truckPayable = trucksCount > 0 ? truckEffectivePackagePrice : 0.0;
    final trailerSubtotal = trailersCount > 0 ? trailerRawPackagePrice : 0.0;
    final trailerPayable = trailersCount > 0 ? trailerEffectivePackagePrice : 0.0;

    final basePrice = _roundTwo(truckSubtotal + trailerSubtotal);
    final finalPrice = _roundTwo(truckPayable + trailerPayable);
    final discountAmount = _roundTwo((basePrice - finalPrice).clamp(0, double.infinity));
    final discountPercent = (basePrice > 0 && discountAmount > 0)
        ? ((discountAmount / basePrice) * 100).roundToDouble()
        : 0.0;

    final isCustomQuoteRequired = (trucksCount > 0 && !isTruckAvailable) ||
        (trailersCount > 0 && !isTrailerAvailable);

    return PackagePriceCalculation(
      slab: truckSlab ?? trailerSlab,
      truckSlab: truckSlab,
      trailerSlab: trailerSlab,
      truckOriginalUnitRate: truckRawPackagePrice,
      truckUnitRate: truckEffectivePackagePrice,
      trailerOriginalUnitRate: trailerRawPackagePrice,
      trailerUnitRate: trailerEffectivePackagePrice,
      truckSubtotal: truckSubtotal,
      truckPayable: truckPayable,
      trailerSubtotal: trailerSubtotal,
      trailerPayable: trailerPayable,
      isTruckPackageAvailable: isTruckAvailable,
      isTrailerPackageAvailable: isTrailerAvailable,
      unitPrice: vehiclesCount > 0 ? _roundTwo(finalPrice / vehiclesCount) : 0,
      basePrice: basePrice,
      discountPercent: discountPercent,
      discountAmount: discountAmount,
      finalPrice: finalPrice,
      isCustomQuoteRequired: isCustomQuoteRequired,
      currencyCode: currencyCode,
      currencySymbol: currencySymbol,
      billingPeriod: billingPeriod,
      trucksCount: trucksCount,
      trailersCount: trailersCount,
      vehiclesCount: vehiclesCount,
    );
  }

  /// Fetches active Firestore `coupons` eligible for Owner/Driver subscriptions
  /// (mirrors Web `getAvailableCoupons("owner_driver")`).
  Future<List<AvailableCouponModel>> fetchAvailableCoupons() async {
    try {
      final snap = await _firestore
          .collection('coupons')
          .where('isActive', isEqualTo: true)
          .get();

      final now = DateTime.now();
      final coupons = <AvailableCouponModel>[];

      for (final doc in snap.docs) {
        final data = doc.data();
        final code = (data['code'] ?? '').toString().trim().toUpperCase();
        if (code.isEmpty) continue;

        final audience =
            (data['targetAudience'] ?? 'both').toString().trim().toLowerCase();
        if (audience == 'mechanic') continue;

        final startDate = parseCouponBoundaryDateTime(
          data['startDate'],
          endOfDay: false,
        );
        if (startDate != null && now.isBefore(startDate)) continue;

        final neverExpires = data['neverExpires'] == true;
        final expiryDate = parseCouponBoundaryDateTime(
          data['expiryDate'],
          endOfDay: true,
        );
        if (!neverExpires && expiryDate != null && now.isAfter(expiryDate)) {
          continue;
        }

        final usageLimit = _numToInt(data['usageLimit']);
        final usedCount = _numToInt(data['usedCount']);
        if (usageLimit > 0 && usedCount >= usageLimit) continue;

        coupons.add(
          AvailableCouponModel(
            id: doc.id,
            code: code,
            description: (data['description'] ?? '').toString().trim(),
            discountType:
                (data['discountType'] ?? 'percentage').toString().toLowerCase(),
            discountValue: _numToDouble(data['discountValue']),
            minAmount: _numToDouble(data['minAmount']),
            maxDiscountAmount: _numToDouble(data['maxDiscountAmount']),
            isNoLimit: data['isNoLimit'] == true,
            neverExpires: neverExpires,
            startDate: startDate,
            expiryDate: expiryDate,
            targetAudience: audience,
            usageLimit: usageLimit,
            usedCount: usedCount,
          ),
        );
      }

      coupons.sort((a, b) {
        final cmp = b.discountValue.compareTo(a.discountValue);
        return cmp != 0 ? cmp : a.code.compareTo(b.code);
      });
      return coupons;
    } catch (_) {
      return [];
    }
  }

  /// Validates dynamic Firestore `coupons` matching Web `validateAndApplyCoupon`.
  Future<CouponValidationResult> validatePromoCoupon({
    required String rawCode,
    required double currentPrice,
  }) async {
    final code = rawCode.trim().toUpperCase();
    if (code.isEmpty) {
      return CouponValidationResult(
        isValid: false,
        code: '',
        finalTotal: currentPrice,
        message: 'Please enter a promo code.',
      );
    }

    try {
      final snap = await _firestore
          .collection('coupons')
          .where('code', isEqualTo: code)
          .limit(5)
          .get();

      if (snap.docs.isEmpty) {
        return CouponValidationResult(
          isValid: false,
          code: code,
          finalTotal: currentPrice,
          message: 'Invalid or non-existent coupon code.',
        );
      }

      final doc = snap.docs.first;
      final data = doc.data();
      final now = DateTime.now();

      if (data['isActive'] == false) {
        return CouponValidationResult(
          isValid: false,
          couponId: doc.id,
          code: code,
          finalTotal: currentPrice,
          message: 'This promo code is currently inactive.',
        );
      }

      final audience =
          (data['targetAudience'] ?? 'both').toString().trim().toLowerCase();
      if (audience == 'mechanic') {
        return CouponValidationResult(
          isValid: false,
          couponId: doc.id,
          code: code,
          finalTotal: currentPrice,
          message: 'This promo code is not valid for Owner/Fleet plans.',
        );
      }

      final startDate = parseCouponBoundaryDateTime(
        data['startDate'],
        endOfDay: false,
      );
      if (startDate != null && now.isBefore(startDate)) {
        return CouponValidationResult(
          isValid: false,
          couponId: doc.id,
          code: code,
          finalTotal: currentPrice,
          message: 'This promo code is not active yet.',
        );
      }

      final neverExpires = data['neverExpires'] == true;
      if (!neverExpires) {
        final expiry = parseCouponBoundaryDateTime(
          data['expiryDate'],
          endOfDay: true,
        );
        if (expiry != null && now.isAfter(expiry)) {
          return CouponValidationResult(
            isValid: false,
            couponId: doc.id,
            code: code,
            finalTotal: currentPrice,
            message: 'This promo code has expired.',
          );
        }
      }

      final isNoLimit = data['isNoLimit'] == true;
      final usageLimit = _numToInt(data['usageLimit']);
      final usedCount = _numToInt(data['usedCount']);
      if (usageLimit > 0 && usedCount >= usageLimit) {
        return CouponValidationResult(
          isValid: false,
          couponId: doc.id,
          code: code,
          finalTotal: currentPrice,
          message: 'This promo code has reached its usage limit.',
        );
      }

      final minAmount = _numToDouble(data['minAmount']);
      if (!isNoLimit && minAmount > 0 && currentPrice < minAmount) {
        return CouponValidationResult(
          isValid: false,
          couponId: doc.id,
          code: code,
          finalTotal: currentPrice,
          message:
              'Minimum order of \$${minAmount.toStringAsFixed(2)} required for this code.',
        );
      }

      final discountType =
          (data['discountType'] ?? 'percentage').toString().toLowerCase();
      final discountValue = _numToDouble(data['discountValue']);
      final maxDiscountAmount = _numToDouble(data['maxDiscountAmount']);

      double discountAmount = 0;
      if (discountType == 'percentage') {
        discountAmount = currentPrice * (discountValue / 100);
        if (!isNoLimit &&
            maxDiscountAmount > 0 &&
            discountAmount > maxDiscountAmount) {
          discountAmount = maxDiscountAmount;
        }
      } else {
        discountAmount = discountValue;
      }

      discountAmount =
          _roundTwo(discountAmount.clamp(0, currentPrice));
      final finalTotal =
          _roundTwo((currentPrice - discountAmount).clamp(0, double.infinity));

      return CouponValidationResult(
        isValid: true,
        couponId: doc.id,
        code: code,
        discountType: discountType,
        discountValue: discountValue,
        discountAmount: discountAmount,
        finalTotal: finalTotal,
        isFreeCoupon: finalTotal <= 0,
        message: finalTotal <= 0
            ? '100% discount applied! Activate free.'
            : 'Promo code $code applied!',
      );
    } catch (e) {
      return CouponValidationResult(
        isValid: false,
        code: code,
        finalTotal: currentPrice,
        message: 'Could not verify promo code. Please try again.',
      );
    }
  }

  /// Submits a custom quote request for 6+ vehicle fleets (`vehicleCustomPlanRequests`).
  Future<void> submitCustomFleetPlanRequest({
    required String userId,
    required String userName,
    required String userEmail,
    required String userPhone,
    required String companyName,
    required int trucksCount,
    required int trailersCount,
    required SubscriptionBillingPeriod billingPeriod,
    required String country,
    required String notes,
  }) async {
    await _firestore.collection('vehicleCustomPlanRequests').add({
      'userId': userId,
      'userName': userName,
      'userEmail': userEmail,
      'userPhone': userPhone,
      'companyName': companyName,
      'trucksCount': trucksCount,
      'trailersCount': trailersCount,
      'vehiclesCount': trucksCount + trailersCount,
      'billingPeriod': billingPeriod.key,
      'country': normalizeCountryCode(country),
      'currency': getCurrencyCodeForCountry(country),
      'notes': notes.trim(),
      'status': 'pending',
      'source': 'ios_driver_app',
      'createdAt': FieldValue.serverTimestamp(),
      'updatedAt': FieldValue.serverTimestamp(),
    });
  }

  double _roundTwo(double val) => (val * 100).round() / 100.0;
}

double _numToDouble(dynamic val) {
  if (val == null) return 0;
  if (val is num) return val.toDouble();
  return double.tryParse(val.toString()) ?? 0;
}

int _numToInt(dynamic val) {
  if (val == null) return 0;
  if (val is num) return val.toInt();
  return int.tryParse(val.toString()) ?? 0;
}
