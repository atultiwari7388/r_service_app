import 'package:android_id/android_id.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:device_info_plus/device_info_plus.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:get/get.dart';
import 'package:regal_service_d_app/controllers/dashboard_controller.dart';
import 'package:regal_service_d_app/controllers/reports_controller.dart';
import 'package:regal_service_d_app/services/branded_auth_email_service.dart';
import 'package:regal_service_d_app/services/database_services.dart';
import 'package:regal_service_d_app/views/app/adminContact/admin_contact_screen.dart';
import 'package:regal_service_d_app/views/app/auth/login_screen.dart';
import 'package:regal_service_d_app/views/app/auth/registration_screen.dart';
import 'package:regal_service_d_app/views/app/auth/widgets/multi_device_conflict_dialog.dart';
import 'package:regal_service_d_app/entry_screen.dart';
import 'package:regal_service_d_app/services/device_id_service.dart';
import '../utils/show_toast_msg.dart';

enum _VerificationSendResult { sent, rateLimited, failed }

class AuthController extends GetxController {
  final FirebaseAuth _auth = FirebaseAuth.instance;

  // final _formKey = GlobalKey<FormState>();
  final TextEditingController _nameController = TextEditingController();
  final TextEditingController _companyNameController = TextEditingController();
  // final TextEditingController _dotController = TextEditingController();
  // final TextEditingController _mcController = TextEditingController();
  // USA
  final TextEditingController _dotController = TextEditingController();
  final TextEditingController _mcController = TextEditingController();
  // CANADA
  final TextEditingController _nscController = TextEditingController();
  final TextEditingController _cvorController = TextEditingController();
  final TextEditingController _nirController = TextEditingController();
  final TextEditingController _cbsaController = TextEditingController();
  // MEXICO
  final TextEditingController _rfcController = TextEditingController();
  final TextEditingController _ftpController = TextEditingController();
  // UK
  final TextEditingController _volnController = TextEditingController();
  // AUSTRALIA
  final TextEditingController _abnController = TextEditingController();
  final TextEditingController _hvaController = TextEditingController();
  final TextEditingController _emailController = TextEditingController();
  final TextEditingController _addressController = TextEditingController();
  final TextEditingController _cityController = TextEditingController();
  final TextEditingController _stateController = TextEditingController();
  final TextEditingController _countryController = TextEditingController();
  final TextEditingController _phoneNumberController = TextEditingController();
  final TextEditingController _passController = TextEditingController();
  final TextEditingController _vehicleRangeController = TextEditingController();

  final DeviceInfoPlugin deviceInfoPlugin = DeviceInfoPlugin();
  String? deviceId;

  var isUserSign = false;
  var isUserAcCreated = false;
  var forgotPass = false;

  String? pendingVerificationEmail;
  String? loginBannerMessage;
  bool isLoginBannerWarning = false;

  void clearLoginBanner({
    bool clearPendingVerification = false,
    bool notify = true,
  }) {
    loginBannerMessage = null;
    isLoginBannerWarning = false;
    if (clearPendingVerification) {
      pendingVerificationEmail = null;
    }
    if (notify) {
      update();
    }
  }

  FirebaseAuth get auth => _auth;

  // GlobalKey<FormState> get formKey => _formKey;

  TextEditingController get nameController => _nameController;

  TextEditingController get companyNameController => _companyNameController;

  TextEditingController get dotController => _dotController;

  TextEditingController get mcController => _mcController;

  TextEditingController get nscController => _nscController;

  TextEditingController get cvorController => _cvorController;

  TextEditingController get nirController => _nirController;

  TextEditingController get cbsaController => _cbsaController;

  TextEditingController get rfcController => _rfcController;

  TextEditingController get ftpController => _ftpController;

  TextEditingController get volnController => _volnController;

  TextEditingController get abnController => _abnController;

  TextEditingController get hvaController => _hvaController;

  TextEditingController get vehicleRangeController => _vehicleRangeController;

  TextEditingController get emailController => _emailController;

  TextEditingController get addressController => _addressController;

