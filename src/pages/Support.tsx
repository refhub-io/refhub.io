// refhub's support page (https://refhub.io/support): how to get help, and the support address.
// Connector directories (ChatGPT's) need a support page on HTTPS, not an email address alone.
import { Link } from "react-router-dom";
import { LegalDocumentLayout } from "@/components/layout/LegalDocumentLayout";
import { MoreHelp } from "@/components/help/MoreHelp";

const SUPPORT_EMAIL = "support@refhub.io";
const link = "text-primary underline-offset-4 hover:underline";

const sections = [
  {
    heading: "contact support",
    body: [
      <>email <a href={`mailto:${SUPPORT_EMAIL}`} className={link}>{SUPPORT_EMAIL}</a>. a person reads every message.</>,
      "this address is for help with your account, your vaults and papers, the browser extension, the api and cli, and refhub in claude or chatgpt.",
    ],
  },
  {
    heading: "what to include",
    body: [
      "the email address of your refhub account, what you were doing, what you expected and what happened instead, and the page or vault it happened on. a screenshot or the exact error message helps a lot.",
      "never send your password or an api key: we will never ask for them.",
    ],
  },
  {
    heading: "help yourself first",
    body: [
      <>the <Link to="/guides" className={link}>guides</Link> walk through every part of refhub step by step, with screenshots. press <span className="font-mono">?</span> anywhere in the app for the keyboard shortcuts and the help center.</>,
      <>connecting refhub to claude or chatgpt: see <Link to="/guides/chat-apps" className={link}>refhub in claude and chatgpt</Link>. to disconnect an app, open account settings → api keys → connected_apps.</>,
      <>everything else, at a glance: the help center's faq, guide, shortcuts and ai workflows open right here.</>,
      <MoreHelp exclude="support" />,
    ],
  },
  {
    heading: "bugs and ideas",
    body: [
      <>found a bug or want a feature? open an issue on <a href="https://github.com/refhub-io/refhub.io/issues" target="_blank" rel="noopener noreferrer" className={link}>github</a>, or use the bug report button in the app. issues are public: leave out anything private.</>,
    ],
  },
  {
    heading: "security and privacy",
    body: [
      <>to report a security problem, email {SUPPORT_EMAIL} with “security” in the subject, and please don’t open a public issue for it. for what refhub stores and how to ask for your data or its deletion, see the <Link to="/privacy" className={link}>privacy policy</Link>.</>,
    ],
  },
];

export default function Support() {
  return (
    <LegalDocumentLayout
      title="support"
      eyebrow="help"
      summary="how to get help with refhub, and how to reach us."
      lastUpdated="december 28, 2026"
      icon="support"
      bibbi="hugging-heart"
      sections={sections}
    />
  );
}
