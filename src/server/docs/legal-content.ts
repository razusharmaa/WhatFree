// ---------------------------------------------------------------------------
// Terms of Service and Privacy Policy.
//
// IMPORTANT CONTEXT: WhatFree is self-hosted software. Whoever deploys it is
// the operator and the data controller — the project's maintainers never see
// the data and cannot act on it. These documents are therefore written from
// the OPERATOR's point of view, addressed to the operator's own users, with
// the parts a real business must fill in marked clearly rather than invented.
//
// This is a starting template, not legal advice.
// ---------------------------------------------------------------------------

export type LegalSection = { heading: string; paragraphs: string[]; list?: string[] };
export type LegalDoc = {
  title: string;
  summary: string;
  updated: string;
  intro: string[];
  sections: LegalSection[];
};

/** Placeholders the operator is expected to replace before publishing. */
export const LEGAL_PLACEHOLDER = "[Your business name]";

export const TERMS: LegalDoc = {
  title: "Terms of Service",
  summary: "The agreement between this service and the people who use it.",
  updated: "2026-07-28",
  intro: [
    `These terms govern your use of the messaging service operated by ${LEGAL_PLACEHOLDER} ("we", "us"). By messaging us on WhatsApp, using our website chat widget, or booking through this service, you agree to them.`,
    "This service is built on WhatFree, open-source software licensed under the GNU AGPL-3.0. The software's authors are not a party to this agreement and provide no service to you — your agreement is with the operator named above.",
  ],
  sections: [
    {
      heading: "1. What this service does",
      paragraphs: [
        "We use the WhatsApp Business Platform to hold conversations with you, answer questions, and — depending on what we have enabled — take orders, accept bookings, and send you updates you have asked for.",
        "Some replies may be generated automatically or with the assistance of AI. You can ask to speak to a person at any time and we will connect you to one.",
      ],
    },
    {
      heading: "2. Messaging you",
      paragraphs: [
        "We message you only where you have contacted us first or have otherwise agreed to hear from us. We do not buy contact lists.",
        "You can stop marketing messages at any time by replying STOP. We will act on that request without needing anything else from you, and we will still reply to direct questions you send us.",
      ],
    },
    {
      heading: "3. Acceptable use",
      paragraphs: ["When using this service, you agree not to:"],
      list: [
        "send unlawful, abusive, threatening or deliberately misleading content",
        "attempt to gain unauthorised access to the service or the systems behind it",
        "impersonate another person or misrepresent who you are",
        "use the service to send bulk unsolicited messages of your own",
      ],
    },
    {
      heading: "4. Orders, payments and bookings",
      paragraphs: [
        "Where we sell goods or accept bookings through this service, an order or booking is only confirmed once we confirm it to you in writing. Prices, stock and availability may change until then.",
        `Payment terms, delivery, cancellation and refunds are as set out in our separate policies. ${LEGAL_PLACEHOLDER} should state those terms here before publishing this page.`,
      ],
    },
    {
      heading: "5. WhatsApp is a third party",
      paragraphs: [
        "Messages travel through WhatsApp, operated by Meta, under their own terms and privacy policy. We do not control their platform, their availability, or how they handle data in transit. Interruptions to WhatsApp itself are outside our control.",
      ],
    },
    {
      heading: "6. Availability and liability",
      paragraphs: [
        "We aim to keep the service running and to answer promptly, but we do not guarantee uninterrupted availability or a specific response time.",
        "To the extent permitted by law, we are not liable for indirect or consequential loss arising from your use of this service. Nothing here limits liability that cannot lawfully be limited, including for death or personal injury caused by negligence, or for fraud.",
      ],
    },
    {
      heading: "7. Changes",
      paragraphs: [
        "We may update these terms. The date at the top shows when they last changed, and continuing to use the service after a change means you accept the updated terms.",
      ],
    },
    {
      heading: "8. Contact",
      paragraphs: [
        `Questions about these terms should go to ${LEGAL_PLACEHOLDER} at the contact details published on our website.`,
      ],
    },
  ],
};

export const PRIVACY: LegalDoc = {
  title: "Privacy Policy",
  summary: "What personal data this service holds, why, and what you can ask us to do about it.",
  updated: "2026-07-28",
  intro: [
    `${LEGAL_PLACEHOLDER} is the data controller for the personal data described here. We run this service on our own infrastructure using WhatFree, self-hosted open-source software.`,
    "That matters for one reason worth stating plainly: your conversations are stored in a database we control. The authors of the software have no access to it.",
  ],
  sections: [
    {
      heading: "1. What we collect",
      paragraphs: ["Through this service we may hold:"],
      list: [
        "your WhatsApp phone number, and the display name your WhatsApp profile shows us",
        "the content of messages you send and we send, including images, documents and voice notes",
        "delivery and read status for those messages, as reported by WhatsApp",
        "details you give us when filling in a form, placing an order or making a booking",
        "notes and labels our team adds to your conversation to keep track of it",
        "if you arrived through one of our tracked links, QR codes or website widget, which of those it was",
      ],
    },
    {
      heading: "2. Why we hold it",
      paragraphs: ["We use this data to:"],
      list: [
        "reply to you and keep track of an ongoing conversation",
        "fulfil orders and honour bookings you have made",
        "send you service updates and, where you have agreed, occasional offers",
        "understand our own response times and workload so we can staff properly",
      ],
    },
    {
      heading: "3. Automated processing and AI",
      paragraphs: [
        "Some replies may be prepared automatically. Where we have enabled AI assistance, the text of your message may be sent to an AI provider we have configured in order to draft or translate a reply.",
        "We do not make decisions producing legal or similarly significant effects about you by automated means alone. You can always ask for a person.",
      ],
    },
    {
      heading: "4. Who else sees it",
      paragraphs: ["We share personal data only with providers that make the service work:"],
      list: [
        "Meta (WhatsApp) — carries the messages themselves",
        "our database and hosting providers — store the data at rest",
        "our media hosting provider — stores images, documents and voice notes",
        "an AI provider, if AI assistance is enabled, and only for the message being processed",
      ],
    },
    {
      heading: "5. How long we keep it",
      paragraphs: [
        "We keep conversations and contact records for as long as we have an ongoing relationship with you, and afterwards only as long as we need to for legal, accounting or dispute-resolution reasons.",
        "Internal records of administrative actions — for example who exported a contact list — are kept for a limited period and then deleted automatically.",
      ],
    },
    {
      heading: "6. Your rights",
      paragraphs: [
        "Depending on where you live, you may have the right to ask for a copy of your data, to have it corrected or erased, to object to or restrict how we use it, and to receive it in a portable form.",
        "To exercise any of these, contact us using the details below. You can also complain to your local data protection authority.",
      ],
    },
    {
      heading: "7. Stopping messages",
      paragraphs: [
        "Reply STOP at any time to stop marketing messages. We record that choice and exclude you from future broadcasts.",
      ],
    },
    {
      heading: "8. Security",
      paragraphs: [
        "Access to conversations is restricted to team members who need it, each with their own account and permission level. Stored credentials are encrypted, and administrative actions such as deletions and exports are logged.",
        "No system is perfectly secure, but we take reasonable technical and organisational measures to protect your data.",
      ],
    },
    {
      heading: "9. Contact",
      paragraphs: [
        `Privacy questions and requests go to ${LEGAL_PLACEHOLDER} at the contact details published on our website.`,
      ],
    },
  ],
};
