import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:regal_service_d_app/utils/app_styles.dart';
import 'package:regal_service_d_app/utils/constants.dart';

class OfficeRoleOption {
  final String label;
  final String dbValue;

  const OfficeRoleOption({
    required this.label,
    required this.dbValue,
  });
}

const List<OfficeRoleOption> kOfficeRoleOptions = [
  OfficeRoleOption(label: 'Co-Owner', dbValue: 'SubOwner'),
  OfficeRoleOption(label: 'Manager', dbValue: 'Manager'),
  OfficeRoleOption(label: 'Accountant', dbValue: 'Accountant'),
];

const String kTeamMemberCategory = 'Team Member';

const List<String> kTeamDropdownRoles = [
  kTeamMemberCategory,
  'Driver',
  'Vendor',
  'Other Staff',
];

String? resolveOfficeRole(String rawInput) {
  final trimmed = rawInput.trim();
  if (trimmed.isEmpty) return null;

  final normalized =
      trimmed.toLowerCase().replaceAll(RegExp(r'[^a-z]'), '');
  if (normalized == 'coowner' || normalized == 'subowner') {
    return 'SubOwner';
  }
  if (normalized == 'manager') {
    return 'Manager';
  }
  if (normalized == 'accountant') {
    return 'Accountant';
  }
  return trimmed;
}

String officeRoleToLabel(String? dbRole) {
  if (dbRole == 'SubOwner') return 'Co-Owner';
  return (dbRole ?? '').trim();
}

bool isOfficeRole(String? role) {
  final trimmed = (role ?? '').trim();
  if (trimmed.isEmpty) return false;
  return trimmed != 'Driver' &&
      trimmed != 'Vendor' &&
      trimmed != 'Other Staff' &&
      trimmed != 'Owner';
}

Map<String, bool> resolveChequePermission(Map<String, dynamic>? userData) {
  if (userData == null) {
    return {'view': false, 'edit': false, 'add': false};
  }
  if (userData['role'] == 'Owner' || userData['isOwner'] == true) {
    return {'view': true, 'edit': true, 'add': true};
  }
  final cp = userData['chequePermission'];
  if (cp is Map) {
    return {
      'view': cp['view'] == true,
      'edit': cp['edit'] == true,
      'add': cp['add'] == true,
    };
  }
  final legacyCheque = userData['isCheque'] == true;
  return {
    'view': legacyCheque,
    'edit': legacyCheque,
    'add': legacyCheque,
  };
}

Map<String, bool> resolveDispatchPermission(Map<String, dynamic>? userData) {
  if (userData == null) {
    return {'view': false, 'edit': false, 'add': false};
  }
  if (userData['role'] == 'Owner' || userData['isOwner'] == true) {
    return {'view': true, 'edit': true, 'add': true};
  }
  final dp = userData['dispatchPermission'];
  if (dp is Map) {
    return {
      'view': dp['view'] == true,
      'edit': dp['edit'] == true,
      'add': dp['add'] == true,
    };
  }
  final legacyDispatch =
      userData['isDispatch'] == true || userData['role'] == 'SubOwner';
  return {
    'view': legacyDispatch,
    'edit': legacyDispatch,
    'add': legacyDispatch,
  };
}

class OfficeRoleSelector extends StatelessWidget {
  final TextEditingController controller;
  final ValueChanged<String> onChanged;

  const OfficeRoleSelector({
    super.key,
    required this.controller,
    required this.onChanged,
  });

