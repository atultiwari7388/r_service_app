import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter/foundation.dart';
import 'package:device_info_plus/device_info_plus.dart';
import 'package:android_id/android_id.dart';
import 'package:shared_preferences/shared_preferences.dart';

class DeviceIdService {
  static const String _prefKey = 'app_persistent_device_id';

  /// Returns a persistent device ID.
  /// - Reads from SharedPreferences (NSUserDefaults on iOS) first.
  /// - On iOS, NSUserDefaults persists across all app updates, preventing
  ///   the ID from changing and avoiding false multi-device logouts.
  /// - If not yet cached, fetches from the platform and caches it.
  static Future<String?> getDeviceId() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final cachedId = prefs.getString(_prefKey);

      if (cachedId != null && cachedId.trim().isNotEmpty) {
        return cachedId.trim();
      }

      String? newId;
      if (defaultTargetPlatform == TargetPlatform.android) {
        final androidIdPlugin = AndroidId();
        newId = await androidIdPlugin.getId();
      } else if (defaultTargetPlatform == TargetPlatform.iOS) {
        final deviceInfoPlugin = DeviceInfoPlugin();
        final iosInfo = await deviceInfoPlugin.iosInfo;
        newId = iosInfo.identifierForVendor;
      }

      if (newId != null && newId.trim().isNotEmpty) {
        await prefs.setString(_prefKey, newId.trim());
      }

      return newId?.trim();
    } catch (e) {
      debugPrint("DeviceIdService error: $e");
      return null;
    }
  }

  /// Collects human-readable device metadata for active session display.
  static Future<Map<String, dynamic>> getDeviceMetadata() async {
    try {
      final deviceInfoPlugin = DeviceInfoPlugin();
      if (defaultTargetPlatform == TargetPlatform.android) {
        final info = await deviceInfoPlugin.androidInfo;
        final manufacturer = info.manufacturer.trim();
        final model = info.model.trim();
        final combinedName =
            model.toLowerCase().startsWith(manufacturer.toLowerCase())
                ? model
                : '$manufacturer $model'.trim();
        return {
          'deviceName': combinedName.isNotEmpty ? combinedName : 'Android Device',
          'platform': 'Android',
          'osVersion': 'Android ${info.version.release}',
          'model': model,
        };
      } else if (defaultTargetPlatform == TargetPlatform.iOS) {
        final info = await deviceInfoPlugin.iosInfo;
        final friendlyName = info.name.trim();
        final machineModel = info.model.trim();
        final displayName = friendlyName.isNotEmpty
            ? friendlyName
            : (machineModel.isNotEmpty ? machineModel : 'iPhone');
        return {
          'deviceName': displayName,
          'platform': 'iOS',
          'osVersion': '${info.systemName} ${info.systemVersion}'.trim(),
          'model': info.utsname.machine,
        };
      }
      return {
        'deviceName': kIsWeb ? 'Web Browser' : 'Mobile Device',
        'platform': kIsWeb ? 'Web' : defaultTargetPlatform.name,
        'osVersion': '',
        'model': '',
      };
    } catch (e) {
      debugPrint("DeviceIdService metadata error: $e");
      return {
        'deviceName': defaultTargetPlatform == TargetPlatform.iOS
            ? 'iOS Device'
            : 'Android Device',
        'platform': defaultTargetPlatform == TargetPlatform.iOS ? 'iOS' : 'Android',
        'osVersion': '',
        'model': '',
      };
    }
  }

  /// Formats a user-friendly active device label with masked ID fallback.
  static String formatDeviceDisplayName(
    Map<String, dynamic>? deviceInfo,
    String? deviceId,
  ) {
    final name = (deviceInfo?['deviceName'] ?? '').toString().trim();
    if (name.isNotEmpty) return name;

    final rawId = (deviceId ?? '').trim();
    if (rawId.isNotEmpty) {
      final suffix =
          rawId.length > 4 ? rawId.substring(rawId.length - 4) : rawId;
      return 'Another Device (••••$suffix)';
    }
    return 'Another Device';
  }

  /// Clears active session binding and FCM token on `Users/{uid}` so another
  /// device can sign in or notifications stop reaching the logged-out device.
  static Future<void> clearActiveDeviceSession(String uid) async {
    final trimmed = uid.trim();
    if (trimmed.isEmpty) return;
    await FirebaseFirestore.instance.collection('Users').doc(trimmed).update({
      'currentDeviceId': null,
      'currentDeviceInfo': null,
      'fcmToken': null,
      'loggedOutAt': FieldValue.serverTimestamp(),
    });
  }

  /// Sets or updates the cached persistent device ID.
  static Future<void> setDeviceId(String id) async {
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setString(_prefKey, id.trim());
    } catch (e) {
      debugPrint("DeviceIdService set error: $e");
    }
  }

  /// Clears the cached device ID (e.g. on full data reset if needed).
  static Future<void> clearDeviceId() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.remove(_prefKey);
    } catch (e) {
      debugPrint("DeviceIdService clear error: $e");
    }
  }
}
