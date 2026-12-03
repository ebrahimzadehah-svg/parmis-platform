# Ticket for o2switch: a 429 answer is held on HTTP/2 (DEF-021)

**Status:** ready to send from the owner's o2switch account (support ticket). Claude does not send it: it goes out from the owner's account. Contains no password and no IP address.

---

**Subject:** HTTP/2: responses with status 429 to POST requests never reach the client (o2switch-PowerBoost)

Hello,

On our staging subdomain (`staging.pax-parmis.fr`, Node.js application behind your front proxy), every response with status **429** to a **POST request with a body** is held by the front proxy when the client uses **HTTP/2**. The client receives nothing and waits until its own timeout. The same response over **HTTP/1.1** arrives in about 0.3 s.

Reproduction (1405/09/13 = 2026-12-03, around 13:25 UTC): eight failed sign-ins in a row to `POST /api/v1/identity/sessions` with `curl --http2`:

- attempts 1 to 5: `401`, about 0.25 s each;
- attempts 6 to 8: no response after 20 s (curl timeout).

Our application log shows that each of attempts 6 to 8 reached the application once and was answered with `429` in 2 to 4 ms. The response has `Content-Length: 0`, `Retry-After: 60` and no body. Response headers over HTTP/1.1 (`Server: o2switch-PowerBoost-v3`):

```
HTTP/1.1 429 Too Many Requests
Content-Length: 0
retry-after: 60
x-problem-code: throttled
```

The `401` responses (with a body) on the same route pass normally over HTTP/2. Only `429` is held.

Could you check how PowerBoost forwards a `429` over HTTP/2, and let it pass to the client like other 4xx statuses? Tiger Protect is already disabled for this subdomain, at your earlier advice.

Thank you.
