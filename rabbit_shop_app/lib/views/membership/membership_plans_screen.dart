import 'dart:developer';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:get/get.dart';
import '../../models/subscription_plan_model.dart';
import '../../services/stripe_payment_service.dart';
import '../../utils/app_styles.dart';
import '../../utils/constants.dart';
import '../../utils/show_toast_msg.dart';
import '../../services/commission_service.dart';

class MembershipPlansScreen extends StatefulWidget {
  const MembershipPlansScreen({Key? key}) : super(key: key);

  @override
  State<MembershipPlansScreen> createState() => _MembershipPlansScreenState();
}

class _MembershipPlansScreenState extends State<MembershipPlansScreen> {
  final FirebaseAuth _auth = FirebaseAuth.instance;
  bool _isProcessing = false;

  Future<void> _handleSubscribe(
      SubscriptionPlanModel plan, String currentPlanId) async {
    final user = _auth.currentUser;
    if (user == null) {
      showToastMessage("Error", "Please login to subscribe.", Colors.red);
      return;
    }

    setState(() => _isProcessing = true);

    try {
      // 1. If plan is Free, direct activate
      if (plan.isFree) {
        await _directActivatePlan(plan, user.uid);
        return;
      }

      // 2. Native Stripe PaymentSheet (No Browser / 100% In-App Native Modal)
      final result = await StripePaymentService.presentSubscriptionPaymentSheet(
        mechanicId: user.uid,
        userEmail: user.email ?? '',
        userName: user.displayName,
        plan: plan,
      );

      if (result.isSuccess) {
        showToastMessage(
          "Plan Activated",
          result.message ?? "Your subscription to ${plan.name} is now active!",
          kSecondary,
        );
      } else if (result.isCancelled) {
        log("User dismissed native PaymentSheet");
      } else if (result.isFailed) {
        showToastMessage(
          "Payment Failed",
          result.message ?? "Unable to complete transaction.",
          Colors.red,
        );
      }
    } catch (e) {
      log("Error during subscription process: $e");
      showToastMessage("Error", e.toString(), Colors.red);
    } finally {
      if (mounted) setState(() => _isProcessing = false);
    }
  }

  Future<void> _directActivatePlan(
      SubscriptionPlanModel plan, String userId) async {
    final now = DateTime.now();
    // Freeze the plan's commission settings for this subscriber
    final commissionSnapshot = await CommissionService.snapshotForPlan(plan.id);
    await FirebaseFirestore.instance.collection("Mechanics").doc(userId).set({
      'isSubscriptionPurchase': true,
      'subscriptionPlan': plan.name,
      'subscriptionPlanId': plan.id,
      'currentSubscription': {
        'commission': commissionSnapshot,
        'planId': plan.id,
        'planName': plan.name,
        'duration': plan.duration,
        'amountPaid': 0.0,
        'currency': plan.currency,
        'status': 'active',
        'features': plan.features,
        'purchasedAt': now.toIso8601String(),
      },
      'updated_at': FieldValue.serverTimestamp(),
    }, SetOptions(merge: true));

    showToastMessage(
      "Plan Activated",
      "Your free subscription is now active!",
      kSecondary,
    );
  }

