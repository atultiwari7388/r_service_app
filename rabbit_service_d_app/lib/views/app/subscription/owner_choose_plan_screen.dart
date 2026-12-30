import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:get/get.dart';
import 'package:regal_service_d_app/entry_screen.dart';
import 'package:regal_service_d_app/models/owner_subscription_model.dart';
import 'package:regal_service_d_app/services/stripe_payment_service.dart';
import 'package:regal_service_d_app/services/subscription_service.dart';
import 'package:regal_service_d_app/utils/app_styles.dart';
import 'package:regal_service_d_app/utils/constants.dart';
import 'package:regal_service_d_app/utils/show_toast_msg.dart';
import 'package:regal_service_d_app/views/app/auth/login_screen.dart';
import 'package:regal_service_d_app/views/app/subscription/custom_fleet_request_sheet.dart';

/// Two-step Owner Fleet Subscription screen mirroring rabbit-web-app `OwnerChoosePlanView`.
class OwnerChoosePlanScreen extends StatefulWidget {
  /// When true, user was routed here because they have no active subscription.
  final bool isPaywallGate;

  const OwnerChoosePlanScreen({
    super.key,
    this.isPaywallGate = false,
  });

  @override
  State<OwnerChoosePlanScreen> createState() => _OwnerChoosePlanScreenState();
}

class _OwnerChoosePlanScreenState extends State<OwnerChoosePlanScreen> {
  final TextEditingController _couponController = TextEditingController();

  bool _loading = true;
  bool _processingPayment = false;
  bool _checkingCoupon = false;
  bool _syncingStatus = false;

  int _currentStep = 0; // 0 = Fleet Units, 1 = Billing & Checkout
  int _trucksCount = 1;
  int _trailersCount = 0;
  String _selectedCountry = 'USA';
  SubscriptionBillingPeriod _billingPeriod = SubscriptionBillingPeriod.monthly;

  List<SubscriptionPlanModel> _plans = [];
  int _selectedPlanIndex = 0;
  GlobalVehiclePricing _globalPricing = const GlobalVehiclePricing();
  List<AvailableCouponModel> _availableCoupons = [];
  CouponValidationResult? _appliedCoupon;

  EffectiveSubscriptionState _currentSubState = EffectiveSubscriptionState.empty;
  String _userName = '';
  String _userEmail = '';
  String _userPhone = '';
  String _companyName = '';

  @override
  void initState() {
    super.initState();
    _loadInitialData();
  }

  @override
  void dispose() {
    _couponController.dispose();
    super.dispose();
  }

  Future<void> _loadInitialData() async {
    setState(() => _loading = true);
    try {
      final user = FirebaseAuth.instance.currentUser;
      final results = await Future.wait([
        SubscriptionService.instance.fetchOwnerSubscriptionPlans(),
        SubscriptionService.instance.fetchGlobalVehiclePricing(),
        SubscriptionService.instance.fetchCurrentUserSubscription(),
        SubscriptionService.instance.fetchAvailableCoupons(),
        if (user != null)
          FirebaseFirestore.instance.collection('Users').doc(user.uid).get(),
      ]);

      final plans = results[0] as List<SubscriptionPlanModel>;
      final globalPricing = results[1] as GlobalVehiclePricing;
      final subState = results[2] as EffectiveSubscriptionState;
      final availableCoupons = results[3] as List<AvailableCouponModel>;
      final userSnap = results.length > 4
          ? results[4] as DocumentSnapshot<Map<String, dynamic>>
          : null;
      final userData = userSnap?.data() ?? <String, dynamic>{};

      if (!mounted) return;
      setState(() {
        _plans = plans;
        _globalPricing = globalPricing;
        _currentSubState = subState;
        _availableCoupons = availableCoupons;

        _userName =
            (userData['userName'] ?? userData['name'] ?? '').toString();
        _userEmail =
            (userData['email'] ?? user?.email ?? '').toString();
        _userPhone = (userData['phoneNumber'] ?? '').toString();
        _companyName = (userData['companyName'] ?? '').toString();

        if (subState.trucksCount > 0) {
          _trucksCount = subState.trucksCount;
        }
        if (subState.trailersCount > 0) {
          _trailersCount = subState.trailersCount;
        }
        _selectedCountry = normalizeCountryCode(
          userData['country']?.toString() ?? subState.country,
        );
        if (subState.billingPeriod == 'yearly') {
          _billingPeriod = SubscriptionBillingPeriod.yearly;
        }
        _loading = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _plans = [SubscriptionService.defaultTrenoopsPlan];
        _loading = false;
      });
    }
  }

  SubscriptionPlanModel get _activePlan {
    if (_plans.isEmpty) return SubscriptionService.defaultTrenoopsPlan;
    if (_selectedPlanIndex >= _plans.length) return _plans.first;
    return _plans[_selectedPlanIndex];
  }

  PackagePriceCalculation get _quote =>
      SubscriptionService.instance.calculatePackagePrice(
        plan: _activePlan,
        trucksCount: _trucksCount,
        trailersCount: _trailersCount,
        billingPeriod: _billingPeriod,
        country: _selectedCountry,
        globalPricing: _globalPricing,
      );

  double get _finalPayableTotal {
    final base = _quote.finalPrice;
    if (_appliedCoupon != null && _appliedCoupon!.isValid) {
      return _appliedCoupon!.finalTotal;
    }
    return base;
  }

