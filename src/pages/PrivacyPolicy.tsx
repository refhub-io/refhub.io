import { LegalDocumentLayout } from "@/components/layout/LegalDocumentLayout";

const sections = [
  {
    heading: "overview",
    body: [
      "refhub is a web application for organizing research materials, references, notes, and related account activity. this privacy policy explains, at a high level, what information we collect, how we use it, and the choices available to users.",
      "this document describes the current refhub privacy policy for v1 and service transparency, subject to applicable law.",
    ],
  },
  {
    heading: "information we collect",
    body: [
      "we may collect information you provide directly, such as your name, email address, account credentials, profile details, and research content that you choose to upload, save, or generate within refhub.",
      "we may also collect technical and usage information needed to operate the service, including device, browser, ip address, approximate location derived from ip, authentication provider details, page activity, and diagnostic logs.",
    ],
  },
  {
    heading: "how we use information",
    body: [
      "we use information to provide and maintain refhub, authenticate users, secure accounts, sync saved content, improve product performance, communicate essential service updates, and respond to support or abuse issues.",
      "we may use aggregated or de-identified information to understand usage patterns, monitor reliability, and guide product improvements, provided that such information does not reasonably identify individual users.",
    ],
  },
  {
    heading: "oauth and third-party services",
    body: [
      "if you sign in with google or another third-party identity provider, we receive the account information that provider makes available to refhub, such as your email address, display name, and provider-specific identifier.",
      "we use that information only to authenticate you, create or maintain your refhub account, and support related security and account recovery workflows. your use of third-party sign-in services is also subject to those providers' own terms and privacy practices.",
    ],
  },
  {
    heading: "api keys and request logs",
    body: [
      "you can create api keys that let scripts, tools or ai agents use refhub for you, limited to the scopes and vaults you choose. we store only a hash of each key, never the key itself; its full value is shown once, when it is created.",
      "every request made with an api key is logged: which key, when, what it asked for (the method, path and vault), the result, how long it took, and the ip address and the browser or client it came from. you can see a key's recent requests in account settings, and a vault's owner can see the requests made in that vault. we keep these records to protect accounts and investigate abuse; when a key or an account is deleted, its records are no longer linked to it.",
    ],
  },
  {
    heading: "connected chat apps",
    body: [
      "you can connect refhub to ai chat apps such as claude.ai and chatgpt. the app sends you to refhub to approve it, and you choose what it may do and on which vaults. approving gives that app its own api key with exactly those permissions; the app never receives your password or your refhub sign-in.",
      "to do this we store the name the app registered with and the addresses it sends you back to, and each sign-in request until it is answered (sign-in requests expire after 10 minutes, and expired ones are cleared out as new sign-ins happen). the app's key is listed under connected apps in account settings, and disconnecting it revokes the key at once.",
      "what a connected app reads from refhub, such as papers, notes, tags and pdf text, is sent to that app and handled by its provider under their own terms and privacy policy. refhub doesn’t receive your conversations with the app, only the requests the app makes to refhub, which are logged like any api key's.",
    ],
  },
  {
    heading: "bibbi, the research assistant",
    body: [
      "bibbi answers questions about your vaults using a language model key of your own, from a provider you choose (openai, mistral, deepseek, gemini, or an openai-compatible endpoint you set up). refhub checks the key with the provider and stores it encrypted; you only ever see its last four characters, and you can remove it in account settings at any time. for a custom endpoint we also store its address. refhub doesn't pay for or see your usage with the provider.",
      "what you ask, and the paper details bibbi reads to answer (such as titles, authors, abstracts, notes and tags, and sections of a paper's pdf when bibbi opens it), are sent to the provider you choose and handled under its own terms and privacy policy.",
      "chats, with their messages and the changes bibbi proposed in them, are deleted 7 days after their last message. text bibbi extracts from a pdf (your google drive copy or the paper's pdf link) is kept for 7 days so the next question doesn't download it again, and is also deleted with the paper or your account.",
      "bibbi can propose changes, such as tags, a relation between papers, a note, a paper for your inbox, or a paper's star or reading status. nothing changes until you approve one; it is then made as you, with your access checked again.",
    ],
  },
  {
    heading: "sharing",
    body: [
      "we do not sell personal information. we may share information with service providers and infrastructure vendors that help us host, authenticate, secure, analyze, or support refhub, subject to appropriate contractual or operational safeguards.",
      "we may also disclose information if reasonably necessary to comply with law, enforce our terms of service, protect the rights or safety of refhub, our users, or others, or as part of a business transfer such as a merger, acquisition, or asset sale.",
    ],
  },
  {
    heading: "data retention and security",
    body: [
      "we retain information for as long as reasonably necessary to provide the service, comply with legal obligations, resolve disputes, and enforce our agreements. retention periods may vary depending on the type of data and the operational need.",
      "we use reasonable administrative, technical, and organizational safeguards to protect information. no method of storage or transmission is completely secure, and we cannot guarantee absolute security.",
    ],
  },
  {
    heading: "your choices",
    body: [
      "you may update certain account information within refhub. you may also choose not to provide some information, but that may limit your ability to use parts of the service.",
      "requests relating to account access, correction, or deletion can be directed to the contact address below. we will review requests in light of applicable law, security needs, and operational requirements.",
    ],
  },
  {
    heading: "contact",
    body: [
      "for privacy-related questions or requests, contact refhub at support@refhub.io.",
      "if refhub materially changes this privacy policy, the updated version will be posted on this page with a revised effective date.",
    ],
  },
] as const;

export default function PrivacyPolicy() {
  return (
    <LegalDocumentLayout
      title="privacy policy"
      eyebrow="privacy"
      summary="refhub collects the minimum information needed to operate account access, save your research workspace, and keep the service secure and reliable."
      lastUpdated="december 28, 2026"
      icon="privacy"
      sections={[...sections]}
    />
  );
}
