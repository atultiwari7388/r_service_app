import 'dart:async';
import 'dart:developer';
import 'dart:io';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_vector_icons/flutter_vector_icons.dart';
import 'package:get/get.dart';
import 'package:package_info_plus/package_info_plus.dart';
import 'package:regal_service_d_app/controllers/dashboard_controller.dart';
import 'package:regal_service_d_app/views/app/payInvoice/pay_invoice_screen.dart';
import 'package:url_launcher/url_launcher.dart';
import 'package:regal_service_d_app/controllers/reports_controller.dart';
import 'package:regal_service_d_app/models/owner_subscription_model.dart';
import 'package:regal_service_d_app/services/branded_auth_email_service.dart';
import 'package:regal_service_d_app/services/device_id_service.dart';
import 'package:regal_service_d_app/services/subscription_service.dart';
import 'package:regal_service_d_app/utils/constants.dart';
import 'package:regal_service_d_app/utils/app_styles.dart';
import 'package:regal_service_d_app/utils/show_toast_msg.dart';
import 'package:regal_service_d_app/views/app/adminContact/admin_contact_screen.dart';
import 'package:regal_service_d_app/views/app/auth/login_screen.dart';
import 'package:regal_service_d_app/views/app/cloudNotiMsg/cloud_noti_msg.dart';
import 'package:regal_service_d_app/views/app/dashboard/dashboard_screen.dart';
import 'package:regal_service_d_app/views/app/history/history_screen.dart';
import 'package:regal_service_d_app/views/app/myJobs/my_jobs_screen.dart';
import 'package:regal_service_d_app/views/app/profile/profile_screen.dart';
import 'package:regal_service_d_app/views/app/reports/reports_screen.dart';
import 'package:regal_service_d_app/views/app/subscription/owner_choose_plan_screen.dart';
import 'package:shared_preferences/shared_preferences.dart';

class EntryScreen extends StatefulWidget {
  const EntryScreen({super.key});

  @override
  _EntryScreenState createState() => _EntryScreenState();
}

