# Integrations

## Data sources
- OpenTelemetry (OTLP over gRPC and HTTP) for traces and metrics.
- Prometheus remote-write for metrics.
- AWS CloudWatch, Google Cloud Monitoring and Azure Monitor metrics.
- API gateway logs from Kong, NGINX, Envoy, AWS API Gateway and Cloudflare (used by Guard).

## Alerting and incident tools
Slack, Microsoft Teams, PagerDuty, Opsgenie, incident.io, email and generic webhooks.

## Migration importers
- Datadog: imports monitors and APM dashboards.
- New Relic: imports synthetic monitors.
- Pingdom and UptimeRobot: import uptime checks.

## Developer tooling
A Terraform provider and a REST API let you manage checks, alert rules and dashboards as code. GitHub and GitLab integrations post deploy markers automatically.

## Not supported today
Orbitly does not offer log management as a standalone product, has no mobile app monitoring (RUM) and does not integrate with Splunk On-Call (VictorOps).
