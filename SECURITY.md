# Security Policy

## Reporting a vulnerability

**Please do not open a public issue for a security problem.**

Report it privately through GitHub's
[private vulnerability reporting](https://docs.github.com/en/code-security/security-advisories/guidance-on-reporting-and-writing-information-about-vulnerabilities/privately-reporting-a-security-vulnerability)
on this repository, or email the maintainers directly.

Please include:

- what the issue is, and roughly how bad you think it is
- the steps to reproduce it
- the version or commit you tested
- anything you already know about a fix

You can expect an acknowledgement within a few days. We will keep you updated while
it is investigated, and credit you in the fix unless you would rather stay anonymous.

Please give us a reasonable chance to ship a fix before disclosing publicly.

## Scope

WhatFree is self-hosted software. Each deployment is operated by whoever installed it,
so please report issues in **the software** here. Problems with a *particular* running
instance — spam from someone's number, a business misusing customer data — belong with
that operator, or with Meta.

Especially interested in:

- authentication or session handling flaws
- one role doing something only a higher role should be able to do
- leaking stored credentials, or exposing them to the browser
- webhook forgery
- injection of any kind, including into AI prompts that reach a customer
- anything that lets one deployment's data reach another

Out of scope:

- missing rate limits on an endpoint that already requires authentication, without a
  demonstrated impact
- vulnerabilities that need an attacker to already be an admin
- reports produced by a scanner with no working proof of concept
- social engineering of an operator

## For operators

If you run WhatFree, the fastest things you can do to stay safe:

1. **Claim the admin account immediately after deploying.** The first sign-in creates it
   — leave that gap open and someone else can walk in.
2. **Serve it over https.** Passkeys and push notifications require it anyway.
3. **Set your Meta app secret** so incoming webhooks are signature-verified. Without it,
   anyone who learns your webhook URL can forge inbound messages.
4. **Give everyone their own account**, at the lowest role that lets them work. A shared
   login makes the audit log useless.
5. **Keep dependencies current** — `npm audit` and Dependabot both apply.
