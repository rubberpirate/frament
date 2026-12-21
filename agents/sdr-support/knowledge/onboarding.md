# Getting started

## Set up in four steps
1. Create a workspace at app.orbitly.example and invite your team.
2. Create an ingestion key under Settings > API keys. Keys are shown once; store them in your secret manager.
3. Point your OpenTelemetry exporter at ingest.orbitly.example (OTLP gRPC on port 4317, HTTP on 4318) with the ingestion key as the `x-orbitly-key` header.
4. Add your first uptime check in Monitor and connect Slack or PagerDuty for alerts.

Most teams see their first traces within 15 minutes.

## Migrating from Datadog
1. Install the OpenTelemetry Collector and enable the Datadog receiver so existing agents keep working during the switch.
2. Run the Orbitly Datadog importer with a read-only Datadog API key to copy monitors and APM dashboards.
3. Compare both tools for a few days, then remove the Datadog exporter.

Typical migrations take one to two days. Business and Enterprise customers get a free guided migration session with a solutions engineer.

## Getting a demo
Visitors can ask for a demo. A solutions engineer will contact them within one business day.
