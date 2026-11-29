import 'dart:convert';
import 'dart:developer';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:http/http.dart' as http;
import '../models/subscription_plan_model.dart';
import 'commission_service.dart';

class StripeBackendService {
  // Stripe API Keys (Test Mode)
  static const String publishableKey =
      "pk_test_51UYDHhL5mYTwSQEjCvkAldvfP5T5XTybvOAm61HCEomVdmQeahVhoUXechAV8x6rAi3fTVbBeAiMzqCyhhmJ1T7F00ZE45RhjL";

  static const String _secretKey =
      "sk_test_51UYDHhL5mYTwSQEjlWPNMmrkqvwFqrbVimTjTeE4bRASPVSmU4Pn5JNFaZlaMTRPNBXQU2IPep99OPAeozqcJjdS00GxWfaD3e";

  static const String _stripeApiVersion = "2024-06-20";

  /// Map duration string to Stripe recurring interval
  static Map<String, dynamic> mapDurationToStripeInterval(String durationStr) {
    final norm = durationStr.toLowerCase().trim();
    if (norm.contains("day") || norm.contains("daily")) {
      final isTwo = norm.contains("2");
      return {'interval': 'day', 'interval_count': isTwo ? 2 : 1};
    }
    if (norm.contains("year") || norm.contains("annual")) {
      return {'interval': 'year', 'interval_count': 1};
    }
    if (norm.contains("quarter")) {
      return {'interval': 'month', 'interval_count': 3};
    }
    if (norm.contains("semi") || norm.contains("6 month")) {
      return {'interval': 'month', 'interval_count': 6};
    }
    if (norm.contains("week")) {
      return {'interval': 'week', 'interval_count': 1};
    }
    return {'interval': 'month', 'interval_count': 1};
  }

