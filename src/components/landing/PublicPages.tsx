import React, { useState } from 'react';
import {
  ArrowLeft,
  ShieldCheck,
  Database,
  Lock,
  CheckCircle2,
  BookOpen,
  HelpCircle,
  Mail,
  AlertCircle,
  Compass,
} from 'lucide-react';
import { BrandLogo, BrandSymbol } from '../brand/BrandLogo';
import { Button } from '../ui/Button';

export type PublicPageRoute =
  | 'landing'
  | 'auth'
  | 'pricing'
  | 'features'
  | 'about'
  | 'contact'
  | 'docs'
  | 'help'
  | 'privacy'
  | 'terms'
  | 'security'
  | 'not-found';

interface PublicSubPageProps {
  route: Exclude<PublicPageRoute, 'landing' | 'auth'>;
  onNavigate: (route: PublicPageRoute) => void;
  onSignIn: () => void;
  onGetStarted: () => void;
}

export const PublicSubPage: React.FC<PublicSubPageProps> = ({
  route,
  onNavigate,
  onSignIn,
  onGetStarted,
}) => {
  const [contactEmail, setContactEmail] = useState('');
  const [contactMessage, setContactMessage] = useState('');
  const [contactSubmitted, setContactSubmitted] = useState(false);

  return (
    <div className="min-h-screen bg-[#F7F8FA] text-[#0F172A] flex flex-col">
      {/* Shared Public Subpage Header */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-sm border-b border-[#E2E8F0]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-4 sm:gap-6 min-w-0">
            <button
              type="button"
              onClick={() => onNavigate('landing')}
              className="cursor-pointer focus:outline-none shrink-0 flex items-center"
              aria-label="Return to ResearchFlow AI Home"
            >
              <span className="sm:hidden">
                <BrandSymbol size={24} variant="light" />
              </span>
              <span className="hidden sm:inline-flex">
                <BrandLogo size="sm" variant="light" />
              </span>
            </button>
            <nav className="hidden md:flex items-center gap-5 text-[13px] font-medium text-[#475569]">
              {[
                { id: 'features', label: 'Features' },
                { id: 'pricing', label: 'Pricing' },
                { id: 'security', label: 'Security' },
                { id: 'docs', label: 'Docs' },
                { id: 'about', label: 'About' },
              ].map((nav) => (
                <button
                  key={nav.id}
                  type="button"
                  onClick={() => onNavigate(nav.id as PublicPageRoute)}
                  className={`cursor-pointer transition-colors ${
                    route === nav.id ? 'text-[#1D4ED8] font-semibold' : 'hover:text-[#0F172A]'
                  }`}
                >
                  {nav.label}
                </button>
              ))}
            </nav>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Button variant="ghost" size="sm" onClick={onSignIn}>
              Sign In
            </Button>
            <Button variant="primary" size="sm" onClick={onGetStarted}>
              <span className="sm:hidden">Start</span>
              <span className="hidden sm:inline">Create Workspace</span>
            </Button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 py-10 sm:py-14 space-y-10">
        <button
          type="button"
          onClick={() => onNavigate('landing')}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#475569] hover:text-[#0F172A] cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Overview</span>
        </button>

        {route === 'features' && (
          <div className="space-y-8">
            <div className="space-y-3">
              <h1 className="text-3xl sm:text-4xl font-bold text-[#0F172A]">
                Evidence-Backed Capabilities
              </h1>
              <p className="text-base text-[#475569] prose-measure leading-relaxed">
                ResearchFlow AI connects public web retrieval, structured claim extraction, conflict detection, temporal memory, campaign brief generation, and Kanban execution inside isolated tenant workspaces.
              </p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {[
                {
                  title: 'Company & Competitor Intelligence',
                  desc: 'Measures user-entered profile completeness separately from independent evidence coverage and website crawl connectivity.',
                },
                {
                  title: '11-Stage Bounded Research Engine',
                  desc: 'Validates inputs and SSRF boundaries, collects HTML & JSON-LD deterministically, extracts verbatim claims via Zod validation, and persists checkpoints.',
                },
                {
                  title: 'Conflict & Contradiction Detection',
                  desc: 'Preserves opposing pricing or positioning claims side-by-side instead of silently overwriting older snapshots.',
                },
                {
                  title: 'Campaigns Linked to Provenance',
                  desc: 'Generates LinkedIn, email, and comparison SEO drafts anchored directly to extracted evidence and approved decisions.',
                },
                {
                  title: 'Action Tasks & Outcome Learning',
                  desc: 'Converts prioritized gaps into tracked Kanban tasks with source lineage and outcome logging back into historical memory.',
                },
                {
                  title: 'Multi-Provider Resilience',
                  desc: 'Routes across OpenRouter, Gemini, BANSOS, and dl.new with circuit breakers, timeouts, and transparent fallback tracking.',
                },
              ].map((item) => (
                <div key={item.title} className="bg-white border border-[#E2E8F0] rounded-xl p-6 space-y-2">
                  <h2 className="text-base font-bold text-[#0F172A]">{item.title}</h2>
                  <p className="text-sm text-[#475569] leading-relaxed">{item.desc}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        {route === 'pricing' && (
          <div className="space-y-8">
            <div className="space-y-3">
              <h1 className="text-3xl sm:text-4xl font-bold text-[#0F172A]">Transparent Pricing</h1>
              <p className="text-base text-[#475569] prose-measure">
                Start inside a private workspace on the Community Free tier or bring your own API keys (BYOK) when scaling usage.
              </p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {[
                {
                  name: 'Free Community',
                  price: '$0',
                  cadence: '/month',
                  points: [
                    '2 monthly research runs',
                    '5 competitor crawls',
                    'Private isolated workspace',
                    'Full evidence citations & conflict detection',
                  ],
                },
                {
                  name: 'Growth Pro',
                  price: '$49',
                  cadence: '/month',
                  highlight: true,
                  points: [
                    '50 monthly research runs',
                    '100 competitor page crawls',
                    'Market War Room & Temporal Memory',
                    'Bring Your Own Key (BYOK) routing',
                  ],
                },
                {
                  name: 'Business Scale',
                  price: '$149',
                  cadence: '/month',
                  points: [
                    '500 monthly research runs',
                    '500 competitor crawls & scheduled radar',
                    'Priority multi-model failover',
                    'Executive export & audit ledger',
                  ],
                },
              ].map((tier) => (
                <div
                  key={tier.name}
                  className={`bg-white rounded-xl p-6 flex flex-col justify-between border ${
                    tier.highlight ? 'border-[#1D4ED8] shadow-md' : 'border-[#E2E8F0]'
                  }`}
                >
                  <div className="space-y-4">
                    <div>
                      <h2 className="text-base font-bold text-[#0F172A]">{tier.name}</h2>
                      <div className="mt-2 flex items-baseline gap-1">
                        <span className="text-3xl font-extrabold text-[#0F172A] tabular-nums">{tier.price}</span>
                        <span className="text-xs text-[#475569]">{tier.cadence}</span>
                      </div>
                    </div>
                    <ul className="space-y-2.5 text-sm text-[#475569]">
                      {tier.points.map((pt) => (
                        <li key={pt} className="flex items-start gap-2">
                          <CheckCircle2 className="w-4 h-4 text-[#059669] shrink-0 mt-0.5" />
                          <span>{pt}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <Button
                    variant={tier.highlight ? 'primary' : 'outline'}
                    size="md"
                    onClick={onGetStarted}
                    className="w-full mt-6"
                  >
                    Start Free Workspace
                  </Button>
                </div>
              ))}
            </div>
          </div>
        )}

        {route === 'security' && (
          <div className="space-y-6 prose-measure">
            <div className="flex items-center gap-2.5 text-[#1D4ED8]">
              <ShieldCheck className="w-6 h-6" />
              <h1 className="text-3xl font-bold text-[#0F172A]">Security & Data Architecture</h1>
            </div>
            <p className="text-base text-[#475569] leading-relaxed">
              ResearchFlow AI enforces defense-in-depth across browser sessions, Express/Vercel API routes, and PostgreSQL persistence without claiming unverified compliance certifications.
            </p>
            <div className="space-y-4">
              {[
                {
                  icon: Lock,
                  title: 'Fail-Closed Multi-Tenant Isolation',
                  body: 'Every authenticated API request verifies HMAC-signed session tokens, validates user-to-workspace membership, rejects spoofed user headers, and isolates PostgreSQL tables with workspace-scoped Row-Level Security (RLS) policies.',
                },
                {
                  icon: Database,
                  title: 'Verified Identity & API Key Protection',
                  body: 'Google OAuth tokens are cryptographically checked for issuer, audience, expiration, subject, and verified email ownership. Customer BYOK provider keys stay encrypted at rest on the server and are never exposed in browser bundles.',
                },
                {
                  icon: Compass,
                  title: 'SSRF & Ephemeral Sandbox Protection',
                  body: 'Automated source retrieval validates IPv4/IPv6 ranges, DNS lookups, cloud metadata endpoints, and manual redirect hops before fetching. Public interactive demo sessions run inside isolated ephemeral sandboxes.',
                },
              ].map((card) => {
                const Icon = card.icon;
                return (
                  <div key={card.title} className="bg-white border border-[#E2E8F0] rounded-xl p-5 flex items-start gap-3.5">
                    <Icon className="w-5 h-5 text-[#1D4ED8] shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <h2 className="text-base font-bold text-[#0F172A]">{card.title}</h2>
                      <p className="text-sm text-[#475569] leading-relaxed">{card.body}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {route === 'about' && (
          <div className="space-y-5 prose-measure">
            <h1 className="text-3xl font-bold text-[#0F172A]">About ResearchFlow AI</h1>
            <p className="text-base text-[#475569] leading-relaxed">
              Most market research fails in one of two ways: ungrounded AI chat summaries that forget citations, or static competitive decks that go stale before any action is executed.
            </p>
            <p className="text-base text-[#475569] leading-relaxed">
              ResearchFlow AI is engineered as an Evidence Intelligence Workspace where every claim traces back to captured primary material, every pricing or positioning conflict stays visible, and every approved strategic decision flows directly into campaign briefs, Kanban tasks, and outcome memory.
            </p>
          </div>
        )}

        {route === 'docs' && (
          <div className="space-y-6 prose-measure">
            <div className="flex items-center gap-2.5 text-[#1D4ED8]">
              <BookOpen className="w-6 h-6" />
              <h1 className="text-3xl font-bold text-[#0F172A]">Platform Documentation</h1>
            </div>
            <div className="space-y-4">
              {[
                {
                  step: '1. Configure Company Context',
                  text: 'Fill in your actual brand name, official website, product description, and target audience in Company Intelligence. Unentered fields stay clearly marked uninitialized rather than auto-filled.',
                },
                {
                  step: '2. Launch a Bounded Research Run',
                  text: 'Provide competitor or market URLs. The 11-stage engine validates URLs against SSRF policies, strips navigation boilerplate with Cheerio, extracts verbatim claims with Zod validation, and flags contradictions.',
                },
                {
                  step: '3. Distinguish Integrity vs Factual Verification',
                  text: 'A SHA-256 content digest confirms capture integrity only. Review items labeled Corroborated, Source Supported, AI Interpretation, or Conflicting inside the Evidence Library.',
                },
                {
                  step: '4. Execute & Record Outcomes',
                  text: 'Approve strategic opportunities in Market War Room to build channel-ready Campaign Briefs and Action Tasks, then log observed outcomes to guide future runs.',
                },
              ].map((d) => (
                <div key={d.step} className="bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-1.5">
                  <h2 className="text-base font-bold text-[#0F172A]">{d.step}</h2>
                  <p className="text-sm text-[#475569] leading-relaxed">{d.text}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        {route === 'help' && (
          <div className="space-y-6 prose-measure">
            <div className="flex items-center gap-2.5 text-[#1D4ED8]">
              <HelpCircle className="w-6 h-6" />
              <h1 className="text-3xl font-bold text-[#0F172A]">Help Center & Troubleshooting</h1>
            </div>
            <div className="space-y-4">
              {[
                {
                  q: 'Why does a research job show "Partially Completed" or "Waiting for Provider"?',
                  a: 'When free-tier external AI providers hit temporary daily quotas or rate limits, ResearchFlow AI automatically routes across healthy fallbacks, preserves all completed source captures and claims, and never freezes indefinitely.',
                },
                {
                  q: 'Why does Company Intelligence show 0% on a brand-new account?',
                  a: 'Profile Completeness reflects only genuine user-supplied business details. Connect your official URL or run the Setup Wizard to establish your baseline.',
                },
                {
                  q: 'Can I configure my own AI API keys?',
                  a: 'Yes. Open Settings & Billing to configure encrypted BYOK keys for OpenRouter, Gemini, dl.new, or BANSOS.GRATIS per workspace.',
                },
              ].map((item) => (
                <div key={item.q} className="bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-1.5">
                  <h2 className="text-sm font-bold text-[#0F172A]">{item.q}</h2>
                  <p className="text-sm text-[#475569] leading-relaxed">{item.a}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        {route === 'contact' && (
          <div className="space-y-6 prose-measure">
            <div className="flex items-center gap-2.5 text-[#1D4ED8]">
              <Mail className="w-6 h-6" />
              <h1 className="text-3xl font-bold text-[#0F172A]">Contact & Support</h1>
            </div>
            <p className="text-sm text-[#475569]">
              Reach founder & engineering support directly at{' '}
              <a href="mailto:dilip.madagari@gmail.com" className="text-[#1D4ED8] font-semibold hover:underline">
                dilip.madagari@gmail.com
              </a>
              .
            </p>
            <div className="bg-white border border-[#E2E8F0] rounded-xl p-6 space-y-4">
              {contactSubmitted ? (
                <div className="p-4 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-900">
                  Inquiry drafted. Click{' '}
                  <a
                    href={`mailto:dilip.madagari@gmail.com?subject=${encodeURIComponent('ResearchFlow AI Inquiry')}&body=${encodeURIComponent(`From: ${contactEmail}\n\n${contactMessage}`)}`}
                    className="font-semibold underline"
                  >
                    Open in Mail Client
                  </a>{' '}
                  to send immediately.
                </div>
              ) : (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!contactEmail.trim() || !contactMessage.trim()) return;
                    setContactSubmitted(true);
                  }}
                  className="space-y-4"
                >
                  <div>
                    <label className="block text-xs font-semibold text-[#0F172A] mb-1">Work Email</label>
                    <input
                      type="email"
                      required
                      value={contactEmail}
                      onChange={(e) => setContactEmail(e.target.value)}
                      placeholder="you@company.com"
                      className="w-full h-10 px-3 rounded-lg border border-[#CBD5E1] text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#0F172A] mb-1">How can we help?</label>
                    <textarea
                      required
                      rows={4}
                      value={contactMessage}
                      onChange={(e) => setContactMessage(e.target.value)}
                      placeholder="Describe your research workflow, workspace request, or security question..."
                      className="w-full p-3 rounded-lg border border-[#CBD5E1] text-sm"
                    />
                  </div>
                  <Button type="submit" variant="primary" size="md">
                    Prepare Support Email
                  </Button>
                </form>
              )}
            </div>
          </div>
        )}

        {route === 'privacy' && (
          <div className="space-y-5 prose-measure">
            <h1 className="text-3xl font-bold text-[#0F172A]">Privacy Policy</h1>
            <p className="text-sm text-[#475569] leading-relaxed">
              Workspace records, source captures, extracted evidence, strategic decisions, and optional BYOK API credentials are strictly isolated per tenant workspace and never shared across customer workspaces or used to train external foundation models.
            </p>
            <p className="text-sm text-[#475569] leading-relaxed">
              Account passwords are salted and hashed server-side, session tokens expire cleanly and support immediate logout revocation, and platform administration views mask customer email addresses and prohibit reading private customer workspace content.
            </p>
          </div>
        )}

        {route === 'terms' && (
          <div className="space-y-5 prose-measure">
            <h1 className="text-3xl font-bold text-[#0F172A]">Terms of Service</h1>
            <p className="text-sm text-[#475569] leading-relaxed">
              Users are responsible for verifying external research sources, respecting target website robots policies and applicable laws, and confirming factual accuracy before publishing outbound marketing claims or executing commercial decisions.
            </p>
            <p className="text-sm text-[#475569] leading-relaxed">
              ResearchFlow AI provides automated research aggregation, evidence provenance tracking, and workflow tooling without warranting uninterrupted third-party AI model availability.
            </p>
          </div>
        )}

        {route === 'not-found' && (
          <div className="bg-white border border-[#E2E8F0] rounded-xl p-8 text-center space-y-4 max-w-lg mx-auto">
            <AlertCircle className="w-10 h-10 text-[#D97706] mx-auto" />
            <h1 className="text-2xl font-bold text-[#0F172A]">Page not found</h1>
            <p className="text-sm text-[#475569]">
              The route you requested does not exist. Return to the main ResearchFlow AI overview or sign in to your workspace.
            </p>
            <div className="flex items-center justify-center gap-3 pt-2">
              <Button variant="primary" onClick={() => onNavigate('landing')}>
                Go Home
              </Button>
              <Button variant="outline" onClick={onSignIn}>
                Sign In
              </Button>
            </div>
          </div>
        )}
      </main>

      <footer className="border-t border-[#E2E8F0] bg-white py-6 px-4 sm:px-6 text-xs text-[#64748B]">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3">
          <span>&copy; {new Date().getFullYear()} ResearchFlow AI — Evidence Intelligence Workspace</span>
          <div className="flex flex-wrap items-center gap-4">
            <button type="button" onClick={() => onNavigate('security')} className="hover:text-[#0F172A] cursor-pointer">Security</button>
            <button type="button" onClick={() => onNavigate('privacy')} className="hover:text-[#0F172A] cursor-pointer">Privacy</button>
            <button type="button" onClick={() => onNavigate('terms')} className="hover:text-[#0F172A] cursor-pointer">Terms</button>
            <button type="button" onClick={() => onNavigate('help')} className="hover:text-[#0F172A] cursor-pointer">Help</button>
            <button type="button" onClick={() => onNavigate('contact')} className="hover:text-[#0F172A] cursor-pointer">Contact</button>
          </div>
        </div>
      </footer>
    </div>
  );
};
