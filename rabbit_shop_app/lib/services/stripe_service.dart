import 'dart:convert';
import 'dart:developer';
import 'package:http/http.dart' as http;
import 'package:url_launcher/url_launcher.dart';
import '../models/subscription_plan_model.dart';

class StripeSubscriptionService {
  // Stripe Secret Key configured for Treno Mechanic
  static const String _stripeSecretKey =
      "sk_test_51UYDHhL5mYTwSQEjlWPNMmrkqvwFqrbVimTjTeE4bRASPVSmU4Pn5JNFaZlaMTRPNBXQU2IPep99OPAeozqcJjdS00GxWfaD3e";

  /// Maps plan duration to Stripe recurring interval
  static Map<String, dynamic> _mapDurationToStripeInterval(String durationStr) {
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

  /// Dynamically creates a Stripe Checkout Session for recurring subscription
  /// and opens it in an in-app browser view (SFSafariViewController) with Apple Pay & Card support.
  static Future<bool> startCheckoutSession({
    required String mechanicId,
    required String userEmail,
    required SubscriptionPlanModel plan,
  }) async {
    // 1. If plan has a pre-configured Stripe payment link or checkout URL, use it directly
    final directUrl = plan.checkoutUrl ?? plan.paymentLink;
    if (directUrl != null && directUrl.trim().isNotEmpty) {
      final uri = Uri.parse(directUrl.trim());
      if (await canLaunchUrl(uri)) {
        await launchUrl(uri, mode: LaunchMode.inAppBrowserView);
        return true;
      }
    }

    // 2. Otherwise dynamically create a Stripe Checkout Session via Stripe API
    try {
      final finalPrice = plan.discountPrice ?? plan.price;
      final unitAmountCents = (finalPrice * 100).round();
      final intervalInfo = _mapDurationToStripeInterval(plan.duration);

      final url = Uri.parse("https://api.stripe.com/v1/checkout/sessions");

      final body = {
        'mode': 'subscription',
        'client_reference_id': mechanicId,
        'customer_email': userEmail.trim(),
        'line_items[0][price_data][currency]': plan.currency.toLowerCase(),
        'line_items[0][price_data][unit_amount]': unitAmountCents.toString(),
        'line_items[0][price_data][product_data][name]':
            'Treno Mechanic — ${plan.name}',
        'line_items[0][price_data][product_data][description]':
            'Commercial workshop & technician membership (${plan.duration})',
        'line_items[0][price_data][product_data][metadata][planId]': plan.id,
        'line_items[0][price_data][product_data][metadata][mechanicId]':
            mechanicId,
        'line_items[0][price_data][recurring][interval]':
            intervalInfo['interval'],
        'line_items[0][price_data][recurring][interval_count]':
            intervalInfo['interval_count'].toString(),
        'line_items[0][quantity]': '1',
        'subscription_data[metadata][mechanicId]': mechanicId,
        'subscription_data[metadata][planId]': plan.id,
        'subscription_data[metadata][planName]': plan.name,
        'subscription_data[metadata][duration]': plan.duration,
        'metadata[mechanicId]': mechanicId,
        'metadata[planId]': plan.id,
        'metadata[planName]': plan.name,
        'success_url': 'https://rabbit-service-d3d90.web.app/subscription/success?session_id={CHECKOUT_SESSION_ID}',
        'cancel_url': 'https://rabbit-service-d3d90.web.app/subscription/cancel',
      };

      final response = await http.post(
        url,
        headers: {
          'Authorization': 'Bearer $_stripeSecretKey',
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: body,
      );

      final resData = jsonDecode(response.body);

      if (response.statusCode >= 200 && response.statusCode < 300) {
        final checkoutUrl = resData['url'] as String?;
        if (checkoutUrl != null) {
          final uri = Uri.parse(checkoutUrl);
          await launchUrl(uri, mode: LaunchMode.inAppBrowserView);
          return true;
        }
      } else {
        log("Stripe checkout session error: ${resData['error']?['message']}");
      }
    } catch (e) {
      log("Error starting Stripe checkout session: $e");
    }

    return false;
  }
}