  double get _couponDiscountAmount {
    if (_appliedCoupon != null && _appliedCoupon!.isValid) {
      return _appliedCoupon!.discountAmount;
    }
    return 0;
  }

  void _revalidateCouponIfNeeded() {
    if (_appliedCoupon == null) return;
    final currentCode = _appliedCoupon!.code;
    _appliedCoupon = null;
    if (currentCode.isNotEmpty) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) {
          _applyCoupon(silentCode: currentCode);
        }
      });
    }
  }

  Future<void> _applyCoupon({String? silentCode}) async {
    final code = (silentCode ?? _couponController.text).trim();
    if (code.isEmpty) {
      showToastMessage('Promo Code', 'Please enter a promo code.', kPrimary);
      return;
    }

    setState(() => _checkingCoupon = true);
    final result = await SubscriptionService.instance.validatePromoCoupon(
      rawCode: code,
      currentPrice: _quote.finalPrice,
    );
    if (!mounted) return;

    setState(() {
      _checkingCoupon = false;
      if (result.isValid) {
        _appliedCoupon = result;
      } else if (silentCode == null) {
        _appliedCoupon = null;
      }
    });

    if (silentCode == null) {
      showToastMessage(
        result.isValid ? 'Coupon Applied' : 'Invalid Coupon',
        result.message,
        result.isValid ? kSecondary : kRed,
      );
    }
  }

  Future<void> _handleRefreshStatus() async {
    setState(() => _syncingStatus = true);
    final sub =
        await SubscriptionService.instance.fetchCurrentUserSubscription();
    if (!mounted) return;
    setState(() {
      _currentSubState = sub;
      _syncingStatus = false;
    });

    if (sub.isSubscriptionActive) {
      showToastMessage(
        'Subscription Active',
        'Your active membership has been synced.',
        kSecondary,
      );
      _navigateAfterSuccess();
    } else {
      showToastMessage(
        'No Active Plan',
        'No active subscription found yet. Please complete checkout below.',
        kPrimary,
      );
    }
  }

  Future<void> _openCustomQuoteSheet() async {
    await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (_) => CustomFleetRequestSheet(
        initialTrucks: _trucksCount,
        initialTrailers: _trailersCount,
        initialBillingPeriod: _billingPeriod,
        initialCountry: _selectedCountry,
        userName: _userName,
        userEmail: _userEmail,
        userPhone: _userPhone,
        companyName: _companyName,
      ),
    );
  }

  Future<void> _handleCheckout() async {
    final quote = _quote;
    if (quote.vehiclesCount <= 0) {
      showToastMessage(
        'Select Fleet Size',
        'Please select at least 1 truck or trailer.',
        kRed,
      );
      return;
    }

    if (quote.isCustomQuoteRequired) {
      await _openCustomQuoteSheet();
      return;
    }

    setState(() => _processingPayment = true);

    try {
      final finalTotal = _finalPayableTotal;
      final StripePaymentResult result;

      if (finalTotal <= 0) {
        result = await StripePaymentService.activateFreeSubscription(
          plan: _activePlan,
          quote: quote,
          couponId: _appliedCoupon?.couponId,
          couponCode: _appliedCoupon?.code,
          discountAmount: _couponDiscountAmount,
        );
      } else {
        result = await StripePaymentService.processSubscriptionPayment(
          plan: _activePlan,
          quote: quote,
          finalAmount: finalTotal,
          country: _selectedCountry,
          couponId: _appliedCoupon?.couponId,
          couponCode: _appliedCoupon?.code,
          discountAmount: _couponDiscountAmount,
          customerName: _userName,
          customerEmail: _userEmail,
          customerPhone: _userPhone,
        );
      }

      if (!mounted) return;
      setState(() => _processingPayment = false);

      if (result.success) {
        await showDialog<void>(
          context: context,
          barrierDismissible: false,
          builder: (ctx) => AlertDialog(
            backgroundColor: kWhite,
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(18.r),
            ),
            content: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Container(
                  padding: EdgeInsets.all(14.w),
                  decoration: BoxDecoration(
                    color: kSecondary.withOpacity(0.15),
                    shape: BoxShape.circle,
                  ),
                  child: Icon(
                    Icons.verified_rounded,
                    color: kSecondary,
                    size: 46.sp,
                  ),
                ),
                SizedBox(height: 14.h),
                Text(
                  'Subscription Activated!',
                  style: appStyle(18, kDarkGray, FontWeight.w700),
                  textAlign: TextAlign.center,
                ),
                SizedBox(height: 8.h),
                Text(
                  'Your ${_activePlan.name} (${quote.vehiclesCount} vehicle${quote.vehiclesCount == 1 ? '' : 's'}) is now active.',
                  style: appStyle(13, kGray, FontWeight.w400),
                  textAlign: TextAlign.center,
                ),
                SizedBox(height: 18.h),
                SizedBox(
                  width: double.infinity,
                  height: 44.h,
                  child: ElevatedButton(
                    onPressed: () => Navigator.of(ctx).pop(),
                    style: ElevatedButton.styleFrom(
                      backgroundColor: kSecondary,
                      foregroundColor: kWhite,
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(12.r),
                      ),
                      elevation: 0,
                    ),
                    child: Text(
                      'Continue to App',
                      style: appStyle(14, kWhite, FontWeight.w600),
                    ),
                  ),
                ),
              ],
            ),
          ),
        );
        _navigateAfterSuccess();
      } else if (!result.cancelled && result.errorMessage != null) {
        showToastMessage('Payment Failed', result.errorMessage!, kRed);
      }
    } catch (e) {
      if (mounted) {
        setState(() => _processingPayment = false);
      }
      showToastMessage('Checkout Error', e.toString(), kRed);
    }
  }

  void _navigateAfterSuccess() {
    if (widget.isPaywallGate) {
      Get.offAll(() => const EntryScreen());
    } else if (Navigator.of(context).canPop()) {
      Navigator.of(context).pop(true);
    } else {
      Get.offAll(() => const EntryScreen());
    }
  }

  Future<void> _handleSignOut() async {
    await FirebaseAuth.instance.signOut();
    Get.offAll(() => const LoginScreen());
  }

  @override
  Widget build(BuildContext context) {
    final quote = _quote;

    return Scaffold(
      backgroundColor: kLightWhite,
      appBar: AppBar(
        backgroundColor: kWhite,
        elevation: 0,
        automaticallyImplyLeading: !widget.isPaywallGate,
        leading: widget.isPaywallGate
            ? null
            : IconButton(
                onPressed: () => Navigator.of(context).pop(false),
                icon: const Icon(Icons.arrow_back_ios_new, color: kDarkGray),
              ),
        title: Text(
          'Choose Your Fleet Plan',
          style: appStyle(17, kDarkGray, FontWeight.w700),
        ),
        actions: [
          if (_syncingStatus)
            Padding(
              padding: EdgeInsets.only(right: 16.w),
              child: SizedBox(
                width: 18.w,
                height: 18.w,
                child: const CircularProgressIndicator(
                  strokeWidth: 2,
                  color: kPrimary,
                ),
              ),
            )
          else
            TextButton.icon(
              onPressed: _handleRefreshStatus,
              icon: Icon(Icons.refresh_rounded, color: kPrimary, size: 18.sp),
              label: Text(
                'Sync',
                style: appStyle(12.5, kPrimary, FontWeight.w600),
              ),
            ),
        ],
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator(color: kPrimary))
          : SafeArea(
              child: Column(
                children: [
                  _buildHeaderBanner(),
                  _buildStepIndicator(),
                  Expanded(
                    child: SingleChildScrollView(
                      padding: EdgeInsets.symmetric(
                        horizontal: 16.w,
                        vertical: 12.h,
                      ),
                      child: _currentStep == 0
                          ? _buildStepOneFleetConfig(quote)
                          : _buildStepTwoCheckout(quote),
                    ),
                  ),
                ],
              ),
            ),
    );
  }

  Widget _buildHeaderBanner() {
    return Container(
      width: double.infinity,
      padding: EdgeInsets.symmetric(horizontal: 16.w, vertical: 12.h),
      decoration: BoxDecoration(
        color: _currentSubState.isSubscriptionActive
            ? kSecondary.withOpacity(0.12)
            : kSplashBackground,
        border: Border(
          bottom: BorderSide(
            color: _currentSubState.isSubscriptionActive
                ? kSecondary.withOpacity(0.3)
                : kPrimary.withOpacity(0.2),
          ),
        ),
      ),
      child: Row(
        children: [
          Icon(
            _currentSubState.isSubscriptionActive
                ? Icons.verified_user_rounded
                : Icons.workspace_premium_rounded,
            color: _currentSubState.isSubscriptionActive ? kSecondary : kPrimary,
            size: 22.sp,
          ),
          SizedBox(width: 10.w),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  _currentSubState.isSubscriptionActive
                      ? 'Active: ${_currentSubState.planName}'
                      : 'Unlock Full Trenoops Fleet Management',
                  style: appStyle(13.5, kDarkGray, FontWeight.w700),
                ),
                Text(
                  _currentSubState.isSubscriptionActive
                      ? '${_currentSubState.vehiclesCount} vehicles • ${_currentSubState.billingPeriod.toUpperCase()}'
                      : 'Configure your fleet size below to activate full access.',
                  style: appStyle(11.5, kGray, FontWeight.w400),
                ),
              ],
            ),
          ),
          if (widget.isPaywallGate)
            TextButton(
              onPressed: _handleSignOut,
              child: Text(
                'Sign Out',
                style: appStyle(12, kPrimary, FontWeight.w600),
              ),
            ),
        ],
      ),
    );
  }

  Widget _buildStepIndicator() {
    return Container(
      color: kWhite,
      padding: EdgeInsets.symmetric(horizontal: 16.w, vertical: 10.h),
      child: Row(
        children: [
          Expanded(
            child: _StepTabButton(
              stepNumber: 1,
              title: 'Fleet Units',
              isActive: _currentStep == 0,
              isCompleted: _currentStep > 0,
              onTap: () => setState(() => _currentStep = 0),
            ),
          ),
          SizedBox(width: 10.w),
          Expanded(
            child: _StepTabButton(
              stepNumber: 2,
              title: 'Billing & Checkout',
              isActive: _currentStep == 1,
              isCompleted: false,
              onTap: () {
                if (_trucksCount + _trailersCount > 0) {
                  setState(() => _currentStep = 1);
                }
              },
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildStepOneFleetConfig(PackagePriceCalculation quote) {
    final plan = _activePlan;
    final totalUnits = _trucksCount + _trailersCount;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        if (_plans.length > 1) ...[
          Text(
            'Select Plan Package',
            style: appStyle(14, kDarkGray, FontWeight.w700),
          ),
          SizedBox(height: 8.h),
          SizedBox(
            height: 44.h,
            child: ListView.separated(
              scrollDirection: Axis.horizontal,
              itemCount: _plans.length,
              separatorBuilder: (_, __) => SizedBox(width: 8.w),
              itemBuilder: (context, index) {
                final selected = index == _selectedPlanIndex;
                return ChoiceChip(
                  selected: selected,
                  label: Text(
                    _plans[index].name,
                    style: appStyle(
                      12.5,
                      selected ? kWhite : kDarkGray,
                      FontWeight.w600,
                    ),
                  ),
                  selectedColor: kPrimary,
                  backgroundColor: kWhite,
                  side: BorderSide(
                    color: selected ? kPrimary : kGrayLight,
                  ),
                  onSelected: (_) {
                    setState(() {
                      _selectedPlanIndex = index;
                      _revalidateCouponIfNeeded();
                    });
                  },
                );
              },
            ),
          ),
          SizedBox(height: 14.h),
        ],

        // Billing Region / Country
        _CardContainer(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Icon(Icons.public_rounded, color: kPrimary, size: 19.sp),
                  SizedBox(width: 8.w),
                  Text(
                    'Operating Country & Currency',
                    style: appStyle(14, kDarkGray, FontWeight.w700),
                  ),
                ],
              ),
              SizedBox(height: 10.h),
              DropdownButtonFormField<String>(
                value: _selectedCountry,
                decoration: InputDecoration(
                  filled: true,
                  fillColor: kLightWhite,
                  contentPadding:
                      EdgeInsets.symmetric(horizontal: 12.w, vertical: 10.h),
                  border: OutlineInputBorder(
                    borderRadius: BorderRadius.circular(10.r),
                    borderSide: BorderSide(color: kGrayLight.withOpacity(0.6)),
                  ),
                ),
                items: supportedSubscriptionCountries
                    .map(
                      (c) => DropdownMenuItem<String>(
                        value: c.code,
                        child: Text(
                          c.label,
                          style: appStyle(13, kDarkGray, FontWeight.w500),
                        ),
                      ),
                    )
                    .toList(),
                onChanged: (value) {
                  if (value != null) {
                    setState(() {
                      _selectedCountry = value;
                      _revalidateCouponIfNeeded();
                    });
                  }
                },
              ),
            ],
          ),
        ),
        SizedBox(height: 12.h),

        // Trucks & Trailers Count
        _CardContainer(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Text(
                    'Configure Fleet Units',
                    style: appStyle(14.5, kDarkGray, FontWeight.w700),
                  ),
                  Container(
                    padding:
                        EdgeInsets.symmetric(horizontal: 10.w, vertical: 4.h),
                    decoration: BoxDecoration(
                      color: kSplashBackground,
                      borderRadius: BorderRadius.circular(20.r),
                    ),
                    child: Text(
                      '$totalUnits Total Unit${totalUnits == 1 ? '' : 's'}',
                      style: appStyle(11.5, kPrimary, FontWeight.w700),
                    ),
                  ),
                ],
              ),
              SizedBox(height: 12.h),
              _FleetCounterRow(
                icon: Icons.local_shipping_rounded,
                title: 'Trucks / Tractors',
                subtitle: 'Power units in your fleet',
                count: _trucksCount,
                onDecrement: _trucksCount > 0 && totalUnits > 1
                    ? () {
                        setState(() {
                          _trucksCount--;
                          _revalidateCouponIfNeeded();
                        });
                      }
                    : null,
                onIncrement: () {
                  setState(() {
                    _trucksCount++;
                    _revalidateCouponIfNeeded();
                  });
                },
              ),
              Divider(height: 22.h, color: kGrayLight.withOpacity(0.4)),
              _FleetCounterRow(
                icon: Icons.rv_hookup_rounded,
                title: 'Trailers',
                subtitle: 'Dry vans, reefers, flatbeds',
                count: _trailersCount,
                onDecrement: _trailersCount > 0 && totalUnits > 1
                    ? () {
                        setState(() {
                          _trailersCount--;
                          _revalidateCouponIfNeeded();
                        });
                      }
                    : null,
                onIncrement: () {
                  setState(() {
                    _trailersCount++;
                    _revalidateCouponIfNeeded();
                  });
                },
              ),
            ],
          ),
        ),
        SizedBox(height: 12.h),

        // Matched Slab Preview Card
        _CardContainer(
          borderColor: quote.isCustomQuoteRequired
              ? Colors.amber.shade600
              : kSecondary,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Container(
                    padding: EdgeInsets.all(8.w),
                    decoration: BoxDecoration(
                      color: quote.isCustomQuoteRequired
                          ? Colors.amber.withOpacity(0.15)
                          : kSecondary.withOpacity(0.15),
                      borderRadius: BorderRadius.circular(10.r),
                    ),
                    child: Icon(
                      quote.isCustomQuoteRequired
                          ? Icons.support_agent_rounded
                          : Icons.auto_awesome_rounded,
                      color: quote.isCustomQuoteRequired
                          ? Colors.amber.shade800
                          : kSecondary,
                      size: 20.sp,
                    ),
                  ),
                  SizedBox(width: 10.w),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          quote.combinedSlabLabel.isNotEmpty
                              ? 'Packages: ${quote.combinedSlabLabel}'
                              : 'Matched Tier: $totalUnits Vehicle(s)',
                          style: appStyle(13.5, kDarkGray, FontWeight.w700),
                        ),
                        SizedBox(height: 3.h),
                        Text(
                          quote.isCustomQuoteRequired
                              ? 'Fleet units exceed preset slabs — custom enterprise quote required'
                              : 'Estimated ${quote.currencySymbol}${quote.finalPrice.toStringAsFixed(2)}${_billingPeriod.shortSuffix}',
                          style: appStyle(
                            12,
                            quote.isCustomQuoteRequired
                                ? Colors.amber.shade900
                                : kSecondary,
                            FontWeight.w600,
                          ),
                        ),
                        if (!quote.isCustomQuoteRequired) ...[
                          SizedBox(height: 4.h),
                          if (_trucksCount > 0)
                            Text(
                              '• Truck Package (${quote.truckSlab?.displayRangeLabel ?? 'Custom'}): ${quote.currencySymbol}${quote.truckPayable.toStringAsFixed(2)}',
                              style: appStyle(11, kGray, FontWeight.w500),
                            ),
                          if (_trailersCount > 0)
                            Text(
                              '• Trailer Package (${quote.trailerSlab?.displayRangeLabel ?? 'Custom'}): ${quote.currencySymbol}${quote.trailerPayable.toStringAsFixed(2)}',
                              style: appStyle(11, kGray, FontWeight.w500),
                            ),
                        ],
                      ],
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),
        SizedBox(height: 12.h),

        // Plan Features Card
        if (plan.features.isNotEmpty)
          _CardContainer(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'Included in ${plan.name}',
                  style: appStyle(14, kDarkGray, FontWeight.w700),
                ),
                if (plan.description.isNotEmpty) ...[
                  SizedBox(height: 4.h),
                  Text(
                    plan.description,
                    style: appStyle(12, kGray, FontWeight.w400),
                  ),
                ],
                SizedBox(height: 10.h),
                ...plan.features.map(
                  (f) => Padding(
                    padding: EdgeInsets.only(bottom: 7.h),
                    child: Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Icon(
                          Icons.check_circle_rounded,
                          color: kSecondary,
                          size: 17.sp,
                        ),
                        SizedBox(width: 8.w),
                        Expanded(
                          child: Text(
                            f,
                            style: appStyle(12.5, kDarkGray, FontWeight.w500),
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              ],
            ),
          ),

        SizedBox(height: 18.h),
        SizedBox(
          width: double.infinity,
          height: 48.h,
          child: ElevatedButton(
            onPressed: quote.isCustomQuoteRequired
                ? _openCustomQuoteSheet
                : () => setState(() => _currentStep = 1),
            style: ElevatedButton.styleFrom(
              backgroundColor:
                  quote.isCustomQuoteRequired ? Colors.amber.shade700 : kPrimary,
              foregroundColor: kWhite,
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(12.r),
              ),
              elevation: 0,
            ),
            child: Text(
              quote.isCustomQuoteRequired
                  ? 'Request Custom Fleet Quote'
                  : 'Continue to Billing & Payment',
              style: appStyle(14.5, kWhite, FontWeight.w600),
            ),
          ),
        ),
        SizedBox(height: 16.h),
      ],
    );
  }

  Widget _buildStepTwoCheckout(PackagePriceCalculation quote) {
    final finalTotal = _finalPayableTotal;
    final symbol = quote.currencySymbol;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        // Billing Cycle Switcher
        _CardContainer(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                'Billing Cycle',
                style: appStyle(14, kDarkGray, FontWeight.w700),
              ),
              SizedBox(height: 10.h),
              Row(
                children: [
                  Expanded(
                    child: _BillingCycleOption(
                      title: 'Monthly',
                      subtitle: 'Billed every month',
                      isSelected:
                          _billingPeriod == SubscriptionBillingPeriod.monthly,
                      onTap: () {
                        setState(() {
                          _billingPeriod = SubscriptionBillingPeriod.monthly;
                          _revalidateCouponIfNeeded();
                        });
                      },
                    ),
                  ),
                  SizedBox(width: 10.w),
                  Expanded(
                    child: _BillingCycleOption(
                      title: 'Yearly',
                      subtitle: 'Save up to 17%',
                      badgeText: 'BEST VALUE',
                      isSelected:
                          _billingPeriod == SubscriptionBillingPeriod.yearly,
                      onTap: () {
                        setState(() {
                          _billingPeriod = SubscriptionBillingPeriod.yearly;
                          _revalidateCouponIfNeeded();
                        });
                      },
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),
        SizedBox(height: 12.h),

        // Promo / Coupon Card
        _CardContainer(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                'Have a Promo Code?',
                style: appStyle(14, kDarkGray, FontWeight.w700),
              ),
              SizedBox(height: 8.h),
              Row(
                children: [
                  Expanded(
                    child: TextField(
                      controller: _couponController,
                      textCapitalization: TextCapitalization.characters,
                      style: appStyle(13.5, kDarkGray, FontWeight.w600),
                      decoration: InputDecoration(
                        hintText: 'Enter coupon code',
                        hintStyle: appStyle(12.5, kGray, FontWeight.w400),
                        filled: true,
                        fillColor: kLightWhite,
                        contentPadding: EdgeInsets.symmetric(
                          horizontal: 12.w,
                          vertical: 11.h,
                        ),
                        border: OutlineInputBorder(
                          borderRadius: BorderRadius.circular(10.r),
                          borderSide:
                              BorderSide(color: kGrayLight.withOpacity(0.6)),
                        ),
                        enabledBorder: OutlineInputBorder(
                          borderRadius: BorderRadius.circular(10.r),
                          borderSide:
                              BorderSide(color: kGrayLight.withOpacity(0.6)),
                        ),
                        focusedBorder: OutlineInputBorder(
                          borderRadius: BorderRadius.circular(10.r),
                          borderSide:
                              const BorderSide(color: kPrimary, width: 1.4),
                        ),
                      ),
                    ),
                  ),
                  SizedBox(width: 10.w),
                  SizedBox(
                    height: 44.h,
                    child: ElevatedButton(
                      onPressed: _checkingCoupon ? null : () => _applyCoupon(),
                      style: ElevatedButton.styleFrom(
                        backgroundColor: kSecondary,
                        foregroundColor: kWhite,
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(10.r),
                        ),
                        elevation: 0,
                      ),
                      child: _checkingCoupon
                          ? SizedBox(
                              width: 18.w,
                              height: 18.w,
                              child: const CircularProgressIndicator(
                                color: kWhite,
                                strokeWidth: 2,
                              ),
                            )
                          : Text(
                              'Apply',
                              style: appStyle(13, kWhite, FontWeight.w600),
                            ),
                    ),
                  ),
                ],
              ),
              if (_availableCoupons.isNotEmpty) ...[
                SizedBox(height: 12.h),
                Text(
                  'Available Coupons',
                  style: appStyle(12, kDarkGray, FontWeight.w700),
                ),
                SizedBox(height: 6.h),
                Wrap(
                  spacing: 8.w,
                  runSpacing: 8.h,
                  children: _availableCoupons.map((coupon) {
                    final isSelected =
                        _appliedCoupon?.isValid == true &&
                        _appliedCoupon?.code == coupon.code;
                    final discountBadge = coupon.discountType == 'percentage'
                        ? '${coupon.discountValue.toStringAsFixed(coupon.discountValue.truncateToDouble() == coupon.discountValue ? 0 : 1)}% OFF'
                        : '$symbol${coupon.discountValue.toStringAsFixed(2)} OFF';

                    return InkWell(
                      onTap: _checkingCoupon
                          ? null
                          : () {
                              _couponController.text = coupon.code;
                              _applyCoupon();
                            },
                      borderRadius: BorderRadius.circular(10.r),
                      child: Container(
                        padding: EdgeInsets.symmetric(
                          horizontal: 10.w,
                          vertical: 7.h,
                        ),
                        decoration: BoxDecoration(
                          color: isSelected
                              ? kSecondary.withOpacity(0.14)
                              : kLightWhite,
                          borderRadius: BorderRadius.circular(10.r),
                          border: Border.all(
                            color: isSelected
                                ? kSecondary
                                : kPrimary.withOpacity(0.35),
                          ),
                        ),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Row(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                Icon(
                                  Icons.confirmation_number_outlined,
                                  size: 14.sp,
                                  color: isSelected ? kSecondary : kPrimary,
                                ),
                                SizedBox(width: 4.w),
                                Text(
                                  coupon.code,
                                  style: appStyle(
                                    11.5,
                                    isSelected ? kSecondary : kDarkGray,
                                    FontWeight.w700,
                                  ),
                                ),
                                SizedBox(width: 6.w),
                                Container(
                                  padding: EdgeInsets.symmetric(
                                    horizontal: 5.w,
                                    vertical: 1.h,
                                  ),
                                  decoration: BoxDecoration(
                                    color: isSelected ? kSecondary : kPrimary,
                                    borderRadius: BorderRadius.circular(5.r),
                                  ),
                                  child: Text(
                                    discountBadge,
                                    style: appStyle(9, kWhite, FontWeight.w700),
                                  ),
                                ),
                              ],
                            ),
                            if (coupon.description.isNotEmpty ||
                                (!coupon.isNoLimit && coupon.minAmount > 0)) ...[
                              SizedBox(height: 2.h),
                              Text(
                                [
                                  if (coupon.description.isNotEmpty)
                                    coupon.description,
                                  if (!coupon.isNoLimit && coupon.minAmount > 0)
                                    'Min $symbol${coupon.minAmount.toStringAsFixed(0)}',
                                ].join(' • '),
                                style: appStyle(10, kGray, FontWeight.w400),
                              ),
                            ],
                          ],
                        ),
                      ),
                    );
                  }).toList(),
                ),
              ],
              if (_appliedCoupon != null && _appliedCoupon!.isValid) ...[
                SizedBox(height: 8.h),
                Container(
                  padding: EdgeInsets.symmetric(horizontal: 10.w, vertical: 6.h),
                  decoration: BoxDecoration(
                    color: kSecondary.withOpacity(0.14),
                    borderRadius: BorderRadius.circular(8.r),
                  ),
                  child: Row(
                    children: [
                      Icon(
                        Icons.local_offer_rounded,
                        color: kSecondary,
                        size: 16.sp,
                      ),
                      SizedBox(width: 6.w),
                      Expanded(
                        child: Text(
                          '${_appliedCoupon!.code} applied (-$symbol${_couponDiscountAmount.toStringAsFixed(2)})',
                          style: appStyle(12, kSecondary, FontWeight.w700),
                        ),
                      ),
                      InkWell(
                        onTap: () {
                          setState(() {
                            _appliedCoupon = null;
                            _couponController.clear();
                          });
                        },
                        child: Icon(Icons.close, color: kGray, size: 17.sp),
                      ),
                    ],
                  ),
                ),
              ],
            ],
          ),
        ),
        SizedBox(height: 12.h),

        // Order Summary Card
        _CardContainer(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                'Order Summary',
                style: appStyle(14.5, kDarkGray, FontWeight.w700),
              ),
              SizedBox(height: 10.h),
              _SummaryRow(
                label: 'Plan',
                value: _activePlan.name,
              ),
              _SummaryRow(
                label: 'Fleet Units',
                value:
                    '$_trucksCount Truck(s), $_trailersCount Trailer(s)',
              ),
              if (_trucksCount > 0)
                _SummaryRow(
                  label:
                      'Trucks ($_trucksCount • ${quote.truckSlab?.displayRangeLabel ?? 'Package'})',
                  value: '$symbol${quote.truckPayable.toStringAsFixed(2)}',
                ),
              if (_trailersCount > 0)
                _SummaryRow(
                  label:
                      'Trailers ($_trailersCount • ${quote.trailerSlab?.displayRangeLabel ?? 'Package'})',
                  value: '$symbol${quote.trailerPayable.toStringAsFixed(2)}',
                ),
              _SummaryRow(
                label: 'Billing',
                value: '${_billingPeriod.intervalTitle} (${quote.currencyCode})',
              ),
              _SummaryRow(
                label: 'List Price',
                value: '$symbol${quote.basePrice.toStringAsFixed(2)}',
              ),
              if (quote.discountAmount > 0)
                _SummaryRow(
                  label: 'Package Savings',
                  value: '-$symbol${quote.discountAmount.toStringAsFixed(2)}',
                  valueColor: kSecondary,
                ),
              if (_couponDiscountAmount > 0)
                _SummaryRow(
                  label: 'Promo (${_appliedCoupon?.code ?? ''})',
                  value: '-$symbol${_couponDiscountAmount.toStringAsFixed(2)}',
                  valueColor: kSecondary,
                ),
              Divider(height: 20.h, color: kGrayLight.withOpacity(0.5)),
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Text(
                    'Total Due Today',
                    style: appStyle(15.5, kDarkGray, FontWeight.w700),
                  ),
                  Text(
                    finalTotal <= 0
                        ? '${symbol}0.00 (Free)'
                        : '$symbol${finalTotal.toStringAsFixed(2)}${_billingPeriod.shortSuffix}',
                    style: appStyle(
                      16.5,
                      finalTotal <= 0 ? kSecondary : kPrimary,
                      FontWeight.w700,
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),
        SizedBox(height: 18.h),

        Row(
          children: [
            Expanded(
              flex: 1,
              child: SizedBox(
                height: 48.h,
                child: OutlinedButton(
                  onPressed: _processingPayment
                      ? null
                      : () => setState(() => _currentStep = 0),
                  style: OutlinedButton.styleFrom(
                    foregroundColor: kDarkGray,
                    side: BorderSide(color: kGrayLight),
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(12.r),
                    ),
                  ),
                  child: Text(
                    'Back',
                    style: appStyle(13.5, kDarkGray, FontWeight.w600),
                  ),
                ),
              ),
            ),
            SizedBox(width: 10.w),
            Expanded(
              flex: 2,
              child: SizedBox(
                height: 48.h,
                child: ElevatedButton.icon(
                  onPressed: _processingPayment ? null : _handleCheckout,
                  icon: _processingPayment
                      ? SizedBox(
                          width: 18.w,
                          height: 18.w,
                          child: const CircularProgressIndicator(
                            color: kWhite,
                            strokeWidth: 2,
                          ),
                        )
                      : Icon(
                          finalTotal <= 0
                              ? Icons.check_circle_outline
                              : Icons.lock_outline_rounded,
                          size: 18.sp,
                        ),
                  label: Text(
                    _processingPayment
                        ? 'Processing...'
                        : quote.isCustomQuoteRequired
                            ? 'Request Quote'
                            : finalTotal <= 0
                                ? 'Activate Free Plan'
                                : 'Pay $symbol${finalTotal.toStringAsFixed(2)}',
                    style: appStyle(14, kWhite, FontWeight.w700),
                  ),
                  style: ElevatedButton.styleFrom(
                    backgroundColor: finalTotal <= 0 ? kSecondary : kPrimary,
                    foregroundColor: kWhite,
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(12.r),
                    ),
                    elevation: 0,
                  ),
                ),
              ),
            ),
          ],
        ),
        SizedBox(height: 12.h),
        Center(
          child: Text(
            'Secured by Stripe • Instant Activation',
            style: appStyle(11.5, kGray, FontWeight.w500),
          ),
        ),
        SizedBox(height: 16.h),
      ],
    );
  }
}

