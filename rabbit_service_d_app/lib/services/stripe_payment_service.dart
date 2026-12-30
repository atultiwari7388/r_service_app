import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter_stripe/flutter_stripe.dart';
import 'package:regal_service_d_app/models/owner_subscription_model.dart';
import 'package:regal_service_d_app/services/stripe_backend_service.dart';
import 'package:regal_service_d_app/utils/constants.dart';

/// Result returned from a subscription payment or free coupon activation.
class StripePaymentResult {
  final bool success;
  final bool cancelled;
  final String? purchaseId;
  final String? paymentIntentId;
  final String? customerId;
  final String? errorMessage;

  const StripePaymentResult({
    required this.success,
    this.cancelled = false,
    this.purchaseId,
    this.paymentIntentId,
    this.customerId,
    this.errorMessage,
  });
}

/// Orchestrates `flutter_stripe` PaymentSheet checkouts for Owner subscriptions.
class StripePaymentService {
  StripePaymentService._();

  static bool _initialized = false;

  /// Configures the Stripe SDK publishable key and applies settings.
  static Future<void> initialize() async {
    if (_initialized) return;
    Stripe.publishableKey = StripeBackendService.publishableKey;
    await Stripe.instance.applySettings();
    _initialized = true;
  }

  /// Processes a paid Owner subscription via Stripe PaymentSheet and activates Firestore access.
  static Future<StripePaymentResult> processSubscriptionPayment({
    required SubscriptionPlanModel plan,
    required PackagePriceCalculation quote,
    required double finalAmount,
    required String country,
    String? couponId,
    String? couponCode,
    double discountAmount = 0,
    String? customerName,
    String? customerEmail,
    String? customerPhone,
  }) async {
    final currentUser = FirebaseAuth.instance.currentUser;
    if (currentUser == null) {
      return const StripePaymentResult(
        success: false,
        errorMessage: 'Please sign in before purchasing a subscription.',
      );
    }

    try {
      await initialize();

      final customerId = await StripeBackendService.getOrCreateCustomer(
        uid: currentUser.uid,
        email: customerEmail ?? currentUser.email,
        name: customerName ?? currentUser.displayName,
        phone: customerPhone,
      );

      final ephemeralKeySecret =
          await StripeBackendService.createEphemeralKey(customerId);

      final intent = await StripeBackendService.createSubscriptionPaymentIntent(
        amount: finalAmount,
        currencyCode: quote.currencyCode,
        customerId: customerId,
        planId: plan.id,
        planName: plan.name,
        billingPeriod: quote.billingPeriod,
        country: country,
        trucksCount: quote.trucksCount,
        trailersCount: quote.trailersCount,
        slabId: quote.slab?.id,
        slabLabel: quote.slab?.label,
        couponCode: couponCode,
      );

      final clientSecret = intent['clientSecret']!;
      final paymentIntentId = intent['paymentIntentId']!;

      await _initAndPresentSheet(
        clientSecret: clientSecret,
        customerId: customerId,
        ephemeralKeySecret: ephemeralKeySecret,
        countryCode: country,
        currencyCode: quote.currencyCode,
        email: customerEmail ?? currentUser.email,
        name: customerName ?? currentUser.displayName,
        phone: customerPhone,
      );

      final purchaseId =
          await StripeBackendService.recordAndActivateOwnerSubscription(
        ownerUid: currentUser.uid,
        plan: plan,
        quote: quote,
        paidAmount: finalAmount,
        paymentMethod: 'stripe',
        paymentIntentId: paymentIntentId,
        stripeCustomerId: customerId,
        couponId: couponId,
        couponCode: couponCode,
        discountAmount: discountAmount,
      );

      return StripePaymentResult(
        success: true,
        purchaseId: purchaseId,
        paymentIntentId: paymentIntentId,
        customerId: customerId,
      );
    } on StripeException catch (e) {
      if (e.error.code == FailureCode.Canceled) {
        return const StripePaymentResult(
          success: false,
          cancelled: true,
          errorMessage: 'Payment was cancelled.',
        );
      }
      return StripePaymentResult(
        success: false,
        errorMessage: e.error.localizedMessage ??
            'Stripe payment failed. Please try again.',
      );
    } catch (e) {
      return StripePaymentResult(
        success: false,
        errorMessage: e.toString().replaceFirst('Exception: ', ''),
      );
    }
  }

