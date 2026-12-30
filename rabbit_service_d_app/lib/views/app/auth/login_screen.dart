import 'dart:developer';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_vector_icons/flutter_vector_icons.dart';
import 'package:get/get.dart';
import 'package:regal_service_d_app/controllers/authentication_controller.dart';
import 'package:regal_service_d_app/utils/app_styles.dart';
import 'package:regal_service_d_app/utils/constants.dart';
import 'package:regal_service_d_app/views/app/auth/forgot_password.dart';
import 'package:regal_service_d_app/views/app/auth/registration_screen.dart';
import 'package:regal_service_d_app/widgets/custom_button.dart';
import 'package:regal_service_d_app/widgets/reusable_text.dart';
import '../../../utils/show_toast_msg.dart';
import '../../../widgets/text_field.dart';
import 'package:shared_preferences/shared_preferences.dart';

class LoginScreen extends StatefulWidget {
  const LoginScreen({super.key});

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  final _formKey = GlobalKey<FormState>();
  final _firestore = FirebaseFirestore.instance;
  final TextEditingController _emailController = TextEditingController();
  final TextEditingController _passController = TextEditingController();

  @override
  Widget build(BuildContext context) {
    // Using LayoutBuilder to determine screen size
    return Scaffold(
      resizeToAvoidBottomInset: true,
      body: LayoutBuilder(
        builder: (context, constraints) {
          // Define a breakpoint for desktop
          bool isDesktop = constraints.maxWidth >= 1024;

          return GetBuilder<AuthController>(
            init: AuthController(),
            builder: (controller) {
              if (!controller.isUserSign) {
                if (isDesktop) {
                  return Container();
                } else {
                  // Mobile Layout
                  return buildMobileLayout(controller);
                }
              } else {
                return const Center(child: CircularProgressIndicator());
              }
            },
          );
        },
      ),
    );
  }

