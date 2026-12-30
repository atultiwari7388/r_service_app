import 'package:flutter/material.dart';
import 'package:get/get.dart';
import 'package:regal_service_d_app/main.dart';

void showToastMessage(String msg, String content, Color backgroundColor) {
  Get.snackbar(
    msg,
    content,
    snackPosition: SnackPosition.TOP,
    backgroundColor: backgroundColor,
    colorText: Colors.white,
  );
}

/// Global safe snackbar that does not depend on local widget context.
/// Safe against "deactivated widget's ancestor is unsafe" errors.
void showAppSnackBar(
  String message, {
  Color? backgroundColor,
  Duration duration = const Duration(seconds: 3),
}) {
  try {
    rootScaffoldMessengerKey.currentState?.removeCurrentSnackBar();
    rootScaffoldMessengerKey.currentState?.showSnackBar(
      SnackBar(
        content: Text(message),
        backgroundColor: backgroundColor,
        duration: duration,
      ),
    );
  } catch (e) {
    debugPrint('Error showing global snackbar: $e');
  }
}