class _CardContainer extends StatelessWidget {
  final Widget child;
  final Color? borderColor;

  const _CardContainer({required this.child, this.borderColor});

  @override
  Widget build(BuildContext context) {
    return Container(
      width: double.infinity,
      padding: EdgeInsets.all(14.w),
      decoration: BoxDecoration(
        color: kWhite,
        borderRadius: BorderRadius.circular(14.r),
        border: Border.all(
          color: borderColor ?? kGrayLight.withOpacity(0.45),
        ),
        boxShadow: [
          BoxShadow(
            color: kGray.withOpacity(0.06),
            blurRadius: 10,
            offset: const Offset(0, 3),
          ),
        ],
      ),
      child: child,
    );
  }
}

class _StepTabButton extends StatelessWidget {
  final int stepNumber;
  final String title;
  final bool isActive;
  final bool isCompleted;
  final VoidCallback onTap;

  const _StepTabButton({
    required this.stepNumber,
    required this.title,
    required this.isActive,
    required this.isCompleted,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final bgColor = isActive
        ? kPrimary
        : isCompleted
            ? kSecondary.withOpacity(0.14)
            : kOffWhite;
    final fgColor = isActive
        ? kWhite
        : isCompleted
            ? kSecondary
            : kGray;

    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(10.r),
      child: Container(
        padding: EdgeInsets.symmetric(vertical: 9.h, horizontal: 10.w),
        decoration: BoxDecoration(
          color: bgColor,
          borderRadius: BorderRadius.circular(10.r),
        ),
        child: Row(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            CircleAvatar(
              radius: 10.r,
              backgroundColor: isActive ? kWhite : fgColor,
              child: Text(
                isCompleted ? '✓' : '$stepNumber',
                style: appStyle(
                  10.5,
                  isActive ? kPrimary : kWhite,
                  FontWeight.w700,
                ),
              ),
            ),
            SizedBox(width: 6.w),
            Flexible(
              child: Text(
                title,
                overflow: TextOverflow.ellipsis,
                style: appStyle(12, fgColor, FontWeight.w600),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _FleetCounterRow extends StatelessWidget {
  final IconData icon;
  final String title;
  final String subtitle;
  final int count;
  final VoidCallback? onDecrement;
  final VoidCallback onIncrement;

  const _FleetCounterRow({
    required this.icon,
    required this.title,
    required this.subtitle,
    required this.count,
    required this.onDecrement,
    required this.onIncrement,
  });

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        Container(
          padding: EdgeInsets.all(9.w),
          decoration: BoxDecoration(
            color: kOffWhite,
            borderRadius: BorderRadius.circular(10.r),
          ),
          child: Icon(icon, color: kPrimary, size: 21.sp),
        ),
        SizedBox(width: 10.w),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(title, style: appStyle(13.5, kDarkGray, FontWeight.w600)),
              Text(subtitle, style: appStyle(11, kGray, FontWeight.w400)),
            ],
          ),
        ),
        Row(
          children: [
            _CounterButton(icon: Icons.remove, onTap: onDecrement),
            SizedBox(
              width: 34.w,
              child: Center(
                child: Text(
                  '$count',
                  style: appStyle(15.5, kDarkGray, FontWeight.w700),
                ),
              ),
            ),
            _CounterButton(icon: Icons.add, onTap: onIncrement),
          ],
        ),
      ],
    );
  }
}

class _CounterButton extends StatelessWidget {
  final IconData icon;
  final VoidCallback? onTap;