  Widget _buildActiveSubscriptionCard(Map<String, dynamic> mechanicData) {
    final sub = mechanicData['currentSubscription'] as Map<String, dynamic>?;
    final planName = sub?['planName'] ?? mechanicData['subscriptionPlan'] ?? 'Active Workshop Plan';
    final duration = sub?['duration'] ?? 'Monthly';
    final amountPaid = sub?['amountPaid'];

    return Container(
      margin: EdgeInsets.only(bottom: 18.h),
      padding: EdgeInsets.all(16.w),
      decoration: BoxDecoration(
        color: kWhite,
        borderRadius: BorderRadius.circular(16.r),
        border: Border.all(color: kSecondary, width: 1.5),
        boxShadow: [
          BoxShadow(
            color: kSecondary.withOpacity(0.08),
            blurRadius: 10,
            offset: const Offset(0, 4),
          ),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Container(
                padding: EdgeInsets.all(10.w),
                decoration: BoxDecoration(
                  color: kSecondary.withOpacity(0.12),
                  shape: BoxShape.circle,
                ),
                child: Icon(Icons.workspace_premium_rounded, color: kSecondary, size: 26.sp),
              ),
              SizedBox(width: 12.w),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Text(
                          planName,
                          style: appStyle(17, kDark, FontWeight.bold),
                        ),
                        SizedBox(width: 8.w),
                        Container(
                          padding: EdgeInsets.symmetric(horizontal: 8.w, vertical: 3.h),
                          decoration: BoxDecoration(
                            color: kSecondary.withOpacity(0.15),
                            borderRadius: BorderRadius.circular(6.r),
                          ),
                          child: Text(
                            "ACTIVE",
                            style: appStyle(10, kSecondary, FontWeight.bold),
                          ),
                        ),
                      ],
                    ),
                    SizedBox(height: 2.h),
                    Text(
                      amountPaid != null
                          ? "Current Billing: \$$amountPaid ($duration)"
                          : "Billing Cycle: $duration",
                      style: appStyle(12, kGray, FontWeight.normal),
                    ),
                  ],
                ),
              ),
            ],
          ),
          SizedBox(height: 12.h),
          Container(
            padding: EdgeInsets.symmetric(horizontal: 12.w, vertical: 8.h),
            decoration: BoxDecoration(
              color: kOffWhite,
              borderRadius: BorderRadius.circular(8.r),
            ),
            child: Row(
              children: [
                Icon(Icons.check_circle_rounded, color: kSecondary, size: 16.sp),
                SizedBox(width: 8.w),
                Expanded(
                  child: Text(
                    "All workshop features active: Team Management, Fleet Vehicle Assignment & Unlimited Leads.",
                    style: appStyle(11, kDark, FontWeight.w500),
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildPlanCard(
    SubscriptionPlanModel plan,
    bool isCurrentPlan,
  ) {
    return Container(
      margin: EdgeInsets.only(bottom: 16.h),
      padding: EdgeInsets.all(16.w),
      decoration: BoxDecoration(
        color: kWhite,
        borderRadius: BorderRadius.circular(16.r),
        border: Border.all(
          color: isCurrentPlan
              ? kSecondary
              : (plan.isPopular ? kPrimary : Colors.grey.shade200),
          width: isCurrentPlan || plan.isPopular ? 1.5 : 1.0,
        ),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withOpacity(0.04),
            blurRadius: 8,
            offset: const Offset(0, 3),
          ),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          // If active plan, show prominent purchased & active badge
          if (isCurrentPlan) ...[
            Container(
              margin: EdgeInsets.only(bottom: 12.h),
              padding: EdgeInsets.symmetric(horizontal: 10.w, vertical: 6.h),
              decoration: BoxDecoration(
                color: kSecondary.withOpacity(0.12),
                borderRadius: BorderRadius.circular(8.r),
                border: Border.all(color: kSecondary, width: 1.0),
              ),
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Icon(Icons.check_circle_rounded,
                      color: kSecondary, size: 16.sp),
                  SizedBox(width: 6.w),
                  Text(
                    "PLAN PURCHASED & ACTIVE",
                    style: appStyle(11, kSecondary, FontWeight.bold),
                  ),
                ],
              ),
            ),
          ],

          // Header with Popular Pill
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Text(
                plan.name,
                style: appStyle(18, kDark, FontWeight.bold),
              ),
              if (plan.isPopular)
                Container(
                  padding: EdgeInsets.symmetric(horizontal: 10.w, vertical: 4.h),
                  decoration: BoxDecoration(
                    color: kPrimary.withOpacity(0.12),
                    borderRadius: BorderRadius.circular(12.r),
                  ),
                  child: Text(
                    "MOST POPULAR",
                    style: appStyle(10, kPrimary, FontWeight.bold),
                  ),
                ),
            ],
          ),

          if (plan.description.isNotEmpty) ...[
            SizedBox(height: 4.h),
            Text(
              plan.description,
              style: appStyle(12, kGray, FontWeight.normal),
            ),
          ],

          SizedBox(height: 12.h),

          // Price row
          Row(
            crossAxisAlignment: CrossAxisAlignment.baseline,
            textBaseline: TextBaseline.alphabetic,
            children: [
              if (plan.isFree)
                Text("Free", style: appStyle(26, kDark, FontWeight.bold))
              else ...[
                if (plan.discountPrice != null && plan.discountPrice! < plan.price) ...[
                  Text(
                    "\$${plan.discountPrice!.toStringAsFixed(2)}",
                    style: appStyle(26, kPrimary, FontWeight.bold),
                  ),
                  SizedBox(width: 8.w),
                  Text(
                    "\$${plan.price.toStringAsFixed(2)}",
                    style: TextStyle(
                      fontSize: 14.sp,
                      color: kGray,
                      decoration: TextDecoration.lineThrough,
                    ),
                  ),
                ] else
                  Text(
                    "\$${plan.price.toStringAsFixed(2)}",
                    style: appStyle(26, kDark, FontWeight.bold),
                  ),
                SizedBox(width: 6.w),
                Text(
                  "/ ${plan.duration}",
                  style: appStyle(13, kGray, FontWeight.normal),
                ),
              ],
            ],
          ),

          const Divider(height: 20),

          // Features Checklist
          Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: plan.features.map((feat) {
              return Padding(
                padding: EdgeInsets.only(bottom: 8.h),
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Icon(
                      Icons.check_circle_rounded,
                      color: kSecondary,
                      size: 16.sp,
                    ),
                    SizedBox(width: 8.w),
                    Expanded(
                      child: Text(
                        feat,
                        style: appStyle(13, kDark, FontWeight.normal),
                      ),
                    ),
                  ],
                ),
              );
            }).toList(),
          ),

          SizedBox(height: 14.h),

          // Action Button
          SizedBox(
            width: double.maxFinite,
            height: 44.h,
            child: ElevatedButton(
              style: ElevatedButton.styleFrom(
                backgroundColor: isCurrentPlan
                    ? kSecondary.withOpacity(0.15)
                    : (plan.isPopular ? kPrimary : kDark),
                elevation: 0,
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(10.r),
                ),
              ),
              onPressed: isCurrentPlan || _isProcessing
                  ? null
                  : () => _handleSubscribe(plan, isCurrentPlan ? plan.id : ''),
              child: isCurrentPlan
                  ? Row(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        Icon(Icons.check_circle_rounded,
                            color: kSecondary, size: 18.sp),
                        SizedBox(width: 8.w),
                        Text(
                          "Current Active Plan",
                          style: appStyle(14, kSecondary, FontWeight.bold),
                        ),
                      ],
                    )
                  : Text(
                      _isProcessing ? "Processing..." : "Select & Subscribe",
                      style: appStyle(
                        14,
                        kWhite,
                        FontWeight.bold,
                      ),
                    ),
            ),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final user = _auth.currentUser;

    return Scaffold(
      backgroundColor: kOffWhite,
      appBar: AppBar(
        backgroundColor: kLightWhite,
        elevation: 0,
        leading: IconButton(
          icon: const Icon(Icons.arrow_back_ios_new, color: kDark, size: 20),
          onPressed: () => Get.back(),
        ),
        title: Text("Subscription Plans", style: appStyle(18, kDark, FontWeight.bold)),
      ),
      body: user == null
          ? const Center(child: Text("Please login to view subscriptions"))
          : StreamBuilder<DocumentSnapshot>(
              stream: FirebaseFirestore.instance
                  .collection("Mechanics")
                  .doc(user.uid)
                  .snapshots(),
              builder: (context, userSnap) {
                final userData = (userSnap.data?.data() as Map<String, dynamic>?) ?? {};
                final isSubscribed = userData['isSubscriptionPurchase'] == true;
                final currentPlanId = userData['subscriptionPlanId'] ?? '';

                return StreamBuilder<QuerySnapshot>(
                  stream: FirebaseFirestore.instance
                      .collection("subscriptionPlans")
                      .where("isActive", isEqualTo: true)
                      .snapshots(),
                  builder: (context, plansSnap) {
                    if (plansSnap.connectionState == ConnectionState.waiting) {
                      return const Center(child: CircularProgressIndicator(color: kPrimary));
                    }

                    final docs = plansSnap.data?.docs ?? [];
                    List<SubscriptionPlanModel> plans =
                        docs.map((d) => SubscriptionPlanModel.fromFirestore(d)).toList();

                    // Fallback to default plans if Firestore collection is not yet populated
                    if (plans.isEmpty) {
                      plans = [
                        SubscriptionPlanModel(
                          id: 'starter_plan',
                          name: 'Starter Workshop',
                          duration: 'Monthly',
                          price: 49.99,
                          description: 'Essential toolkit for independent roadside mechanics',
                          features: [
                            'Unlimited Highway Repair Leads',
                            'Up to 3 Workshop Fleet Vehicles',
                            'Up to 2 Technician Seats',
                            'Direct Invoicing & Receipts',
                            'Live GPS Roadside Dispatch',
                          ],
                        ),
                        SubscriptionPlanModel(
                          id: 'pro_plan',
                          name: 'Professional Workshop',
                          duration: 'Monthly',
                          price: 99.99,
                          isPopular: true,
                          description: 'Complete workshop management for busy service centers',
                          features: [
                            'Priority Roadside Job Leads',
                            'Unlimited Workshop Fleet Vehicles',
                            'Up to 10 Technician Seats',
                            'Autonomous Direct Job Acceptance',
                            'QuickBooks & Accounting Export',
                            'DOT BIT Inspection Forms',
                          ],
                        ),
                        SubscriptionPlanModel(
                          id: 'enterprise_plan',
                          name: 'Enterprise Fleet',
                          duration: 'Yearly',
                          price: 899.99,
                          description: 'Full multi-location fleet operations & master dispatch',
                          features: [
                            'All Professional Features Included',
                            'Unlimited Technicians & Fleet Units',
                            'Dedicated Platform Support & Account Manager',
                            'Zero Lead Acceptance Commission',
                            'Custom Country Authority & Carrier Integrations',
                          ],
                        ),
                      ];
                    }

                    return ListView(
                      padding: EdgeInsets.symmetric(horizontal: 16.w, vertical: 14.h),
                      children: [
                        if (isSubscribed) _buildActiveSubscriptionCard(userData),
                        Text(
                          "Choose Your Workshop Plan",
                          style: appStyle(16, kDark, FontWeight.bold),
                        ),
                        SizedBox(height: 4.h),
                        Text(
                          "All plans include verified driver connections and digital payment processing.",
                          style: appStyle(12, kGray, FontWeight.normal),
                        ),
                        SizedBox(height: 14.h),
                        ...plans.map((p) {
                          final currentSub = userData['currentSubscription']
                              as Map<String, dynamic>?;
                          final curPlanId = currentSub?['planId'] ??
                              userData['subscriptionPlanId'] ??
                              '';
                          final curPlanName = currentSub?['planName'] ??
                              userData['subscriptionPlan'] ??
                              '';
                          final isCurrent = isSubscribed &&
                              (p.id == curPlanId ||
                                  p.id == currentPlanId ||
                                  p.name.toLowerCase() ==
                                      curPlanName.toString().toLowerCase());
                          return _buildPlanCard(p, isCurrent);
                        }).toList(),
                      ],
                    );
                  },
                );
              },
            ),
    );
  }
}
