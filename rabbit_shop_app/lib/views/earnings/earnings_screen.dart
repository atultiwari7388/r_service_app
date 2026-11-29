import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../services/collection_references.dart';
import '../../services/commission.dart';
import '../../services/job_workflow.dart';
import '../../utils/app_styles.dart';
import '../../utils/constants.dart';

/// Workshop owner ledger: one entry per signed-off job (`jobSettlements`).
/// Online jobs → platform owes the workshop its net earning.
/// Cash jobs   → workshop owes the platform the service fee + commission.
class EarningsScreen extends StatefulWidget {
  const EarningsScreen({super.key});

  @override
  State<EarningsScreen> createState() => _EarningsScreenState();
}

class _EarningsScreenState extends State<EarningsScreen> {
  String _filter = 'all'; // all | pending | settled

  String _money(num v) => '\$${roundMoney(v).toStringAsFixed(2)}';

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        backgroundColor: kLightWhite,
        title: Text('Earnings & Settlements', style: appStyle(18, kDark, FontWeight.w600)),
      ),
      body: StreamBuilder<QuerySnapshot<Map<String, dynamic>>>(
        stream: FirebaseFirestore.instance
            .collection('jobSettlements')
            .where('workshopOwnerId', isEqualTo: currentUId)
            .snapshots(),
        builder: (context, snap) {
          if (snap.hasError) {
            return Center(child: Text('Could not load settlements: ${snap.error}'));
          }
          if (!snap.hasData) return const Center(child: CircularProgressIndicator());

          final rows = snap.data!.docs.map((d) => {...d.data(), 'id': d.id}).toList()
            ..sort((a, b) => asString(b['completedAt']).compareTo(asString(a['completedAt'])));
          final summary = summarizeSettlements(rows);
          final visible =
              _filter == 'all' ? rows : rows.where((r) => r['status'] == _filter).toList();

          return ListView(
            padding: EdgeInsets.all(14.w),
            children: [
              Text(
                'Commission comes from your subscription plan and is applied when the '
                'customer signs off. Online payments are paid out to you; on cash jobs '
                "the platform's service fee and commission are owed back.",
                style: appStyle(12, kGray, FontWeight.normal),
              ),
              SizedBox(height: 12.h),
              GridView.count(
                crossAxisCount: 2,
                shrinkWrap: true,
                physics: const NeverScrollableScrollPhysics(),
                childAspectRatio: 2.1,
                mainAxisSpacing: 8.h,
                crossAxisSpacing: 8.w,
                children: [
                  _kpi('Completed jobs', '${summary.jobs}', kDark),
                  _kpi('Work order volume', _money(summary.workOrderVolume), kDark),
                  _kpi('Your net earnings', _money(summary.mechanicNet), kSecondary),
                  _kpi(
                    summary.netPosition >= 0 ? 'Net payout due to you' : 'Net amount you owe',
                    _money(summary.netPosition.abs()),
                    summary.netPosition >= 0 ? kSecondary : kRed,
                  ),
                ],
              ),
              SizedBox(height: 6.h),
              Text(
                'Platform owes ${_money(summary.pendingPlatformOwes)} • You owe ${_money(summary.pendingMechanicOwes)}',
                style: appStyle(11, kGray, FontWeight.w500),
              ),
              SizedBox(height: 12.h),
              Wrap(
                spacing: 8.w,
                children: [
                  for (final f in const ['all', 'pending', 'settled'])
                    ChoiceChip(
                      label: Text(f == 'all'
                          ? 'All'
                          : f == 'pending'
                              ? 'Pending settlement'
                              : 'Settled'),
                      selected: _filter == f,
                      selectedColor: kPrimary.withOpacity(0.15),
                      onSelected: (_) => setState(() => _filter = f),
                    ),
                ],
              ),
              SizedBox(height: 10.h),
              if (visible.isEmpty)
                Padding(
                  padding: EdgeInsets.symmetric(vertical: 40.h),
                  child: Center(
                    child: Text('No settlements yet. They appear when customers sign off jobs.',
                        textAlign: TextAlign.center,
                        style: appStyle(13, kGray, FontWeight.normal)),
                  ),
                ),
              ...visible.map(_settlementCard),
            ],
          );
        },
      ),
    );
  }

  Widget _kpi(String label, String value, Color color) {
    return Container(
      padding: EdgeInsets.all(10.w),
      decoration: BoxDecoration(
        color: kWhite,
        borderRadius: BorderRadius.circular(12.r),
        border: Border.all(color: kGrayLight.withOpacity(0.6)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          Text(label, style: appStyle(11, kGray, FontWeight.w500)),
          SizedBox(height: 4.h),
          Text(value, style: appStyle(16, color, FontWeight.bold)),
        ],
      ),
    );
  }

  Widget _settlementCard(Map<String, dynamic> r) {
    final rule = AppliedCommission.fromMap(r['mechanicCommissionRule']);
    final settled = r['status'] == 'settled';
    final owedToYou = r['direction'] == 'platform_owes_mechanic';
    final completedAt = DateTime.tryParse(asString(r['completedAt']));
    final badgeColor = settled ? kSecondary : (owedToYou ? kTertiary : kOrange);
    final badgeText = settled
        ? 'Settled'
        : owedToYou
            ? 'Payout due ${_money(asDouble(r['balanceDue']))}'
            : 'You owe ${_money(asDouble(r['balanceDue']))}';

    Widget line(String l, String v, {Color? c}) => Padding(
          padding: EdgeInsets.symmetric(vertical: 1.5.h),
          child: Row(children: [
            Expanded(child: Text(l, style: appStyle(12, kGray, FontWeight.w500))),
            Text(v, style: appStyle(12, c ?? kDark, FontWeight.w600)),
          ]),
        );

    return Container(
      margin: EdgeInsets.only(bottom: 10.h),
      padding: EdgeInsets.all(12.w),
      decoration: BoxDecoration(
        color: kWhite,
        borderRadius: BorderRadius.circular(12.r),
        border: Border.all(color: kGrayLight.withOpacity(0.6)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(children: [
            Expanded(
              child: Text('#${asString(r['orderId'])} • ${asString(r['selectedService'])}',
                  style: appStyle(13, kDark, FontWeight.bold)),
            ),
            Container(
              padding: EdgeInsets.symmetric(horizontal: 8.w, vertical: 3.h),
              decoration: BoxDecoration(
                color: badgeColor.withOpacity(0.12),
                borderRadius: BorderRadius.circular(20.r),
              ),
              child: Text(badgeText, style: appStyle(11, badgeColor, FontWeight.bold)),
            ),
          ]),
          SizedBox(height: 4.h),
          Text(
            [
              if (asString(r['technicianName']).isNotEmpty) 'Tech: ${asString(r['technicianName'])}',
              asString(r['payMode']).toUpperCase(),
              if (completedAt != null)
                '${completedAt.toLocal().day}/${completedAt.toLocal().month}/${completedAt.toLocal().year}',
            ].join(' • '),
            style: appStyle(11, kGray, FontWeight.normal),
          ),
          const Divider(),
          line('Work order', _money(asDouble(r['workOrderAmount']))),
          line(
            'Commission (${rule?.describe() ?? 'none'}${rule?.planName != null ? ' · ${rule!.planName}' : ''})',
            '−${_money(asDouble(r['mechanicCommission']))}',
            c: kRed,
          ),
          line('Net earning', _money(asDouble(r['mechanicNetEarning'])), c: kSecondary),
          if (settled && asString(r['settlementNote']).isNotEmpty)
            Padding(
              padding: EdgeInsets.only(top: 4.h),
              child: Text('Ref: ${asString(r['settlementNote'])}',
                  style: appStyle(11, kGray, FontWeight.normal)),
            ),
        ],
      ),
    );
  }
}