  TextEditingController get cityController => _cityController;

  TextEditingController get countryController => _countryController;

  TextEditingController get stateController => _stateController;

  TextEditingController get phoneNumberController => _phoneNumberController;

  TextEditingController get passController => _passController;

  final RxString selectedVehicleRange = '1 to 5'.obs;

  final List<String> vehicleRanges = [
    '1 to 5',
    '1 to 10',
    '1 to 20',
    '1 to 30',
    '1 to 50',
    '1 to 100',
    '1 to 200',
    '1 to 500',
    'above 500'
  ];

  onInit() {
    super.onInit();
    _getDeviceInfo();
  }

  // Future<void> _getDeviceInfo() async {
  //   if (defaultTargetPlatform == TargetPlatform.android) {
  //     AndroidDeviceInfo androidInfo = await deviceInfoPlugin.androidInfo;
  //     deviceId = androidInfo.model;
  //   } else if (defaultTargetPlatform == TargetPlatform.iOS) {
  //     IosDeviceInfo iosInfo = await deviceInfoPlugin.iosInfo;
  //     deviceId = iosInfo.identifierForVendor;
  //   }
  // }

  Future<void> _getDeviceInfo() async {
    deviceId = await DeviceIdService.getDeviceId();
    print("DeviceId: $deviceId");
  }

  void clearAllControllers({bool notify = false}) {
    _nameController.clear();
    _companyNameController.clear();
    _dotController.clear();
    _mcController.clear();
    _nscController.clear();
    _cvorController.clear();
    _nirController.clear();
    _cbsaController.clear();
    _rfcController.clear();
    _ftpController.clear();
    _volnController.clear();
    _abnController.clear();
    _hvaController.clear();
    _emailController.clear();
    _addressController.clear();
    _cityController.clear();
    _stateController.clear();
    _countryController.clear();
    _phoneNumberController.clear();
    _passController.clear();
    _vehicleRangeController.clear();
    selectedVehicleRange.value = '1 to 5';
    isUserAcCreated = false;
    isUserSign = false;
    forgotPass = false;
    if (notify) {
      update();
    }
  }

  Future<_VerificationSendResult> _sendVerificationEmailSafely(
    User user, {
    String? name,
  }) async {
    final targetEmail = (user.email ?? _emailController.text).trim();
    if (targetEmail.isEmpty) {
      return _VerificationSendResult.failed;
    }

    final res = await BrandedAuthEmailService.sendVerificationEmail(
      email: targetEmail,
      name: (name ?? user.displayName ?? '').trim(),
    );

    if (res.status == BrandedAuthEmailStatus.sent ||
        res.status == BrandedAuthEmailStatus.alreadyVerified) {
      return _VerificationSendResult.sent;
    }
    if (res.status == BrandedAuthEmailStatus.rateLimited) {
      return _VerificationSendResult.rateLimited;
    }
    return _VerificationSendResult.failed;
  }