  /// Builds the mobile layout with background shapes, logo, and form
  Widget buildMobileLayout(AuthController controller) {
    return Stack(
      children: [
        // Top Background Shape
        Positioned(
          top: -100.h,
          left: -100.w,
          child: Container(
            width: 300.w,
            height: 300.h,
            decoration: BoxDecoration(
              color: kPrimary.withOpacity(0.3),
              borderRadius: BorderRadius.circular(150),
            ),
          ),
        ),
        // Bottom Background Shape
        Positioned(
          bottom: -100.h,
          right: -100.w,
          child: Container(
            width: 300.w,
            height: 300.h,
            decoration: BoxDecoration(
              color: kSecondary.withOpacity(0.3),
              borderRadius: BorderRadius.circular(150),
            ),
          ),
        ),
        // Content - Logo and Form
        SingleChildScrollView(
          child: Form(
            key: _formKey,
            child: Column(
              children: [
                SizedBox(height: MediaQuery.of(context).size.height * 0.1),
                // Logo and Title
                Center(
                  child: Column(
                    children: [
                      Image.asset(
                        "assets/logo-vertical.png",
                        height: 270.h,
                        width: 250.w,
                        fit: BoxFit.contain,
                      ),
                      // SizedBox(height: 20.h),
                      ReusableText(
                        text: "Login",
                        style: appStyle(24, kPrimary, FontWeight.w500),
                      ),
                    ],
                  ),
                ),
                // Form Container
                Align(
                  alignment: Alignment.bottomCenter,
                  child: ConstrainedBox(
                    constraints: BoxConstraints(
                      minHeight: MediaQuery.of(context).size.height / 1.9,
                    ),
                    child: Padding(
                      padding: EdgeInsets.symmetric(
                          horizontal: 30.w, vertical: 20.h),
                      child: buildForm(controller),
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
      ],
    );
  }

  Widget _buildLoginStatusBanner(AuthController controller) {
    final String? bannerMsg = controller.loginBannerMessage;
    final String? pendingEmail = controller.pendingVerificationEmail;

    if (bannerMsg != null && bannerMsg.trim().isNotEmpty) {
      final bool isWarning = controller.isLoginBannerWarning;
      final Color bgColor =
          isWarning ? const Color(0xFFFFF7ED) : const Color(0xFFFEF2F2);
      final Color borderColor =
          isWarning ? const Color(0xFFFED7AA) : const Color(0xFFFECACA);
      final Color textColor =
          isWarning ? const Color(0xFF9A3412) : const Color(0xFFB91C1C);
      final Color iconColor =
          isWarning ? const Color(0xFFEA580C) : const Color(0xFFEF4444);

      return Container(
        width: double.infinity,
        margin: EdgeInsets.only(bottom: 16.h),
        padding: EdgeInsets.symmetric(horizontal: 12.w, vertical: 11.h),
        decoration: BoxDecoration(
          color: bgColor,
          borderRadius: BorderRadius.circular(10.r),
          border: Border.all(color: borderColor),
        ),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Icon(
              isWarning
                  ? Icons.mark_email_unread_outlined
                  : Icons.error_outline_rounded,
              color: iconColor,
              size: 18.sp,
            ),
            SizedBox(width: 8.w),
            Expanded(
              child: Text(
                bannerMsg,
                style: appStyle(12, textColor, FontWeight.w500),
              ),
            ),
            GestureDetector(
              onTap: () => controller.clearLoginBanner(),
              child: Icon(Icons.close, size: 16.sp, color: iconColor),
            ),
          ],
        ),
      );
    }

    if (pendingEmail != null && pendingEmail.trim().isNotEmpty) {
      return Container(
        width: double.infinity,
        margin: EdgeInsets.only(bottom: 16.h),
        padding: EdgeInsets.symmetric(horizontal: 12.w, vertical: 11.h),
        decoration: BoxDecoration(
          color: const Color(0xFFF0FDF4),
          borderRadius: BorderRadius.circular(10.r),
          border: Border.all(color: const Color(0xFFBBF7D0)),
        ),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Icon(
              Icons.mark_email_read_outlined,
              color: const Color(0xFF16A34A),
              size: 18.sp,
            ),
            SizedBox(width: 8.w),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    "Verify Your Email",
                    style: appStyle(
                      12,
                      const Color(0xFF166534),
                      FontWeight.bold,
                    ),
                  ),
                  SizedBox(height: 2.h),
                  Text(
                    "A verification link has been sent to $pendingEmail. Please verify your email (check Inbox or Spam) before logging in.",
                    style: appStyle(
                      11,
                      const Color(0xFF166534),
                      FontWeight.w500,
                    ),
                  ),
                ],
              ),
            ),
            GestureDetector(
              onTap: () =>
                  controller.clearLoginBanner(clearPendingVerification: true),
              child: Icon(
                Icons.close,
                size: 16.sp,
                color: const Color(0xFF16A34A),
              ),
            ),
          ],
        ),
      );
    }

