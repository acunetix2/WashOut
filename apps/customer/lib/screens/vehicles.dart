import 'package:flutter/material.dart';
import '../data/api.dart';
import '../data/app_state.dart';
import '../data/models.dart';
import '../theme/theme.dart';
import '../theme/tokens.dart';
import '../widgets/buttons.dart';
import '../widgets/common.dart';

class VehiclesScreen extends StatefulWidget {
  const VehiclesScreen({super.key});
  @override
  State<VehiclesScreen> createState() => _VehiclesScreenState();
}

class _VehiclesScreenState extends State<VehiclesScreen> {
  final _loader = GlobalKey<LoaderState<List<Vehicle>>>();
  late final AppState _app = AppScope.read(context);
  void _form([Vehicle? v]) => Navigator.push(context, screenRoute<Vehicle>(VehicleFormScreen(vehicle: v)));

  Future<void> _do(Future<void> Function() work, String done) async {
    try {
      await work();
      _app.touched();
      if (mounted) toast(context, done);
    } on ApiException catch (e) {
      if (mounted) toast(context, e.message);
    }
  }

  Future<void> _makePrimary(Vehicle v) => _do(() => _app.api.put('/v1/vehicles/${v.id}', {
        'registration': v.registration, 'make': v.make, 'model': v.model, 'categoryId': v.categoryId, 'isPrimary': true, 'notes': ?v.notes}), '${v.name} is now primary.');

  Future<void> _menu(Vehicle v) async {
    final a = await chooseFrom(context, v.name, {'edit': 'Edit vehicle', 'remove': 'Remove vehicle'}, null);
    if (!mounted) return;
    if (a == 'edit') _form(v);
    if (a == 'remove' && await confirm(context, 'Remove ${v.name}?', 'Past bookings stay in your history.', 'Remove vehicle')) {
      await _do(() => _app.api.delete('/v1/vehicles/${v.id}'), 'Vehicle removed.');
    }
  }

  @override
  Widget build(BuildContext context) => WashPage(
        title: 'My vehicles', subtitle: 'Manage your vehicles for easy booking', onRefresh: () async => _loader.currentState?.reload(),
        children: [
          Loader<List<Vehicle>>(
            key: _loader, refreshOn: _app.changes, skeleton: const SkeletonList(height: 80, count: 2),
            load: () async => [for (final v in (await _app.api.get('/v1/vehicles') as Json)['items'] as List) Vehicle(v as Json)],
            builder: (context, items) => items.isEmpty
                ? StatePanel(photo: 'wash_rinse.jpg', title: 'Add your first vehicle', message: 'Prices depend on the vehicle type.', action: 'Add vehicle', onAction: _form)
                : Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                    for (final v in items) Padding(padding: const EdgeInsets.only(bottom: 12), child: AppCard(padding: const EdgeInsets.fromLTRB(12, 12, 0, 12), child: Row(children: [
                      Container(width: 56, height: 48, decoration: BoxDecoration(color: C.soft, borderRadius: BorderRadius.circular(Radii.field)), child: const Icon(I.car, size: 30, color: C.heading)), const SizedBox(width: 12),
                      Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Text(v.name, style: T.strong), Text('${v.registration} • ${v.categoryName}', style: T.small), const SizedBox(height: 6),
                        if (v.isPrimary) const Pill('Primary', I.checkCircle, C.successText, C.successSoft)
                        else InkWell(onTap: () => _makePrimary(v), child: Padding(padding: const EdgeInsets.symmetric(vertical: 13), child: Text('Set as primary', style: T.label.copyWith(decoration: TextDecoration.underline)))),
                      ])),
                      RoundIcon(I.more, label: 'Options for ${v.name}', filled: false, onTap: () => _menu(v)),
                    ]))),
                    const SizedBox(height: Space.sm),
                    WashButton('Add vehicle', icon: I.plus, onPressed: _form),
                  ]),
          ),
        ],
      );
}

class VehicleFormScreen extends StatefulWidget {
  const VehicleFormScreen({super.key, this.vehicle});
  final Vehicle? vehicle;
  @override
  State<VehicleFormScreen> createState() => _VehicleFormScreenState();
}

