# Gateway API route inventory

Generated from baseline gateway/ocelot.json. These are route patterns, not 28 controller actions. Internal OpenAPI JSON is generated at runtime for each of the five APIs. The upstream pattern is the public API contract; downstream is internal. Auth policy is enforced by controllers; consult source before exercising a route. No route exposes admin metrics/OpenAPI or `/api/internal/*`.

| Methods | Upstream | Service | Downstream |
|---|---|---|---|
| GET, POST | `/api/partner/v1/orders/{id}/refund` | order | `/api/partner/v1/orders/{id}/refund` |
| POST | `/api/partner/v1/orders/{id}/licenses/claim` | license-vault | `/api/partner/v1/orders/{id}/licenses/claim` |
| GET | `/api/partner/v1/orders/{id}` | order | `/api/partner/v1/orders/{id}` |
| GET, POST | `/api/partner/v1/orders` | order | `/api/partner/v1/orders` |
| GET | `/api/partner/v1/webhook/{everything}` | order | `/api/partner/v1/webhook/{everything}` |
| GET, PUT | `/api/partner/v1/webhook` | order | `/api/partner/v1/webhook` |
| GET | `/api/partner/v1/catalog/products/{everything}` | catalog | `/api/partner/v1/catalog/products/{everything}` |
| GET | `/api/partner/v1/catalog/products` | catalog | `/api/partner/v1/catalog/products` |
| GET | `/api/partner/v1/wallet/{everything}` | payment | `/api/partner/v1/wallet/{everything}` |
| GET, POST | `/api/partner-admin/wallets/{everything}` | payment | `/api/partner-admin/wallets/{everything}` |
| GET | `/api/transactions` | order | `/api/transactions` |
| GET | `/api/catalog/steam-import/preview` | catalog | `/api/steam-import/preview` |
| POST | `/api/catalog/steam-import` | catalog | `/api/steam-import` |
| GET, POST | `/api/orders/{id}/refund` | order | `/api/orders/{id}/refund` |
| GET | `/api/wallet/me/topups/{paymentRef}` | payment | `/api/wallet/me/topups/{paymentRef}` |
| POST | `/api/wallet/me/topups` | payment | `/api/wallet/me/topups` |
| GET | `/api/wallet/me/transactions` | payment | `/api/wallet/me/transactions` |
| GET | `/api/wallet/me` | payment | `/api/wallet/me` |
| POST | `/api/support/webhooks/jira` | support | `/api/support/webhooks/jira` |
| GET, POST, PATCH | `/api/support/tickets/{everything}` | support | `/api/support/tickets/{everything}` |
| GET, POST | `/api/support/tickets` | support | `/api/support/tickets` |
| GET, POST, PATCH | `/api/licenses/{everything}` | license-vault | `/api/licenses/{everything}` |
| GET, PUT, DELETE | `/api/catalog/products/{everything}` | catalog | `/api/products/{everything}` |
| GET, POST | `/api/catalog/products` | catalog | `/api/products` |
| GET | `/api/orders/vnpay-ipn` | payment | `/api/orders/vnpay-ipn` |
| POST | `/api/orders/{id}/pay` | order | `/api/orders/{id}/pay` |
| GET | `/api/orders/{id}` | order | `/api/orders/{id}` |
| GET, POST | `/api/orders` | order | `/api/orders` |
