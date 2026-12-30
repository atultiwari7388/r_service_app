import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:regal_service_d_app/models/owner_subscription_model.dart';
import 'package:regal_service_d_app/services/subscription_service.dart';
import 'package:regal_service_d_app/utils/app_styles.dart';
import 'package:regal_service_d_app/utils/constants.dart';
import 'package:regal_service_d_app/utils/show_toast_msg.dart';

/// Bottom sheet allowing fleets with 6+ units to submit a custom enterprise quote request.
class CustomFleetRequestSheet extends StatefulWidget {
  final int initialTrucks;
  final int initialTrailers;
  final SubscriptionBillingPeriod initialBillingPeriod;
  final String initialCountry;
  final String userName;
  final String userEmail;
  final String userPhone;
  final String companyName;

  const CustomFleetRequestSheet({
    super.key,
    required this.initialTrucks,
    required this.initialTrailers,
    required this.initialBillingPeriod,
    required this.initialCountry,
    required this.userName,
    required this.userEmail,
    required this.userPhone,
    required this.companyName,
  });

  @override
  State<CustomFleetRequestSheet> createState() =>
      _CustomFleetRequestSheetState();
}

class _CustomFleetRequestSheetState extends State<CustomFleetRequestSheet> {
  final _formKey = GlobalKey<FormState>();
  late final TextEditingController _nameController;
  late final TextEditingController _emailController;
  late final TextEditingController _phoneController;
  late final TextEditingController _companyController;
  late final TextEditingController _notesController;

  late int _trucksCount;
  late int _trailersCount;
  bool _submitting = false;

  @override
  void initState() {
    super.initState();
    _nameController = TextEditingController(text: widget.userName);
    _emailController = TextEditingController(text: widget.userEmail);
    _phoneController = TextEditingController(text: widget.userPhone);
    _companyController = TextEditingController(text: widget.companyName);
    _notesController = TextEditingController();
    _trucksCount = widget.initialTrucks;
    _trailersCount = widget.initialTrailers;
  }

  @override
  void dispose() {
    _nameController.dispose();
    _emailController.dispose();
    _phoneController.dispose();
    _companyController.dispose();
    _notesController.dispose();
    super.dispose();
  }

