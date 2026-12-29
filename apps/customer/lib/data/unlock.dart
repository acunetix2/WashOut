import 'package:local_auth/local_auth.dart';

/// Fingerprint, face or phone PIN, checked by the phone itself. WashOut never sees or stores them.
abstract interface class PhoneUnlock {
  /// True when a fingerprint or face is set up on this phone.
  Future<bool> available();
  Future<UnlockResult> check(String reason);
}

enum UnlockResult { ok, cancelled, unavailable }

class DevicePhoneUnlock implements PhoneUnlock {
  final _auth = LocalAuthentication();
  @override
  Future<bool> available() async {
    try {
      return await _auth.isDeviceSupported() && (await _auth.getAvailableBiometrics()).isNotEmpty;
    } on Exception {
      return false;
    }
  }

  @override
  Future<UnlockResult> check(String reason) async {
    try {
      // The phone PIN is allowed too: wet hands are common at a car wash.
      return await _auth.authenticate(localizedReason: reason, persistAcrossBackgrounding: true) ? UnlockResult.ok : UnlockResult.cancelled;
    } on LocalAuthException catch (e) {
      return switch (e.code) {
        LocalAuthExceptionCode.userCanceled || LocalAuthExceptionCode.systemCanceled || LocalAuthExceptionCode.timeout ||
        LocalAuthExceptionCode.authInProgress || LocalAuthExceptionCode.userRequestedFallback => UnlockResult.cancelled,
        _ => UnlockResult.unavailable,
      };
    }
  }
}
