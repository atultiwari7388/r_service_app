import 'dart:convert';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:http/http.dart' as http;
import 'package:regal_service_d_app/models/owner_subscription_model.dart';
import 'package:regal_service_d_app/services/subscription_service.dart';

/// Stripe REST API & Firestore activation backend for Owner fleet subscriptions.
class StripeBackendService {
  StripeBackendService._();

  static const String publishableKey =
      'pk_test_51UYDHhL5mYTwSQEjCvkAldvfP5T5XTybvOAm61HCEomVdmQeahVhoUXechAV8x6rAi3fTVbBeAiMzqCyhhmJ1T7F00ZE45RhjL';
  static const String _secretKey =
      'sk_test_51UYDHhL5mYTwSQEjlWPNMmrkqvwFqrbVimTjTeE4bRASPVSmU4Pn5JNFaZlaMTRPNBXQU2IPep99OPAeozqcJjdS00GxWfaD3e';

  static const String _stripeApiBase = 'https://api.stripe.com/v1';
  static const String _stripeApiVersion = '2024-06-20';

  static final FirebaseFirestore _firestore = FirebaseFirestore.instance;
  static final FirebaseAuth _auth = FirebaseAuth.instance;

  /// Retrieves an existing `stripeCustomerId` from `Users/{uid}` or creates one in Stripe.
  static Future<String> getOrCreateCustomer({
    required String uid,
    String? email,
    String? name,
    String? phone,
  }) async {
    final userRef = _firestore.collection('Users').doc(uid);
    final userSnap = await userRef.get();
    final existingId =
        (userSnap.data()?['stripeCustomerId'] ?? '').toString().trim();

    if (existingId.isNotEmpty) {
      return existingId;
    }

    final body = <String, String>{
      'metadata[firebaseUid]': uid,
      'metadata[app]': 'rabbit_service_d_app',
    };
    if (email != null && email.trim().isNotEmpty) {
      body['email'] = email.trim();
    }
    if (name != null && name.trim().isNotEmpty) {
      body['name'] = name.trim();
    }
    if (phone != null && phone.trim().isNotEmpty) {
      body['phone'] = phone.trim();
    }

    final response = await http.post(
      Uri.parse('$_stripeApiBase/customers'),
      headers: {
        'Authorization': 'Bearer $_secretKey',
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: body,
    );

    final data = _decodeJson(response.body);
    if (response.statusCode < 200 || response.statusCode >= 300) {
      throw Exception(
        _extractStripeError(data, 'Unable to initialize Stripe customer.'),
      );
    }

    final customerId = (data['id'] ?? '').toString();
    if (customerId.isEmpty) {
      throw Exception('Stripe customer ID missing from response.');
    }

    await userRef.set(
      {'stripeCustomerId': customerId},
      SetOptions(merge: true),
    );
    return customerId;
  }

  /// Creates an ephemeral key for the given Stripe customer so PaymentSheet can manage cards.
  static Future<String> createEphemeralKey(String customerId) async {
    final response = await http.post(
      Uri.parse('$_stripeApiBase/ephemeral_keys'),
      headers: {
        'Authorization': 'Bearer $_secretKey',
        'Stripe-Version': _stripeApiVersion,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: {'customer': customerId},
    );

    final data = _decodeJson(response.body);
    if (response.statusCode < 200 || response.statusCode >= 300) {
      throw Exception(
        _extractStripeError(data, 'Unable to create Stripe ephemeral key.'),
      );
    }

    final secret = (data['secret'] ?? '').toString();
    if (secret.isEmpty) {
      throw Exception('Stripe ephemeral key secret missing.');
    }
    return secret;
  }

  /// Creates a PaymentIntent configured for off-session reuse and full subscription metadata.
  static Future<Map<String, String>> createSubscriptionPaymentIntent({
    required double amount,
    required String currencyCode,
    required String customerId,
    required String planId,
    required String planName,
    required SubscriptionBillingPeriod billingPeriod,
    required String country,
    required int trucksCount,
    required int trailersCount,
    String? slabId,
    String? slabLabel,
    String? couponCode,
  }) async {
    final amountInSmallestUnit = (amount * 100).round();
    if (amountInSmallestUnit <= 0) {
      throw Exception('Payment amount must be greater than zero.');
    }

    final uid = _auth.currentUser?.uid ?? '';
    final vehiclesCount = trucksCount + trailersCount;
    final description =
        '$planName (${billingPeriod.intervalTitle}) - $vehiclesCount Vehicle(s)';

    final body = <String, String>{
      'amount': amountInSmallestUnit.toString(),
      'currency': currencyCode.toLowerCase(),
      'customer': customerId,
      'setup_future_usage': 'off_session',
      'automatic_payment_methods[enabled]': 'true',
      'description': description,
      'metadata[firebaseUid]': uid,
      'metadata[planId]': planId,
      'metadata[planName]': planName,
      'metadata[billingPeriod]': billingPeriod.key,
      'metadata[country]': normalizeCountryCode(country),
      'metadata[trucksCount]': trucksCount.toString(),
      'metadata[trailersCount]': trailersCount.toString(),
      'metadata[vehiclesCount]': vehiclesCount.toString(),
      'metadata[source]': 'ios_driver_app',
    };
    if (slabId != null && slabId.isNotEmpty) {
      body['metadata[slabId]'] = slabId;
    }
    if (slabLabel != null && slabLabel.isNotEmpty) {
      body['metadata[slabLabel]'] = slabLabel;
    }
    if (couponCode != null && couponCode.trim().isNotEmpty) {
      body['metadata[couponCode]'] = couponCode.trim().toUpperCase();
    }

    return _postPaymentIntent(body);
  }

  /// Creates a Stripe PaymentIntent for an accepted mechanic job payment.
  static Future<Map<String, String>> createJobPaymentIntent({
    required double amount,
    required String currencyCode,
    required String customerId,
    required String jobId,
    required String userId,
    required String mechanicId,
    required String mechanicName,
    String serviceName = '',
    String vehicleNumber = '',
  }) async {
    final amountInSmallestUnit = (amount * 100).round();
    if (amountInSmallestUnit <= 0) {
      throw Exception('Job payment amount must be greater than zero.');
    }

    final uid = _auth.currentUser?.uid ?? userId;
    final descParts = [
      'Job #$jobId',
      if (mechanicName.trim().isNotEmpty) mechanicName.trim(),
      if (serviceName.trim().isNotEmpty) serviceName.trim(),
    ];

    final body = <String, String>{
      'amount': amountInSmallestUnit.toString(),
      'currency': currencyCode.toLowerCase(),
      'customer': customerId,
      'automatic_payment_methods[enabled]': 'true',
      'description': descParts.join(' - '),
      'metadata[type]': 'job_payment',
      'metadata[firebaseUid]': uid,
      'metadata[userId]': userId,
      'metadata[jobId]': jobId,
      'metadata[mechanicId]': mechanicId,
      'metadata[mechanicName]': mechanicName,
      'metadata[serviceName]': serviceName,
      'metadata[vehicleNumber]': vehicleNumber,
      'metadata[source]': 'ios_driver_app',
    };

    return _postPaymentIntent(body);
  }

  static Future<Map<String, String>> _postPaymentIntent(
    Map<String, String> body,
  ) async {
    final response = await http.post(
      Uri.parse('$_stripeApiBase/payment_intents'),
      headers: {
        'Authorization': 'Bearer $_secretKey',
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: body,
    );

    final data = _decodeJson(response.body);
    if (response.statusCode < 200 || response.statusCode >= 300) {
      throw Exception(
        _extractStripeError(data, 'Unable to create Stripe payment intent.'),
      );
    }

    final clientSecret = (data['client_secret'] ?? '').toString();
    final paymentIntentId = (data['id'] ?? '').toString();
    if (clientSecret.isEmpty || paymentIntentId.isEmpty) {
      throw Exception('Incomplete PaymentIntent response from Stripe.');
    }

    return {
      'clientSecret': clientSecret,
      'paymentIntentId': paymentIntentId,
    };
  }

  /// Writes a unified tracking record into global `trackjobspayment/{jobId}`
  /// for both Online (Stripe) and COD job payments.
  static Future<void> recordJobPaymentTracking({
    required String jobId,
    required String userId,
    required String mechanicId,
    required String mechanicFallbackName,
    required String payMode,
    required double amount,
    required double arrivalCharges,
    required double fixCharges,
    required double perHourCharges,
    required bool isImage,
    required bool isPriceEnabled,
    Map<String, dynamic>? jobData,
    String currencyCode = 'USD',
    String? paymentIntentId,
    String? stripeCustomerId,
  }) async {
    final currentUser = _auth.currentUser;
    final isOnline = payMode.trim().toLowerCase() == 'online';

    Map<String, dynamic> userData = {};
    Map<String, dynamic> mechanicData = {};
    try {
      final results = await Future.wait([
        if (userId.isNotEmpty) _firestore.collection('Users').doc(userId).get(),
        if (mechanicId.isNotEmpty)
          _firestore.collection('Mechanics').doc(mechanicId).get(),
      ]);
      if (userId.isNotEmpty && results.isNotEmpty && results[0].exists) {
        userData = results[0].data() ?? <String, dynamic>{};
      }
      final mecIndex = userId.isNotEmpty ? 1 : 0;
      if (mechanicId.isNotEmpty &&
          results.length > mecIndex &&
          results[mecIndex].exists) {
        mechanicData = results[mecIndex].data() ?? <String, dynamic>{};
      }
    } catch (_) {}

    // Extract offer details stored inside `jobData['mechanicsOffer']` if present.
    Map<String, dynamic> matchedOffer = {};
    final offers = jobData?['mechanicsOffer'];
    if (offers is List) {
      for (final item in offers) {
        if (item is Map && item['mId']?.toString() == mechanicId) {
          matchedOffer = Map<String, dynamic>.from(item);
          break;
        }
      }
    }

    final resolvedUserName = _firstNonEmpty([
      userData['userName'],
      userData['name'],
      jobData?['userName'],
      currentUser?.displayName,
    ]);
    final resolvedUserEmail = _firstNonEmpty([
      userData['email'],
      currentUser?.email,
    ]);
    final resolvedUserPhone = _firstNonEmpty([
      userData['phoneNumber'],
      jobData?['userPhoneNumber'],
    ]);
    final resolvedUserRole = _firstNonEmpty([
      userData['role'],
      jobData?['role'],
    ]);
    final resolvedAddress = _firstNonEmpty([
      jobData?['userDeliveryAddress'],
      userData['address'],
    ]);

    final resolvedMechanicName = _firstNonEmpty([
      mechanicData['workshopName'],
      mechanicData['name'],
      mechanicData['userName'],
      matchedOffer['mName'],
      mechanicFallbackName,
    ]);
    final resolvedMechanicPhone = _firstNonEmpty([
      mechanicData['phoneNumber'],
      mechanicData['phone'],
      matchedOffer['mNumber'],
    ]);
    final resolvedMechanicEmail = _firstNonEmpty([
      mechanicData['email'],
    ]);
    final resolvedMechanicImage = _firstNonEmpty([
      mechanicData['profilePicture'],
      matchedOffer['mDp'],
    ]);

    final resolvedOrderId = _firstNonEmpty([
      jobData?['orderId'],
      jobId,
    ]);
    final resolvedServiceName = _firstNonEmpty([
      jobData?['selectedService'],
    ]);
    final resolvedVehicleNumber = _firstNonEmpty([
      jobData?['vehicleNumber'],
    ]);
    final resolvedCompanyName = _firstNonEmpty([
      jobData?['companyName'],
      jobData?['myCompany'],
    ]);
    final resolvedOwnerId = _firstNonEmpty([
      jobData?['ownerId'],
      userId,
    ]);

    final paymentStatus = isOnline ? 'paid' : 'cod_pending';
    final paymentMethod = isOnline ? 'stripe' : 'cod';

    final payload = <String, dynamic>{
      'trackingId': jobId,
      'jobId': jobId,
      'orderId': resolvedOrderId,
      'jobStatus': 3,
      'serviceName': resolvedServiceName,
      'vehicleNumber': resolvedVehicleNumber,
      'companyName': resolvedCompanyName,
      'description': (jobData?['description'] ?? '').toString(),
      // Flat user fields for easy querying/filtering
      'userId': userId,
      'ownerId': resolvedOwnerId,
      'paidByUserId': currentUser?.uid ?? userId,
      'userName': resolvedUserName,
      'userEmail': resolvedUserEmail,
      'userPhone': resolvedUserPhone,
      'userRole': resolvedUserRole,
      // Flat mechanic fields for easy querying/filtering
      'mechanicId': mechanicId,
      'mechanicName': resolvedMechanicName,
      'mechanicPhone': resolvedMechanicPhone,
      'mechanicEmail': resolvedMechanicEmail,
      // Flat payment fields for easy querying/filtering
      'payMode': payMode,
      'paymentMethod': paymentMethod,
      'paymentStatus': paymentStatus,
      'currency': currencyCode.toUpperCase(),
      'amount': amount,
      'arrivalCharges': arrivalCharges,
      'fixCharges': fixCharges,
      'perHourCharges': perHourCharges,
      'chargeType': isPriceEnabled ? 'fix_charges' : 'arrival_charges',
      'paymentStage': 'upfront',
      'upfrontAmount': amount,
      'upfrontPayMode': payMode,
      'upfrontPaymentStatus': paymentStatus,
      'stripePaymentIntentId': paymentIntentId ?? '',
      'stripeCustomerId': stripeCustomerId ?? '',
      // Grouped details for clean inspection in Firestore Console
      'userDetails': {
        'userId': userId,
        'ownerId': resolvedOwnerId,
        'paidByUserId': currentUser?.uid ?? userId,
        'name': resolvedUserName,
        'email': resolvedUserEmail,
        'phone': resolvedUserPhone,
        'role': resolvedUserRole,
        'address': resolvedAddress,
      },
      'mechanicDetails': {
        'mechanicId': mechanicId,
        'name': resolvedMechanicName,
        'phone': resolvedMechanicPhone,
        'email': resolvedMechanicEmail,
        'imageUrl': resolvedMechanicImage,
        'arrivalCharges': arrivalCharges,
        'fixCharges': fixCharges,
        'perHourCharges': perHourCharges,
      },
      'paymentDetails': {
        'payMode': payMode,
        'paymentMethod': paymentMethod,
        'paymentStatus': paymentStatus,
        'currency': currencyCode.toUpperCase(),
        'amount': amount,
        'upfrontAmount': amount,
        'arrivalCharges': arrivalCharges,
        'fixCharges': fixCharges,
        'perHourCharges': perHourCharges,
        'stripePaymentIntentId': paymentIntentId ?? '',
        'stripeCustomerId': stripeCustomerId ?? '',
        'paidAt': FieldValue.serverTimestamp(),
      },
      'source': 'ios_driver_app',
      'paidAt': FieldValue.serverTimestamp(),
      'createdAt': FieldValue.serverTimestamp(),
      'updatedAt': FieldValue.serverTimestamp(),
    };

    await _firestore
        .collection('trackjobspayment')
        .doc(jobId)
        .set(payload, SetOptions(merge: true));
  }

  /// Updates `trackjobspayment/{jobId}` when the remaining per-hour balance
  /// is paid at customer completion sign-off (`status == 5`).
  static Future<void> recordFinalJobPaymentTracking({
    required String jobId,
    required String payMode,
    required double finalAmount,
    required double upfrontAmount,
    required double hoursWorked,
    required double perHourCharges,
    required double perHourTotal,
    double? calculatedAmount,
    String currencyCode = 'USD',
    String? paymentIntentId,
    String? stripeCustomerId,
  }) async {
    final isOnline = payMode.trim().toLowerCase() == 'online';
    final finalPaymentStatus = isOnline ? 'paid' : 'cod_pending';
    final finalPaymentMethod = isOnline ? 'stripe' : 'cod';
    final totalAmount = upfrontAmount + finalAmount;

    await _firestore.collection('trackjobspayment').doc(jobId).set(
      {
        'jobStatus': 5,
        'paymentStage': 'completed',
        'finalPayMode': payMode,
        'finalPaymentMethod': finalPaymentMethod,
        'finalPaymentStatus': finalPaymentStatus,
        'finalAmount': finalAmount,
        if (calculatedAmount != null) 'finalCalculatedAmount': calculatedAmount,
        'upfrontAmount': upfrontAmount,
        'amount': totalAmount,
        'hoursWorked': hoursWorked,
        'perHourCharges': perHourCharges,
        'perHourTotal': perHourTotal,
        'currency': currencyCode.toUpperCase(),
        if (paymentIntentId != null && paymentIntentId.isNotEmpty)
          'finalStripePaymentIntentId': paymentIntentId,
        if (stripeCustomerId != null && stripeCustomerId.isNotEmpty)
          'finalStripeCustomerId': stripeCustomerId,
        'finalPaymentDetails': {
          'payMode': payMode,
          'paymentMethod': finalPaymentMethod,
          'paymentStatus': finalPaymentStatus,
          'currency': currencyCode.toUpperCase(),
          'amount': finalAmount,
          if (calculatedAmount != null) 'calculatedAmount': calculatedAmount,
          'hoursWorked': hoursWorked,
          'perHourCharges': perHourCharges,
          'perHourTotal': perHourTotal,
          'stripePaymentIntentId': paymentIntentId ?? '',
          'stripeCustomerId': stripeCustomerId ?? '',
          'paidAt': FieldValue.serverTimestamp(),
        },
        'finalPaidAt': FieldValue.serverTimestamp(),
        'updatedAt': FieldValue.serverTimestamp(),
      },
      SetOptions(merge: true),
    );
  }

  static String _firstNonEmpty(List<dynamic> candidates) {
    for (final item in candidates) {
      final value = (item ?? '').toString().trim();
      if (value.isNotEmpty) return value;
    }
    return '';
  }

  /// Records and activates an Owner subscription across all 3 Firestore locations
  /// matching rabbit-web-app `recordAndActivateOwnerSubscription`:
  /// 1. `subscriptionPurchases/{purchaseId}`
  /// 2. `Users/{ownerUid}`
  /// 3. `Users/{ownerUid}/subscriptions/{purchaseId}`
  static Future<String> recordAndActivateOwnerSubscription({
    required String ownerUid,
    required SubscriptionPlanModel plan,
    required PackagePriceCalculation quote,
    required double paidAmount,
    required String paymentMethod,
    String? paymentIntentId,
    String? stripeCustomerId,
    String? couponId,
    String? couponCode,
    double discountAmount = 0,
  }) async {
    final userRef = _firestore.collection('Users').doc(ownerUid);
    final userSnap = await userRef.get();
    final userData = userSnap.data() ?? <String, dynamic>{};

    final purchaseRef = _firestore.collection('subscriptionPurchases').doc();
    final purchaseId = purchaseRef.id;

    final now = DateTime.now();
    final expiresAt = quote.billingPeriod == SubscriptionBillingPeriod.yearly
        ? DateTime(now.year + 1, now.month, now.day, now.hour, now.minute)
        : DateTime(now.year, now.month + 1, now.day, now.hour, now.minute);

    final slabLabel = quote.combinedSlabLabel;

    final normalizedCountry = normalizeCountryCode(quote.currencyCode == 'CAD'
        ? 'CA'
        : quote.currencyCode == 'MXN'
            ? 'MX'
            : quote.currencyCode == 'GBP'
                ? 'UK'
                : quote.currencyCode == 'AUD'
                    ? 'AU'
                    : 'USA');

    final purchasePayload = <String, dynamic>{
      'id': purchaseId,
      'userId': ownerUid,
      'userEmail': (userData['email'] ?? _auth.currentUser?.email ?? '').toString(),
      'userName': (userData['userName'] ?? userData['name'] ?? '').toString(),
      'userPhone': (userData['phoneNumber'] ?? '').toString(),
      'userRole': (userData['role'] ?? 'Owner').toString(),
      'planId': plan.id,
      'planName': plan.name,
      'slabId': quote.slab?.id ?? '',
      'slabLabel': slabLabel,
      'billingPeriod': quote.billingPeriod.key,
      'country': normalizedCountry,
      'currency': quote.currencyCode,
      'amount': paidAmount,
      'originalAmount': quote.basePrice,
      'discountAmount': discountAmount,
      if (couponId != null && couponId.isNotEmpty) 'couponId': couponId,
      'couponCode': (couponCode ?? '').trim().toUpperCase(),
      'truckSlabLabel': quote.truckSlab?.displayRangeLabel ?? '',
      'trailerSlabLabel': quote.trailerSlab?.displayRangeLabel ?? '',
      'trucksCount': quote.trucksCount,
      'trailersCount': quote.trailersCount,
      'vehiclesCount': quote.vehiclesCount,
      'status': 'active',
      'paymentMethod': paymentMethod,
      'stripePaymentIntentId': paymentIntentId ?? '',
      'stripeCustomerId':
          stripeCustomerId ?? (userData['stripeCustomerId'] ?? '').toString(),
      'source': 'ios_driver_app',
      'purchasedAt': Timestamp.fromDate(now),
      'expiresAt': Timestamp.fromDate(expiresAt),
      'createdAt': FieldValue.serverTimestamp(),
      'updatedAt': FieldValue.serverTimestamp(),
    };

    final currentSubSummary = <String, dynamic>{
      'purchaseId': purchaseId,
      'planId': plan.id,
      'planName': plan.name,
      'slabId': quote.slab?.id ?? '',
      'slabLabel': slabLabel,
      'billingPeriod': quote.billingPeriod.key,
      'country': normalizedCountry,
      'currency': quote.currencyCode,
      'amount': paidAmount,
      'trucksCount': quote.trucksCount,
      'trailersCount': quote.trailersCount,
      'vehiclesCount': quote.vehiclesCount,
      'status': 'active',
      'paymentMethod': paymentMethod,
      'stripePaymentIntentId': paymentIntentId ?? '',
      'purchasedAt': Timestamp.fromDate(now),
      'expiresAt': Timestamp.fromDate(expiresAt),
      'updatedAt': FieldValue.serverTimestamp(),
    };

    final batch = _firestore.batch();
    batch.set(purchaseRef, purchasePayload);
    batch.set(
      userRef.collection('subscriptions').doc(purchaseId),
      purchasePayload,
    );
    batch.set(
      userRef,
      {
        'isSubscriptionPurchase': true,
        'vehicleRange': slabLabel,
        'country': normalizedCountry,
        'currentSubscription': currentSubSummary,
        if (stripeCustomerId != null && stripeCustomerId.isNotEmpty)
          'stripeCustomerId': stripeCustomerId,
        'updatedAt': FieldValue.serverTimestamp(),
      },
      SetOptions(merge: true),
    );

    await batch.commit();

    // Increment Firestore coupon usage if a dynamic coupon was applied.
    final resolvedCouponId = (couponId ?? '').trim();
    final upperCode = (couponCode ?? '').trim().toUpperCase();
    if (resolvedCouponId.isNotEmpty) {
      try {
        await _firestore.collection('coupons').doc(resolvedCouponId).update({
          'usedCount': FieldValue.increment(1),
        });
      } catch (_) {}
    } else if (upperCode.isNotEmpty) {
      try {
        final couponSnap = await _firestore
            .collection('coupons')
            .where('code', isEqualTo: upperCode)
            .limit(1)
            .get();
        if (couponSnap.docs.isNotEmpty) {
          await couponSnap.docs.first.reference.update({
            'usedCount': FieldValue.increment(1),
          });
        }
      } catch (_) {}
    }

    return purchaseId;
  }

  static Map<String, dynamic> _decodeJson(String raw) {
    try {
      final parsed = jsonDecode(raw);
      if (parsed is Map<String, dynamic>) return parsed;
    } catch (_) {}
    return <String, dynamic>{};
  }

  static String _extractStripeError(
    Map<String, dynamic> data,
    String fallback,
  ) {
    final err = data['error'];
    if (err is Map && err['message'] != null) {
      return err['message'].toString();
    }
    return fallback;
  }
}