  Future<void> _submitRequest() async {
    if (!_formKey.currentState!.validate()) return;
    if (_trucksCount + _trailersCount <= 0) {
      showToastMessage(
        'Fleet Required',
        'Please specify at least 1 truck or trailer.',
        kRed,
      );
      return;
    }

    setState(() => _submitting = true);
    try {
      final uid = FirebaseAuth.instance.currentUser?.uid ?? '';
      await SubscriptionService.instance.submitCustomFleetPlanRequest(
        userId: uid,
        userName: _nameController.text.trim(),
        userEmail: _emailController.text.trim(),
        userPhone: _phoneController.text.trim(),
        companyName: _companyController.text.trim(),
        trucksCount: _trucksCount,
        trailersCount: _trailersCount,
        billingPeriod: widget.initialBillingPeriod,
        country: widget.initialCountry,
        notes: _notesController.text.trim(),
      );

      if (!mounted) return;
      Navigator.of(context).pop(true);
      showToastMessage(
        'Request Submitted',
        'Our team received your custom fleet request and will contact you shortly.',
        kSecondary,
      );
    } catch (e) {
      showToastMessage(
        'Submission Failed',
        'Could not send custom quote request: $e',
        kRed,
      );
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final totalUnits = _trucksCount + _trailersCount;

    return Container(
      decoration: BoxDecoration(
        color: kWhite,
        borderRadius: BorderRadius.vertical(top: Radius.circular(24.r)),
      ),
      padding: EdgeInsets.only(
        left: 20.w,
        right: 20.w,
        top: 14.h,
        bottom: MediaQuery.of(context).viewInsets.bottom + 20.h,
      ),
      child: SingleChildScrollView(
        child: Form(
          key: _formKey,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            mainAxisSize: MainAxisSize.min,
            children: [
              Center(
                child: Container(
                  width: 44.w,
                  height: 4.h,
                  decoration: BoxDecoration(
                    color: kGrayLight,
                    borderRadius: BorderRadius.circular(10.r),
                  ),
                ),
              ),
              SizedBox(height: 16.h),
              Row(
                children: [
                  Container(
                    padding: EdgeInsets.all(10.w),
                    decoration: BoxDecoration(
                      color: kSplashBackground,
                      borderRadius: BorderRadius.circular(12.r),
                    ),
                    child: Icon(
                      Icons.local_shipping_outlined,
                      color: kPrimary,
                      size: 24.sp,
                    ),
                  ),
                  SizedBox(width: 12.w),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          'Custom Fleet Quote',
                          style: appStyle(18, kDarkGray, FontWeight.w700),
                        ),
                        Text(
                          'Tailored volume pricing for $totalUnits vehicles',
                          style: appStyle(12, kGray, FontWeight.w400),
                        ),
                      ],
                    ),
                  ),
                  IconButton(
                    onPressed: () => Navigator.of(context).pop(false),
                    icon: const Icon(Icons.close, color: kGray),
                  ),
                ],
              ),
              SizedBox(height: 16.h),
              Container(
                padding: EdgeInsets.all(12.w),
                decoration: BoxDecoration(
                  color: kOffWhite,
                  borderRadius: BorderRadius.circular(12.r),
                  border: Border.all(color: kGrayLight.withOpacity(0.5)),
                ),
                child: Row(
                  children: [
                    Expanded(
                      child: _UnitStepper(
                        label: 'Trucks',
                        value: _trucksCount,
                        onDecrement: _trucksCount > 0
                            ? () => setState(() => _trucksCount--)
                            : null,
                        onIncrement: () => setState(() => _trucksCount++),
                      ),
                    ),
                    SizedBox(width: 12.w),
                    Expanded(
                      child: _UnitStepper(
                        label: 'Trailers',
                        value: _trailersCount,
                        onDecrement: _trailersCount > 0
                            ? () => setState(() => _trailersCount--)
                            : null,
                        onIncrement: () => setState(() => _trailersCount++),
                      ),
                    ),
                  ],
                ),
              ),
              SizedBox(height: 14.h),
              _buildTextField(
                controller: _nameController,
                label: 'Contact Name',
                icon: Icons.person_outline,
                validator: (val) =>
                    val == null || val.trim().isEmpty ? 'Name is required' : null,
              ),
              SizedBox(height: 10.h),
              _buildTextField(
                controller: _emailController,
                label: 'Email Address',
                icon: Icons.email_outlined,
                keyboardType: TextInputType.emailAddress,
                validator: (val) => val == null || !val.contains('@')
                    ? 'Valid email required'
                    : null,
              ),
              SizedBox(height: 10.h),
              _buildTextField(
                controller: _phoneController,
                label: 'Phone Number',
                icon: Icons.phone_outlined,
                keyboardType: TextInputType.phone,
                validator: (val) => val == null || val.trim().isEmpty
                    ? 'Phone is required'
                    : null,
              ),
              SizedBox(height: 10.h),
              _buildTextField(
                controller: _companyController,
                label: 'Company Name (Optional)',
                icon: Icons.business_outlined,
              ),
              SizedBox(height: 10.h),
              _buildTextField(
                controller: _notesController,
                label: 'Additional Requirements (Optional)',
                icon: Icons.notes_outlined,
                maxLines: 3,
              ),
              SizedBox(height: 18.h),
              SizedBox(
                width: double.infinity,
                height: 48.h,
                child: ElevatedButton(
                  onPressed: _submitting ? null : _submitRequest,
                  style: ElevatedButton.styleFrom(
                    backgroundColor: kPrimary,
                    foregroundColor: kWhite,
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(12.r),
                    ),
                    elevation: 0,
                  ),
                  child: _submitting
                      ? SizedBox(
                          width: 22.w,
                          height: 22.w,
                          child: const CircularProgressIndicator(
                            color: kWhite,
                            strokeWidth: 2.2,
                          ),
                        )
                      : Text(
                          'Submit Custom Fleet Request',
                          style: appStyle(15, kWhite, FontWeight.w600),
                        ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildTextField({
    required TextEditingController controller,
    required String label,
    required IconData icon,
    TextInputType? keyboardType,
    int maxLines = 1,
    String? Function(String?)? validator,
  }) {
    return TextFormField(
      controller: controller,
      keyboardType: keyboardType,
      maxLines: maxLines,
      validator: validator,
      style: appStyle(13.5, kDarkGray, FontWeight.w500),
      decoration: InputDecoration(
        labelText: label,
        labelStyle: appStyle(12.5, kGray, FontWeight.w400),
        prefixIcon: Icon(icon, color: kPrimary, size: 19.sp),
        filled: true,
        fillColor: kLightWhite,
        contentPadding: EdgeInsets.symmetric(horizontal: 14.w, vertical: 12.h),
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(12.r),
          borderSide: BorderSide(color: kGrayLight.withOpacity(0.6)),
        ),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(12.r),
          borderSide: BorderSide(color: kGrayLight.withOpacity(0.6)),
        ),
        focusedBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(12.r),
          borderSide: const BorderSide(color: kPrimary, width: 1.4),
        ),
      ),
    );
  }
}

class _UnitStepper extends StatelessWidget {
  final String label;
  final int value;
  final VoidCallback? onDecrement;
  final VoidCallback onIncrement;

  const _UnitStepper({
    required this.label,
    required this.value,
    required this.onDecrement,
    required this.onIncrement,
  });

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(label, style: appStyle(11.5, kGray, FontWeight.w600)),
        SizedBox(height: 6.h),
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            _StepCircle(icon: Icons.remove, onTap: onDecrement),
            Text(
              '$value',
              style: appStyle(16, kDarkGray, FontWeight.w700),
            ),
            _StepCircle(icon: Icons.add, onTap: onIncrement),
          ],
        ),
      ],
    );
  }
}

class _StepCircle extends StatelessWidget {
  final IconData icon;
  final VoidCallback? onTap;

  const _StepCircle({required this.icon, required this.onTap});

  @override
  Widget build(BuildContext context) {
    final enabled = onTap != null;
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(20.r),
      child: Container(
        padding: EdgeInsets.all(6.w),
        decoration: BoxDecoration(
          color: enabled ? kPrimary.withOpacity(0.12) : kGrayLight.withOpacity(0.3),
          shape: BoxShape.circle,
        ),
        child: Icon(
          icon,
          size: 16.sp,
          color: enabled ? kPrimary : kGray,
        ),
      ),
    );
  }
}