  const _CounterButton({required this.icon, required this.onTap});

  @override
  Widget build(BuildContext context) {
    final enabled = onTap != null;
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(8.r),
      child: Container(
        width: 32.w,
        height: 32.w,
        decoration: BoxDecoration(
          color: enabled ? kSplashBackground : kOffWhite,
          borderRadius: BorderRadius.circular(8.r),
          border: Border.all(
            color: enabled ? kPrimary.withOpacity(0.4) : kGrayLight,
          ),
        ),
        child: Icon(
          icon,
          size: 17.sp,
          color: enabled ? kPrimary : kGrayLight,
        ),
      ),
    );
  }
}

class _BillingCycleOption extends StatelessWidget {
  final String title;
  final String subtitle;
  final String? badgeText;
  final bool isSelected;
  final VoidCallback onTap;

  const _BillingCycleOption({
    required this.title,
    required this.subtitle,
    this.badgeText,
    required this.isSelected,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(12.r),
      child: Container(
        padding: EdgeInsets.all(12.w),
        decoration: BoxDecoration(
          color: isSelected ? kSplashBackground : kLightWhite,
          borderRadius: BorderRadius.circular(12.r),
          border: Border.all(
            color: isSelected ? kPrimary : kGrayLight.withOpacity(0.6),
            width: isSelected ? 1.5 : 1,
          ),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Text(
                  title,
                  style: appStyle(
                    13.5,
                    isSelected ? kPrimary : kDarkGray,
                    FontWeight.w700,
                  ),
                ),
                if (badgeText != null)
                  Container(
                    padding:
                        EdgeInsets.symmetric(horizontal: 6.w, vertical: 2.h),
                    decoration: BoxDecoration(
                      color: kSecondary,
                      borderRadius: BorderRadius.circular(6.r),
                    ),
                    child: Text(
                      badgeText!,
                      style: appStyle(8.5, kWhite, FontWeight.w700),
                    ),
                  ),
              ],
            ),
            SizedBox(height: 3.h),
            Text(
              subtitle,
              style: appStyle(11, kGray, FontWeight.w400),
            ),
          ],
        ),
      ),
    );
  }
}

class _SummaryRow extends StatelessWidget {
  final String label;
  final String value;
  final Color? valueColor;

  const _SummaryRow({
    required this.label,
    required this.value,
    this.valueColor,
  });

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.only(bottom: 7.h),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Expanded(
            child: Text(
              label,
              style: appStyle(12.5, kGray, FontWeight.w500),
            ),
          ),
          SizedBox(width: 8.w),
          Text(
            value,
            style: appStyle(12.5, valueColor ?? kDarkGray, FontWeight.w600),
          ),
        ],
      ),
    );
  }
}