  @override
  Widget build(BuildContext context) {
    final trimmed = controller.text.trim();
    final resolved = resolveOfficeRole(controller.text);
    final bool isSuggestedRole = resolved != null &&
        kOfficeRoleOptions.any((option) => option.dbValue == resolved);
    final query = trimmed.toLowerCase();

    return Container(
      margin: EdgeInsets.only(top: 12.h),
      padding: EdgeInsets.all(12.r),
      decoration: BoxDecoration(
        color: Colors.grey.shade50,
        borderRadius: BorderRadius.circular(12.r),
        border: Border.all(color: Colors.grey.shade300),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            'Specify Role* (Type any role or select suggestion)',
            style: appStyle(12.5, kDark, FontWeight.w600),
          ),
          SizedBox(height: 8.h),
          TextField(
            controller: controller,
            onChanged: onChanged,
            textCapitalization: TextCapitalization.words,
            decoration: InputDecoration(
              hintText: 'Type Co-Owner, Manager, Accountant, or custom role*',
              hintStyle: appStyle(13, kGray, FontWeight.w400),
              filled: true,
              fillColor: kWhite,
              prefixIcon: Icon(Icons.badge_outlined, color: kPrimary, size: 20.r),
              contentPadding:
                  EdgeInsets.symmetric(horizontal: 12.w, vertical: 10.h),
              border: OutlineInputBorder(
                borderRadius: BorderRadius.circular(10.r),
                borderSide: BorderSide(color: Colors.grey.shade300),
              ),
              enabledBorder: OutlineInputBorder(
                borderRadius: BorderRadius.circular(10.r),
                borderSide: BorderSide(color: Colors.grey.shade300),
              ),
              focusedBorder: OutlineInputBorder(
                borderRadius: BorderRadius.circular(10.r),
                borderSide: BorderSide(color: kPrimary, width: 1.3),
              ),
            ),
          ),
          SizedBox(height: 10.h),
          Wrap(
            spacing: 8.w,
            runSpacing: 6.h,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              Text(
                'Suggestions:',
                style: appStyle(11.5, kGray, FontWeight.w500),
              ),
              ...kOfficeRoleOptions.map((option) {
                final isSelected = resolved == option.dbValue;
                final isMatchHint = !isSelected &&
                    query.isNotEmpty &&
                    option.label.toLowerCase().contains(query);

                return ChoiceChip(
                  label: Text(
                    option.label,
                    style: appStyle(
                      12,
                      isSelected
                          ? kWhite
                          : (isMatchHint ? kPrimary : kDarkGray),
                      FontWeight.w600,
                    ),
                  ),
                  selected: isSelected,
                  selectedColor: kPrimary,
                  backgroundColor:
                      isMatchHint ? kPrimary.withValues(alpha: 0.08) : kWhite,
                  side: BorderSide(
                    color: (isSelected || isMatchHint)
                        ? kPrimary
                        : Colors.grey.shade300,
                  ),
                  showCheckmark: false,
                  onSelected: (_) {
                    controller.text = option.label;
                    controller.selection = TextSelection.fromPosition(
                      TextPosition(offset: controller.text.length),
                    );
                    onChanged(option.label);
                  },
                );
              }),
            ],
          ),
          SizedBox(height: 8.h),
          if (trimmed.isEmpty)
            Row(
              children: [
                Icon(Icons.info_outline, size: 15.r, color: Colors.orange.shade700),
                SizedBox(width: 6.w),
                Expanded(
                  child: Text(
                    'Please type a custom role or tap one of the suggestions above.',
                    style: appStyle(11.5, Colors.orange.shade800, FontWeight.w500),
                  ),
                ),
              ],
            )
          else if (isSuggestedRole)
            Row(
              children: [
                Icon(Icons.check_circle_outline, size: 15.r, color: kSecondary),
                SizedBox(width: 6.w),
                Expanded(
                  child: Text(
                    'Selected Role: ${officeRoleToLabel(resolved)}${resolved == 'SubOwner' ? ' (stored as SubOwner)' : ''}',
                    style: appStyle(11.5, kSecondary, FontWeight.w600),
                  ),
                ),
              ],
            )
          else
            Row(
              children: [
                Icon(Icons.check_circle_outline, size: 15.r, color: kSecondary),
                SizedBox(width: 6.w),
                Expanded(
                  child: Text(
                    'Custom Role: $resolved',
                    style: appStyle(11.5, kSecondary, FontWeight.w600),
                  ),
                ),
              ],
            ),
        ],
      ),
    );
  }
}
