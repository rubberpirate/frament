# Orbitly Guard

Orbitly Guard protects APIs from abuse without slowing down legitimate traffic.

## What Guard detects
- Credential stuffing and brute-force logins.
- Data scraping and enumeration of IDs.
- Clients that exceed their normal usage pattern (behavioural baselines per API key).
- Requests that match the OWASP API Security Top 10 patterns, such as broken object-level authorization probes.

## How Guard responds
Guard can alert only, or it can block and rate-limit at the edge through integrations with Cloudflare, AWS API Gateway, Kong and NGINX. Every block decision is logged with the reason, so security teams can review and undo it.

## Deployment
Guard reads traffic metadata from your API gateway logs or from a lightweight sidecar. It does not need request bodies, and sensitive headers are dropped before data leaves your network.

## Availability
Guard is included in the Business and Enterprise plans. It is not available on Free or Team.