  /// 1. Finds existing Stripe Customer or creates a new one
  static Future<String> getOrCreateCustomer({
    required String mechanicId,
    required String email,
    String? name,
  }) async {
    try {
      final cleanEmail = email.trim().toLowerCase();

      // Check if mechanic already has a saved stripeCustomerId in Firestore
      final mechDoc = await FirebaseFirestore.instance
          .collection('Mechanics')
          .doc(mechanicId)
          .get();

      if (mechDoc.exists) {
        final existingId = mechDoc.data()?['stripeCustomerId'] as String?;
        if (existingId != null && existingId.startsWith('cus_')) {
          return existingId;
        }
      }

      // Search in Stripe by email
      if (cleanEmail.isNotEmpty) {
        final listRes = await http.get(
          Uri.parse(
              "https://api.stripe.com/v1/customers?email=$cleanEmail&limit=1"),
          headers: {'Authorization': 'Bearer $_secretKey'},
        );
        if (listRes.statusCode == 200) {
          final listData = jsonDecode(listRes.body);
          final data = listData['data'] as List?;
          if (data != null && data.isNotEmpty) {
            final custId = data[0]['id'] as String;
            await _saveCustomerId(mechanicId, custId);
            return custId;
          }
        }
      }

      // Create new Stripe Customer
      final body = {
        'email': cleanEmail,
        'metadata[mechanicId]': mechanicId,
        'metadata[platform]': 'Treno Mechanic Mobile App',
      };
      if (name != null && name.trim().isNotEmpty) {
        body['name'] = name.trim();
      }

      final createRes = await http.post(
        Uri.parse("https://api.stripe.com/v1/customers"),
        headers: {
          'Authorization': 'Bearer $_secretKey',
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: body,
      );

      if (createRes.statusCode >= 200 && createRes.statusCode < 300) {
        final resData = jsonDecode(createRes.body);
        final custId = resData['id'] as String;
        await _saveCustomerId(mechanicId, custId);
        return custId;
      } else {
        throw Exception("Failed to create Stripe customer: ${createRes.body}");
      }
    } catch (e) {
      log("Stripe getOrCreateCustomer error: $e");
      rethrow;
    }
  }

  static Future<void> _saveCustomerId(
      String mechanicId, String customerId) async {
    try {
      await FirebaseFirestore.instance
          .collection('Mechanics')
          .doc(mechanicId)
          .set({'stripeCustomerId': customerId}, SetOptions(merge: true));
    } catch (e) {
      log("Error saving stripeCustomerId to Firestore: $e");
    }
  }

  /// 2. Creates an Ephemeral Key for the customer to authorize PaymentSheet
  static Future<String> createEphemeralKey(String customerId) async {
    final res = await http.post(
      Uri.parse("https://api.stripe.com/v1/ephemeral_keys"),
      headers: {
        'Authorization': 'Bearer $_secretKey',
        'Stripe-Version': _stripeApiVersion,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: {'customer': customerId},
    );

    if (res.statusCode >= 200 && res.statusCode < 300) {
      final resData = jsonDecode(res.body);
      return resData['secret'] as String;
    } else {
      throw Exception("Failed to create ephemeral key: ${res.body}");
    }
  }

  /// 3. Creates a PaymentIntent configured for subscription activation & future recurring autopay
  static Future<Map<String, dynamic>> createSubscriptionPaymentIntent({
    required String customerId,
    required String mechanicId,
    required SubscriptionPlanModel plan,
    required String userEmail,
  }) async {
    final finalPrice = plan.discountPrice ?? plan.price;
    final unitAmountCents = (finalPrice * 100).round();

    final body = {
      'customer': customerId,
      'amount': unitAmountCents.toString(),
      'currency': plan.currency.toLowerCase(),
      'setup_future_usage': 'off_session', // Saves card for recurring autopay
      'automatic_payment_methods[enabled]': 'true',
      'description':
          'Treno Mechanic Subscription: ${plan.name} (${plan.duration})',
      'metadata[mechanicId]': mechanicId,
      'metadata[planId]': plan.id,
      'metadata[planName]': plan.name,
      'metadata[duration]': plan.duration,
      'metadata[userEmail]': userEmail,
      'metadata[source]': 'ios_native_payment_sheet',
    };

    final res = await http.post(
      Uri.parse("https://api.stripe.com/v1/payment_intents"),
      headers: {
        'Authorization': 'Bearer $_secretKey',
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: body,
    );

    if (res.statusCode >= 200 && res.statusCode < 300) {
      final resData = jsonDecode(res.body);
      return {
        'clientSecret': resData['client_secret'] as String,
        'paymentIntentId': resData['id'] as String,
      };
    } else {
      throw Exception("Failed to create PaymentIntent: ${res.body}");
    }
  }

  /// 4. Synchronously records and activates the subscription in Firestore
  static Future<void> recordAndActivateSubscription({
    required String mechanicId,
    required String userEmail,
    required SubscriptionPlanModel plan,
    required String stripeCustomerId,
    String? stripePaymentIntentId,
  }) async {
    final now = DateTime.now();
    final nowIso = now.toIso8601String();
    final finalPrice = plan.discountPrice ?? plan.price;

    // Calculate billing end period
    final intervalInfo = mapDurationToStripeInterval(plan.duration);
    final String interval = intervalInfo['interval'];
    final int intervalCount = intervalInfo['interval_count'] ?? 1;

    DateTime periodEnd = now;
    if (interval == 'day') {
      periodEnd = now.add(Duration(days: intervalCount));
    } else if (interval == 'week') {
      periodEnd = now.add(Duration(days: 7 * intervalCount));
    } else if (interval == 'year') {
      periodEnd = DateTime(now.year + intervalCount, now.month, now.day);
    } else {
      periodEnd = DateTime(now.year, now.month + intervalCount, now.day);
    }

    // Freeze the plan's commission settings for this subscriber
    final commissionSnapshot = await CommissionService.snapshotForPlan(plan.id);

    final currentSubSnapshot = {
      'commission': commissionSnapshot,
      'planId': plan.id,
      'planName': plan.name,
      'duration': plan.duration,
      'amountPaid': finalPrice,
      'originalPrice': plan.price,
      'discountPrice': plan.discountPrice,
      'currency': plan.currency,
      'status': 'active',
      'autoPay': true,
      'paymentMethod': 'stripe_native_sheet',
      'stripeCustomerId': stripeCustomerId,
      'stripePaymentIntentId': stripePaymentIntentId,
      'purchasedAt': nowIso,
      'currentPeriodStart': nowIso,
      'currentPeriodEnd': periodEnd.toIso8601String(),
      'features': plan.features,
    };

    // 1. Update Mechanics document
    await FirebaseFirestore.instance
        .collection('Mechanics')
        .doc(mechanicId)
        .set({
      'isSubscriptionPurchase': true,
      'subscriptionPlan': plan.name,
      'subscriptionPlanId': plan.id,
      'stripeCustomerId': stripeCustomerId,
      'currentSubscription': currentSubSnapshot,
      'updated_at': FieldValue.serverTimestamp(),
    }, SetOptions(merge: true));

    // 2. Add to subscriptions audit subcollection
    final purchaseId =
        stripePaymentIntentId ?? 'sub_${now.millisecondsSinceEpoch}';
    await FirebaseFirestore.instance
        .collection('Mechanics')
        .doc(mechanicId)
        .collection('subscriptions')
        .doc(purchaseId)
        .set({
      ...currentSubSnapshot,
      'createdAt': FieldValue.serverTimestamp(),
    }, SetOptions(merge: true));

    log("Subscription '${plan.name}' activated for mechanic $mechanicId");
  }
}
