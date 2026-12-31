import 'dart:developer';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_vector_icons/flutter_vector_icons.dart';
import 'package:get/get.dart';
import 'package:intl/intl.dart';
import 'package:url_launcher/url_launcher.dart';
import 'package:regal_service_d_app/models/owner_subscription_model.dart';
import 'package:regal_service_d_app/services/device_id_service.dart';
import 'package:regal_service_d_app/services/subscription_service.dart';
import 'package:regal_service_d_app/services/userRoleService.dart';
import 'package:regal_service_d_app/utils/show_toast_msg.dart';
import 'package:regal_service_d_app/views/app/subscription/owner_choose_plan_screen.dart';
import 'package:regal_service_d_app/views/app/aboutUs/about_us_screen.dart';
import 'package:regal_service_d_app/views/app/auth/login_screen.dart';
import 'package:regal_service_d_app/views/app/auth/registration_screen.dart';
import 'package:regal_service_d_app/views/app/helpContact/help_center.dart';
import 'package:regal_service_d_app/views/app/history/history_screen.dart';
import 'package:regal_service_d_app/views/app/fleetSharing/fleet_sharing_screen.dart';
import 'package:regal_service_d_app/views/app/manageCheck/manage_check_screen.dart';
import 'package:regal_service_d_app/views/app/myCompanies/my_companies_screen.dart';
import 'package:regal_service_d_app/views/app/otherExpenses/other_expenses.dart';
import 'package:regal_service_d_app/views/app/payInvoice/pay_invoice_screen.dart';
import 'package:regal_service_d_app/views/app/myTeam/my_team_screen.dart';
import 'package:regal_service_d_app/views/app/myTeam/widgets/office_role_selector.dart';
import 'package:regal_service_d_app/views/app/myVehicles/my_vehicles_screen.dart';
import 'package:regal_service_d_app/views/app/notificationScreen/notification_setting.dart';
import 'package:regal_service_d_app/views/app/onBoard/on_boarding_screen.dart';
import 'package:regal_service_d_app/views/app/privacyPolicy/privacy_policy.dart';
import 'package:regal_service_d_app/views/app/profile/profile_details_screen.dart';
import 'package:regal_service_d_app/views/app/ratings/ratings_screen.dart';
import 'package:regal_service_d_app/views/app/termsCondition/terms_conditions.dart';
import 'package:regal_service_d_app/views/app/tripWiseVehicle/trip_wise_vehicle_screen.dart';
import 'package:regal_service_d_app/views/app/truckDispatch/truck_disptach_screen.dart';
import 'package:regal_service_d_app/widgets/custom_button.dart';
import '../../../utils/app_styles.dart';
import '../../../utils/constants.dart';
import '../../../widgets/dashed_divider.dart';
import '../../../widgets/reusable_text.dart';

class ProfileScreen extends StatefulWidget {
  const ProfileScreen({super.key});

  @override
  State<ProfileScreen> createState() => _ProfileScreenState();
}

class _ProfileScreenState extends State<ProfileScreen> {
  late String role = "";
  bool isCheque = false;
  bool isTeamMember = false;
  final _firebaseAuth = FirebaseAuth.instance;
  final userService = UserService.to;
  final String currentUId = FirebaseAuth.instance.currentUser?.uid ?? '';
  bool isAnonymous = true;
  bool isProfileComplete = false;
  Map<String, dynamic>? expensesPermission;
  Map<String, bool>? chequePermission;
  Map<String, bool>? dispatchPermission;
  EffectiveSubscriptionState _subscriptionState =
      EffectiveSubscriptionState.empty;
  bool _loadingSubscription = true;

  Future<void> _fetchSubscriptionState() async {
    try {
      final sub =
          await SubscriptionService.instance.fetchCurrentUserSubscription();
      if (!mounted) return;
      setState(() {
        _subscriptionState = sub;
        _loadingSubscription = false;
      });
    } catch (e) {
      log("Error fetching subscription status: $e");
      if (mounted) {
        setState(() => _loadingSubscription = false);
      }
    }
  }

  bool get _isRestrictedLocked =>
      _firebaseAuth.currentUser?.isAnonymous != true &&
      !isAnonymous &&
      isProfileComplete &&
      !_loadingSubscription &&
      !_subscriptionState.isGuestOrIncomplete &&
      !_subscriptionState.canAccessAppFeatures;

  void _openPlanScreen() {
    Get.to(() => const OwnerChoosePlanScreen(isPaywallGate: false))
        ?.then((_) => _fetchSubscriptionState());
  }

