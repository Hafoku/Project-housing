export const environment = {
  production: false,
  /** Base URL of the Django REST API (section 15 of the spec). */
  apiUrl: '/api/v1',
  /** Django Channels WebSocket endpoint for the chat. */
  wsUrl: '/ws',
  /** true = requests are served by the in-browser mock backend (no Django needed). */
  useMockApi: false,
  /** Google OAuth 2.0 client id. Empty = demo login in mock mode. */
  googleClientId: '',
  /** Demo login buttons (`demo:<role>`). Backend accepts them only with DEMO_MODE=true. */
  demoLogin: true,
  map: { center: [38.1938, 15.554] as [number, number], zoom: 13 },
};
