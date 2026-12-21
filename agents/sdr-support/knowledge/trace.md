# Orbitly Trace

Orbitly Trace is a distributed tracing product. It follows a single request through every service, queue and database call so you can see exactly where time is spent.

## How data gets in
Trace is built on OpenTelemetry. You can send OTLP data from any OpenTelemetry SDK or Collector, and auto-instrumentation is available for Java, Go, Node.js, Python, .NET and Ruby. Orbitly does not require a proprietary agent.

## Features
- Service map generated from real traffic.
- Slow-query view that links a slow span to the exact SQL statement (values are masked).
- Tail-based sampling: keep 100% of errors and slow requests while sampling normal traffic.
- Trace-to-logs: jump from a span to related logs if you forward logs to Orbitly.

## Retention
Traces are retained for 15 days on Team, 30 days on Business and up to 90 days on Enterprise.

## Migrating from Datadog
Teams moving from Datadog APM usually switch the exporter to OTLP and import dashboards with the Orbitly Datadog importer. Most teams finish in one to two days. See the onboarding guide for steps.

## Pricing basis
Trace is priced per engineer seat on the Team and Business plans, with a fair-use allowance of 50 million spans per engineer per month.