class _VehicleFormScreenState extends State<VehicleFormScreen> {
  late final _v = widget.vehicle;
  late final _make = TextEditingController(text: _v?.make), _model = TextEditingController(text: _v?.model),
      _reg = TextEditingController(text: _v?.registration), _notes = TextEditingController(text: _v?.notes);
  late String? _category = _v?.categoryId;
  late bool _primary = _v?.isPrimary ?? false;
  bool _busy = false, _tried = false;
  String? _error;
  @override
  void dispose() { for (final c in [_make, _model, _reg, _notes]) { c.dispose(); } super.dispose(); }

  String? _need(TextEditingController c, String text) => _tried && c.text.trim().isEmpty ? text : null;
  String? get _regError {
    final n = _reg.text.replaceAll(RegExp('[^A-Za-z0-9]'), '').length;
    return _tried && (n < 4 || n > 10) ? 'Like KDL 123A' : null;
  }

  Future<void> _save() async {
    setState(() { _tried = true; _error = null; });
    if (_make.text.trim().isEmpty || _model.text.trim().isEmpty || _regError != null || _category == null) return;
    final app = AppScope.read(context), nav = Navigator.of(context);
    setState(() => _busy = true);
    final body = {'registration': _reg.text, 'make': _make.text, 'model': _model.text, 'categoryId': _category, 'isPrimary': _primary, 'notes': _notes.text};
    try {
      final r = _v == null ? await app.api.post('/v1/vehicles', body) : await app.api.put('/v1/vehicles/${_v.id}', body);
      nav.pop(Vehicle(r as Json));
      app.touched();
    } on ApiException catch (e) {
      if (mounted) setState(() { _busy = false; _error = e.message; });
    }
  }

  @override
  Widget build(BuildContext context) {
    void again(String _) { if (_tried) setState(() {}); }
    return WashPage(
      title: _v == null ? 'Add a vehicle' : 'Edit vehicle', subtitle: 'Enter your vehicle details',
      footer: Column(mainAxisSize: MainAxisSize.min, children: [InlineError(_error), WashButton(_v == null ? 'Add vehicle' : 'Save vehicle', loading: _busy, onPressed: _save)]),
      children: [
        Loader<List<Category>>(
          load: () async => [for (final c in (await AppScope.read(context).api.get('/v1/vehicle-categories', auth: false) as Json)['items'] as List) Category(c as Json)],
          skeleton: const SkeletonList(height: 72, count: 4),
          builder: (context, categories) => AppCard(child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            LabeledField('Vehicle make', _make, hint: 'Toyota', error: _need(_make, 'Enter the make'), onChanged: again, maxLength: 40), const SizedBox(height: Space.md),
            LabeledField('Model', _model, hint: 'Corolla', error: _need(_model, 'Enter the model'), onChanged: again, maxLength: 40), const SizedBox(height: Space.md),
            Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Expanded(child: LabeledField('Registration', _reg, hint: 'KDL 123A', caps: TextCapitalization.characters, error: _regError, onChanged: again, maxLength: 12)), const SizedBox(width: Space.md),
              Expanded(child: SelectField<String>('Vehicle type', value: _category, options: {for (final c in categories) c.id: c.name},
                  error: _tried && _category == null ? 'Choose a type' : null, onChanged: (v) => setState(() => _category = v))),
            ]), const SizedBox(height: Space.md),
            LabeledField('Notes (optional)', _notes, hint: 'Colour or anything useful', caps: TextCapitalization.sentences, maxLength: 200),
            const SizedBox(height: Space.sm),
            CheckboxListTile(contentPadding: EdgeInsets.zero, controlAffinity: ListTileControlAffinity.leading, activeColor: C.navy, value: _primary, title: Text('Set as primary vehicle', style: T.label),
                onChanged: _v?.isPrimary == true ? null : (v) => setState(() => _primary = v!)),
          ])),
        ),
      ],
    );
  }
}

Future<bool> confirm(BuildContext context, String title, String message, String action, {String keep = 'Keep it'}) async =>
    await showModalBottomSheet<bool>(context: context, isScrollControlled: true, builder: (c) => SafeArea(child: SingleChildScrollView(padding: const EdgeInsets.fromLTRB(Space.lg, 0, Space.lg, Space.md),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Text(title, style: T.title), const SizedBox(height: Space.sm), Text(message, style: T.body), const SizedBox(height: Space.lg),
          WashButton(action, look: ButtonLook.danger, onPressed: () => Navigator.pop(c, true)), const SizedBox(height: 12),
          WashButton(keep, look: ButtonLook.outline, onPressed: () => Navigator.pop(c, false)),
        ])))) ?? false;
