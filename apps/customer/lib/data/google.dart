import 'package:google_sign_in/google_sign_in.dart';
import '../config.dart';
import 'api.dart';

abstract interface class GoogleAccounts {
  /// False in builds without a Google client ID, so the button is not shown.
  bool get ready;

  /// Opens Google's own account picker. Null when the customer closes it.
  Future<String?> idToken();
  Future<void> forget();
}

class DeviceGoogleAccounts implements GoogleAccounts {
  Future<void>? _start;
  @override
  bool get ready => googleClientId.isNotEmpty;
  @override
  Future<String?> idToken() async {
    final failed = ApiException('GOOGLE_FAILED', "Google sign-in didn't work. Please try again.");
    try {
      await (_start ??= GoogleSignIn.instance.initialize(serverClientId: googleClientId));
      return (await GoogleSignIn.instance.authenticate()).authentication.idToken ?? (throw failed);
    } on GoogleSignInException catch (e) {
      if (e.code == GoogleSignInExceptionCode.canceled) return null;
      throw failed;
    }
  }

  @override
  Future<void> forget() async {
    // Lets the next person on this phone choose their own account.
    if (_start != null) await GoogleSignIn.instance.signOut();
  }
}
