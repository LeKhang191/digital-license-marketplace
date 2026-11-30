
export const config = {
  apiUrl: (import.meta.env.VITE_API_URL || "/api") as string,
  keycloakUrl: (import.meta.env.VITE_KEYCLOAK_URL || (import.meta.env.DEV ? "http://localhost:8081" : "")) as string,
  realm: (import.meta.env.VITE_KEYCLOAK_REALM || (import.meta.env.DEV ? "marketplace" : "")) as string,
  clientId: (import.meta.env.VITE_KEYCLOAK_CLIENT_ID || (import.meta.env.DEV ? "marketplace-web" : "")) as string,
};
