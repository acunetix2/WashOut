/// The live API. To use one on this computer from the emulator: --dart-define=API_URL=http://10.0.2.2:4000
const apiUrl = String.fromEnvironment('API_URL', defaultValue: 'https://api.aventorgo.xyz');

/// Map tiles need a provider account. The map view stays hidden until this is set.
const mapTileUrl = String.fromEnvironment('MAP_TILE_URL');

/// The Google "Web application" client ID. Without it the Google button is hidden.
const googleClientId = String.fromEnvironment('GOOGLE_CLIENT_ID');