  Future<void> _openYoutubeChannel() async {
    final Uri youtubeUri =
        Uri.parse('https://www.youtube.com/@trenoopsofficial');
    try {
      final launched = await launchUrl(
        youtubeUri,
        mode: LaunchMode.externalApplication,
      );
      if (!launched) {
        await launchUrl(youtubeUri, mode: LaunchMode.platformDefault);
      }
    } catch (e) {
      log('Error launching Tutorial Video: $e');
      showToastMessage('Error', 'Could not open Tutorial Video', Colors.red);
    }
  }

  void _guardFeature(String featureTitle, VoidCallback onUnlocked) {
    if (_isRestrictedLocked) {
      _showSubscriptionLockedDialog(featureTitle);
      return;
    }
    onUnlocked();
  }

  void _showSubscriptionLockedDialog(String featureTitle) {
    final isTeam = _subscriptionState.isTeamMember || isTeamMember;
    showDialog<void>(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: kWhite,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(16.r),
        ),
        title: Row(
          children: [
            Icon(Icons.lock_outline_rounded, color: kPrimary, size: 22.sp),
            SizedBox(width: 8.w),
            Expanded(
              child: Text(
                isTeam ? 'Company Plan Inactive' : 'Subscription Required',
                style: appStyle(16, kDarkGray, FontWeight.w700),
              ),
            ),
          ],
        ),
        content: Text(
          isTeam
              ? 'Your company owner must activate a fleet subscription before $featureTitle can be accessed.'
              : 'An active Trenoops Fleet Plan is required to access $featureTitle.',
          style: appStyle(13, kGray, FontWeight.w400),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(),
            child: Text('Close', style: appStyle(13, kGray, FontWeight.w600)),
          ),
          if (!isTeam)
            ElevatedButton(
              onPressed: () {
                Navigator.of(ctx).pop();
                _openPlanScreen();
              },
              style: ElevatedButton.styleFrom(
                backgroundColor: kPrimary,
                foregroundColor: kWhite,
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(10.r),
                ),
                elevation: 0,
              ),
              child: Text(
                'View Plans',
                style: appStyle(13, kWhite, FontWeight.w600),
              ),
            ),
        ],
      ),
    );
  }

  Future<void> fetchUserDetails() async {
    try {
      DocumentSnapshot userSnapshot = await FirebaseFirestore.instance
          .collection('Users')
          .doc(currentUId)
          .get();

      if (userSnapshot.exists) {
        // Cast the document data to a map
        final userData = userSnapshot.data() as Map<String, dynamic>;

        setState(() {
          role = userData["role"] ?? "";
          final resolvedCheque = resolveChequePermission(userData);
          final resolvedDispatch = resolveDispatchPermission(userData);
          chequePermission = resolvedCheque;
          dispatchPermission = resolvedDispatch;
          isCheque = resolvedCheque['view'] == true ||
              resolvedCheque['edit'] == true ||
              resolvedCheque['add'] == true;
          isTeamMember = userData["isTeamMember"] ?? false;
          isAnonymous = userData["isAnonymous"] ?? true;
          isProfileComplete = userData["isProfileComplete"] ?? false;
          expensesPermission = userData["expensesPermission"] != null
              ? Map<String, dynamic>.from(userData["expensesPermission"])
              : null;
        });
        log("Role set to ${role} and isCheque set to ${isCheque} for user ID: $currentUId and isTeamMember set to ${isTeamMember}");
      } else {
        log("No user document found for ID: $currentUId");
      }
    } catch (e) {
      log("Error fetching user details: $e");
      setState(() {});
    }
  }

  @override
  void initState() {
    super.initState();
    fetchUserDetails();
    _fetchSubscriptionState();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        backgroundColor: kLightWhite,
        elevation: 0,
        title: ReusableText(
            text: "Menu",
            style: kIsWeb
                ? TextStyle(color: kDark)
                : appStyle(20, kDark, FontWeight.normal)),
      ),
      body: SingleChildScrollView(
        child: Padding(
          padding: EdgeInsets.symmetric(horizontal: 12.w, vertical: 7.h),
          child: Column(
            mainAxisAlignment: MainAxisAlignment.start,
            children: [
              SizedBox(height: 0.h),
              GestureDetector(
                  onTap: () => Get.to(() => ProfileDetailsScreen()),
                  child: buildTopProfileSection()),
              if (!isAnonymous && isProfileComplete) ...[
                SizedBox(height: 10.h),
                _buildMembershipCard(),
              ],
              SizedBox(height: 10.h),
              Container(
                width: double.maxFinite,
                // margin: EdgeInsets.symmetric(horizontal: 12.w),
                padding: EdgeInsets.all(12.w),
                decoration: BoxDecoration(
                  color: kLightWhite,
                  borderRadius: BorderRadius.circular(12.r),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Text(
                          "Manage Profile",
                          style: kIsWeb
                              ? TextStyle(color: kPrimary)
                              : appStyle(18, kPrimary, FontWeight.normal),
                        ),
                        SizedBox(width: 5.w),
                        Container(width: 30.w, height: 3.h, color: kSecondary),
                      ],
                    ),
                    SizedBox(height: 15.h),
                    const DashedDivider(color: kGrayLight),
                    SizedBox(height: 10.h),
                    buildListTile("assets/bookings_bw.png", "History", () {
                      Get.to(() => HistoryScreen());
                    }),
                    buildListTile("assets/profile_bw.png", "My Profile", () {
                      if (isAnonymous == true || isProfileComplete == false) {
                        Get.to(() => const RegistrationScreen());
                      } else {
                        Get.to(() => ProfileDetailsScreen());
                      }
                    }),
                    if (!isAnonymous &&
                        isProfileComplete &&
                        !isTeamMember &&
                        !_subscriptionState.isTeamMember)
                      ListTile(
                        leading: Icon(
                          Icons.workspace_premium_rounded,
                          size: 22.sp,
                          color: kPrimary,
                        ),
                        title: Text(
                          "Membership & Plans",
                          style: kIsWeb
                              ? const TextStyle(color: kDark)
                              : appStyle(13, kDark, FontWeight.normal),
                        ),
                        trailing: const Icon(
                          Icons.arrow_forward_ios,
                          size: 18,
                          color: kGray,
                        ),
                        onTap: _openPlanScreen,
                      ),
                    if (role == "Owner" ||
                        role == "SubOwner" ||
                        role == "Accountant" ||
                        role == "Manager") ...[
                      buildListTile("assets/companyProfile.png", "My Companies",
                          () {
                        if (isAnonymous == true || isProfileComplete == false) {
                          Get.to(() => const RegistrationScreen());
                        } else {
                          _guardFeature(
                            "My Companies",
                            () => Get.to(() => MyCompaniesScreen(role: role)),
                          );
                        }
                      }, isLocked: _isRestrictedLocked),
                    ],
                    if (role == "Owner" || role == "SubOwner") ...[
                      buildListTile("assets/invoice.png", "Pay Invoice", () {
                        if (isAnonymous == true || isProfileComplete == false) {
                          Get.to(() => const RegistrationScreen());
                        } else {
                          _guardFeature(
                            "Pay Invoice",
                            () => Get.to(() => const PayInvoiceScreen()),
                          );
                        }
                      }, isLocked: _isRestrictedLocked),
                    ],
                    if (role == "Owner" ||
                        expensesPermission?['view'] == true) ...[
                      buildListTile(
                          "assets/other_expenses.png", "Income/Expenses", () {
                        if (isAnonymous == true || isProfileComplete == false) {
                          Get.to(() => const RegistrationScreen());
                        } else {
                          _guardFeature(
                            "Income/Expenses",
                            () => Get.to(() => const OtherExpensesScreen()),
                          );
                        }
                      }, isLocked: _isRestrictedLocked),
                    ],
                    buildListTile("assets/myvehicles.png", "My Vehicles", () {
                      _guardFeature(
                        "My Vehicles",
                        () => Get.to(() => MyVehiclesScreen()),
                      );
                    }, isLocked: _isRestrictedLocked),
                    if (role == "Owner" || isCheque == true)
                      buildListTile("assets/cheque.png", "Manage Check", () {
                        _guardFeature("Manage Check", () {
                          if (role == "Owner" || isCheque == true) {
                            Get.to(() => ManageCheckScreen());
                          } else {
                            showToastMessage(
                                "Info",
                                "You are not allowed to access this feature",
                                Colors.red);
                          }
                        });
                      }, isLocked: _isRestrictedLocked),
                    if (role == "Owner" ||
                        role == "Manager" ||
                        role == "Accountant" ||
                        role == "SubOwner") ...[
                      buildListTile("assets/team.png", "Manage Team", () {
                        _guardFeature(
                          "Manage Team",
                          () => Get.to(() => MyTeamScreen()),
                        );
                      }, isLocked: _isRestrictedLocked)
                    ],
                    if (role == "Owner" || role == "Manager") ...[
                      buildListTile(
                          "assets/manage_trip.png", "Trips Wise Vehicle", () {
                        if (isAnonymous == true || isProfileComplete == false) {
                          Get.to(() => RegistrationScreen());
                        } else {
                          _guardFeature(
                            "Trips Wise Vehicle",
                            () => Get.to(() => TripWiseVehicleScreen()),
                          );
                        }
                      }, isLocked: _isRestrictedLocked),
                    ],
                    buildListTile("assets/rating_bw.png", "Ratings", () {
                      Get.to(() => RatingsScreen());
                    }),
                    role == "Driver"
                        ? buildListTile(
                            "assets/rating_bw.png", "Truck Dispatch", () {
                            _guardFeature(
                              "Truck Dispatch",
                              () => Get.to(() => TruckDispatchDashboard()),
                            );
                          }, isLocked: _isRestrictedLocked)
                        : SizedBox(),
                    buildListTile("assets/notification_setting.png",
                        "Notification ON/OFF", () {
                      Get.to(() => NotificationScreenSetting());
                    }),
                  ],
                ),
              ),
              SizedBox(height: 18.h),
              Container(
                width: double.maxFinite,
                // margin: EdgeInsets.symmetric(horizontal: 12.w),
                padding: EdgeInsets.all(12.w),
                decoration: BoxDecoration(
                  color: kLightWhite,
                  borderRadius: BorderRadius.circular(12.r),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Text(
                          "More",
                          style: kIsWeb
                              ? TextStyle(color: kPrimary)
                              : appStyle(18, kPrimary, FontWeight.normal),
                        ),
                        SizedBox(width: 5.w),
                        Container(width: 30.w, height: 3.h, color: kSecondary),
                      ],
                    ),
                    SizedBox(height: 15.h),
                    const DashedDivider(color: kGrayLight),
                    SizedBox(height: 10.h),
                    buildListTile("assets/about_us_bw.png", "About us",
                        () => Get.to(() => AboutUsScreen())),
                    buildListTile("assets/help_bw.png", "Help",
                        () => Get.to(() => EmergencyContactsScreen())),
                    ListTile(
                      onTap: _openYoutubeChannel,
                      leading: Icon(
                        FontAwesome.youtube_play,
                        size: 20.sp,
                        color: const Color(0xFFFF0000),
                      ),
                      trailing: const Icon(
                        Icons.open_in_new_rounded,
                        size: 18,
                        color: kGray,
                      ),
                      title: Text(
                        "Tutorial Video",
                        style: kIsWeb
                            ? const TextStyle(color: kDark)
                            : appStyle(13, kDark, FontWeight.normal),
                      ),
                    ),
                    buildListTile("assets/t_c_bw.png", "Terms & Conditions",
                        () => Get.to(() => TermsAndConditions())),
                    buildListTile("assets/privacy_bw.png", "Privacy Policy",
                        () => Get.to(() => PrivacyPolicyScreen())),
                    (isAnonymous == true || isProfileComplete == false)
                        ? SizedBox()
                        : buildListTile(
                            "assets/out_bw.png",
                            "Logout",
                            () {
                              showDialog<void>(
                                context: context,
                                barrierDismissible: true,
                                builder: (BuildContext dialogContext) {
                                  return AlertDialog(
                                    title: const Text('Logout'),
                                    content: const Text(
                                      'Are you sure you want to log out from this account',
                                    ),
                                    actions: <Widget>[
                                      TextButton(
                                        child: Text(
                                          'Yes',
                                          style: appStyle(15, kSecondary,
                                              FontWeight.normal),
                                        ),
                                        onPressed: () async {
                                          try {
                                            await DeviceIdService
                                                .clearActiveDeviceSession(
                                                    currentUId);

                                            await userService.signOut();
                                            log("User signed out successfully userid : $currentUId");
                                          } catch (e) {
                                            log("Error signing out: $e");
                                            if (context.mounted) {
                                              Navigator.pop(dialogContext);
                                              showToastMessage(
                                                  "Error",
                                                  "Failed to logout",
                                                  Colors.red);
                                            }
                                          }
                                        },
                                      ),
                                      TextButton(
                                        onPressed: () =>
                                            Navigator.pop(dialogContext),
                                        child: Text(
                                          "No",
                                          style: appStyle(
                                              15, kPrimary, FontWeight.normal),
                                        ),
                                      ),
                                    ],
                                  );
                                },
                              );
                            },
                          ),
                    (isAnonymous == true || isProfileComplete == false)
                        ? SizedBox()
                        : role == "Owner"
                            ? buildListTile(
                                "assets/delete.png",
                                "Delete Account",
                                () {
                                  showDialog(
                                    context: context,
                                    builder: (_) {
                                      return AlertDialog(
                                        shape: RoundedRectangleBorder(
                                            borderRadius:
                                                BorderRadius.circular(12)),
                                        title: const Text(
                                          'Delete Your Account',
                                          style: TextStyle(
                                              fontWeight: FontWeight.bold),
                                        ),
                                        content: const Text(
                                          'Do you want to permanently delete your account or temporarily deactivate it?\n\n'
                                          '• Permanent deletion will remove all your data forever.\n'
                                          '• Temporary deactivation will hide your account but you can reactivate later.',
                                          style: TextStyle(height: 1.4),
                                        ),
                                        actions: [
                                          TextButton(
                                            onPressed: () =>
                                                Navigator.pop(context),
                                            child: const Text("CANCEL",
                                                style: TextStyle(
                                                    color: Colors.grey)),
                                          ),
                                          TextButton(
                                            onPressed: () {
                                              Navigator.pop(
                                                  context); // Close first dialog
                                              _showTemporaryDeleteConfirmation();
                                            },
                                            child: const Text("TEMPORARY",
                                                style: TextStyle(
                                                    color: Colors.blue)),
                                          ),
                                          TextButton(
                                            onPressed: () {
                                              Navigator.pop(
                                                  context); // Close first dialog
                                              _showPermanentDeleteConfirmation();
                                            },
                                            child: const Text("PERMANENT",
                                                style: TextStyle(
                                                    color: Colors.red)),
                                          ),
                                        ],
                                      );
                                    },
                                  );
                                },
                              )
                            : SizedBox(),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildMembershipCard() {
    if (_loadingSubscription) {
      return Container(
        width: double.maxFinite,
        padding: EdgeInsets.all(14.w),
        decoration: BoxDecoration(
          color: kLightWhite,
          borderRadius: BorderRadius.circular(12.r),
        ),
        child: Row(
          children: [
            SizedBox(
              width: 18.w,
              height: 18.w,
              child: const CircularProgressIndicator(
                strokeWidth: 2,
                color: kPrimary,
              ),
            ),
            SizedBox(width: 10.w),
            Text(
              'Checking membership status...',
              style: appStyle(12.5, kGray, FontWeight.w500),
            ),
          ],
        ),
      );
    }

    final isActive = _subscriptionState.isSubscriptionActive;
    final isBypassed = _subscriptionState.isBypassed;
    final isTeam = _subscriptionState.isTeamMember || isTeamMember;
    final expiryText = _subscriptionState.expiresAt != null
        ? DateFormat('MMM d, yyyy').format(_subscriptionState.expiresAt!)
        : null;

    return Container(
      width: double.maxFinite,
      padding: EdgeInsets.all(14.w),
      decoration: BoxDecoration(
        color: isActive ? kWhite : kSplashBackground,
        borderRadius: BorderRadius.circular(14.r),
        border: Border.all(
          color: isActive
              ? kSecondary.withOpacity(0.5)
              : kPrimary.withOpacity(0.35),
        ),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Container(
                padding: EdgeInsets.all(8.w),
                decoration: BoxDecoration(
                  color: isActive
                      ? kSecondary.withOpacity(0.14)
                      : kPrimary.withOpacity(0.14),
                  borderRadius: BorderRadius.circular(10.r),
                ),
                child: Icon(
                  isActive
                      ? Icons.verified_rounded
                      : Icons.workspace_premium_rounded,
                  color: isActive ? kSecondary : kPrimary,
                  size: 20.sp,
                ),
              ),
              SizedBox(width: 10.w),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      isActive
                          ? (_subscriptionState.planName.isNotEmpty
                              ? _subscriptionState.planName
                              : 'Active Fleet Membership')
                          : (isTeam
                              ? 'Company Subscription Inactive'
                              : 'No Active Fleet Plan'),
                      style: appStyle(13.5, kDarkGray, FontWeight.w700),
                    ),
                    SizedBox(height: 2.h),
                    Text(
                      isBypassed
                          ? 'Full access granted (Bypass Account)'
                          : isActive
                              ? '${_subscriptionState.vehiclesCount > 0 ? '${_subscriptionState.vehiclesCount} vehicles • ' : ''}${_subscriptionState.billingPeriod.toUpperCase()}${expiryText != null ? ' • Renews $expiryText' : ''}'
                              : (isTeam
                                  ? 'Ask your company owner to activate a plan.'
                                  : 'Subscribe to unlock vehicles, records, invoices & team tools.'),
                      style: appStyle(11.5, kGray, FontWeight.w400),
                    ),
                  ],
                ),
              ),
              Container(
                padding: EdgeInsets.symmetric(horizontal: 8.w, vertical: 3.h),
                decoration: BoxDecoration(
                  color: isActive ? kSecondary : kPrimary,
                  borderRadius: BorderRadius.circular(12.r),
                ),
                child: Text(
                  isActive ? 'ACTIVE' : 'LOCKED',
                  style: appStyle(9.5, kWhite, FontWeight.w700),
                ),
              ),
            ],
          ),
          if (!isTeam) ...[
            SizedBox(height: 10.h),
            SizedBox(
              width: double.infinity,
              height: 38.h,
              child: OutlinedButton(
                onPressed: _openPlanScreen,
                style: OutlinedButton.styleFrom(
                  foregroundColor: isActive ? kSecondary : kPrimary,
                  side: BorderSide(
                    color: isActive ? kSecondary : kPrimary,
                  ),
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(10.r),
                  ),
                ),
                child: Text(
                  isActive ? 'Manage / Upgrade Plan' : 'Choose Fleet Plan',
                  style: appStyle(
                    12.5,
                    isActive ? kSecondary : kPrimary,
                    FontWeight.w700,
                  ),
                ),
              ),
            ),
          ],
        ],
      ),
    );
  }

  Widget buildListTile(
    String iconName,
    String title,
    void Function() onTap, {
    bool isLocked = false,
  }) {
    return GestureDetector(
      onTap: onTap,
      child: ListTile(
        leading: Image.asset(
          iconName,
          height: 20.h,
          width: 20.w,
          color: isLocked ? kGray : kPrimary,
        ),
        trailing: isLocked
            ? Icon(Icons.lock_outline_rounded, size: 18, color: kPrimary)
            : const Icon(Icons.arrow_forward_ios, size: 18, color: kGray),
        title: Text(
          title,
          style: kIsWeb
              ? TextStyle(color: isLocked ? kGray : kDark)
              : appStyle(13, isLocked ? kGray : kDark, FontWeight.normal),
        ),
      ),
    );
  }

