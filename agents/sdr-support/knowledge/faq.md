# Frequently asked questions

## Do I need to install a proprietary agent?
No. Orbitly uses OpenTelemetry, so any OpenTelemetry SDK or Collector works. Guard optionally uses a small sidecar.

## Can I self-host Orbitly?
No. Orbitly is only available as a cloud service. Private locations for Monitor run inside your network, but the platform itself is hosted by Orbitly.

## Does Orbitly sample my traces?
Tail-based sampling is on by default and keeps all errors and slow requests. You can turn sampling off on Business and Enterprise, subject to the fair-use span allowance.

## What happens when I exceed the span allowance?
Orbitly does not charge overage fees automatically. Your account manager will contact you to discuss a plan change; data keeps flowing in the meantime.

## Is there an on-premise or air-gapped version?
No, there is no on-premise or air-gapped version today.

## Where can I see if Orbitly is down?
At status.orbitly.example, which is hosted separately from the main platform.
