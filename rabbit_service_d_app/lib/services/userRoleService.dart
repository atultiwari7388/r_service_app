import 'dart:developer';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:get/get.dart';
import 'package:regal_service_d_app/controllers/authentication_controller.dart';
import 'package:regal_service_d_app/controllers/dashboard_controller.dart';
import 'package:regal_service_d_app/controllers/reports_controller.dart';
import 'package:regal_service_d_app/views/app/auth/login_screen.dart';
import 'package:shared_preferences/shared_preferences.dart';

class UserService extends GetxService {
  static UserService get to => Get.find();

  final _auth = FirebaseAuth.instance;
  final _firestore = FirebaseFirestore.instance;

  final Rx<User?> currentUser = Rx<User?>(null);
  final RxString role = ''.obs;

  @override
  void onInit() {
    super.onInit();
    _auth.authStateChanges().listen(_handleAuthChange);
  }

  Future<void> _handleAuthChange(User? user) async {
    currentUser.value = user;
    if (user == null) {
      role.value = '';
      return;
    }
    await _fetchUserRole(user.uid);
  }

  Future<void> _fetchUserRole(String uid) async {
    try {
      final doc = await _firestore
          .collection('Users')
          .doc(uid)
          .get(GetOptions(source: Source.server));

      if (doc.exists && doc.data() != null && doc.data()!.containsKey('role')) {
        role.value = doc.get('role') ?? '';
        log("User role updated to: ${role.value}");
      } else {
        role.value = '';
        log("User role not found or document does not exist for uid: $uid");
      }
    } catch (e) {
      role.value = '';
      log("Role fetch error: $e");
    }
  }

  Future<void> signOut() async {
    try {
      //first we delete the anonymous user from the firestore

      final prefs = await SharedPreferences.getInstance();
      final userId = prefs.getString('an_user_id');

      if (userId != null) {
        await _firestore.collection('Users').doc(userId).delete();
        await prefs.remove('an_user_id');
        log("Anonymous user $userId deleted from Firestore");
      }

      if (Get.isRegistered<ReportsController>()) {
        try {
          Get.find<ReportsController>().cancelStreams();
        } catch (_) {}
        Get.delete<ReportsController>(force: true);
      }

      if (Get.isRegistered<DashboardController>()) {
        Get.delete<DashboardController>(force: true);
      }

      if (Get.isRegistered<AuthController>()) {
        Get.find<AuthController>().clearAllControllers(notify: false);
      }

      await _auth.signOut();
      role.value = '';
      Get.offAll(() => const LoginScreen());
    } catch (e) {
      log("Sign out error: $e");
    }
  }
}