    return const SizedBox.shrink();
  }

  /// Builds the login form
  Widget buildForm(AuthController controller) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.center,
      children: [
        _buildLoginStatusBanner(controller),
        // Email Field
        buildTextFieldInputWidget(
          "Email ID",
          TextInputType.emailAddress,
          _emailController,
          MaterialCommunityIcons.email,
          onChanged: (_) {
            if (controller.loginBannerMessage != null) {
              controller.clearLoginBanner();
            }
          },
          validator: (value) {
            if (value == null || !GetUtils.isEmail(value.trim())) {
              return "Please enter a valid email";
            }
            return null;
          },
        ),
        SizedBox(height: 24.h),
        // Password Field
        buildTextFieldInputWidget(
          "Password",
          TextInputType.visiblePassword,
          _passController,
          MaterialCommunityIcons.security,
          isPass: true,
          onChanged: (_) {
            if (controller.loginBannerMessage != null) {
              controller.clearLoginBanner();
            }
          },
          validator: (value) {
            if (value == null || value.length < 6) {
              return "Password must be at least 6 characters";
            }
            return null;
          },
        ),
        SizedBox(height: 5.h),
        // Forgot Password Link
        Row(
          children: [
            Expanded(child: Container()),
            GestureDetector(
              onTap: () => Get.to(() => const ForgotPasswordScreen()),
              child: Text(
                "Forgot Password?",
                style: appStyle(14, kPrimary, FontWeight.bold),
              ),
            ),
          ],
        ),
        SizedBox(height: 30.h),
        // Login Button
        CustomButton(
          text: "Login",
          //   onPress: controller.isUserAcCreated
          //       ? null
          //       : () async {
          //           if (_formKey.currentState != null &&
          //               _formKey.currentState!.validate()) {
          //             //firstly we delete the anonymous user from the firestore if exists
          //             final prefs = await SharedPreferences.getInstance();
          //             final userId = prefs.getString('an_user_id');

          //             if (userId != null) {
          //               await _firestore.collection('Users').doc(userId).delete();
          //               await prefs.remove('an_user_id');

          //               log("Anonymous user $userId deleted from Firestore");
          //             }

          //             controller.signInWithEmailAndPassword(
          //                 _emailController.text.toString(),
          //                 _passController.text.toString());
          //           } else {
          //             showToastMessage(
          //                 "Error", "Invalid Email or Password", Colors.red);
          //           }
          //         },
          //   color: kPrimary,
          // ),

          onPress: controller.isUserAcCreated
              ? null
              : () async {
                  if (_formKey.currentState != null &&
                      _formKey.currentState!.validate()) {
                    // First, clean up any anonymous user doc safely
                    try {
                      final prefs = await SharedPreferences.getInstance();
                      final userId = prefs.getString('an_user_id');

                      if (userId != null) {
                        await _firestore
                            .collection('Users')
                            .doc(userId)
                            .delete();
                        await prefs.remove('an_user_id');
                        log("Anonymous user $userId deleted from Firestore");
                      }
                    } catch (e) {
                      log("Anonymous user cleanup skipped: $e");
                    }

                    // Sign in with trimmed email and exact password
                    await controller.signInWithEmailAndPassword(
                      _emailController.text.trim(),
                      _passController.text,
                      context: context,
                    );
                  } else {
                    showToastMessage(
                        "Error", "Invalid Email or Password", Colors.red);
                  }
                },
          color: kPrimary,
        ),
        SizedBox(height: 20.h),
        Padding(
          padding: EdgeInsets.symmetric(horizontal: 10.w),
          child: Text(
            "If you didn't receive the verification email, check your spam folder.",
            textAlign: TextAlign.center,
            style: appStyle(12, kPrimary, FontWeight.bold),
          ),
        ),
        SizedBox(height: 20.h),

        // Registration Link
        Row(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            ReusableText(
              text: "New to TrenoOps?",
              style: appStyle(13, kDark, FontWeight.w500),
            ),
            SizedBox(width: 5.w),
            GestureDetector(
              onTap: () => Get.to(() => const RegistrationScreen()),
              child: ReusableText(
                text: "Register",
                style: appStyle(11, kPrimary, FontWeight.bold),
              ),
            ),
          ],
        ),
      ],
    );
  }

  /// Helper method to build text field input widgets
  TextFieldInputWidget buildTextFieldInputWidget(
    String hintText,
    TextInputType type,
    TextEditingController controller,
    IconData icon, {
    bool isPass = false,
    ValueChanged<String>? onChanged,
    String? Function(String?)? validator,
  }) {
    return TextFieldInputWidget(
      hintText: hintText,
      textInputType: type,
      textEditingController: controller,
      icon: icon,
      isPass: isPass,
      onChanged: onChanged,
      validator: validator,
    );
  }

  @override
  void dispose() {
    _emailController.dispose();
    _passController.dispose();
    super.dispose();
  }
}
