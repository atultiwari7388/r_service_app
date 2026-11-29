import 'dart:convert';
import 'dart:developer';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:http/http.dart' as http;
import '../models/vehicle_model.dart';

class TeamService {
  static const String _projectId = "rabbit-service-d3d90";
  static const String _region = "us-central1";

  static Uri _getFunctionUri(String functionName) {
    return Uri.parse(
        "https://$_region-$_projectId.cloudfunctions.net/$functionName");
  }

  /// Calls a Firebase HTTPS Callable Cloud Function directly over HTTP
  static Future<Map<String, dynamic>> _callFunction(
      String functionName, Map<String, dynamic> payload) async {
    final user = FirebaseAuth.instance.currentUser;
    if (user == null) {
      return {'success': false, 'message': 'You must be logged in as workshop owner.'};
    }

    final token = await user.getIdToken();
    final url = _getFunctionUri(functionName);

    try {
      final response = await http.post(
        url,
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer $token',
        },
        body: jsonEncode({'data': payload}),
      );

      final body = jsonDecode(response.body);

      if (response.statusCode >= 200 && response.statusCode < 300) {
        if (body.containsKey('result')) {
          final result = body['result'];
          if (result is Map<String, dynamic>) {
            return result;
          }
          return {'success': true, 'data': result};
        }
        return {'success': true, 'data': body};
      } else {
        final errorMsg =
            body['error']?['message'] ?? body['message'] ?? 'Request failed (${response.statusCode})';
        return {'success': false, 'message': errorMsg};
      }
    } catch (e) {
      log("Cloud function call error ($functionName): $e");
      return {'success': false, 'message': e.toString()};
    }
  }

  /// Create a new field mechanic team member and link assigned fleet vehicles
  static Future<Map<String, dynamic>> createMember({
    required String name,
    required String email,
    required String password,
    required String phone,
    required String baseCity,
    required String baseState,
    required String address,
    required String postalCode,
    required double perHCharge,
    required bool allowDirectJobAcceptance,
    required List<String> selectedServices,
    required List<String> assignedVehicles,
    required List<VehicleModel> allVehicles,
  }) async {
    final user = FirebaseAuth.instance.currentUser;
    if (user == null) {
      return {'success': false, 'message': 'Not logged in'};
    }

    final res = await _callFunction('createMechanicTeamMember', {
      'name': name.trim(),
      'email': email.trim().toLowerCase(),
      'password': password,
      'phone': phone.trim(),
      'baseCity': baseCity.trim(),
      'baseState': baseState.trim(),
      'address': address.trim().isNotEmpty
          ? address.trim()
          : '$baseCity, $baseState USA',
      'postalCode': postalCode.trim(),
      'country': 'USA',
      'latitude': 32.7767,
      'longitude': -96.797,
      'perHCharge': perHCharge,
      'selectedServices': selectedServices,
      'selectedVehicles': assignedVehicles,
      'assignedVehicles': assignedVehicles,
      'allowDirectJobAcceptance': allowDirectJobAcceptance,
    });

    if (res['success'] == true) {
      final memberUid = res['memberUid'];
      if (memberUid != null && assignedVehicles.isNotEmpty) {
        // Direct client sync to guarantee instant vehicle subcollection reflection
        final now = DateTime.now();
        for (final vId in assignedVehicles) {
          final vData = allVehicles.where((v) => v.id == vId).firstOrNull;
          if (vData != null) {
            try {
              await FirebaseFirestore.instance
                  .collection("Mechanics")
                  .doc(user.uid)
                  .collection("Vehicles")
                  .doc(vId)
                  .update({
                'assignedTo': memberUid,
                'assignedMemberName': name.trim(),
                'assigned_at': Timestamp.fromDate(now),
              });

              await FirebaseFirestore.instance
                  .collection("Mechanics")
                  .doc(memberUid)
                  .collection("Vehicles")
                  .doc(vId)
                  .set({
                ...vData.toMap(),
                'assignedTo': memberUid,
                'assignedMemberName': name.trim(),
                'assigned_at': Timestamp.fromDate(now),
              }, SetOptions(merge: true));
            } catch (err) {
              log("Vehicle assign sync error: $err");
            }
          }
        }
      }
    }

    return res;
  }

  /// Update an existing team member profile and reassign vehicles
  static Future<Map<String, dynamic>> updateMember({
    required String memberUid,
    required String name,
    required String phone,
    required String baseCity,
    required String baseState,
    required String address,
    required String postalCode,
    required double perHCharge,
    required bool allowDirectJobAcceptance,
    required List<String> selectedServices,
    required List<String> assignedVehicles,
    required List<VehicleModel> allVehicles,
    String? newPassword,
  }) async {
    final user = FirebaseAuth.instance.currentUser;
    if (user == null) {
      return {'success': false, 'message': 'Not logged in'};
    }

    final payload = <String, dynamic>{
      'memberUid': memberUid,
      'name': name.trim(),
      'phone': phone.trim(),
      'baseCity': baseCity.trim(),
      'baseState': baseState.trim(),
      'address': address.trim(),
      'postalCode': postalCode.trim(),
      'perHCharge': perHCharge,
      'selectedServices': selectedServices,
      'selectedVehicles': assignedVehicles,
      'assignedVehicles': assignedVehicles,
      'allowDirectJobAcceptance': allowDirectJobAcceptance,
    };

    if (newPassword != null && newPassword.trim().length >= 6) {
      payload['newPassword'] = newPassword.trim();
    }

    final res = await _callFunction('updateMechanicTeamMember', payload);

    if (res['success'] == true) {
      try {
        final now = DateTime.now();
        // 1. Unassign vehicles that belonged to member but are no longer in assignedVehicles
        final ownerVehiclesSnap = await FirebaseFirestore.instance
            .collection("Mechanics")
            .doc(user.uid)
            .collection("Vehicles")
            .where("assignedTo", isEqualTo: memberUid)
            .get();

        for (final vDoc in ownerVehiclesSnap.docs) {
          if (!assignedVehicles.contains(vDoc.id)) {
            await vDoc.reference.update({
              'assignedTo': null,
              'assignedMemberName': null,
              'assigned_at': null,
            });

            // Remove from member's Vehicles collection
            await FirebaseFirestore.instance
                .collection("Mechanics")
                .doc(memberUid)
                .collection("Vehicles")
                .doc(vDoc.id)
                .delete();
          }
        }

        // 2. Assign newly selected vehicles
        for (final vId in assignedVehicles) {
          final vData = allVehicles.where((v) => v.id == vId).firstOrNull;
          if (vData != null) {
            await FirebaseFirestore.instance
                .collection("Mechanics")
                .doc(user.uid)
                .collection("Vehicles")
                .doc(vId)
                .update({
              'assignedTo': memberUid,
              'assignedMemberName': name.trim(),
              'assigned_at': Timestamp.fromDate(now),
            });

            await FirebaseFirestore.instance
                .collection("Mechanics")
                .doc(memberUid)
                .collection("Vehicles")
                .doc(vId)
                .set({
              ...vData.toMap(),
              'assignedTo': memberUid,
              'assignedMemberName': name.trim(),
              'assigned_at': Timestamp.fromDate(now),
            }, SetOptions(merge: true));
          }
        }
      } catch (e) {
        log("Client vehicle reassign sync error: $e");
      }
    }

    return res;
  }

  /// Delete a team member and release their fleet vehicles
  static Future<Map<String, dynamic>> deleteMember(String memberUid) async {
    final user = FirebaseAuth.instance.currentUser;
    if (user == null) {
      return {'success': false, 'message': 'Not logged in'};
    }

    final res = await _callFunction('deleteMechanicTeamMember', {
      'memberUid': memberUid,
    });

    if (res['success'] == true) {
      // Clear vehicle assignments on client side as well
      try {
        final assignedSnap = await FirebaseFirestore.instance
            .collection("Mechanics")
            .doc(user.uid)
            .collection("Vehicles")
            .where("assignedTo", isEqualTo: memberUid)
            .get();

        for (final doc in assignedSnap.docs) {
          await doc.reference.update({
            'assignedTo': null,
            'assignedMemberName': null,
            'assigned_at': null,
          });
        }
      } catch (err) {
        log("Error unassigning vehicles during delete: $err");
      }
    }

    return res;
  }
}
