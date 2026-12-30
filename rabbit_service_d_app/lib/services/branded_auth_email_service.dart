import 'package:cloud_functions/cloud_functions.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/foundation.dart';

enum BrandedAuthEmailStatus { sent, alreadyVerified, rateLimited, failed }

class BrandedAuthEmailResult {
  final BrandedAuthEmailStatus status;
  final String message;

  const BrandedAuthEmailResult({
    required this.status,
    required this.message,
  });
}

class BrandedAuthEmailService {
  BrandedAuthEmailService._();

  static Future<BrandedAuthEmailResult> _fallbackToFirebaseAuth({
    required String type,
    required String email,
  }) async {
    try {
      if (type == 'verifyEmail') {
        final currentUser = FirebaseAuth.instance.currentUser;
        if (currentUser != null) {
          await currentUser.sendEmailVerification();
          return const BrandedAuthEmailResult(
            status: BrandedAuthEmailStatus.sent,
            message: 'Verification email sent successfully.',
          );
        }
      } else if (type == 'resetPassword' && email.trim().isNotEmpty) {
        await FirebaseAuth.instance.sendPasswordResetEmail(email: email.trim());
        return const BrandedAuthEmailResult(
          status: BrandedAuthEmailStatus.sent,
          message: 'Password reset email sent successfully.',
        );
      }
    } on FirebaseAuthException catch (e) {
      if (e.code == 'too-many-requests') {
        return const BrandedAuthEmailResult(
          status: BrandedAuthEmailStatus.rateLimited,
          message:
              'Please wait a minute before requesting another email. Check your Inbox or Spam folder.',
        );
      }
      return BrandedAuthEmailResult(
        status: BrandedAuthEmailStatus.failed,
        message: e.message ?? 'Failed to send email.',
      );
    } catch (e) {
      debugPrint('BrandedAuthEmailService fallback error: $e');
    }

    return const BrandedAuthEmailResult(
      status: BrandedAuthEmailStatus.failed,
      message: 'Failed to send email.',
    );
  }

  static Future<BrandedAuthEmailResult> sendAuthEmail({
    required String type, // 'verifyEmail' | 'resetPassword'
    required String email,
    String? name,
  }) async {
    final cleanEmail = email.trim();
    try {
      final callable =
          FirebaseFunctions.instance.httpsCallable('sendBrandedAuthEmail');
      final result = await callable.call(<String, dynamic>{
        'type': type,
        'email': cleanEmail,
        'name': name?.trim() ?? '',
        'brand': 'trenoops',
      });

      final data = result.data is Map
          ? Map<String, dynamic>.from(result.data as Map)
          : <String, dynamic>{};

      if (data['alreadyVerified'] == true) {
        return BrandedAuthEmailResult(
          status: BrandedAuthEmailStatus.alreadyVerified,
          message: (data['message'] ?? 'Email already verified.').toString(),
        );
      }

      return BrandedAuthEmailResult(
        status: BrandedAuthEmailStatus.sent,
        message: (data['message'] ?? 'Email sent successfully.').toString(),
      );
    } on FirebaseFunctionsException catch (e) {
      debugPrint(
        'BrandedAuthEmailService error (${e.code}): ${e.message}',
      );
      final errMsg = (e.message ?? '').toUpperCase();
      if (e.code == 'resource-exhausted' ||
          errMsg.contains('TOO_MANY_ATTEMPTS_TRY_LATER') ||
          errMsg.contains('TOO-MANY-REQUESTS')) {
        return BrandedAuthEmailResult(
          status: BrandedAuthEmailStatus.rateLimited,
          message:
              'Too many verification attempts right now. Please check your Inbox or Spam folder, or wait a few minutes before trying again.',
        );
      }
      return _fallbackToFirebaseAuth(type: type, email: cleanEmail);
    } catch (e) {
      debugPrint('BrandedAuthEmailService unexpected error: $e');
      return _fallbackToFirebaseAuth(type: type, email: cleanEmail);
    }
  }

  static Future<BrandedAuthEmailResult> sendVerificationEmail({
    required String email,
    String? name,
  }) {
    return sendAuthEmail(type: 'verifyEmail', email: email, name: name);
  }

  static Future<BrandedAuthEmailResult> sendPasswordResetEmail({
    required String email,
  }) {
    return sendAuthEmail(type: 'resetPassword', email: email);
  }
}
