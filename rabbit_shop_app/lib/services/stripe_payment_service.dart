import 'dart:developer';
import 'package:flutter/material.dart';
import 'package:flutter_stripe/flutter_stripe.dart';
import '../models/subscription_plan_model.dart';
import '../utils/constants.dart';
import 'stripe_backend_service.dart';

enum StripePaymentStatus { success, cancelled, failed }

class StripePaymentResult {
  final StripePaymentStatus status;
  final String? message;
  final String? paymentIntentId;

  StripePaymentResult({
    required this.status,
    this.message,
    this.paymentIntentId,
  });

  bool get isSuccess => status == StripePaymentStatus.success;
  bool get isCancelled => status == StripePaymentStatus.cancelled;
  bool get isFailed => status == StripePaymentStatus.failed;

  factory StripePaymentResult.success({String? message, String? paymentIntentId}) {
    return StripePaymentResult(
      status: StripePaymentStatus.success,
      message: message ?? "Subscription activated successfully!",
      paymentIntentId: paymentIntentId,
    );
  }

  factory StripePaymentResult.cancelled() {
    return StripePaymentResult(
      status: StripePaymentStatus.cancelled,
      message: "Payment was cancelled.",
    );
  }

  factory StripePaymentResult.failed(String errorMessage) {
    return StripePaymentResult(
      status: StripePaymentStatus.failed,
      message: errorMessage,
    );
  }
}

class StripePaymentService {
  /// 1. Initialize Stripe Native SDK
  static Future<void> initialize() async {
    try {
      Stripe.publishableKey = StripeBackendService.publishableKey;
      Stripe.merchantIdentifier = 'merchant.com.treno.mechanic';
      await Stripe.instance.applySettings();
      log("Flutter Stripe Native SDK initialized successfully");
    } catch (e) {
      log("Error initializing Flutter Stripe SDK: $e");
    }
  }

  /// 2. Orchestrates native Apple/Android PaymentSheet for subscription
  static Future<StripePaymentResult> presentSubscriptionPaymentSheet({
    required String mechanicId,
    required String userEmail,
    String? userName,
    required SubscriptionPlanModel plan,
  }) async {
    try {
      log("Starting Native Stripe PaymentSheet flow for plan ${plan.name}...");

      // Step A: Get or create customer in Stripe
      final customerId = await StripeBackendService.getOrCreateCustomer(
        mechanicId: mechanicId,
        email: userEmail,
        name: userName,
      );

      // Step B: Generate Ephemeral Key for customer session
      final ephemeralKey =
          await StripeBackendService.createEphemeralKey(customerId);

      // Step C: Create PaymentIntent with setup_future_usage for auto-pay
      final piData = await StripeBackendService.createSubscriptionPaymentIntent(
        customerId: customerId,
        mechanicId: mechanicId,
        plan: plan,
        userEmail: userEmail,
      );

      final clientSecret = piData['clientSecret'] as String;
      final paymentIntentId = piData['paymentIntentId'] as String;

      // Step D: Initialize Native PaymentSheet
      await Stripe.instance.initPaymentSheet(
        paymentSheetParameters: SetupPaymentSheetParameters(
          paymentIntentClientSecret: clientSecret,
          customerEphemeralKeySecret: ephemeralKey,
          customerId: customerId,
          merchantDisplayName: 'Treno Workshop & Roadside Services',
          appearance: const PaymentSheetAppearance(
            colors: PaymentSheetAppearanceColors(
              primary: kPrimary, // App primary brand color
            ),
          ),
          applePay: const PaymentSheetApplePay(
            merchantCountryCode: 'US',
          ),
          googlePay: const PaymentSheetGooglePay(
            merchantCountryCode: 'US',
            testEnv: true,
          ),
        ),
      );

      // Step E: Present Native iOS/Android PaymentSheet
      await Stripe.instance.presentPaymentSheet();

      log("Native PaymentSheet completed successfully. Activating subscription in database...");

      // Step F: Synchronously activate subscription in Firestore
      await StripeBackendService.recordAndActivateSubscription(
        mechanicId: mechanicId,
        userEmail: userEmail,
        plan: plan,
        stripeCustomerId: customerId,
        stripePaymentIntentId: paymentIntentId,
      );

      return StripePaymentResult.success(
        message: "Your subscription to ${plan.name} is now active!",
        paymentIntentId: paymentIntentId,
      );
    } on StripeException catch (e) {
      log("StripeException encountered: ${e.error.code} - ${e.error.localizedMessage}");
      if (e.error.code == FailureCode.Canceled) {
        return StripePaymentResult.cancelled();
      }
      return StripePaymentResult.failed(
        e.error.localizedMessage ?? "Payment was declined or failed.",
      );
    } catch (e) {
      log("Unexpected error during Native Stripe PaymentSheet: $e");
      return StripePaymentResult.failed(e.toString());
    }
  }
}
