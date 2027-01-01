import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:http/http.dart' as http;
import '../config.dart';

class ApiException implements Exception {
  ApiException(this.code, this.message, {this.status = 0, this.details});
  final String code;
  final String message;
  final int status;
  final Map<String, dynamic>? details;
  bool get offline => code == 'OFFLINE';
  @override
  String toString() => message;
}

abstract interface class TokenStore {
  Future<String?> read();
  Future<void> write(String? token);

  /// Fingerprint choice on this phone: 'on', 'off', or null when not asked yet.
  Future<String?> readUnlock();
  Future<void> writeUnlock(String? choice);

  /// The last wash this phone asked the customer to rate, so it asks once.
  Future<String?> readAsked();
  Future<void> writeAsked(String bookingId);
}

class SecureTokenStore implements TokenStore {
  static const _s = FlutterSecureStorage();
  @override
  Future<String?> read() => _s.read(key: 'refresh');
  @override
  Future<void> write(String? t) => t == null ? _s.delete(key: 'refresh') : _s.write(key: 'refresh', value: t);
  @override
  Future<String?> readUnlock() => _s.read(key: 'unlock');
  @override
  Future<void> writeUnlock(String? c) => c == null ? _s.delete(key: 'unlock') : _s.write(key: 'unlock', value: c);
  @override
  Future<String?> readAsked() => _s.read(key: 'asked');
  @override
  Future<void> writeAsked(String id) => _s.write(key: 'asked', value: id);
}

class Api {
  Api({http.Client? client, TokenStore? store, this.base = apiUrl})
      : _http = client ?? http.Client(),
        _store = store ?? SecureTokenStore();
  final http.Client _http;
  final TokenStore _store;
  final String base;
  String? _access;
  Future<void>? _refreshing;

  /// Called when the server ends the session.
  void Function()? onSignedOut;

  TokenStore get store => _store;
  Future<bool> hasSession() async => await _store.read() != null;
  Future<void> setTokens(Map<String, dynamic> t) async {
    _access = t['accessToken'] as String;
    await _store.write(t['refreshToken'] as String);
  }

  Future<void> signOut() async {
    final t = await _store.read();
    _access = null;
    await _store.write(null);
    if (t != null) {
      try {
        await _send('POST', '/v1/auth/logout', body: {'refreshToken': t});
      } on ApiException {
        // The phone is signed out either way.
      }
    }
  }

  Future<dynamic> get(String path, {Map<String, String>? query, bool auth = true}) => _call('GET', path, query: query, auth: auth);
  Future<dynamic> post(String path, [Object? body, bool auth = true]) => _call('POST', path, body: body ?? {}, auth: auth);
  Future<dynamic> put(String path, Object body) => _call('PUT', path, body: body);
  Future<dynamic> putPicture(String path, Uint8List png) => _call('PUT', path, body: png);
  Future<dynamic> delete(String path) => _call('DELETE', path);

  Future<dynamic> _call(String method, String path, {Object? body, Map<String, String>? query, bool auth = true}) async {
    if (!auth) return _send(method, path, body: body, query: query);
    if (_access == null) await _refresh();
    try {
      return await _send(method, path, body: body, query: query, token: _access);
    } on ApiException catch (e) {
      if (e.status != 401) rethrow;
      await _refresh();
      return _send(method, path, body: body, query: query, token: _access);
    }
  }

  /// Refresh tokens work once, so calls made together share one refresh.
  Future<void> _refresh() => _refreshing ??= _doRefresh().whenComplete(() => _refreshing = null);
  Future<void> _doRefresh() async {
    final t = await _store.read();
    try {
      if (t == null) throw ApiException('SIGNED_OUT', 'Please sign in again.', status: 401);
      await setTokens(await _send('POST', '/v1/auth/refresh', body: {'refreshToken': t}) as Map<String, dynamic>);
    } on ApiException catch (e) {
      if (e.status == 401) {
        _access = null;
        await _store.write(null);
        onSignedOut?.call();
      }
      rethrow;
    }
  }

  Future<dynamic> _send(String method, String path, {Object? body, Map<String, String>? query, String? token, bool retry = true}) async {
    final req = http.Request(method, Uri.parse('$base$path').replace(queryParameters: query));
    req.headers['accept'] = 'application/json';
    if (token != null) req.headers['authorization'] = 'Bearer $token';
    if (body is Uint8List) {
      req.headers['content-type'] = 'image/png';
      req.bodyBytes = body;
    } else if (body != null) {
      req.headers['content-type'] = 'application/json';
      req.body = jsonEncode(body);
    }
    final http.Response res;
    try {
      res = await http.Response.fromStream(await _http.send(req).timeout(Duration(seconds: body is Uint8List ? 60 : 15)));
    } on Exception catch (e) {
      // A reused connection may have been closed by the server. Reading again is safe; writes are left to the customer.
      if (retry && method == 'GET' && e is! TimeoutException) return _send(method, path, query: query, token: token, retry: false);
      if (e is SocketException || e is TimeoutException || e is http.ClientException) {
        throw ApiException('OFFLINE', "You're offline. Check your connection and try again.");
      }
      rethrow;
    }
    dynamic json;
    try {
      json = res.body.isEmpty ? null : jsonDecode(res.body);
    } on FormatException {
      json = null;
    }
    if (res.statusCode < 400) return json;
    final err = json is Map ? json['error'] : null;
    if (err is! Map) throw ApiException('SERVER_ERROR', 'Something went wrong. Please try again.', status: res.statusCode);
    final details = err['details'];
    throw ApiException(err['code'] as String, err['message'] as String,
        status: res.statusCode, details: details is Map<String, dynamic> ? details : null);
  }
}