  Future<void> _showVerifyEmailDialog({
    required String email,
    required bool emailSent,
  }) async {
    await Get.dialog(
      PopScope(
        canPop: false,
        child: Dialog(
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(20),
          ),
          backgroundColor: Colors.white,
          child: Padding(
            padding: const EdgeInsets.all(24),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Container(
                  width: 56,
                  height: 56,
                  decoration: const BoxDecoration(
                    color: Color(0xFFDCFCE7),
                    shape: BoxShape.circle,
                  ),
                  child: const Icon(
                    Icons.mark_email_read_outlined,
                    color: Color(0xFF16A34A),
                    size: 28,
                  ),
                ),
                const SizedBox(height: 16),
                const Text(
                  "Verify Your Email",
                  textAlign: TextAlign.center,
                  style: TextStyle(
                    fontSize: 20,
                    fontWeight: FontWeight.bold,
                    color: Color(0xFF111827),
                  ),
                ),
                const SizedBox(height: 10),
                Text.rich(
                  TextSpan(
                    style: const TextStyle(
                      fontSize: 14,
                      height: 1.45,
                      color: Color(0xFF4B5563),
                    ),
                    children: [
                      TextSpan(
                        text: emailSent
                            ? "A verification email has been sent to "
                            : "Your account has been created for ",
                      ),
                      TextSpan(
                        text: email,
                        style: const TextStyle(
                          fontWeight: FontWeight.w700,
                          color: Color(0xFF111827),
                        ),
                      ),
                      TextSpan(
                        text: emailSent
                            ? ". Please check your inbox and verify your email before logging in."
                            : ". Please check your inbox or spam folder for the verification email, or log in to resend it.",
                      ),
                    ],
                  ),
                  textAlign: TextAlign.center,
                ),
                const SizedBox(height: 20),
                SizedBox(
                  width: double.infinity,
                  child: ElevatedButton(
                    style: ElevatedButton.styleFrom(
                      backgroundColor: const Color(0xFFF96176),
                      foregroundColor: Colors.white,
                      padding: const EdgeInsets.symmetric(vertical: 13),
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(12),
                      ),
                      elevation: 0,
                    ),
                    onPressed: () {
                      if (Get.isDialogOpen ?? false) {
                        Get.back();
                      }
                      Get.offAll(() => const LoginScreen());
                    },
                    child: const Text(
                      "Go to Login",
                      style: TextStyle(
                        fontSize: 15,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
      barrierDismissible: false,
    );
  }

  //========================== Create account with email and password =================

  Future<void> createUserWithEmailAndPassword() async {
    isUserAcCreated = true;
    update();
    try {
      final cleanEmail = _emailController.text.trim();
      final rawPassword = _passController.text;

      final userCredential = await _auth.createUserWithEmailAndPassword(
        email: cleanEmail,
        password: rawPassword,
      );

      final createdUser = userCredential.user;
      if (createdUser == null) {
        showToastMessage(
          "Error",
          "Account creation failed. Please try again.",
          Colors.red,
        );
        return;
      }

      final registrationDeviceMeta = await DeviceIdService.getDeviceMetadata();
      await DatabaseServices(uid: createdUser.uid).savingUserData(
        emailAddress: cleanEmail,
        userName: _nameController.text.trim(),
        phoneNumber: _phoneNumberController.text.trim(),
        address: _addressController.text.trim(),
        companyName: _companyNameController.text.trim(),
        dot: _dotController.text.trim(),
        mc: _mcController.text.trim(),
        nsc: _nscController.text.trim(),
        cvor: _cvorController.text.trim(),
        nir: _nirController.text.trim(),
        cbsa: _cbsaController.text.trim(),
        rfc: _rfcController.text.trim(),
        ftp: _ftpController.text.trim(),
        voln: _volnController.text.trim(),
        abn: _abnController.text.trim(),
        hva: _hvaController.text.trim(),
        city: _cityController.text.trim(),
        state: _stateController.text.trim(),
        country: _countryController.text.trim(),
        selectedVehicleRange: selectedVehicleRange.value,
        deviceId: deviceId,
        deviceInfo: {
          ...registrationDeviceMeta,
          'loggedInAt': FieldValue.serverTimestamp(),
        },
      );

      // Send email verification without letting rate-limit failures derail signup
      final verificationStatus = await _sendVerificationEmailSafely(
        createdUser,
        name: _nameController.text.trim(),
      );

      // Clear all fields so old data is not retained
      clearAllControllers();

      // Store pending verification email so LoginScreen shows the verification text banner
      pendingVerificationEmail = cleanEmail;
      loginBannerMessage = null;
      isLoginBannerWarning = false;

      // Sign out immediately after account creation to prevent unverified access
      try {
        await _auth.signOut();
      } catch (_) {}

      isUserAcCreated = false;
      update();

      await _showVerifyEmailDialog(
        email: cleanEmail,
        emailSent: verificationStatus == _VerificationSendResult.sent,
      );
    } on FirebaseAuthException catch (e) {
      handleAuthError(e);
    } on FirebaseException catch (e) {
      debugPrint("Registration Firestore error (${e.code}): ${e.message}");
      showToastMessage(
        "Error",
        e.message ?? "Failed to save account details. Please try again.",
        Colors.red,
      );
      try {
        await _auth.signOut();
      } catch (_) {}
    } catch (e) {
      debugPrint("Registration unexpected error: $e");
      showToastMessage(
        "Error",
        "Failed to create account. Please try again.",
        Colors.red,
      );
      try {
        await _auth.signOut();
      } catch (_) {}
    } finally {
      isUserAcCreated = false;
      update();
    }
  }

//========================== SignIn with email and Password ===============================

  // Future<User?> signInWithEmailAndPassword(
  //     String email, String password) async {
  //   isUserSign = true;
  //   update();
  //   try {
  //     var signInUser = await _auth.signInWithEmailAndPassword(
  //         email: email.toString(), password: password.toString());

  //     final User? user = signInUser.user;
  //     if (user != null) {
  //       if (!user.emailVerified) {
  //         showToastMessage(
  //             "Email Not Verified",
  //             "Please verify your email to continue. If you didn’t receive it, check your Spam folder.",
  //             Colors.orange);

  //         await user.sendEmailVerification();
  //         await _auth.signOut();
  //         isUserSign = false;
  //         update();
  //         return user;
  //       }

  //       // Fetch both Mechanics and Users docs in parallel
  //       var mechanicsDocFuture =
  //           FirebaseFirestore.instance.doc("Mechanics/${user.uid}").get();
  //       var usersDocFuture =
  //           FirebaseFirestore.instance.doc("Users/${user.uid}").get();

  //       var docs = await Future.wait([mechanicsDocFuture, usersDocFuture]);

  //       var mechanicDoc = docs[0];
  //       var userDoc = docs[1];

  //       if (mechanicDoc.exists && mechanicDoc['uid'] == user.uid) {
  //         showToastMessage(
  //             "Error",
  //             "Please try with another email... this email already exists with Mechanic app",
  //             Colors.red);

  //         await _auth.signOut();
  //         isUserSign = false;
  //         update();
  //         return user;
  //       }

  //       if (userDoc.exists && userDoc['uid'] == user.uid) {
  //         isUserSign = false;
  //         update();
  //         if (userDoc['active'] == true && userDoc['status'] == "active") {
  //           //navigate to mobile view
  //           Get.offAll(() => EntryScreen());
  //           showToastMessage("Success", "Login Successful", Colors.green);
  //           // Clear all controllers after successful login
  //           // _emailController.clear();
  //           // _passController.clear();
  //         } else if (userDoc['status'] == "deactivated") {
  //           // User is not active, navigate to ContactWithAdmin screen
  //           showToastMessage(
  //               "Error",
  //               "Your Account is deactivated, kindly contact with your office.",
  //               Colors.red);
  //           Get.offAll(() => const AdminContactScreen());
  //         } else {
  //           // User is not active, navigate to ContactWithAdmin screen
  //           showToastMessage(
  //               "Error",
  //               "Your Account is  deactivated, kindly contact with your office.",
  //               Colors.red);
  //           Get.offAll(() => const AdminContactScreen());
  //         }
  //       } else {
  //         Get.to(() => RegistrationScreen());
  //       }
  //     }
  //   } on FirebaseAuthException catch (e) {
  //     handleAuthError(e);
  //   } finally {
  //     isUserSign = false;
  //     update();
  //   }
  //   return null;
  // }

  Future<User?> signInWithEmailAndPassword(
    String email,
    String password, {
    BuildContext? context,
  }) async {
    isUserSign = true;
    loginBannerMessage = null;
    isLoginBannerWarning = false;
    update();

    try {
      // Get device info and FCM token safely
      String? deviceId;
      String? fcmToken;
      Map<String, dynamic> deviceMeta = <String, dynamic>{};

      try {
        deviceId = await DeviceIdService.getDeviceId();
        deviceMeta = await DeviceIdService.getDeviceMetadata();
        print("DeviceId: $deviceId");
      } catch (e) {
        print("DeviceId fetch error: $e");
      }

      try {
        if (defaultTargetPlatform == TargetPlatform.iOS) {
          String? apnsToken = await FirebaseMessaging.instance.getAPNSToken();
          int retry = 0;
          while (apnsToken == null && retry < 6) {
            await Future.delayed(const Duration(milliseconds: 500));
            apnsToken = await FirebaseMessaging.instance.getAPNSToken();
            retry++;
          }
          fcmToken = await FirebaseMessaging.instance.getToken();
          print("iOS FCM Token on login: $fcmToken");
        } else {
          fcmToken = await FirebaseMessaging.instance.getToken();
        }
      } catch (e) {
        print("FCM token fetch error: $e");
      }

      final cleanEmail = email.trim();
      var signInUser = await _auth.signInWithEmailAndPassword(
          email: cleanEmail, password: password);

      User? user = signInUser.user;
      if (user != null) {
        try {
          await user.reload();
          user = _auth.currentUser ?? user;
        } catch (e) {
          debugPrint("User reload skipped: $e");
        }
      }

      if (user != null) {
        if (!user.emailVerified) {
          _VerificationSendResult sendResult = _VerificationSendResult.failed;
          try {
            sendResult = await _sendVerificationEmailSafely(user);
          } finally {
            try {
              await _auth.signOut();
            } catch (_) {}
          }

          if (sendResult == _VerificationSendResult.sent) {
            const msg =
                "Email not verified. Please verify your email. If you haven’t received the mail, please also check your Spam folder.";
            pendingVerificationEmail = cleanEmail;
            loginBannerMessage =
                "Email not verified. A verification email has been sent to $cleanEmail. Please check your Inbox or Spam folder.";
            isLoginBannerWarning = true;
            showToastMessage("Email Not Verified", msg, Colors.orange);
          } else if (sendResult == _VerificationSendResult.rateLimited) {
            pendingVerificationEmail = cleanEmail;
            loginBannerMessage =
                "Email not verified. A verification email was recently sent to $cleanEmail—check your Inbox/Spam folder or wait a minute before trying again.";
            isLoginBannerWarning = true;
            showToastMessage(
              "Email Not Verified",
              loginBannerMessage!,
              Colors.orange,
            );
          } else {
            pendingVerificationEmail = cleanEmail;
            loginBannerMessage =
                "Email not verified. Please verify $cleanEmail before logging in (check your Spam folder too).";
            isLoginBannerWarning = true;
            showToastMessage(
              "Email Not Verified",
              loginBannerMessage!,
              Colors.orange,
            );
          }

          isUserSign = false;
          update();
          return null;
        }

        // Fetch both Mechanics and Users docs in parallel
        var mechanicsDocFuture =
            FirebaseFirestore.instance.doc("Mechanics/${user.uid}").get();
        var usersDocFuture =
            FirebaseFirestore.instance.doc("Users/${user.uid}").get();

        var docs = await Future.wait([mechanicsDocFuture, usersDocFuture]);

        var mechanicDoc = docs[0];
        var userDoc = docs[1];

        final Map<String, dynamic>? mechanicData = mechanicDoc.data();
        final bool isRegisteredMechanic = mechanicDoc.exists &&
            mechanicData != null &&
            mechanicData['uid'] == user.uid &&
            ((mechanicData['email'] ?? '').toString().trim().isNotEmpty ||
                (mechanicData['userName'] ?? '').toString().trim().isNotEmpty);

        if (isRegisteredMechanic) {
          showToastMessage(
              "Error",
              "Please try with another email... this email already exists with Mechanic app",
              Colors.red);

          await _auth.signOut();
          isUserSign = false;
          update();
          return user;
        }

        final Map<String, dynamic>? userCheckData = userDoc.data();
        if (userDoc.exists && userCheckData?['uid'] == user.uid) {
          final Map<String, dynamic>? userData =
              userDoc.data() as Map<String, dynamic>?;
          final authorizedDeviceId = userData?['currentDeviceId'];
          final bool isMultiDeEnable = userData?['isMultiDeEnable'] == true;

          // If user is already logged in on another device and multi-device is disabled
          if (authorizedDeviceId != null &&
              authorizedDeviceId.toString().isNotEmpty &&
              authorizedDeviceId != deviceId &&
              !isMultiDeEnable) {
            isUserSign = false;
            update();

            final dialogContext = context ?? Get.context;
            if (dialogContext != null && dialogContext.mounted) {
              final rawDeviceInfo = userData?['currentDeviceInfo'];
              final Map<String, dynamic>? activeDeviceInfo =
                  rawDeviceInfo is Map
                      ? Map<String, dynamic>.from(rawDeviceInfo)
                      : null;

              final String activeUid = user.uid;
              await showMultiDeviceConflictDialog(
                context: dialogContext,
                activeDeviceId: authorizedDeviceId.toString(),
                activeDeviceInfo: activeDeviceInfo,
                lastLogin: userData?['lastLogin'],
                onCancel: () async {
                  await _auth.signOut();
                },
                onLogoutOtherDevice: () async {
                  try {
                    await DeviceIdService.clearActiveDeviceSession(activeUid);
                    await _auth.signOut();
                    showToastMessage(
                      "Device Logged Out",
                      "Previous device logged out. Tap Login to sign in here.",
                      Colors.green,
                    );
                    return true;
                  } catch (err) {
                    showToastMessage(
                      "Error",
                      "Failed to logout other device: $err",
                      Colors.red,
                    );
                    return false;
                  }
                },
              );
            } else {
              showToastMessage(
                "Multi-Device Access Restricted",
                "Multi-device login is disabled for your account. Please contact your administrator to authorize access.",
                Colors.red,
              );
              await _auth.signOut();
            }
            return null;
          }

          // Update device info for authorized login
          final Map<String, dynamic> updateData = {
            'lastLogin': FieldValue.serverTimestamp(),
            'currentDeviceInfo': {
              ...deviceMeta,
              'loggedInAt': FieldValue.serverTimestamp(),
            },
          };
          if (deviceId != null) {
            updateData['currentDeviceId'] = deviceId;
          }
          if (fcmToken != null) {
            updateData['fcmToken'] = fcmToken;
          }

          await FirebaseFirestore.instance
              .collection('Users')
              .doc(user.uid)
              .update(updateData);

          isUserSign = false;
          update();
          if (userDoc['active'] == true && userDoc['status'] == "active") {
            if (Get.isRegistered<ReportsController>()) {
              try {
                Get.find<ReportsController>().cancelStreams();
              } catch (_) {}
              Get.delete<ReportsController>(force: true);
            }
            if (Get.isRegistered<DashboardController>()) {
              Get.delete<DashboardController>(force: true);
            }
            // Clear verification/error notices on successful sign-in
            pendingVerificationEmail = null;
            loginBannerMessage = null;
            isLoginBannerWarning = false;
            //navigate to mobile view
            Get.offAll(() => const EntryScreen());
            showToastMessage("Success", "Login Successful", Colors.green);
          } else if (userDoc['status'] == "deactivated") {
            // User is not active, navigate to ContactWithAdmin screen
            showToastMessage(
                "Error",
                "Your Account is deactivated, kindly contact with your office.",
                Colors.red);
            Get.offAll(() => const AdminContactScreen());
          } else {
            // User is not active, navigate to ContactWithAdmin screen
            showToastMessage(
                "Error",
                "Your Account is  deactivated, kindly contact with your office.",
                Colors.red);
            Get.offAll(() => const AdminContactScreen());
          }
        } else {
          Get.to(() => RegistrationScreen());
        }
      }
    } on FirebaseAuthException catch (e) {
      handleAuthError(e);
    } on FirebaseException catch (e) {
      debugPrint("Login Firestore error (${e.code}): ${e.message}");
      final msg = e.message ?? "Unable to load your profile. Please try again.";
      loginBannerMessage = msg;
      isLoginBannerWarning = false;
      showToastMessage("Error", msg, Colors.red);
    } catch (e) {
      debugPrint("Login unexpected error: $e");
      const msg =
          "Unable to sign in right now. Please check your connection and try again.";
      loginBannerMessage = msg;
      isLoginBannerWarning = false;
      showToastMessage("Error", msg, Colors.red);
    } finally {
      isUserSign = false;
      update();
    }
    return null;
  }

//========================== Forgot Password with email =============================
  Future<void> resetPasswordWithEmail() async {
    final cleanEmail = _emailController.text.trim();
    if (cleanEmail.isEmpty || !GetUtils.isEmail(cleanEmail)) {
      showToastMessage("Error", "Please enter a valid email.", Colors.red);
      return;
    }
    forgotPass = true;
    update();
    try {
      final res = await BrandedAuthEmailService.sendPasswordResetEmail(
        email: cleanEmail,
      );
      if (res.status == BrandedAuthEmailStatus.rateLimited) {
        showToastMessage("Wait a moment", res.message, Colors.orange);
        return;
      }
      if (res.status == BrandedAuthEmailStatus.sent) {
        showToastMessage(
            "Success", "Password reset email sent successfully", Colors.green);
      } else {
        showToastMessage("Error", res.message, Colors.red);
      }
    } catch (e) {
      showToastMessage(
        "Error",
        "Failed to send password reset email. Please try again.",
        Colors.red,
      );
    } finally {
      forgotPass = false;
      update();
    }
  }

//========================== Handle FirebaseAuthException ==========================
  void handleAuthError(FirebaseAuthException e) {
    String message;
    switch (e.code) {
      case 'invalid-credential':
      case 'INVALID_LOGIN_CREDENTIALS':
        message =
            "Invalid email or password. Please check your credentials and try again.";
        break;
      case 'invalid-email':
        message = "The email address is not valid.";
        break;
      case 'user-not-found':
        message =
            "No account found with this email. Please check your email or sign up.";
        break;
      case 'wrong-password':
        message = "Wrong password provided.";
        break;
      case 'user-disabled':
        message = "This account has been disabled. Please contact support.";
        break;
      case 'too-many-requests':
        message =
            "Too many failed attempts. Please wait a few minutes or reset your password.";
        break;
      case 'network-request-failed':
        message = "Network error. Please check your internet connection.";
        break;
      case 'email-already-in-use':
        message = "The email is already in use by another account.";
        break;
      case 'weak-password':
        message = "The password is too weak.";
        break;
      case 'operation-not-allowed':
        message =
            "Email/password sign-in is currently disabled. Please contact support.";
        break;
      default:
        message = e.message ?? "Authentication failed. Please try again.";
    }
    loginBannerMessage = message;
    isLoginBannerWarning = false;
    showToastMessage("Error", message, Colors.red);
  }

  Future<void> signOut() async {
    try {
      // Clear all text controllers
      _nameController.clear();
      _companyNameController.clear();
      _emailController.clear();
      _addressController.clear();
      _cityController.clear();
      _stateController.clear();
      _countryController.clear();
      _phoneNumberController.clear();
      _passController.clear();
      _vehicleRangeController.clear();

      // Reset observable values
      selectedVehicleRange.value = '1 to 5';

      // Sign out from Firebase
      await _auth.signOut();

      // Get.reset();
      // Get.offAll(() => const LoginScreen());
    } catch (e) {
      throw Exception(e);
    }
  }

  void clearUserData() {
    clearAllControllers();
  }

  @override
  void onClose() {
    _nameController.dispose();
    _companyNameController.dispose();
    _dotController.dispose();
    _mcController.dispose();
    _nscController.dispose();
    _cvorController.dispose();
    _nirController.dispose();
    _cbsaController.dispose();
    _rfcController.dispose();
    _ftpController.dispose();
    _volnController.dispose();
    _abnController.dispose();
    _hvaController.dispose();
    _emailController.dispose();
    _addressController.dispose();
    _cityController.dispose();
    _stateController.dispose();
    _countryController.dispose();
    _phoneNumberController.dispose();
    _passController.dispose();
    _vehicleRangeController.dispose();
    super.onClose();
  }
}