  /// Processes an Online Stripe PaymentSheet payment for an accepted mechanic job.
  static Future<StripePaymentResult> processJobPayment({
    required double amount,
    required String jobId,
    required String userId,
    required String mechanicId,
    required String mechanicName,
    String serviceName = '',
    String vehicleNumber = '',
    String countryCode = 'USA',
    String currencyCode = 'USD',
    String? customerName,
    String? customerEmail,
    String? customerPhone,
  }) async {
    final currentUser = FirebaseAuth.instance.currentUser;
    if (currentUser == null) {
      return const StripePaymentResult(
        success: false,
        errorMessage: 'Please sign in before paying for this job.',
      );
    }

    if (amount <= 0) {
      return const StripePaymentResult(
        success: false,
        errorMessage: 'Payment amount must be greater than \$0.00.',
      );
    }

    try {
      await initialize();

      final customerId = await StripeBackendService.getOrCreateCustomer(
        uid: currentUser.uid,
        email: customerEmail ?? currentUser.email,
        name: customerName ?? currentUser.displayName,
        phone: customerPhone,
      );

      final ephemeralKeySecret =
          await StripeBackendService.createEphemeralKey(customerId);

      final intent = await StripeBackendService.createJobPaymentIntent(
        amount: amount,
        currencyCode: currencyCode,
        customerId: customerId,
        jobId: jobId,
        userId: userId,
        mechanicId: mechanicId,
        mechanicName: mechanicName,
        serviceName: serviceName,
        vehicleNumber: vehicleNumber,
      );

      final clientSecret = intent['clientSecret']!;
      final paymentIntentId = intent['paymentIntentId']!;

      await _initAndPresentSheet(
        clientSecret: clientSecret,
        customerId: customerId,
        ephemeralKeySecret: ephemeralKeySecret,
        countryCode: countryCode,
        currencyCode: currencyCode,
        email: customerEmail ?? currentUser.email,
        name: customerName ?? currentUser.displayName,
        phone: customerPhone,
      );

      return StripePaymentResult(
        success: true,
        paymentIntentId: paymentIntentId,
        customerId: customerId,
      );
    } on StripeException catch (e) {
      if (e.error.code == FailureCode.Canceled) {
        return const StripePaymentResult(
          success: false,
          cancelled: true,
          errorMessage: 'Payment was cancelled.',
        );
      }
      return StripePaymentResult(
        success: false,
        errorMessage: e.error.localizedMessage ??
            'Stripe payment failed. Please try again.',
      );
    } catch (e) {
      return StripePaymentResult(
        success: false,
        errorMessage: e.toString().replaceFirst('Exception: ', ''),
      );
    }
  }

  static Future<void> _initAndPresentSheet({
    required String clientSecret,
    required String customerId,
    required String ephemeralKeySecret,
    required String countryCode,
    required String currencyCode,
    String? email,
    String? name,
    String? phone,
  }) async {
    await Stripe.instance.initPaymentSheet(
      paymentSheetParameters: SetupPaymentSheetParameters(
        paymentIntentClientSecret: clientSecret,
        customerId: customerId,
        customerEphemeralKeySecret: ephemeralKeySecret,
        merchantDisplayName: 'Trenoops',
        googlePay: PaymentSheetGooglePay(
          merchantCountryCode: _googleMerchantCountry(countryCode),
          currencyCode: currencyCode,
          testEnv: true,
        ),
        appearance: PaymentSheetAppearance(
          colors: PaymentSheetAppearanceColors(
            primary: kPrimary,
            background: kWhite,
            componentBackground: kLightWhite,
            componentBorder: kGrayLight,
            componentDivider: kGrayLight,
            primaryText: kDark,
            secondaryText: kGray,
            componentText: kDark,
            placeholderText: kGray,
          ),
          shapes: const PaymentSheetShape(
            borderRadius: 12,
            borderWidth: 1,
          ),
        ),
        billingDetails: BillingDetails(
          email: email,
          name: name,
          phone: phone,
        ),
      ),
    );

    await Stripe.instance.presentPaymentSheet();
  }

  /// Activates a $0 subscription (e.g. 100% coupon) directly without charging Stripe.
  static Future<StripePaymentResult> activateFreeSubscription({
    required SubscriptionPlanModel plan,
    required PackagePriceCalculation quote,
    String? couponId,
    String? couponCode,
    double discountAmount = 0,
  }) async {
    final currentUser = FirebaseAuth.instance.currentUser;
    if (currentUser == null) {
      return const StripePaymentResult(
        success: false,
        errorMessage: 'Please sign in before activating a subscription.',
      );
    }

    try {
      final purchaseId =
          await StripeBackendService.recordAndActivateOwnerSubscription(
        ownerUid: currentUser.uid,
        plan: plan,
        quote: quote,
        paidAmount: 0,
        paymentMethod: 'free_coupon',
        couponId: couponId,
        couponCode: couponCode,
        discountAmount: discountAmount,
      );

      return StripePaymentResult(
        success: true,
        purchaseId: purchaseId,
      );
    } catch (e) {
      return StripePaymentResult(
        success: false,
        errorMessage: e.toString().replaceFirst('Exception: ', ''),
      );
    }
  }

  static String _googleMerchantCountry(String country) {
    switch (country.toUpperCase()) {
      case 'CA':
        return 'CA';
      case 'MX':
        return 'MX';
      case 'UK':
        return 'GB';
      case 'AU':
        return 'AU';
      default:
        return 'US';
    }
  }
}