class _EntryScreenState extends State<EntryScreen>
    with TickerProviderStateMixin, WidgetsBindingObserver {
  int tab = 0;
  bool loading = true;
  bool isActive = true;
  late AnimationController _animationController;
  late AnimationController _notificationBounceController;
  late Animation<double> _notificationBounceOffset;
  late Animation<double> _notificationBounceScale;
  int _lastUnreadNotificationCount = 0;
  User? _currentUser;
  StreamSubscription<DocumentSnapshot>? _userStatusSubscription;
  StreamSubscription<DocumentSnapshot>? _ownerSubscriptionListener;
  String? whatsAppNumber;
  String? _userRole;
  String? _ownerId;
  EffectiveSubscriptionState _subscriptionState =
      EffectiveSubscriptionState.empty;
  bool _didPromptSubscription = false;
  bool _isSyncingSubscription = false;
  String? _localDeviceId;
  bool _handlingRemoteLogout = false;

  late final ReportsController reportsController;
  late final DashboardController dashboardController;

  @override
  void initState() {
    super.initState();
    reportsController = Get.isRegistered<ReportsController>()
        ? Get.find<ReportsController>()
        : Get.put(ReportsController(), permanent: true);
    dashboardController = Get.isRegistered<DashboardController>()
        ? Get.find<DashboardController>()
        : Get.put(DashboardController(), permanent: true);
    WidgetsBinding.instance.addObserver(this);
    _initScreen();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      dashboardController.initializeController();
      reportsController.initializeStreams();
    });
    getAnonymousUserFromSharedPrefs();
    fetchHelpContact().then((_) {
      if (mounted) {
        setState(() {});
      }
    });
    _animationController = AnimationController(
      duration: const Duration(milliseconds: 1000),
      vsync: this,
    )..repeat();
    _notificationBounceController = AnimationController(
      duration: const Duration(milliseconds: 950),
      vsync: this,
    );
    _notificationBounceOffset = TweenSequence<double>([
      TweenSequenceItem(
        tween: Tween(begin: 0.0, end: -11.0)
            .chain(CurveTween(curve: Curves.easeOut)),
        weight: 28,
      ),
      TweenSequenceItem(
        tween: Tween(begin: -11.0, end: 0.0)
            .chain(CurveTween(curve: Curves.bounceOut)),
        weight: 42,
      ),
      TweenSequenceItem(
        tween: Tween(begin: 0.0, end: -5.0)
            .chain(CurveTween(curve: Curves.easeOut)),
        weight: 15,
      ),
      TweenSequenceItem(
        tween: Tween(begin: -5.0, end: 0.0)
            .chain(CurveTween(curve: Curves.easeIn)),
        weight: 15,
      ),
    ]).animate(_notificationBounceController);
    _notificationBounceScale = TweenSequence<double>([
      TweenSequenceItem(tween: Tween(begin: 1.0, end: 1.16), weight: 30),
      TweenSequenceItem(tween: Tween(begin: 1.16, end: 0.96), weight: 35),
      TweenSequenceItem(tween: Tween(begin: 0.96, end: 1.0), weight: 35),
    ]).animate(_notificationBounceController);
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _userStatusSubscription?.cancel();
    _ownerSubscriptionListener?.cancel();
    _animationController.dispose();
    _notificationBounceController.dispose();
    super.dispose();
  }

  //  FETCH ANONYMOUS USER ID
  void getAnonymousUserFromSharedPrefs() async {
    final prefs = await SharedPreferences.getInstance();
    final userId = prefs.getString('an_user_id');
    log("Anonymous User ID from Shared Preferences: $userId");
  }

  //  FETCH ADMIN CONTACT
  Future<void> fetchHelpContact() async {
    try {
      final doc = await FirebaseFirestore.instance
          .collection('metadata')
          .doc('helpCenter')
          .get();
      final data = doc.data();

      if (data != null &&
          data['whatsApp'] != null &&
          data['whatsApp'].toString().isNotEmpty) {
        whatsAppNumber = data['whatsApp'];
      } else {
        whatsAppNumber = null;
      }
    } catch (e) {
      print('Error fetching help contact: $e');
      whatsAppNumber = null;
    }
  }

