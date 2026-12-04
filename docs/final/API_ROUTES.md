# Gateway API route inventory — current source

Generated from `gateway/ocelot.json` by `python3 scripts/final-docs.py --write`.
Patterns are not individual controller actions. Authorization is enforced by gateway/controller policy and ownership checks. Never expose internal metrics/OpenAPI.

Route patterns: **36**.

| HTTP | Upstream | Service | Downstream |
|---|---|---|---|
| GET, POST | `/api/catalog/products` | catalog | `/api/products` |
| GET, PUT, DELETE | `/api/catalog/products/{everything}` | catalog | `/api/products/{everything}` |
| GET, POST | `/api/catalog/promotions` | catalog | `/api/promotions` |
| GET | `/api/catalog/promotions/effective-preview/{productId}` | catalog | `/api/promotions/effective-preview/{productId}` |
| PUT | `/api/catalog/promotions/{id}` | catalog | `/api/promotions/{id}` |
| POST | `/api/catalog/promotions/{id}/clone` | catalog | `/api/promotions/{id}/clone` |
| GET | `/api/catalog/promotions/{id}/history` | catalog | `/api/promotions/{id}/history` |
| GET | `/api/catalog/promotions/{id}/preview` | catalog | `/api/promotions/{id}/preview` |
| POST | `/api/catalog/promotions/{id}/schedule` | catalog | `/api/promotions/{id}/schedule` |
| POST | `/api/catalog/promotions/{id}/stop` | catalog | `/api/promotions/{id}/stop` |
| POST | `/api/catalog/steam-import` | catalog | `/api/steam-import` |
| GET | `/api/catalog/steam-import/preview` | catalog | `/api/steam-import/preview` |
| GET | `/api/catalog/wishlist` | catalog | `/api/wishlist` |
| GET | `/api/catalog/wishlist/alerts` | catalog | `/api/wishlist/alerts` |
| PUT | `/api/catalog/wishlist/alerts/{id}` | catalog | `/api/wishlist/alerts/{id}` |
| PUT, DELETE | `/api/catalog/wishlist/{id}` | catalog | `/api/wishlist/{id}` |
| POST | `/api/licenses/promotion-stock` | license-vault | `/api/licenses/promotion-stock` |
| GET, POST, PATCH | `/api/licenses/{everything}` | license-vault | `/api/licenses/{everything}` |
| GET, POST | `/api/orders` | order | `/api/orders` |
| GET | `/api/orders/vnpay-ipn` | payment | `/api/orders/vnpay-ipn` |
| GET | `/api/orders/{id}` | order | `/api/orders/{id}` |
| POST | `/api/orders/{id}/cancel-preorder` | order | `/api/orders/{id}/cancel-preorder` |
| POST | `/api/orders/{id}/cancel-reservation` | order | `/api/orders/{id}/cancel-reservation` |
| POST | `/api/orders/{id}/pay` | order | `/api/orders/{id}/pay` |
| GET, POST | `/api/orders/{id}/refund` | order | `/api/orders/{id}/refund` |
| GET | `/api/preorders/product/{productId}` | order | `/api/preorders/product/{productId}` |
| POST | `/api/preorders/{id}/delay` | order | `/api/preorders/{id}/delay` |
| GET | `/api/preorders/{id}/delivery-history` | order | `/api/preorders/{id}/delivery-history` |
| GET, POST | `/api/support/tickets` | support | `/api/support/tickets` |
| GET, POST, PATCH | `/api/support/tickets/{everything}` | support | `/api/support/tickets/{everything}` |
| POST | `/api/support/webhooks/jira` | support | `/api/support/webhooks/jira` |
| GET | `/api/transactions` | order | `/api/transactions` |
| GET | `/api/wallet/me` | payment | `/api/wallet/me` |
| POST | `/api/wallet/me/topups` | payment | `/api/wallet/me/topups` |
| GET | `/api/wallet/me/topups/{paymentRef}` | payment | `/api/wallet/me/topups/{paymentRef}` |
| GET | `/api/wallet/me/transactions` | payment | `/api/wallet/me/transactions` |
