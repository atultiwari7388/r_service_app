import 'dart:async';
import 'dart:developer';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:get/get.dart';
import 'package:regal_service_d_app/utils/constants.dart';
import 'package:regal_service_d_app/views/app/adminContact/admin_contact_screen.dart';
import 'package:regal_service_d_app/views/app/auth/login_screen.dart';
import 'package:regal_service_d_app/entry_screen.dart';
import '../../../utils/show_toast_msg.dart';
import '../onBoard/on_boarding_screen.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:regal_service_d_app/services/device_id_service.dart';

class SplashScreen extends StatefulWidget {
  const SplashScreen({super.key});

  @override
  State<SplashScreen> createState() => _SplashScreenState();
}

class _SplashScreenState extends State<SplashScreen> {
  final user = FirebaseAuth.instance.currentUser;

  @override
  void initState() {
    super.initState();
    Timer(const Duration(seconds: 2), _navigate);
  }

  void _navigate() async {
    try {
      final currentUser = FirebaseAuth.instance.currentUser ?? user;
      if (currentUser != null) {
        // Check if user is anonymous
        if (currentUser.isAnonymous) {
          log("Anonymous user detected, skipping email verification");

          final userDoc = await FirebaseFirestore.instance
              .collection("Users")
              .doc(currentUser.uid)
              .get();

          if (!mounted) return;
          if (userDoc.exists &&
              userDoc['active'] == true &&
              userDoc['status'] == "active") {
            Get.offAll(() => EntryScreen(),
                transition: Transition.cupertino,
                duration: const Duration(milliseconds: 900));
          } else {
            log("Anonymous user not found or inactive, redirecting to OnBoardingScreen");
            Get.offAll(() => const OnBoardingScreen(),
                transition: Transition.cupertino,
                duration: const Duration(milliseconds: 900));
          }
        } else {
          // Normal authenticated user (not anonymous)
          User activeUser = currentUser;
          try {
            await activeUser.reload();
            activeUser = FirebaseAuth.instance.currentUser ?? activeUser;
          } catch (e) {
            log("Splash user reload skipped: $e");
          }

          if (!activeUser.emailVerified) {
            try {
              await FirebaseAuth.instance.signOut();
            } catch (e) {
              log("Splash unverified signOut error: $e");
            }
            log("User is not verified, signing out");
            if (!mounted) return;

            Get.offAll(() => const LoginScreen(),
                transition: Transition.cupertino,
                duration: const Duration(milliseconds: 900));
            return;
          }

          // Fetch Mechanics and Users docs safely in parallel
          DocumentSnapshot<Map<String, dynamic>>? mechanicDoc;
          try {
            mechanicDoc = await FirebaseFirestore.instance
                .doc("Mechanics/${activeUser.uid}")
                .get();
          } catch (e) {
            log("Splash mechanic check skipped: $e");
          }

          final userDoc = await FirebaseFirestore.instance
              .doc("Users/${activeUser.uid}")
              .get();

          if (!mounted) return;

          final Map<String, dynamic>? mechanicData = mechanicDoc?.data();
          final bool isRegisteredMechanic = (mechanicDoc?.exists ?? false) &&
              mechanicData != null &&
              mechanicData['uid'] == activeUser.uid &&
              ((mechanicData['email'] ?? '').toString().trim().isNotEmpty ||
                  (mechanicData['userName'] ?? '')
                      .toString()
                      .trim()
                      .isNotEmpty);

          if (isRegisteredMechanic) {
            showToastMessage(
                "Error",
                "Please try with another email... this email already exists with Mechanic app",
                Colors.red);

            await FirebaseAuth.instance.signOut();
            log("User exists in Mechanics collection, signing out");
            if (!mounted) return;

            Get.offAll(() => const LoginScreen(),
                transition: Transition.cupertino,
                duration: const Duration(milliseconds: 900));
            return;
          }

          final Map<String, dynamic>? userCheckData = userDoc.data();
          if (userDoc.exists && userCheckData?['uid'] == activeUser.uid) {
            final authorizedDeviceId = userCheckData?['currentDeviceId'];
            final bool isMultiDeEnable =
                userCheckData?['isMultiDeEnable'] == true;

            // Get persistent device ID for current device
            final currentDeviceId = await DeviceIdService.getDeviceId();
            if (!mounted) return;

            if (!isMultiDeEnable &&
                currentDeviceId != null &&
                currentDeviceId.isNotEmpty &&
                (authorizedDeviceId == null ||
                    authorizedDeviceId.toString().trim().isEmpty ||
                    authorizedDeviceId.toString().trim() != currentDeviceId)) {
              showToastMessage(
                "Logged Out",
                "You are logged out",
                Colors.red,
              );

              await FirebaseAuth.instance.signOut();
              log("Device mismatch or cleared session & multi-device disabled, signing out locally");
              if (!mounted) return;

              Get.offAll(() => const LoginScreen(),
                  transition: Transition.cupertino,
                  duration: const Duration(milliseconds: 900));
              return;
            }

            if (userCheckData?['active'] == true &&
                userCheckData?['status'] == "active") {
              log("User is active and exists in Users collection, navigating to EntryScreen");

              Get.offAll(() => EntryScreen(),
                  transition: Transition.cupertino,
                  duration: const Duration(milliseconds: 900));
            } else if (userCheckData?['status'] == "deactivated") {
              showToastMessage(
                  "Error",
                  "Your Account is deactivated, kindly contact with your office.",
                  Colors.red);

              Get.offAll(() => const AdminContactScreen());
            } else {
              log("User exists but is not active, navigating to ContactWithAdminScreen");

              Get.offAll(() => const AdminContactScreen(),
                  transition: Transition.cupertino,
                  duration: const Duration(milliseconds: 900));
            }
          } else {
            // Auth user exists without a Users/{uid} profile doc (e.g., deleted or incomplete account)
            log("User document not found or invalid for ${activeUser.uid}, signing out to LoginScreen");
            try {
              await FirebaseAuth.instance.signOut();
            } catch (_) {}
            if (!mounted) return;

            Get.offAll(() => const LoginScreen(),
                transition: Transition.cupertino,
                duration: const Duration(milliseconds: 900));
          }
        }
      } else {
        if (!mounted) return;
        Get.offAll(() => const OnBoardingScreen(),
            transition: Transition.cupertino,
            duration: const Duration(milliseconds: 900));
        log("User is null, navigating to OnBoardingScreen");
      }
    } catch (e) {
      log("Splash navigation error: $e");
      try {
        await FirebaseAuth.instance.signOut();
      } catch (_) {}
      if (!mounted) return;
      Get.offAll(() => const OnBoardingScreen(),
          transition: Transition.cupertino,
          duration: const Duration(milliseconds: 900));
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: kSplashBackground,
      body: Center(
        child: TweenAnimationBuilder(
          tween: Tween<double>(begin: 0.0, end: 1.0),
          duration: Duration(seconds: 2),
          curve: Curves.easeOutBack,
          builder: (context, value, child) {
            return Transform.scale(
              scale: value,
              child: child,
            );
          },
          child: Image.asset(
            "assets/logo-vertical.png",
            height: 200.h,
            width: 250.w,
            fit: BoxFit.contain,
          ),
        ),
      ),
    );
  }
}
