# Medusa HTTPS staging candidate

The Rifare staging profile is based on development after PR #14. It runs
the compiled backend and Admin on loopback with a loopback PostgreSQL
database. The configured HTTPS origin is shared by Admin, Store and auth.
A same-host proxy provides restricted ingress. The profile refuses the
development launcher and the disposable payment execution fixture.

Local checks passed TypeScript and 163 tests. Both independent reviews
cleared the configuration change after the launcher was corrected to
reject development mode before Medusa reads its environment-specific file.
The compiled build bundled Admin and nine shared authority modules.
An offline install reproduced the runtime from the retained lock.

A fresh disposable PostgreSQL database migrated successfully. The compiled
server returned 200 for health and the Admin shell. A checkout completion
request using a disposable Store key returned Rifare's 503 identity hold.
The fixture process and database were retired. This exercise used local
HTTP to the backend listener. The proxy, certificate, operator sign-in,
customer callback, recovery and rollback still need host evidence.

Rifare owns the staging application, ingress and database rehearsal.
The host and HTTPS hostname are pending selection. The provider worker
owns callback registration and enrolled caller evidence.