// CHECK FOR APP UPDATE (MAIN LOGIC)
  Future<void> checkAppUpdate() async {
    try {
      final doc = await FirebaseFirestore.instance
          .collection('metadata')
          .doc('versions')
          .get();

      if (!doc.exists) return;

      final data = doc.data();
      if (data == null) return;

      // Get platform-specific version
      final latestVersion = Platform.isIOS
          ? data["ios"]?.toString() ?? ""
          : data["android"]?.toString() ?? "";

      if (latestVersion.isEmpty) return;

      final info = await PackageInfo.fromPlatform();
      final currentVersion = "${info.version}+${info.buildNumber}";

      log("Current Version: $currentVersion, Latest Version: $latestVersion");

      if (currentVersion != latestVersion) {
        WidgetsBinding.instance.addPostFrameCallback((_) {
          showDialog(
            context: context,
            barrierDismissible: false,
            builder: (_) => _buildUpdateDialog(latestVersion),
          );
        });
      }
    } catch (e) {
      debugPrint("Error checking app update: $e");
    }
  }

  Widget _buildUpdateDialog(String latestVersion) {
    return Dialog(
      backgroundColor: Colors.transparent,
      elevation: 0,
      child: Container(
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(24),
          boxShadow: [
            BoxShadow(
              color: Colors.black.withOpacity(0.2),
              blurRadius: 20,
              offset: const Offset(0, 10),
            ),
          ],
        ),
        child: Padding(
          padding: const EdgeInsets.all(24.0),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              // Header Icon
              Container(
                padding: const EdgeInsets.all(16),
                decoration: BoxDecoration(
                  color: kPrimary.withOpacity(0.1),
                  shape: BoxShape.circle,
                ),
                child: Icon(
                  Icons.system_update_alt_rounded,
                  color: kPrimary,
                  size: 40,
                ),
              ),

              const SizedBox(height: 16),

              // Title
              Text(
                "New Update Available!",
                style: TextStyle(
                  color: Colors.black,
                  fontSize: 22,
                  fontWeight: FontWeight.bold,
                  letterSpacing: 0.5,
                ),
                textAlign: TextAlign.center,
              ),

              const SizedBox(height: 12),

              // Description
              Text(
                "We've made some exciting improvements to enhance your experience.",
                style: TextStyle(
                  color: Colors.black87,
                  fontSize: 14,
                  height: 1.4,
                ),
                textAlign: TextAlign.center,
              ),

              const SizedBox(height: 20),

              // Version Info Card
              Container(
                padding:
                    const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
                decoration: BoxDecoration(
                  color: Colors.grey[50],
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: Colors.grey[300]!),
                ),
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Text(
                      "New Version:",
                      style: TextStyle(
                        color: Colors.black87,
                        fontSize: 14,
                        fontWeight: FontWeight.w500,
                      ),
                    ),
                    Container(
                      padding: const EdgeInsets.symmetric(
                          horizontal: 12, vertical: 6),
                      decoration: BoxDecoration(
                        color: kSecondary,
                        borderRadius: BorderRadius.circular(20),
                      ),
                      child: Text(
                        "v$latestVersion",
                        style: TextStyle(
                          color: Colors.white,
                          fontSize: 14,
                          fontWeight: FontWeight.bold,
                        ),
                      ),
                    ),
                  ],
                ),
              ),

              const SizedBox(height: 24),

              // Update Button
              SizedBox(
                width: double.infinity,
                child: ElevatedButton(
                  onPressed: () {
                    // Platform-specific app store URLs
                    final appStoreUrl = Platform.isIOS
                        ? "https://apps.apple.com/in/app/rabbit-mechanic-service/id6739995003"
                        : "https://play.google.com/store/apps/details?id=com.trenoops.app";

                    launchUrl(Uri.parse(appStoreUrl));
                  },
                  style: ElevatedButton.styleFrom(
                    backgroundColor: kPrimary,
                    foregroundColor: Colors.white,
                    elevation: 5,
                    shadowColor: kPrimary.withOpacity(0.3),
                    padding: const EdgeInsets.symmetric(vertical: 16),
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(16),
                    ),
                  ),
                  child: Row(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      const Icon(
                        Icons.download_rounded,
                        size: 20,
                        color: kWhite,
                      ),
                      const SizedBox(width: 8),
                      Text(
                        "UPDATE NOW",
                        style: TextStyle(
                          fontSize: 16,
                          fontWeight: FontWeight.bold,
                          letterSpacing: 0.5,
                        ),
                      ),
                    ],
                  ),
                ),
              ),

              const SizedBox(height: 12),

              // Features List
              Container(
                padding: const EdgeInsets.all(16),
                decoration: BoxDecoration(
                  color: Colors.grey[50],
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: Colors.grey[300]!),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      "What's New:",
                      style: appStyleUniverse(
                        14,
                        Colors.black,
                        FontWeight.w600,
                      ),
                    ),
                    const SizedBox(height: 8),
                    _buildFeatureItem(
                        "• Bug fixes and performance improvements"),
                    _buildFeatureItem("• Enhanced user interface"),
                    _buildFeatureItem("• New features added"),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