//================================ top Profile section =============================
  Container buildTopProfileSection() {
    if (isAnonymous == true || isProfileComplete == false) {
      return Container(
        height: 120.h,
        width: double.maxFinite,
        // padding: EdgeInsets.only(left: 12.w, right: 12.w, top: 12.w),
        decoration: BoxDecoration(
          color: kLightWhite,
          borderRadius: BorderRadius.circular(12.r),
        ),
        child: Row(
          // mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Expanded(
              child: CustomButton(
                  text: "Register",
                  onPress: () {
                    Get.to(() => const RegistrationScreen());
                  },
                  color: kPrimary),
            ),
            Expanded(
              child: CustomButton(
                  text: "Login",
                  onPress: () {
                    Get.to(() => const LoginScreen());
                  },
                  color: kSecondary),
            ),
          ],
        ),
      );
    }

    return Container(
      height: 120.h,
      width: double.maxFinite,
      padding: EdgeInsets.only(left: 12.w, right: 12.w, top: 12.w),
      decoration: BoxDecoration(
        color: kLightWhite,
        borderRadius: BorderRadius.circular(12.r),
      ),
      child: currentUId.isEmpty
          ? const Center(child: Icon(Icons.person, color: kGray))
          : StreamBuilder<DocumentSnapshot>(
              stream: FirebaseFirestore.instance
                  .collection('Users')
                  .doc(currentUId)
                  .snapshots(),
              builder: (BuildContext context,
                  AsyncSnapshot<DocumentSnapshot> snapshot) {
                if (snapshot.hasError) {
                  return Text('Error: ${snapshot.error}');
                }

                if (snapshot.connectionState == ConnectionState.waiting) {
                  return const Center(child: CircularProgressIndicator());
                }

                if (!snapshot.hasData ||
                    snapshot.data == null ||
                    !snapshot.data!.exists ||
                    snapshot.data!.data() == null) {
                  return const Center(child: Icon(Icons.person, color: kGray));
                }

                final data = snapshot.data!.data() as Map<String, dynamic>;
                final profilePictureUrl =
                    (data['profilePicture'] ?? '').toString();
                final userName = (data['userName'] ?? '').toString();
                final email = (data['email'] ?? '').toString();
                final wallet = data["wallet"] ?? "";

                return Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    CircleAvatar(
                      radius: 33.r,
                      backgroundColor: kSecondary,
                      child: profilePictureUrl.isEmpty
                          ? Text(
                              userName.isNotEmpty ? userName[0] : '',
                              style: kIsWeb
                                  ? TextStyle(color: kWhite)
                                  : appStyle(20, kWhite, FontWeight.bold),
                            )
                          : CircleAvatar(
                              radius: 33.r,
                              backgroundImage: NetworkImage(profilePictureUrl),
                            ),
                    ),
                    SizedBox(width: 10.w),
                    Padding(
                      padding: EdgeInsets.only(top: 15.h),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          ReusableText(
                            text: userName.isNotEmpty ? userName : '',
                            style: kIsWeb
                                ? TextStyle(color: kDark)
                                : appStyle(15, kDark, FontWeight.bold),
                          ),
                          ReusableText(
                            text: email.isNotEmpty ? email : '',
                            style: kIsWeb
                                ? TextStyle(color: kDark)
                                : appStyle(12, kDark, FontWeight.normal),
                          ),
                          Spacer(),
                          Container(
                            height: 30.h,
                            width: kIsWeb ? 80.w : 140.w,
                            // padding: EdgeInsets.only(left: 10.w),
                            decoration: BoxDecoration(
                                color: kSuccess.withOpacity(0.8),
                                borderRadius: BorderRadius.circular(12.r)),
                            child: Row(
                              mainAxisAlignment: MainAxisAlignment.center,
                              children: [
                                Image.asset("assets/wallet_3.png",
                                    height: 20.h, width: 20.w, color: kWhite),
                                SizedBox(width: 5.w),
                                ReusableText(
                                  text: "\$${wallet}",
                                  style: kIsWeb
                                      ? TextStyle(color: kWhite)
                                      : appStyle(17, kWhite, FontWeight.bold),
                                ),
                              ],
                            ),
                          ),
                          Spacer(),
                        ],
                      ),
                    )
                  ],
                );
              },
            ),
    );
  }

  void _showPermanentDeleteConfirmation() {
    showDialog(
      context: context,
      builder: (_) {
        return AlertDialog(
          shape:
              RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
          title: const Text(
            'Permanent Account Deletion',
            style: TextStyle(fontWeight: FontWeight.bold),
          ),
          content: const Text(
            'Are you sure you want to permanently delete your account?\n\n'
            '⚠️ This action is permanent and cannot be recovered.\n\n'
            '• All your personal data will be permanently deleted from our database.\n'
            '• Your linked team members and their data associated with your account will also be removed.\n'
            '• You will lose access to any saved progress, records, jobs, history, or preferences.\n\n',
            style: TextStyle(height: 1.4),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(context),
              child: const Text("CANCEL", style: TextStyle(color: Colors.grey)),
            ),
            TextButton(
              onPressed: () async {
                try {
                  // Show loading
                  showDialog(
                    context: context,
                    barrierDismissible: false,
                    builder: (context) =>
                        const Center(child: CircularProgressIndicator()),
                  );

                  // Archive data
                  await _archiveUserData(currentUId);

                  // Delete Firestore data
                  await _deleteUserData(currentUId);

                  // Delete Firebase Auth user (current user only)
                  await _firebaseAuth.currentUser?.delete();

                  if (mounted) {
                    Navigator.pop(context); // Close loading
                    Get.offAll(() => const OnBoardingScreen());
                    showToastMessage(
                        "Success", "Account deleted permanently", Colors.green);
                  }
                } catch (e) {
                  if (mounted) {
                    Navigator.pop(context); // Close loading
                    showToastMessage(
                        "Error", "Failed to delete account: $e", Colors.red);
                  }
                  log("Error deleting account: $e");
                }
              },
              child: const Text("DELETE", style: TextStyle(color: Colors.red)),
            ),
          ],
        );
      },
    );
  }

  void _showTemporaryDeleteConfirmation() {
    showDialog(
      context: context,
      builder: (_) {
        return AlertDialog(
          shape:
              RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
          title: const Text(
            'Temporarily Deactivate Account',
            style: TextStyle(fontWeight: FontWeight.bold),
          ),
          content: const Text(
            'Your account will be deactivated but not deleted.\n\n'
            '• Your team members will also be deactivated.\n'
            '• All your data will be preserved but hidden.\n\n'
            'We hope to see you again soon!',
            style: TextStyle(height: 1.4),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(context),
              child: const Text("CANCEL", style: TextStyle(color: Colors.grey)),
            ),
            TextButton(
              onPressed: () async {
                try {
                  // Show loading
                  showDialog(
                    context: context,
                    barrierDismissible: false,
                    builder: (context) =>
                        const Center(child: CircularProgressIndicator()),
                  );

                  // Deactivate owner
                  await FirebaseFirestore.instance
                      .collection('Users')
                      .doc(currentUId)
                      .update({
                    'status': 'deactivated',
                    'deactivatedAt': FieldValue.serverTimestamp(),
                  });

                  // Deactivate team members
                  final teamMembers = await FirebaseFirestore.instance
                      .collection('Users')
                      .where('createdBy', isEqualTo: currentUId)
                      .where('isTeamMember', isEqualTo: true)
                      .get();

                  for (var member in teamMembers.docs) {
                    await FirebaseFirestore.instance
                        .collection('Users')
                        .doc(member.id)
                        .update({
                      'status': 'deactivated',
                      'deactivatedAt': FieldValue.serverTimestamp(),
                    });
                  }

                  // Sign out
                  await userService.signOut();

                  if (mounted) {
                    Navigator.pop(context); // Close loading
                    Get.offAll(() => const OnBoardingScreen());
                    showToastMessage("Success",
                        "Account deactivated temporarily", Colors.green);
                  }
                } catch (e) {
                  if (mounted) {
                    Navigator.pop(context); // Close loading
                    showToastMessage("Error",
                        "Failed to deactivate account: $e", Colors.red);
                  }
                  log("Error deactivating account: $e");
                }
              },
              child: const Text("DEACTIVATE",
                  style: TextStyle(color: Colors.blue)),
            ),
          ],
        );
      },
    );
  }

  Future<void> _archiveUserData(String userId) async {
    final userDoc =
        await FirebaseFirestore.instance.collection('Users').doc(userId).get();

    if (userDoc.exists) {
      // Archive the main user data
      final userData = userDoc.data() as Map<String, dynamic>;
      await FirebaseFirestore.instance
          .collection('deletedMembers')
          .doc(userId)
          .set({
        ...userData,
        'deletedAt': FieldValue.serverTimestamp(),
        'originalId': userId,
      });

      // Archive team members if this user is an owner/manager
      if (userData['isTeamMember'] == false) {
        final teamMembers = await FirebaseFirestore.instance
            .collection('Users')
            .where('createdBy', isEqualTo: userId)
            .where('isTeamMember', isEqualTo: true)
            .get();

        for (var member in teamMembers.docs) {
          await FirebaseFirestore.instance
              .collection('deletedMembers')
              .doc(member.id)
              .set({
            ...member.data(),
            'deletedAt': FieldValue.serverTimestamp(),
            'originalId': member.id,
            'deletedBy': userId,
          });
        }
      }
    }
  }

  Future<void> _deleteUserData(String userId) async {
    final firestore = FirebaseFirestore.instance;

    // Fetch user doc
    final userDoc = await firestore.collection('Users').doc(userId).get();

    if (userDoc.exists) {
      final userData = userDoc.data() as Map<String, dynamic>;

      // If the user is not a team member (i.e. owner), delete team members too
      if (userData['isTeamMember'] == false) {
        final teamMembers = await firestore
            .collection('Users')
            .where('createdBy', isEqualTo: userId)
            .where('isTeamMember', isEqualTo: true)
            .get();

        for (var member in teamMembers.docs) {
          await firestore.collection('Users').doc(member.id).delete();

          // Optionally delete team member from Firebase Auth (if stored)
          if (member.data().containsKey('uid')) {
            await _deleteUserFromAuth(member.data()['uid']);
          }
        }
      }

      // Delete owner last
      await firestore.collection('Users').doc(userId).delete();
    }
  }

  Future<void> _deleteUserFromAuth(String uid) async {
    try {
      final user = _firebaseAuth.currentUser;
      if (user != null && user.uid == uid) {
        await user.delete();
      }
    } catch (e) {
      log('Error deleting Firebase Auth user: $e');
    }
  }
}
