import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';
import '../data/app_state.dart';
import '../data/format.dart';
import '../data/models.dart';
import '../theme/theme.dart';
import '../theme/tokens.dart';
import '../widgets/buttons.dart';
import '../widgets/common.dart';
import 'booking_options.dart';

class HelpScreen extends StatelessWidget {
  const HelpScreen({super.key});
  @override
  Widget build(BuildContext context) => WashPage(title: 'Help and support', children: [
        for (final (q, a) in const [
          ('Change or cancel a booking', "Open the booking from My bookings. If the option isn't there, call the car wash."),
          ("The code didn't arrive", 'Check the phone number or email, wait a minute, then ask for a new code.'),
          ('Problem at the car wash', 'Open the booking and tap Call to speak to the car wash.'),
        ]) Padding(padding: const EdgeInsets.only(bottom: 12), child: AppCard(child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [Text(q, style: T.strong), const SizedBox(height: 4), Text(a, style: T.body)]))),
        const SizedBox(height: Space.md),
        WashButton('Email support@washout.online', icon: I.mail, look: ButtonLook.outline, onPressed: () => openOutside(context, Uri(scheme: 'mailto', path: 'support@washout.online'))),
        const SizedBox(height: 12),
        Loader<String>(
          skeleton: const SkeletonList(count: 1, height: Sizes.button),
          load: () async => (await AppScope.read(context).api.get('/v1/support', auth: false) as Json)['phone'] as String? ?? '',
          builder: (_, phone) => phone.isEmpty ? const SizedBox()
              : WashButton('Call ${prettyPhone(phone)}', icon: I.phone, onPressed: () => launchUrl(Uri(scheme: 'tel', path: phone))),
        ),
      ]);
}

/// States only what this release stores. The final legal text needs a lawyer before launch (PRD 14.3).
class PrivacyScreen extends StatelessWidget {
  const PrivacyScreen({super.key});
  @override
  Widget build(BuildContext context) => WashPage(title: 'Privacy', subtitle: 'What WashOut stores and why', children: [
        for (final (t, b) in const [
          ('Your name, phone number and email', 'To sign you in, recover your account and identify your booking. Email is optional.'),
          ('Your password', 'Only a scrambled copy that cannot be read back.'),
          ('Your picture', 'Only if you add one. It shows in your profile and you can remove it at any time.'),
          ('Your fingerprint', 'Checked by your phone. WashOut never receives it.'),
          ('Your vehicles', 'To show the right price and tell the car wash which vehicle to expect.'),
          ('Your bookings', 'To run the booking and keep your history.'),
          ('Your payments', 'The amount, time, method and M-Pesa number, for your receipts and refunds. Paystack handles the payment. WashOut never sees your card number or M-Pesa PIN.'),
          ('Your location', 'Only if you choose "Use my location". It is used to sort car washes and is not saved to your account.'),
          ('Who sees it', 'The car wash you book sees your booking and vehicle details.'),
          ('Deleting it', 'You can delete your account in Profile. Car washes keep their booking and payment records, without your name or number.'),
        ]) Padding(padding: const EdgeInsets.only(bottom: Space.md), child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [Text(t, style: T.strong), const SizedBox(height: 2), Text(b, style: T.body)])),
        const Divider(color: C.border), const SizedBox(height: Space.sm),
        Text('Photo credits', style: T.strong), const SizedBox(height: 4),
        Text('Car wash photos by Shixart1985, Wikimedia Commons, CC BY 2.0 (creativecommons.org/licenses/by/2.0). Cropped.', style: T.small),
      ]);
}