// Feature item widget
  Widget _buildFeatureItem(String text) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 2),
      child: Text(
        text,
        style: appStyleUniverse(
          12,
          Colors.black87,
          FontWeight.w400,
        ),
      ),
    );
  }

  // INIT SCREEN WITH UPDATE CHECK INCLUDED
  Future<void> _initScreen() async {
    try {
      // FIRST CHECK FOR UPDATE
      // await checkAppUpdate();

      _currentUser = FirebaseAuth.instance.currentUser;

      if (_currentUser != null) {
        if (_currentUser!.isAnonymous) {
          _subscriptionState = EffectiveSubscriptionState(
            isSubscriptionActive: true,
            isGuestOrIncomplete: true,
            ownerId: _currentUser!.uid,
            status: 'guest',
            source: 'guest',
          );
        } else if (!_currentUser!.emailVerified) {
          try {
            final email = (_currentUser!.email ?? '').trim();
            if (email.isNotEmpty) {
              await BrandedAuthEmailService.sendVerificationEmail(
                email: email,
                name: _currentUser!.displayName,
              );
            }
          } catch (e) {
            log("EntryScreen verification email skipped: $e");
          }
        }

        _localDeviceId = await DeviceIdService.getDeviceId();
        await _loadUserRoleAndOwnerId();
        _setupUserStatusListener();
        await _loadUserData();
        await _refreshSubscriptionState(
          promptIfRequired: !_currentUser!.isAnonymous,
        );
        _setupOwnerSubscriptionListener();
      }

      setState(() {
        loading = false;
      });
    } catch (e) {
      if (kDebugMode) {
        print('EntryScreen initialization error: $e');
      }
      setState(() {
        loading = false;
      });
    }
  }

  Future<void> _loadUserRoleAndOwnerId() async {
    if (_currentUser == null) return;

    try {
      final userSnapshot = await FirebaseFirestore.instance
          .collection('Users')
          .doc(_currentUser!.uid)
          .get();

      if (userSnapshot.exists) {
        final data = userSnapshot.data() as Map<String, dynamic>;
        _userRole = data['role']?.toString() ?? '';
        _ownerId = data['createdBy']?.toString() ?? _currentUser!.uid;

        log("User role: $_userRole, Owner ID: $_ownerId");
      }
    } catch (e) {
      log("Error loading user role and ownerId: $e");
      _userRole = '';
      _ownerId = _currentUser!.uid;
    }
  }

  String get _effectiveUserId {
    if (_userRole != 'Owner' && (_ownerId ?? '').trim().isNotEmpty) {
      return _ownerId!.trim();
    }
    return _currentUser?.uid ?? '';
  }

  void _setupUserStatusListener() {
    if (_currentUser == null) return;

    _userStatusSubscription = FirebaseFirestore.instance
        .collection('Users')
        .doc(_currentUser!.uid)
        .snapshots()
        .listen((snapshot) {
      if (snapshot.exists) {
        final data = snapshot.data();
        final bool isMultiDeEnable = data?['isMultiDeEnable'] == true;
        final String remoteDeviceId =
            (data?['currentDeviceId'] ?? '').toString().trim();

        if (!_currentUser!.isAnonymous &&
            !isMultiDeEnable &&
            !_handlingRemoteLogout &&
            _localDeviceId != null &&
            _localDeviceId!.isNotEmpty &&
            (remoteDeviceId.isEmpty || remoteDeviceId != _localDeviceId)) {
          _handlingRemoteLogout = true;
          _handleRemoteLogout();
          return;
        }

        final activeStatus = data?['active'] ?? true;

        if (activeStatus != isActive) {
          setState(() {
            isActive = activeStatus;
          });

          if (!activeStatus) {
            WidgetsBinding.instance.addPostFrameCallback((_) {
              Get.offAll(() => const AdminContactScreen());
            });
          }
        }
        _refreshSubscriptionState();
      }
    }, onError: (error) {
      log("Error listening to user status: $error");
    });
  }

  Future<void> _handleRemoteLogout() async {
    try {
      await _userStatusSubscription?.cancel();
      await _ownerSubscriptionListener?.cancel();
      if (Get.isRegistered<ReportsController>()) {
        try {
          Get.find<ReportsController>().cancelStreams();
        } catch (_) {}
        Get.delete<ReportsController>(force: true);
      }
      if (Get.isRegistered<DashboardController>()) {
        Get.delete<DashboardController>(force: true);
      }
      await FirebaseAuth.instance.signOut();
    } catch (e) {
      log("Error handling remote logout: $e");
    } finally {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        showToastMessage(
          "Logged Out",
          "You are logged out",
          Colors.red,
        );
        Get.offAll(() => const LoginScreen());
      });
    }
  }

  void _setupOwnerSubscriptionListener() {
    if (_currentUser == null) return;
    final targetOwnerId = (_ownerId ?? '').trim();
    if (targetOwnerId.isEmpty || targetOwnerId == _currentUser!.uid) return;

    _ownerSubscriptionListener?.cancel();
    _ownerSubscriptionListener = FirebaseFirestore.instance
        .collection('Users')
        .doc(targetOwnerId)
        .snapshots()
        .listen((_) {
      _refreshSubscriptionState();
    }, onError: (error) {
      log("Error listening to owner subscription: $error");
    });
  }

  Future<void> _refreshSubscriptionState(
      {bool promptIfRequired = false}) async {
    if (_currentUser == null || _isSyncingSubscription) return;
    _isSyncingSubscription = true;
    try {
      final sub =
          await SubscriptionService.instance.fetchCurrentUserSubscription();
      if (!mounted) return;
      setState(() {
        _subscriptionState = sub;
      });

      if (promptIfRequired &&
          _currentUser?.isAnonymous != true &&
          !sub.isGuestOrIncomplete &&
          !sub.canAccessAppFeatures &&
          !sub.isTeamMember &&
          !_didPromptSubscription) {
        _didPromptSubscription = true;
        WidgetsBinding.instance.addPostFrameCallback((_) {
          if (!mounted) return;
          Get.to(() => const OwnerChoosePlanScreen(isPaywallGate: true))
              ?.then((_) => _refreshSubscriptionState());
        });
      }
    } catch (e) {
      log("Subscription sync error: $e");
    } finally {
      _isSyncingSubscription = false;
    }
  }

  Future<void> _loadUserData() async {
    try {
      if (_currentUser == null) return;

      final userIdToCheck = _userRole != 'Owner' && _effectiveUserId.isNotEmpty
          ? _effectiveUserId
          : _currentUser!.uid;

      final userSnapshot = await FirebaseFirestore.instance
          .collection('Users')
          .doc(userIdToCheck)
          .get();

      if (!userSnapshot.exists) {
        return;
      }

      final data = userSnapshot.data();
      final activeStatus = data?['active'] ?? true;

      if (!activeStatus) {
        WidgetsBinding.instance.addPostFrameCallback((_) {
          Get.offAll(() => const AdminContactScreen());
        });
        return;
      }

      setState(() {
        isActive = activeStatus;
      });
    } catch (e) {
      log("Error in _loadUserData: $e");
    }
  }

  void _refreshReportsOnTabChange(int index) {
    if (index == 0) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        reportsController.initializeStreams();
      });
    }
    setState(() {
      tab = index;
    });
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) {
      _verifyCurrentUser();
    }
  }

  Future<void> _verifyCurrentUser() async {
    final user = FirebaseAuth.instance.currentUser;
    if (user?.uid != _currentUser?.uid) {
      setState(() {
        _currentUser = user;
        _didPromptSubscription = false;
      });

      if (_currentUser != null) {
        _localDeviceId = await DeviceIdService.getDeviceId();
        await _loadUserRoleAndOwnerId();
        _setupUserStatusListener();
        await _refreshSubscriptionState(
          promptIfRequired: !_currentUser!.isAnonymous,
        );
        _setupOwnerSubscriptionListener();
      }
    }
  }

  void setTab(int index) {
    setState(() {
      tab = index;
    });
  }

  @override
  Widget build(BuildContext context) {
    if (loading) {
      return const Scaffold(
        body: Center(
          child: CircularProgressIndicator(),
        ),
      );
    }

    if (!isActive && _currentUser != null) {
      return const AdminContactScreen();
    }

    final isLocked = _currentUser != null &&
        !_currentUser!.isAnonymous &&
        !_subscriptionState.isGuestOrIncomplete &&
        !_subscriptionState.canAccessAppFeatures;

    final targetUserId = _effectiveUserId.isNotEmpty
        ? _effectiveUserId
        : (_currentUser?.uid ?? '');

    final pages = <Widget>[
      isLocked ? _buildSubscriptionLockGate('RECORDS') : const ReportsScreen(),
      isLocked
          ? _buildSubscriptionLockGate('Find Mechanic')
          : DashBoardScreen(setTab: setTab),
      isLocked ? _buildSubscriptionLockGate('My Jobs') : const MyJobsScreen(),
      // const HistoryScreen(),
      const PayInvoiceScreen(),
      targetUserId.isNotEmpty
          ? CloudNotificationMessageCenter(currentUId: targetUserId)
          : _buildGuestNotificationsView(),
    ];

    return Scaffold(
      body: Column(
        children: [
          if (isLocked) _buildTopSubscriptionWarningBar(),
          Expanded(
            child: IndexedStack(
              index: tab,
              children: pages,
            ),
          ),
        ],
      ),
      bottomNavigationBar: _buildBottomNavBar(),
    );
  }

  Widget _buildTopSubscriptionWarningBar() {
    final isTeam = _subscriptionState.isTeamMember;
    return Material(
      color: isTeam ? Colors.amber.shade700 : kPrimary,
      child: SafeArea(
        bottom: false,
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
          child: Row(
            children: [
              const Icon(Icons.lock_outline, color: kWhite, size: 18),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  isTeam
                      ? 'Company fleet subscription is inactive.'
                      : 'Active subscription required to unlock fleet tools.',
                  style: appStyle(12, kWhite, FontWeight.w600),
                ),
              ),
              TextButton(
                onPressed: () {
                  if (isTeam) {
                    _refreshSubscriptionState();
                  } else {
                    Get.to(() =>
                            const OwnerChoosePlanScreen(isPaywallGate: false))
                        ?.then((_) => _refreshSubscriptionState());
                  }
                },
                style: TextButton.styleFrom(
                  backgroundColor: kWhite,
                  padding:
                      const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                  minimumSize: Size.zero,
                  tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                ),
                child: Text(
                  isTeam ? 'Refresh' : 'Subscribe',
                  style: appStyle(11.5, kPrimary, FontWeight.w700),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildSubscriptionLockGate(String featureTitle) {
    final isTeam = _subscriptionState.isTeamMember;
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(
              padding: const EdgeInsets.all(18),
              decoration: BoxDecoration(
                color:
                    isTeam ? Colors.amber.withOpacity(0.14) : kSplashBackground,
                shape: BoxShape.circle,
              ),
              child: Icon(
                isTeam
                    ? Icons.business_center_outlined
                    : Icons.workspace_premium_rounded,
                size: 44,
                color: isTeam ? Colors.amber.shade800 : kPrimary,
              ),
            ),
            const SizedBox(height: 16),
            Text(
              isTeam ? 'Company Subscription Inactive' : '$featureTitle Locked',
              style: appStyle(18, kDarkGray, FontWeight.w700),
              textAlign: TextAlign.center,
            ),
            const SizedBox(height: 8),
            Text(
              isTeam
                  ? 'Your company administrator needs an active Trenoops fleet subscription before team members can access $featureTitle.'
                  : 'Subscribe to a Trenoops Fleet Plan to unlock $featureTitle, records, miles tracking, jobs, and mechanic booking.',
              style: appStyle(13, kGray, FontWeight.w400),
              textAlign: TextAlign.center,
            ),
            const SizedBox(height: 20),
            if (!isTeam) ...[
              SizedBox(
                width: double.infinity,
                height: 46,
                child: ElevatedButton.icon(
                  onPressed: () {
                    Get.to(
                      () => const OwnerChoosePlanScreen(isPaywallGate: false),
                    )?.then((_) => _refreshSubscriptionState());
                  },
                  icon: const Icon(Icons.credit_card_rounded, size: 18),
                  label: Text(
                    'Choose Fleet Plan',
                    style: appStyle(14, kWhite, FontWeight.w600),
                  ),
                  style: ElevatedButton.styleFrom(
                    backgroundColor: kPrimary,
                    foregroundColor: kWhite,
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(12),
                    ),
                    elevation: 0,
                  ),
                ),
              ),
              const SizedBox(height: 10),
            ] else ...[
              SizedBox(
                width: double.infinity,
                height: 46,
                child: ElevatedButton.icon(
                  onPressed: () => _refreshSubscriptionState(),
                  icon: const Icon(Icons.refresh_rounded, size: 18),
                  label: Text(
                    'Refresh Subscription Status',
                    style: appStyle(14, kWhite, FontWeight.w600),
                  ),
                  style: ElevatedButton.styleFrom(
                    backgroundColor: kSecondary,
                    foregroundColor: kWhite,
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(12),
                    ),
                    elevation: 0,
                  ),
                ),
              ),
              const SizedBox(height: 10),
            ],
            Row(
              children: [
                Expanded(
                  child: OutlinedButton(
                    onPressed: () => Get.to(() => const ProfileScreen()),
                    style: OutlinedButton.styleFrom(
                      foregroundColor: kDarkGray,
                      side: const BorderSide(color: kGrayLight),
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(12),
                      ),
                    ),
                    child: Text(
                      'Profile / Menu',
                      style: appStyle(12.5, kDarkGray, FontWeight.w600),
                    ),
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: OutlinedButton(
                    onPressed: () async {
                      await FirebaseAuth.instance.signOut();
                      Get.offAll(() => const LoginScreen());
                    },
                    style: OutlinedButton.styleFrom(
                      foregroundColor: kPrimary,
                      side: const BorderSide(color: kPrimary),
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(12),
                      ),
                    ),
                    child: Text(
                      'Sign Out',
                      style: appStyle(12.5, kPrimary, FontWeight.w600),
                    ),
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildGuestNotificationsView() {
    return Scaffold(
      appBar: AppBar(
        title: const Text("Notification Center"),
        elevation: 1,
      ),
      body: Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(
                Icons.notifications_none_rounded,
                size: 48,
                color: kPrimary.withValues(alpha: 0.8),
              ),
              const SizedBox(height: 12),
              Text(
                "No notifications yet",
                style: appStyle(16, kDarkGray, FontWeight.w600),
              ),
              const SizedBox(height: 6),
              Text(
                "Sign in to view your service reminders and job notifications.",
                style: appStyle(13, kGray, FontWeight.w400),
                textAlign: TextAlign.center,
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildNotificationTabIcon({
    required bool isSelected,
    required int unreadCount,
  }) {
    return AnimatedBuilder(
      animation: _notificationBounceController,
      builder: (context, child) {
        return Transform.translate(
          offset: Offset(0, _notificationBounceOffset.value),
          child: Transform.scale(
            scale: _notificationBounceScale.value,
            child: child,
          ),
        );
      },
      child: Stack(
        clipBehavior: Clip.none,
        children: [
          Icon(
            isSelected
                ? Icons.notifications_rounded
                : Icons.notifications_none_rounded,
            size: 24,
            color: isSelected ? kPrimary : kGray,
          ),
          if (unreadCount > 0)
            Positioned(
              right: -7,
              top: -4,
              child: Container(
                padding: const EdgeInsets.symmetric(
                  horizontal: 4.5,
                  vertical: 1.5,
                ),
                decoration: BoxDecoration(
                  color: kSecondary,
                  borderRadius: BorderRadius.circular(10),
                  border: Border.all(color: kWhite, width: 1.4),
                ),
                constraints: const BoxConstraints(minWidth: 17),
                child: Text(
                  unreadCount > 99 ? '99+' : unreadCount.toString(),
                  textAlign: TextAlign.center,
                  style: appStyle(9, kWhite, FontWeight.bold),
                ),
              ),
            ),
        ],
      ),
    );
  }

  Widget _buildBottomNavBarWithStream(String targetUserId) {
    if (targetUserId.isEmpty) {
      return _buildBottomNavBarContent(unreadCount: 0);
    }

    return StreamBuilder<QuerySnapshot>(
      stream: FirebaseFirestore.instance
          .collection('Users')
          .doc(targetUserId)
          .collection('UserNotifications')
          .where('isRead', isEqualTo: false)
          .snapshots(),
      builder: (context, snapshot) {
        final int unreadCount = snapshot.data?.docs.length ?? 0;

        if (unreadCount != _lastUnreadNotificationCount) {
          final bool isNewIncrease = unreadCount > _lastUnreadNotificationCount;
          _lastUnreadNotificationCount = unreadCount;
          if (isNewIncrease && unreadCount > 0) {
            WidgetsBinding.instance.addPostFrameCallback((_) {
              if (mounted) {
                _notificationBounceController.forward(from: 0.0);
              }
            });
          }
        }

        return _buildBottomNavBarContent(unreadCount: unreadCount);
      },
    );
  }

  Widget _buildBottomNavBarContent({required int unreadCount}) {
    return Container(
      decoration: BoxDecoration(
        color: kWhite,
        boxShadow: [
          BoxShadow(
            color: kDark.withOpacity(0.08),
            blurRadius: 10,
            offset: const Offset(0, -2),
          ),
        ],
      ),
      child: SafeArea(
        top: false,
        child: BottomNavigationBar(
          elevation: 0,
          backgroundColor: Colors.transparent,
          items: [
            const BottomNavigationBarItem(
              tooltip: "Records",
              icon: Icon(AntDesign.barschart),
              label: "Records",
            ),
            BottomNavigationBarItem(
              tooltip: "Mechanic",
              icon: AnimatedBuilder(
                animation: _animationController,
                builder: (context, child) {
                  return Container(
                    padding: const EdgeInsets.all(5),
                    decoration: BoxDecoration(
                      borderRadius: BorderRadius.circular(20),
                      color: Color.lerp(
                        kPrimary,
                        kSecondary,
                        _animationController.value,
                      ),
                    ),
                    child: const Icon(AntDesign.search1, color: kWhite),
                  );
                },
              ),
              label: "Mechanic",
            ),
            const BottomNavigationBarItem(
              tooltip: "My Jobs",
              icon: Icon(AntDesign.jpgfile1),
              label: "My Jobs",
            ),
            const BottomNavigationBarItem(
              tooltip: "Invoices",
              icon: Icon(AntDesign.book),
              label: "Invoices",
            ),
            BottomNavigationBarItem(
              tooltip: "Notifications",
              icon: _buildNotificationTabIcon(
                isSelected: tab == 4,
                unreadCount: unreadCount,
              ),
              label: "Notifications",
            ),
          ],
          currentIndex: tab,
          selectedItemColor: kPrimary,
          unselectedItemColor: kGray,
          showSelectedLabels: true,
          showUnselectedLabels: true,
          selectedFontSize: 9.8,
          unselectedFontSize: 9.2,
          unselectedIconTheme: const IconThemeData(color: kGray),
          selectedIconTheme: const IconThemeData(color: kPrimary),
          selectedLabelStyle: appStyle(9.8, kPrimary, FontWeight.bold),
          unselectedLabelStyle: appStyle(9.2, kGray, FontWeight.w500),
          type: BottomNavigationBarType.fixed,
          onTap: _refreshReportsOnTabChange,
        ),
      ),
    );
  }

  Widget _buildBottomNavBar() {
    final targetUserId = _effectiveUserId.isNotEmpty
        ? _effectiveUserId
        : (_currentUser?.uid ?? '');
    return _buildBottomNavBarWithStream(targetUserId);
  }
}
